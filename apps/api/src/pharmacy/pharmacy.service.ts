import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, PharmacyOrderStatus } from '@prisma/client';
import {
  PHARMACY_ACTIVE,
  PHARMACY_DEFAULTS,
  PHARMACY_EXPIRY_WARN_DAYS,
  PHARMACY_MAX_LINES,
  PHARMACY_MIN_SHELF_DAYS,
  allocateFefo,
  canMemberCancelPharmacy,
  canPharmacyTransition,
  deliveryOtp,
  genericKey,
  lastMonths,
  maskName,
  matchesPrescribed,
  medicineNeedsRx,
  monthKey,
  pharmacySettingsSchema,
  pharmacySplit,
  priceCart,
  returnAllowed,
  sellableOnline,
  sellableStock,
  withinReturnWindow,
  type DeliveryMode,
  type DiscountRuleInput,
  type DrugSchedule,
  type MedicineInput,
  type PharmacyCheckoutInput,
  type PharmacyProductInput,
  type PharmacyProfileInput,
  type PharmacySettings,
  type ReturnReason,
  type ReturnRequestInput,
  type RxUploadInput,
  type StockReceiveInput,
} from '@hnw/validation';
import { PrismaService, Tx } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { NotificationsService } from '../common/notifications.service';
import { nextSequence } from '../common/counters';
import { decryptJson, encryptJson } from '../common/crypto';
import { isSupport, requireOrgRole } from '../common/access';
import type { AuthUser } from '../common/auth.decorators';
import { ComplianceService } from '../providers/compliance.service';
import { ACCOUNTS, LedgerService } from '../finance/ledger.service';
import { PAYMENT_GATEWAY, type PaymentGateway } from '../finance/payment-gateway';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { StorageService } from '../storage/storage.service';

const DAY = 86_400_000;
/** Uploaded prescriptions older than this are not accepted for a new order. */
const RX_UPLOAD_MAX_AGE_DAYS = 180;

export interface DeliveryInfo { patientName: string; phone: string; line1?: string; line2?: string; landmark?: string; city?: string; state?: string; pincode?: string; notes?: string }
export interface RxStore {
  doctorName: string;
  doctorRegNo?: string;
  patientName: string;
  issuedOn: string;
  erx?: { code: string; validUntil: string; consultCode?: string; items: Array<{ name: string; strength?: string; dose: string; frequency: string; durationDays: number; list?: string }> };
}
type Pick = { batchId: string; batchNo: string; expiresOn: string; qty: number };

const orgPublic = { id: true, displayName: true, slug: true, city: true, state: true, addressLine: true, pincode: true, contactPhone: true, ratingAvg: true, ratingCount: true, isDemo: true } as const;
const medPublic = { id: true, name: true, genericName: true, strength: true, form: true, packSize: true, manufacturer: true, schedule: true, category: true, mrpPaise: true, description: true, isDemo: true } as const;
const liveOrg = { type: 'PHARMACY' as const, verificationStatus: 'VERIFIED' as const };
const orderInclude = {
  items: true,
  events: { orderBy: { at: 'asc' } },
  org: { select: { id: true, displayName: true, city: true, addressLine: true, contactPhone: true, isDemo: true } },
  rx: { select: { id: true, code: true, source: true, fileId: true, cipher: true, issuedOn: true } },
  returns: { orderBy: { createdAt: 'desc' } },
} satisfies Prisma.PharmacyOrderInclude;
type OrderRow = Prisma.PharmacyOrderGetPayload<{ include: typeof orderInclude }>;

@Injectable()
export class PharmacyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
    private readonly compliance: ComplianceService,
    private readonly ledger: LedgerService,
    private readonly realtime: RealtimeGateway,
    private readonly storage: StorageService,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
  ) {}

  private ping(userId: string, orgId: string, orderId: string) {
    this.realtime.emit([`user:${userId}`, `org:${orgId}`], 'pharmacy.updated', { orderId });
  }

  /* ============================== settings ============================== */

  async settings(db: Tx | PrismaService = this.prisma): Promise<PharmacySettings> {
    const row = await db.platformSetting.findUnique({ where: { key: 'pharmacy' } });
    const r = pharmacySettingsSchema.safeParse({ ...PHARMACY_DEFAULTS, ...((row?.value as object) ?? {}) });
    return r.success ? r.data : { ...PHARMACY_DEFAULTS };
  }

  async saveSettings(user: AuthUser, input: PharmacySettings) {
    const before = await this.settings();
    await this.prisma.platformSetting.upsert({ where: { key: 'pharmacy' }, create: { key: 'pharmacy', value: input, updatedById: user.id }, update: { value: input, updatedById: user.id } });
    await this.audit.log({ actorUserId: user.id, action: 'pharmacy.settings_changed', entityType: 'PlatformSetting', entityId: 'pharmacy', metadata: { before, after: input } });
    return input;
  }

  /* ============================== discovery (public) ============================== */

  private async offersFor(medicineIds: string[], now = new Date()) {
    const products = await this.prisma.pharmacyProduct.findMany({
      where: { medicineId: { in: medicineIds }, active: true, org: liveOrg },
      include: { batches: { select: { id: true, batchNo: true, expiresOn: true, qtyOnHand: true, recalledAt: true } }, org: { select: { ...orgPublic, pharmacyProfile: true } } },
    });
    return products.map((p) => ({ productId: p.id, medicineId: p.medicineId, pricePaise: p.pricePaise, mrpPaise: p.mrpPaise, stock: sellableStock(p.batches, now), org: p.org }));
  }

  async searchMedicines(q: { q?: string; category?: string; city?: string; page?: number }) {
    const page = Math.max(1, q.page ?? 1);
    const term = (q.q ?? '').trim();
    const where: Prisma.MedicineWhereInput = {
      active: true,
      ...(q.category ? { category: q.category } : {}),
      ...(term ? { OR: [{ name: { contains: term, mode: 'insensitive' } }, { genericName: { contains: term, mode: 'insensitive' } }, { manufacturer: { contains: term, mode: 'insensitive' } }] } : {}),
    };
    const [total, meds] = await Promise.all([
      this.prisma.medicine.count({ where }),
      this.prisma.medicine.findMany({ where, select: medPublic, orderBy: [{ name: 'asc' }], skip: (page - 1) * 24, take: 24 }),
    ]);
    const offers = await this.offersFor(meds.map((m) => m.id));
    const items = meds.map((m) => {
      const o = offers.filter((x) => x.medicineId === m.id && (!q.city || x.org.city.toLowerCase() === q.city.toLowerCase()));
      const inStock = o.filter((x) => x.stock > 0);
      return { ...m, rxRequired: medicineNeedsRx(m.schedule as DrugSchedule), onlineSale: sellableOnline(m.schedule as DrugSchedule), fromPaise: inStock.length ? Math.min(...inStock.map((x) => x.pricePaise)) : null, pharmacies: inStock.length };
    });
    return { total, page, pageSize: 24, items };
  }

  async categories() {
    const rows = await this.prisma.medicine.groupBy({ by: ['category'], where: { active: true }, _count: true });
    return rows.map((r) => ({ category: r.category, count: r._count })).sort((a, b) => a.category.localeCompare(b.category));
  }

  async medicine(id: string, city?: string) {
    const m = await this.prisma.medicine.findFirst({ where: { id, active: true }, select: medPublic });
    if (!m) throw new NotFoundException('Medicine not found');
    const offers = (await this.offersFor([m.id]))
      .filter((o) => !city || o.org.city.toLowerCase() === city.toLowerCase())
      .map((o) => ({ productId: o.productId, pricePaise: o.pricePaise, mrpPaise: o.mrpPaise, inStock: o.stock > 0, lowStock: o.stock > 0 && o.stock < 5, org: { ...o.org, pharmacyProfile: undefined }, homeDelivery: o.org.pharmacyProfile?.homeDelivery ?? false, storePickup: o.org.pharmacyProfile?.storePickup ?? false }))
      .sort((a, b) => Number(b.inStock) - Number(a.inStock) || a.pricePaise - b.pricePaise);
    const generics = await this.generics(m.id);
    return { ...m, rxRequired: medicineNeedsRx(m.schedule as DrugSchedule), onlineSale: sellableOnline(m.schedule as DrugSchedule), offers, alternatives: generics.items.filter((g) => g.id !== m.id).length };
  }

  /** Same generic, strength and form: the member compares brands. HNW does not choose for them. */
  async generics(id: string) {
    const m = await this.prisma.medicine.findFirst({ where: { id, active: true }, select: medPublic });
    if (!m) throw new NotFoundException('Medicine not found');
    const same = await this.prisma.medicine.findMany({ where: { active: true, genericName: { equals: m.genericName, mode: 'insensitive' }, form: m.form }, select: medPublic });
    const key = genericKey(m);
    const list = same.filter((x) => genericKey(x) === key);
    const offers = await this.offersFor(list.map((x) => x.id));
    const items = list.map((x) => {
      const o = offers.filter((y) => y.medicineId === x.id && y.stock > 0);
      return { ...x, fromPaise: o.length ? Math.min(...o.map((y) => y.pricePaise)) : null, pharmacies: o.length, isThis: x.id === m.id };
    }).sort((a, b) => (a.fromPaise ?? a.mrpPaise) - (b.fromPaise ?? b.mrpPaise));
    return { medicine: m, items };
  }

  async stores(q: { city?: string; pincode?: string }) {
    const orgs = await this.prisma.organization.findMany({
      where: { ...liveOrg, ...(q.city ? { city: { equals: q.city, mode: 'insensitive' } } : {}) },
      select: { ...orgPublic, pharmacyProfile: true, _count: { select: { pharmacyProducts: { where: { active: true } } } } },
      orderBy: { displayName: 'asc' },
    });
    return orgs.map((o) => {
      const pins = o.pharmacyProfile?.servicePincodes ?? [];
      return {
        ...o, _count: undefined, products: o._count.pharmacyProducts,
        homeDelivery: o.pharmacyProfile?.homeDelivery ?? false, storePickup: o.pharmacyProfile?.storePickup ?? false,
        openingHours: o.pharmacyProfile?.openingHours ?? null, deliveryEstimate: o.pharmacyProfile?.deliveryEstimate ?? null,
        deliversHere: q.pincode ? (o.pharmacyProfile?.homeDelivery ?? false) && (!pins.length || pins.includes(q.pincode)) : null,
        samePincode: q.pincode ? o.pincode === q.pincode : null,
      };
    }).sort((a, b) => Number(b.deliversHere ?? 0) - Number(a.deliversHere ?? 0) || Number(b.samePincode ?? 0) - Number(a.samePincode ?? 0));
  }

  async store(id: string) {
    const o = await this.prisma.organization.findFirst({ where: { id, ...liveOrg }, select: { ...orgPublic, description: true, pharmacyProfile: true } });
    if (!o) throw new NotFoundException('Pharmacy not found');
    const offers = await this.liveDiscounts([o.id]);
    const products = await this.prisma.pharmacyProduct.findMany({ where: { orgId: o.id, active: true, medicine: { active: true } }, include: { medicine: { select: medPublic }, batches: true }, orderBy: { medicine: { name: 'asc' } }, take: 200 });
    return {
      ...o,
      offers,
      products: products.map((p) => ({ productId: p.id, pricePaise: p.pricePaise, mrpPaise: p.mrpPaise, inStock: sellableStock(p.batches) > 0, medicine: { ...p.medicine, rxRequired: medicineNeedsRx(p.medicine.schedule as DrugSchedule) } })),
    };
  }

  private async liveDiscounts(orgIds: string[], now = new Date()) {
    const rows = await this.prisma.pharmacyDiscount.findMany({ where: { orgId: { in: orgIds }, active: true, OR: [{ endsAt: null }, { endsAt: { gte: now } }] }, include: { org: { select: { id: true, displayName: true, city: true } } }, orderBy: { percentBps: 'desc' } });
    return rows.filter((r) => !r.startsAt || r.startsAt <= now).map((r) => ({ id: r.id, name: r.name, percentBps: r.percentBps, appliesTo: r.appliesTo, category: r.category, minOrderPaise: r.minOrderPaise, endsAt: r.endsAt, org: r.org }));
  }

  /** Pharmacy offers in the member's city. Membership pharmacy benefits stay off until a signed agreement makes them live. */
  async offers(city?: string) {
    const orgs = await this.prisma.organization.findMany({ where: { ...liveOrg, ...(city ? { city: { equals: city, mode: 'insensitive' } } : {}) }, select: { id: true } });
    return this.liveDiscounts(orgs.map((o) => o.id));
  }

  /* ============================== cart ============================== */

  private async cartRows(userId: string) {
    return this.prisma.cartItem.findMany({
      where: { userId },
      include: { product: { include: { medicine: true, batches: true, org: { select: { ...orgPublic, verificationStatus: true, platformFeeBps: true, pharmacyProfile: true } } } } },
      orderBy: { createdAt: 'asc' },
    });
  }

  async cart(user: AuthUser, mode: DeliveryMode = 'HOME_DELIVERY') {
    const rows = await this.cartRows(user.id);
    const settings = await this.settings();
    if (!rows.length) return { org: null, lines: [], rxRequired: false, totals: priceCart([], [], settings, mode), problems: [] as string[], salesEnabled: settings.salesEnabled };
    const org = rows[0].product.org;
    const rules = await this.prisma.pharmacyDiscount.findMany({ where: { orgId: org.id } });
    const now = new Date();
    const problems: string[] = [];
    const lines = rows.map((r) => {
      const stock = sellableStock(r.product.batches, now);
      const m = r.product.medicine;
      if (!r.product.active || !m.active) problems.push(`${m.name} is no longer sold by this pharmacy`);
      else if (stock < r.qty) problems.push(stock ? `Only ${stock} of ${m.name} in stock` : `${m.name} is out of stock`);
      return { productId: r.productId, qty: r.qty, pricePaise: r.product.pricePaise, mrpPaise: r.product.mrpPaise, schedule: m.schedule as DrugSchedule, category: m.category, stock, medicine: { id: m.id, name: m.name, strength: m.strength, packSize: m.packSize, form: m.form, genericName: m.genericName, schedule: m.schedule, rxRequired: medicineNeedsRx(m.schedule as DrugSchedule) } };
    });
    if (org.verificationStatus !== 'VERIFIED') problems.push('This pharmacy is not taking orders right now');
    const totals = priceCart(lines, rules, settings, mode, now);
    const { pharmacyProfile, platformFeeBps, verificationStatus, ...pub } = org;
    void platformFeeBps; void verificationStatus;
    return {
      org: { ...pub, homeDelivery: pharmacyProfile?.homeDelivery ?? false, storePickup: pharmacyProfile?.storePickup ?? false, servicePincodes: pharmacyProfile?.servicePincodes ?? [], deliveryEstimate: pharmacyProfile?.deliveryEstimate ?? null },
      lines: totals.lines.map((l, i) => ({ ...lines[i], discountPaise: l.discountPaise, offer: l.offer, lineTotal: l.lineTotal })),
      rxRequired: lines.some((l) => l.medicine.rxRequired),
      totals: { grossPaise: totals.grossPaise, discountPaise: totals.discountPaise, goodsPaise: totals.goodsPaise, deliveryFeePaise: totals.deliveryFeePaise, totalPaise: totals.totalPaise },
      problems,
      salesEnabled: settings.salesEnabled,
    };
  }

  async addToCart(user: AuthUser, input: { productId: string; qty: number; replaceCart?: boolean }) {
    const p = await this.prisma.pharmacyProduct.findFirst({ where: { id: input.productId, active: true, org: liveOrg, medicine: { active: true } }, include: { medicine: true, batches: true } });
    if (!p) throw new NotFoundException('This medicine is not available here');
    if (!sellableOnline(p.medicine.schedule as DrugSchedule)) throw new BadRequestException('Schedule X medicines are not sold online');
    const rows = await this.prisma.cartItem.findMany({ where: { userId: user.id }, include: { product: { select: { orgId: true } } } });
    const other = rows.find((r) => r.product.orgId !== p.orgId);
    if (other && !input.replaceCart) throw new ConflictException({ message: 'Your cart has medicines from another pharmacy. One order comes from one pharmacy.', code: 'DIFFERENT_PHARMACY' });
    if (other) await this.prisma.cartItem.deleteMany({ where: { userId: user.id } });
    const existing = other ? undefined : rows.find((r) => r.productId === p.id);
    if (!existing && rows.length >= PHARMACY_MAX_LINES && !other) throw new BadRequestException(`A cart can hold at most ${PHARMACY_MAX_LINES} medicines`);
    const qty = Math.min(10, (existing?.qty ?? 0) + input.qty);
    if (sellableStock(p.batches) < qty) throw new ConflictException('Not enough stock at this pharmacy');
    await this.prisma.cartItem.upsert({ where: { userId_productId: { userId: user.id, productId: p.id } }, create: { userId: user.id, productId: p.id, qty }, update: { qty } });
    return this.cart(user);
  }

  async setCartQty(user: AuthUser, productId: string, qty: number) {
    if (qty === 0) await this.prisma.cartItem.deleteMany({ where: { userId: user.id, productId } });
    else {
      const n = await this.prisma.cartItem.updateMany({ where: { userId: user.id, productId }, data: { qty } });
      if (!n.count) throw new NotFoundException('Not in your cart');
    }
    return this.cart(user);
  }

  async clearCart(user: AuthUser) {
    await this.prisma.cartItem.deleteMany({ where: { userId: user.id } });
    return this.cart(user);
  }

  /* ============================== prescriptions ============================== */

  private presentRx(r: { id: string; code: string; source: string; fileId: string | null; cipher: string; issuedOn: Date; createdAt: Date; isDemo: boolean; orders?: Array<{ id: string; code: string; status: string; rxStatus: string; rxNote: string | null; org: { displayName: string } }> }) {
    const b = decryptJson<RxStore>(r.cipher);
    const expired = b.erx ? new Date(b.erx.validUntil) < new Date() : r.issuedOn.getTime() < Date.now() - RX_UPLOAD_MAX_AGE_DAYS * DAY;
    return { id: r.id, code: r.code, source: r.source, hasFile: !!r.fileId, doctorName: b.doctorName, doctorRegNo: b.doctorRegNo ?? null, patientName: b.patientName, issuedOn: r.issuedOn, createdAt: r.createdAt, erx: b.erx ?? null, expired, isDemo: r.isDemo, orders: r.orders?.map((o) => ({ id: o.id, code: o.code, status: o.status, rxStatus: o.rxStatus, rxNote: o.rxNote, pharmacy: o.org.displayName })) ?? [] };
  }

  async myRx(user: AuthUser) {
    const rows = await this.prisma.pharmacyRx.findMany({ where: { userId: user.id, deletedAt: null }, orderBy: { createdAt: 'desc' }, include: { orders: { select: { id: true, code: true, status: true, rxStatus: true, rxNote: true, org: { select: { displayName: true } } }, orderBy: { createdAt: 'desc' } } } });
    return rows.map((r) => this.presentRx(r));
  }

  async rxDetail(user: AuthUser, id: string) {
    const r = await this.prisma.pharmacyRx.findFirst({ where: { id, userId: user.id, deletedAt: null }, include: { orders: { select: { id: true, code: true, status: true, rxStatus: true, rxNote: true, org: { select: { displayName: true } } }, orderBy: { createdAt: 'desc' } } } });
    if (!r) throw new NotFoundException('Prescription not found');
    return this.presentRx(r);
  }

  async uploadRx(user: AuthUser, input: RxUploadInput) {
    let fileId: string | undefined;
    try {
      const r = await this.prisma.$transaction(async (tx) => {
        const f = await this.storage.save(input.file, { userId: user.id }, tx);
        fileId = f.id;
        const seq = await nextSequence(tx, 'pharmacy_rx');
        const body: RxStore = { doctorName: input.doctorName, doctorRegNo: input.doctorRegNo || undefined, patientName: input.patientName, issuedOn: input.issuedOn.toISOString() };
        const row = await tx.pharmacyRx.create({ data: { code: `HNW-PX-${String(seq).padStart(6, '0')}`, userId: user.id, source: 'UPLOAD', fileId: f.id, cipher: encryptJson(body), issuedOn: input.issuedOn } });
        await this.audit.log({ actorUserId: user.id, action: 'pharmacy.rx_uploaded', entityType: 'PharmacyRx', entityId: row.id, metadata: { code: row.code } }, tx);
        return row;
      });
      return this.presentRx(r);
    } catch (e) {
      if (fileId) await this.storage.remove(fileId);
      throw e;
    }
  }

  /** Brings an HNW teleconsultation e-prescription into the pharmacy, so the member can order from it. */
  async rxFromErx(user: AuthUser, code: string) {
    const rx = await this.prisma.prescription.findUnique({ where: { code: code.trim().toUpperCase() }, include: { consult: { select: { userId: true, code: true } } } });
    if (!rx || rx.consult.userId !== user.id) throw new NotFoundException('That e-prescription was not found in your account');
    if (rx.validUntil < new Date()) throw new BadRequestException('That e-prescription has expired. Ask your doctor for a new one.');
    const existing = await this.prisma.pharmacyRx.findFirst({ where: { userId: user.id, prescriptionId: rx.id, deletedAt: null } });
    if (existing) return this.presentRx(existing);
    const body = decryptJson<{ items: RxStore['erx'] extends infer E ? E extends { items: infer I } ? I : never : never; doctor: { name: string; registration?: string | null }; patient: { name: string } }>(rx.cipher);
    const r = await this.prisma.$transaction(async (tx) => {
      const seq = await nextSequence(tx, 'pharmacy_rx');
      const store: RxStore = { doctorName: body.doctor.name, doctorRegNo: body.doctor.registration ?? undefined, patientName: body.patient.name, issuedOn: rx.issuedAt.toISOString(), erx: { code: rx.code, validUntil: rx.validUntil.toISOString(), consultCode: rx.consult.code, items: body.items } };
      const row = await tx.pharmacyRx.create({ data: { code: `HNW-PX-${String(seq).padStart(6, '0')}`, userId: user.id, source: 'HNW_ERX', prescriptionId: rx.id, cipher: encryptJson(store), issuedOn: rx.issuedAt, isDemo: rx.isDemo } });
      await this.audit.log({ actorUserId: user.id, action: 'pharmacy.rx_from_erx', entityType: 'PharmacyRx', entityId: row.id, metadata: { code: row.code, erx: rx.code } }, tx);
      return row;
    });
    return this.presentRx(r);
  }

  /** For each e-prescription line: catalogue medicines that plausibly match, with offers. The pharmacist confirms. */
  async rxMatches(user: AuthUser, id: string, orgId?: string) {
    const r = await this.rxDetail(user, id);
    if (!r.erx) return { rx: r, lines: [] };
    const meds = await this.prisma.medicine.findMany({ where: { active: true }, select: medPublic });
    const lines = [];
    for (const item of r.erx.items) {
      const found = meds.filter((m) => sellableOnline(m.schedule as DrugSchedule) && matchesPrescribed(item, m));
      const offers = (await this.offersFor(found.map((m) => m.id))).filter((o) => o.stock > 0 && (!orgId || o.org.id === orgId));
      lines.push({
        prescribed: item,
        options: found.map((m) => ({ medicine: m, offers: offers.filter((o) => o.medicineId === m.id).map((o) => ({ productId: o.productId, pricePaise: o.pricePaise, mrpPaise: o.mrpPaise, org: { id: o.org.id, displayName: o.org.displayName, city: o.org.city } })).sort((a, b) => a.pricePaise - b.pricePaise) })),
      });
    }
    return { rx: r, lines };
  }

  async deleteRx(user: AuthUser, id: string) {
    const r = await this.prisma.pharmacyRx.findFirst({ where: { id, userId: user.id, deletedAt: null }, include: { orders: { select: { status: true } } } });
    if (!r) throw new NotFoundException('Prescription not found');
    if (r.orders.some((o) => PHARMACY_ACTIVE.includes(o.status))) throw new ConflictException('This prescription is attached to an order in progress');
    await this.prisma.pharmacyRx.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit.log({ actorUserId: user.id, action: 'pharmacy.rx_deleted', entityType: 'PharmacyRx', entityId: id });
    return { ok: true };
  }

  /** The member, or staff of a pharmacy with an order that uses this prescription (logged). */
  async rxFile(user: AuthUser, id: string) {
    const r = await this.prisma.pharmacyRx.findUnique({ where: { id }, include: { orders: { select: { id: true, orgId: true } } } });
    if (!r || !r.fileId) throw new NotFoundException('No file');
    if (r.userId !== user.id) {
      const order = r.orders.find((o) => user.memberships.some((m) => m.orgId === o.orgId));
      if (!order) throw new NotFoundException('No file');
      await this.audit.log({ actorUserId: user.id, action: 'pharmacy.rx_viewed', entityType: 'PharmacyOrder', entityId: order.id, orgId: order.orgId });
    }
    return this.storage.read(r.fileId);
  }

  /* ============================== checkout ============================== */

  private async lockAndAllocate(tx: Tx, productId: string, qty: number, now: Date) {
    await tx.$queryRaw`SELECT "id" FROM "StockBatch" WHERE "productId" = ${productId} FOR UPDATE`;
    const batches = await tx.stockBatch.findMany({ where: { productId } });
    const picks = allocateFefo(batches, qty, now);
    if (!picks) return null;
    for (const p of picks) {
      const n = await tx.stockBatch.updateMany({ where: { id: p.batchId, qtyOnHand: { gte: p.qty } }, data: { qtyOnHand: { decrement: p.qty } } });
      if (n.count !== 1) return null;
    }
    return picks;
  }

  private async releaseStock(tx: Tx, o: { id: string; items: Array<{ batches: Prisma.JsonValue; qty: number; returnedQty: number }> }, actorUserId: string, reason: string) {
    for (const it of o.items) {
      for (const p of (it.batches as unknown as Pick[]) ?? []) {
        await tx.stockBatch.update({ where: { id: p.batchId }, data: { qtyOnHand: { increment: p.qty } } });
        await tx.stockMovement.create({ data: { batchId: p.batchId, kind: 'RELEASE', qty: p.qty, orderId: o.id, actorUserId, reason } });
      }
    }
  }

  async checkout(user: AuthUser, input: PharmacyCheckoutInput) {
    const existing = await this.prisma.pharmacyOrder.findUnique({ where: { userId_idempotencyKey: { userId: user.id, idempotencyKey: input.idempotencyKey } } });
    if (existing) return existing;
    const settings = await this.settings();
    if (!settings.salesEnabled) throw new ForbiddenException('Online medicine orders are paused right now. Please try again later.');
    const now = new Date();
    const rows = await this.cartRows(user.id);
    if (!rows.length) throw new BadRequestException('Your cart is empty');
    const orgId = rows[0].product.orgId;
    if (rows.some((r) => r.product.orgId !== orgId)) throw new BadRequestException('One order comes from one pharmacy');
    const org = await this.prisma.organization.findFirst({ where: { id: orgId, ...liveOrg }, include: { pharmacyProfile: true } });
    if (!org) throw new BadRequestException('This pharmacy is not taking orders right now');
    const ok = await this.compliance.orgCheck(org, now);
    if (!ok.ok) throw new BadRequestException('This pharmacy is not taking orders right now');
    const prof = org.pharmacyProfile;
    if (input.mode === 'HOME_DELIVERY' && !prof?.homeDelivery) throw new BadRequestException('This pharmacy does not deliver. Choose store pickup.');
    if (input.mode === 'STORE_PICKUP' && !prof?.storePickup) throw new BadRequestException('This pharmacy does not offer store pickup');
    for (const r of rows) {
      const m = r.product.medicine;
      if (!r.product.active || !m.active) throw new BadRequestException(`${m.name} is no longer sold by this pharmacy`);
      if (!sellableOnline(m.schedule as DrugSchedule)) throw new BadRequestException('Schedule X medicines are not sold online');
    }

    let delivery: DeliveryInfo = { patientName: input.patientName, phone: input.phone, notes: input.notes || undefined };
    let city: string | null = org.city;
    let pincode: string | null = org.pincode;
    if (input.mode === 'HOME_DELIVERY') {
      const a = await this.prisma.address.findFirst({ where: { id: input.addressId, userId: user.id } });
      if (!a) throw new BadRequestException('Choose one of your saved addresses');
      const pins = prof?.servicePincodes ?? [];
      if (pins.length && !pins.includes(a.pincode)) throw new BadRequestException(`${org.displayName} does not deliver to ${a.pincode}. Choose store pickup or another pharmacy.`);
      const lines = decryptJson<{ line1: string; line2?: string; landmark?: string }>(a.linesCipher);
      delivery = { ...delivery, ...lines, city: a.city, state: a.state, pincode: a.pincode };
      city = a.city;
      pincode = a.pincode;
    }

    // Prescription medicines: a prescription must be attached, and a registered pharmacist checks it before dispatch.
    const rxNeeded = rows.some((r) => medicineNeedsRx(r.product.medicine.schedule as DrugSchedule));
    let rxId: string | null = null;
    if (rxNeeded && !input.rxId) throw new BadRequestException({ message: 'Your cart has prescription medicines. Attach a prescription from an HNW doctor or upload one from your doctor.', code: 'RX_REQUIRED' });
    if (input.rxId) {
      const rx = await this.prisma.pharmacyRx.findFirst({ where: { id: input.rxId, userId: user.id, deletedAt: null } });
      if (!rx) throw new BadRequestException('Choose one of your prescriptions');
      const p = this.presentRx(rx);
      if (p.expired) throw new BadRequestException(p.erx ? 'That e-prescription has expired' : `That prescription is more than ${RX_UPLOAD_MAX_AGE_DAYS} days old. Upload a recent one.`);
      rxId = rx.id;
    }

    const rules = await this.prisma.pharmacyDiscount.findMany({ where: { orgId } });
    const lines = rows.map((r) => ({ productId: r.productId, pricePaise: r.product.pricePaise, qty: r.qty, schedule: r.product.medicine.schedule as DrugSchedule, category: r.product.medicine.category }));
    const priced = priceCart(lines, rules, settings, input.mode, now);
    if (priced.totalPaise <= 0) throw new BadRequestException('Nothing to pay for');

    const charge = await this.gateway.charge({ amountPaise: priced.totalPaise, currency: 'INR', idempotencyKey: `pharmacy_${user.id}_${input.idempotencyKey}`, description: `Medicines from ${org.displayName}`, simulateFailure: input.simulateFailure });
    if (charge.status === 'FAILED') throw new BadRequestException(charge.failureReason ?? 'Payment failed');
    try {
      const order = await this.prisma.$transaction(async (tx) => {
        const items = [];
        for (const [i, r] of rows.entries()) {
          const picks = await this.lockAndAllocate(tx, r.productId, r.qty, now);
          if (!picks) throw new ConflictException(`${r.product.medicine.name} has just gone out of stock. Update your cart.`);
          const l = priced.lines[i];
          const m = r.product.medicine;
          items.push({ productId: r.productId, medicineId: m.id, name: m.name, strength: m.strength, packSize: m.packSize, schedule: m.schedule, qty: r.qty, unitPricePaise: r.product.pricePaise, mrpPaise: r.product.mrpPaise, discountPaise: l.discountPaise, lineTotalPaise: l.lineTotal, batches: picks as unknown as Prisma.InputJsonValue });
        }
        const seq = await nextSequence(tx, 'pharmacy_order');
        const created = await tx.pharmacyOrder.create({
          data: {
            code: `HNW-PO-${String(seq).padStart(6, '0')}`,
            userId: user.id,
            orgId,
            status: 'PLACED',
            rxStatus: rxNeeded ? 'PENDING' : 'NOT_REQUIRED',
            rxId,
            rxConsentAt: rxId ? now : null,
            mode: input.mode,
            deliveryCipher: encryptJson(delivery),
            city,
            pincode,
            grossPaise: priced.grossPaise,
            discountPaise: priced.discountPaise,
            deliveryFeePaise: priced.deliveryFeePaise,
            totalPaise: priced.totalPaise,
            commissionBps: org.platformFeeBps,
            gateway: this.gateway.name,
            gatewayRef: charge.gatewayRef,
            paidAt: now,
            idempotencyKey: input.idempotencyKey,
            isDemo: org.isDemo,
            items: { create: items },
            events: { create: { label: 'Order placed', note: rxNeeded ? 'The pharmacist will check your prescription before packing.' : 'Waiting for the pharmacy to accept.', actorUserId: user.id } },
          },
          include: { items: true },
        });
        for (const it of created.items) for (const p of it.batches as unknown as Pick[]) await tx.stockMovement.create({ data: { batchId: p.batchId, kind: 'SALE', qty: -p.qty, orderId: created.id, actorUserId: user.id } });
        await this.ledger.post(tx, { kind: 'PHARMACY_COLLECTED', memo: `${created.code} medicine order`, entries: [{ account: ACCOUNTS.GATEWAY_CLEARING, debitPaise: priced.totalPaise }, { account: ACCOUNTS.CUSTOMER_FUNDS_HELD, orgId, creditPaise: priced.totalPaise }] });
        await tx.cartItem.deleteMany({ where: { userId: user.id } });
        await this.audit.log({ actorUserId: user.id, action: 'pharmacy.order_placed', entityType: 'PharmacyOrder', entityId: created.id, orgId, metadata: { code: created.code, lines: items.length, totalPaise: priced.totalPaise, rxNeeded, mode: input.mode } }, tx);
        await this.notify.notifyOrg(orgId, rxNeeded ? 'New order — prescription to check' : 'New medicine order', `${created.code} · ${items.length} item${items.length > 1 ? 's' : ''}`, `/partner/${orgId}/pharmacy/orders/${created.id}`, tx);
        return created;
      });
      this.ping(user.id, orgId, order.id);
      return order;
    } catch (e) {
      await this.gateway.refund(charge.gatewayRef, priced.totalPaise, `pharmacy_refund_${input.idempotencyKey}`);
      throw e;
    }
  }

  /* ============================== member orders ============================== */

  private async loadOrder(id: string) {
    const o = await this.prisma.pharmacyOrder.findUnique({ where: { id }, include: orderInclude });
    if (!o) throw new NotFoundException('Order not found');
    return o;
  }

  private presentOrder(o: OrderRow, view: 'member' | 'pharmacy') {
    const d = decryptJson<DeliveryInfo>(o.deliveryCipher);
    const rx = o.rx ? this.presentRx({ ...o.rx, createdAt: o.createdAt, isDemo: o.isDemo }) : null;
    const otp = o.otpCipher && view === 'member' && (o.status === 'OUT_FOR_DELIVERY' || o.status === 'READY_FOR_PICKUP') ? decryptJson<{ otp: string }>(o.otpCipher).otp : null;
    const deliveredDaysAgo = o.deliveredAt ? (Date.now() - o.deliveredAt.getTime()) / DAY : null;
    return {
      id: o.id, code: o.code, status: o.status, rxStatus: o.rxStatus, rxNote: o.rxNote, rxReviewedAt: o.rxReviewedAt, mode: o.mode, org: o.org,
      delivery: d,
      grossPaise: o.grossPaise, discountPaise: o.discountPaise, deliveryFeePaise: o.deliveryFeePaise, totalPaise: o.totalPaise, refundedPaise: o.refundedPaise,
      paidAt: o.paidAt, confirmedAt: o.confirmedAt, packedAt: o.packedAt, dispatchedAt: o.dispatchedAt, deliveredAt: o.deliveredAt, cancelledAt: o.cancelledAt, cancelReason: o.cancelReason, createdAt: o.createdAt,
      rider: o.riderName ? { name: o.riderName, phone: o.riderPhone } : null,
      otp,
      rx: rx ? { id: rx.id, code: rx.code, source: rx.source, hasFile: rx.hasFile, doctorName: rx.doctorName, doctorRegNo: rx.doctorRegNo, patientName: rx.patientName, issuedOn: rx.issuedOn, erx: rx.erx, expired: rx.expired } : null,
      items: o.items.map((i) => ({ id: i.id, medicineId: i.medicineId, name: i.name, strength: i.strength, packSize: i.packSize, schedule: i.schedule, rxRequired: medicineNeedsRx(i.schedule as DrugSchedule), qty: i.qty, unitPricePaise: i.unitPricePaise, mrpPaise: i.mrpPaise, discountPaise: i.discountPaise, lineTotalPaise: i.lineTotalPaise, returnedQty: i.returnedQty, batches: view === 'pharmacy' ? i.batches : (i.batches as unknown as Pick[]).map((b) => ({ batchNo: b.batchNo, expiresOn: b.expiresOn, qty: b.qty })) })),
      events: o.events.map((e) => ({ label: e.label, note: e.note, at: e.at })),
      returns: o.returns.map((r) => ({ id: r.id, code: r.code, status: r.status, reason: r.reason, amountPaise: r.amountPaise, decisionNote: r.decisionNote, createdAt: r.createdAt, items: r.items })),
      canCancel: view === 'member' && canMemberCancelPharmacy(o.status as never),
      canReturn: view === 'member' && o.status === 'DELIVERED' && !!o.deliveredAt && withinReturnWindow(o.deliveredAt),
      returnDaysLeft: deliveredDaysAgo === null ? null : Math.max(0, Math.ceil(7 - deliveredDaysAgo)),
      isDemo: o.isDemo,
    };
  }

  async myOrders(user: AuthUser) {
    const rows = await this.prisma.pharmacyOrder.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 100, include: { items: { select: { name: true, qty: true } }, org: { select: { id: true, displayName: true, city: true } } } });
    return rows.map((o) => ({ id: o.id, code: o.code, status: o.status, rxStatus: o.rxStatus, mode: o.mode, totalPaise: o.totalPaise, refundedPaise: o.refundedPaise, createdAt: o.createdAt, deliveredAt: o.deliveredAt, org: o.org, items: o.items.map((i) => `${i.name} × ${i.qty}`), isDemo: o.isDemo }));
  }

  async myOrder(user: AuthUser, id: string) {
    const o = await this.loadOrder(id);
    if (o.userId !== user.id) throw new NotFoundException('Order not found');
    return this.presentOrder(o, 'member');
  }

  /** Closes an unserved order: puts stock back, refunds in full and reverses the collection. */
  private async closeUnserved(tx: Tx, o: OrderRow, to: 'CANCELLED' | 'REJECTED', reason: string, actorUserId: string) {
    const n = await tx.pharmacyOrder.updateMany({ where: { id: o.id, status: o.status }, data: { status: to, cancelledAt: new Date(), cancelReason: reason, refundedPaise: o.totalPaise } });
    if (n.count !== 1) throw new ConflictException('This order has just changed. Refresh and try again.');
    await this.releaseStock(tx, o, actorUserId, reason);
    await this.ledger.post(tx, { kind: 'PHARMACY_REFUNDED', memo: `${o.code} ${to === 'CANCELLED' ? 'cancelled' : 'not accepted'}`, entries: [{ account: ACCOUNTS.CUSTOMER_FUNDS_HELD, orgId: o.orgId, debitPaise: o.totalPaise }, { account: ACCOUNTS.GATEWAY_CLEARING, creditPaise: o.totalPaise }] });
    await tx.pharmacyOrderEvent.create({ data: { orderId: o.id, label: to === 'CANCELLED' ? 'Cancelled' : 'Not accepted by the pharmacy', note: `${reason} · full refund`, actorUserId } });
  }

  async cancel(user: AuthUser, id: string, reason: string) {
    const o = await this.loadOrder(id);
    if (o.userId !== user.id) throw new NotFoundException('Order not found');
    if (!canMemberCancelPharmacy(o.status as never)) throw new BadRequestException('This order is already packed and can no longer be cancelled');
    await this.prisma.$transaction(async (tx) => {
      await this.closeUnserved(tx, o, 'CANCELLED', reason, user.id);
      await this.audit.log({ actorUserId: user.id, action: 'pharmacy.order_cancelled', entityType: 'PharmacyOrder', entityId: o.id, orgId: o.orgId, metadata: { by: 'member' } }, tx);
      await this.notify.notifyOrg(o.orgId, 'Order cancelled by the member', o.code, `/partner/${o.orgId}/pharmacy/orders/${o.id}`, tx);
    });
    if (o.gatewayRef) await this.gateway.refund(o.gatewayRef, o.totalPaise, `pharmacy_cancel_${o.id}`);
    this.ping(o.userId, o.orgId, o.id);
    return this.myOrder(user, id);
  }

  async reorder(user: AuthUser, id: string) {
    const o = await this.loadOrder(id);
    if (o.userId !== user.id) throw new NotFoundException('Order not found');
    let added = 0;
    const skipped: string[] = [];
    for (const it of o.items) {
      try {
        await this.addToCart(user, { productId: it.productId, qty: it.qty, replaceCart: added === 0 });
        added++;
      } catch {
        skipped.push(it.name);
      }
    }
    return { added, skipped, cart: await this.cart(user) };
  }

  async requestReturn(user: AuthUser, id: string, input: ReturnRequestInput) {
    const o = await this.loadOrder(id);
    if (o.userId !== user.id) throw new NotFoundException('Order not found');
    if (o.status !== 'DELIVERED' || !o.deliveredAt) throw new BadRequestException('Only delivered orders can be returned');
    if (!withinReturnWindow(o.deliveredAt)) throw new BadRequestException('Returns are accepted within 7 days of delivery');
    const pending = o.returns.filter((r) => r.status === 'REQUESTED').flatMap((r) => r.items as unknown as Array<{ itemId: string; qty: number }>);
    let amount = 0;
    for (const req of input.items) {
      const it = o.items.find((i) => i.id === req.itemId);
      if (!it) throw new BadRequestException('That item is not in this order');
      if (!returnAllowed(it.schedule as DrugSchedule, input.reason as ReturnReason)) throw new BadRequestException(`${it.name} is a prescription medicine. It can only be returned if it is damaged, wrong or expired.`);
      const open = pending.filter((p) => p.itemId === it.id).reduce((s, p) => s + p.qty, 0);
      if (req.qty > it.qty - it.returnedQty - open) throw new BadRequestException(`You can return at most ${it.qty - it.returnedQty - open} of ${it.name}`);
      amount += Math.floor((it.lineTotalPaise * req.qty) / it.qty);
    }
    const r = await this.prisma.$transaction(async (tx) => {
      const seq = await nextSequence(tx, 'pharmacy_return');
      const row = await tx.pharmacyReturn.create({ data: { code: `HNW-PR-${String(seq).padStart(6, '0')}`, orderId: o.id, userId: user.id, items: input.items as unknown as Prisma.InputJsonValue, reason: input.reason, note: input.note, amountPaise: amount } });
      await tx.pharmacyOrderEvent.create({ data: { orderId: o.id, label: 'Return requested', note: row.code, actorUserId: user.id } });
      await this.audit.log({ actorUserId: user.id, action: 'pharmacy.return_requested', entityType: 'PharmacyOrder', entityId: o.id, orgId: o.orgId, metadata: { code: row.code, amount } }, tx);
      await this.notify.notifyOrg(o.orgId, 'Return requested', `${row.code} for ${o.code}`, `/partner/${o.orgId}/pharmacy/returns`, tx);
      return row;
    });
    return r;
  }

  async myReturns(user: AuthUser) {
    const rows = await this.prisma.pharmacyReturn.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, include: { order: { select: { id: true, code: true, org: { select: { displayName: true } }, items: { select: { id: true, name: true } } } } } });
    return rows.map((r) => ({ id: r.id, code: r.code, status: r.status, reason: r.reason, note: r.note, amountPaise: r.amountPaise, decisionNote: r.decisionNote, createdAt: r.createdAt, decidedAt: r.decidedAt, order: { id: r.order.id, code: r.order.code, pharmacy: r.order.org.displayName }, items: (r.items as unknown as Array<{ itemId: string; qty: number }>).map((x) => ({ name: r.order.items.find((i) => i.id === x.itemId)?.name ?? 'Item', qty: x.qty })) }));
  }

  /* ============================== questions & refills ============================== */

  async ask(user: AuthUser, input: { orgId: string; medicineId?: string; question: string }) {
    const org = await this.prisma.organization.findFirst({ where: { id: input.orgId, ...liveOrg } });
    if (!org) throw new NotFoundException('Pharmacy not found');
    const open = await this.prisma.pharmacistQuery.count({ where: { userId: user.id, answeredAt: null } });
    if (open >= 5) throw new BadRequestException('You have 5 questions waiting for an answer. Please wait for a reply.');
    const q = await this.prisma.pharmacistQuery.create({ data: { userId: user.id, orgId: org.id, medicineId: input.medicineId, questionCipher: encryptJson({ text: input.question }) } });
    await this.notify.notifyOrg(org.id, 'Question for the pharmacist', 'A member asked a medicine question', `/partner/${org.id}/pharmacy/questions`);
    return { id: q.id };
  }

  async myQuestions(user: AuthUser) {
    const rows = await this.prisma.pharmacistQuery.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, include: { org: { select: { id: true, displayName: true } } } });
    const meds = await this.prisma.medicine.findMany({ where: { id: { in: rows.map((r) => r.medicineId).filter((x): x is string => !!x) } }, select: { id: true, name: true, strength: true } });
    return rows.map((r) => ({ id: r.id, org: r.org, medicine: meds.find((m) => m.id === r.medicineId) ?? null, question: decryptJson<{ text: string }>(r.questionCipher).text, answer: r.answerCipher ? decryptJson<{ text: string; by: string }>(r.answerCipher) : null, createdAt: r.createdAt, answeredAt: r.answeredAt }));
  }

  async refills(user: AuthUser) {
    const rows = await this.prisma.refillReminder.findMany({ where: { userId: user.id }, orderBy: { nextDueAt: 'asc' }, include: { medicine: { select: medPublic } } });
    const now = new Date();
    const due = rows.filter((r) => r.active && r.nextDueAt <= now && (!r.notifiedAt || r.notifiedAt < r.nextDueAt));
    for (const r of due) {
      await this.notify.notifyUsers([user.id], 'Time to refill', `${r.medicine.name} ${r.medicine.strength}`, '/pharmacy/refill-reminder', undefined, 'HEALTH_REMINDERS').catch(() => undefined);
      await this.prisma.refillReminder.update({ where: { id: r.id }, data: { notifiedAt: now } });
    }
    return rows.map((r) => ({ id: r.id, medicine: r.medicine, orgId: r.orgId, everyDays: r.everyDays, nextDueAt: r.nextDueAt, active: r.active, due: r.active && r.nextDueAt <= now }));
  }

  async addRefill(user: AuthUser, input: { medicineId: string; orgId?: string; everyDays: number; startOn?: Date }) {
    const m = await this.prisma.medicine.findFirst({ where: { id: input.medicineId, active: true } });
    if (!m) throw new NotFoundException('Medicine not found');
    const count = await this.prisma.refillReminder.count({ where: { userId: user.id, active: true } });
    if (count >= 20) throw new BadRequestException('You can keep up to 20 reminders');
    const next = input.startOn ?? new Date(Date.now() + input.everyDays * DAY);
    const r = await this.prisma.refillReminder.create({ data: { userId: user.id, medicineId: m.id, orgId: input.orgId, everyDays: input.everyDays, nextDueAt: next } });
    return { id: r.id };
  }

  async updateRefill(user: AuthUser, id: string, action: 'refilled' | 'pause' | 'resume') {
    const r = await this.prisma.refillReminder.findFirst({ where: { id, userId: user.id } });
    if (!r) throw new NotFoundException('Reminder not found');
    const now = new Date();
    const data = action === 'refilled' ? { nextDueAt: new Date(now.getTime() + r.everyDays * DAY), notifiedAt: null } : action === 'pause' ? { active: false } : { active: true, nextDueAt: r.nextDueAt < now ? new Date(now.getTime() + r.everyDays * DAY) : r.nextDueAt };
    await this.prisma.refillReminder.update({ where: { id }, data });
    return { ok: true };
  }

  async deleteRefill(user: AuthUser, id: string) {
    const n = await this.prisma.refillReminder.deleteMany({ where: { id, userId: user.id } });
    if (!n.count) throw new NotFoundException('Reminder not found');
    return { ok: true };
  }

  /* ============================== pharmacy workspace ============================== */

  private async pharmacyOrg(user: AuthUser, orgId: string, min: 'VIEWER' | 'STAFF' | 'ADMIN', adminRead = false) {
    requireOrgRole(user, orgId, min, { adminRead });
    const org = await this.prisma.organization.findFirst({ where: { id: orgId, type: 'PHARMACY' }, include: { pharmacyProfile: true } });
    if (!org) throw new NotFoundException('Pharmacy not found');
    return org;
  }

  /** Only the pharmacy's own registered pharmacist, with valid registration, may check prescriptions or advise members. */
  private async requirePharmacist(user: AuthUser, orgId: string) {
    const p = await this.prisma.professional.findFirst({ where: { orgId, userId: user.id, role: 'PHARMACIST' } });
    if (!p) throw new ForbiddenException('Only the pharmacy’s registered pharmacist can do this');
    const c = await this.compliance.professionalCheck(p);
    if (!c.ok) throw new ForbiddenException({ message: 'Your pharmacist registration needs attention before you can do this', problems: c.problems });
    return p;
  }

  async overview(user: AuthUser, orgId: string) {
    const org = await this.pharmacyOrg(user, orgId, 'VIEWER', true);
    const now = new Date();
    const since30 = new Date(now.getTime() - 30 * DAY);
    const count = (where: Prisma.PharmacyOrderWhereInput) => this.prisma.pharmacyOrder.count({ where: { orgId, ...where } });
    const [rxPending, toAccept, toPack, toDispatch, onTheWay, returnsOpen, questionsOpen, sales, products] = await Promise.all([
      count({ status: 'PLACED', rxStatus: 'PENDING' }),
      count({ status: 'PLACED', rxStatus: { in: ['NOT_REQUIRED', 'APPROVED'] } }),
      count({ status: 'CONFIRMED' }),
      count({ status: 'PACKED' }),
      count({ status: { in: ['OUT_FOR_DELIVERY', 'READY_FOR_PICKUP'] } }),
      this.prisma.pharmacyReturn.count({ where: { order: { orgId }, status: 'REQUESTED' } }),
      this.prisma.pharmacistQuery.count({ where: { orgId, answeredAt: null } }),
      this.prisma.pharmacyOrder.aggregate({ where: { orgId, status: 'DELIVERED', deliveredAt: { gte: since30 } }, _sum: { totalPaise: true }, _count: true }),
      this.prisma.pharmacyProduct.findMany({ where: { orgId, active: true }, include: { batches: true, medicine: { select: { name: true, strength: true } } } }),
    ]);
    const low = products.filter((p) => sellableStock(p.batches, now) < 10).map((p) => ({ productId: p.id, name: `${p.medicine.name} ${p.medicine.strength}`, stock: sellableStock(p.batches, now) }));
    const warn = now.getTime() + PHARMACY_EXPIRY_WARN_DAYS * DAY;
    const expiring = products.flatMap((p) => p.batches.filter((b) => b.qtyOnHand > 0 && !b.recalledAt && b.expiresOn.getTime() <= warn).map((b) => ({ batchId: b.id, batchNo: b.batchNo, name: `${p.medicine.name} ${p.medicine.strength}`, expiresOn: b.expiresOn, qty: b.qtyOnHand, unsellable: b.expiresOn.getTime() < now.getTime() + PHARMACY_MIN_SHELF_DAYS * DAY })));
    const pharmacist = await this.prisma.professional.findFirst({ where: { orgId, role: 'PHARMACIST', userId: user.id } });
    return {
      org: { id: org.id, displayName: org.displayName, city: org.city, verificationStatus: org.verificationStatus, commissionBps: org.platformFeeBps, isDemo: org.isDemo },
      profile: org.pharmacyProfile,
      queue: { rxPending, toAccept, toPack, toDispatch, onTheWay, returnsOpen, questionsOpen },
      sales30: { totalPaise: sales._sum.totalPaise ?? 0, orders: sales._count },
      products: products.length,
      lowStock: low.sort((a, b) => a.stock - b.stock).slice(0, 10),
      expiring: expiring.sort((a, b) => a.expiresOn.getTime() - b.expiresOn.getTime()).slice(0, 10),
      iAmPharmacist: !!pharmacist,
      salesEnabled: (await this.settings()).salesEnabled,
    };
  }

  async saveProfile(user: AuthUser, orgId: string, input: PharmacyProfileInput) {
    await this.pharmacyOrg(user, orgId, 'ADMIN');
    const data = { homeDelivery: input.homeDelivery, storePickup: input.storePickup, servicePincodes: Array.from(new Set(input.servicePincodes)), openingHours: input.openingHours, deliveryEstimate: input.deliveryEstimate || null };
    await this.prisma.pharmacyProfile.upsert({ where: { orgId }, create: { orgId, ...data }, update: data });
    await this.audit.log({ actorUserId: user.id, action: 'pharmacy.profile_updated', entityType: 'Organization', entityId: orgId, orgId });
    return data;
  }

  async masterSearch(user: AuthUser, orgId: string, q: string) {
    await this.pharmacyOrg(user, orgId, 'STAFF');
    const term = q.trim();
    const rows = await this.prisma.medicine.findMany({ where: { active: true, ...(term ? { OR: [{ name: { contains: term, mode: 'insensitive' } }, { genericName: { contains: term, mode: 'insensitive' } }] } : {}) }, select: medPublic, take: 30, orderBy: { name: 'asc' } });
    const mine = await this.prisma.pharmacyProduct.findMany({ where: { orgId, medicineId: { in: rows.map((r) => r.id) } }, select: { medicineId: true } });
    return rows.map((m) => ({ ...m, listed: mine.some((x) => x.medicineId === m.id), onlineSale: sellableOnline(m.schedule as DrugSchedule) }));
  }

  async products(user: AuthUser, orgId: string) {
    await this.pharmacyOrg(user, orgId, 'VIEWER', true);
    const now = new Date();
    const rows = await this.prisma.pharmacyProduct.findMany({ where: { orgId }, include: { medicine: { select: medPublic }, batches: { orderBy: { expiresOn: 'asc' } } }, orderBy: { medicine: { name: 'asc' } } });
    return rows.map((p) => ({
      id: p.id, pricePaise: p.pricePaise, mrpPaise: p.mrpPaise, active: p.active, medicine: p.medicine,
      stock: sellableStock(p.batches, now),
      onHand: p.batches.reduce((s, b) => s + b.qtyOnHand, 0),
      batches: p.batches.map((b) => ({ id: b.id, batchNo: b.batchNo, expiresOn: b.expiresOn, qtyOnHand: b.qtyOnHand, purchasePricePaise: b.purchasePricePaise, recalledAt: b.recalledAt, recallReason: b.recallReason, expired: b.expiresOn < now, shortDated: b.expiresOn.getTime() < now.getTime() + PHARMACY_MIN_SHELF_DAYS * DAY, expiringSoon: b.expiresOn.getTime() < now.getTime() + PHARMACY_EXPIRY_WARN_DAYS * DAY })),
    }));
  }

  async saveProduct(user: AuthUser, orgId: string, input: PharmacyProductInput, id?: string) {
    await this.pharmacyOrg(user, orgId, 'ADMIN');
    const m = await this.prisma.medicine.findFirst({ where: { id: input.medicineId, active: true } });
    if (!m) throw new NotFoundException('Medicine not found in the HNW catalogue');
    if (!sellableOnline(m.schedule as DrugSchedule)) throw new BadRequestException('Schedule X medicines can’t be sold online on HNW');
    if (input.mrpPaise > m.mrpPaise * 1.0) {
      // MRP is printed on the pack. A higher MRP than the catalogue usually means a typo.
      if (input.mrpPaise > Math.round(m.mrpPaise * 1.25)) throw new BadRequestException('That MRP is much higher than the catalogue MRP. Check the pack.');
    }
    const data = { pricePaise: input.pricePaise, mrpPaise: input.mrpPaise, active: input.active };
    let row;
    if (id) {
      const n = await this.prisma.pharmacyProduct.updateMany({ where: { id, orgId }, data });
      if (!n.count) throw new NotFoundException('Product not found');
      row = await this.prisma.pharmacyProduct.findUniqueOrThrow({ where: { id } });
    } else {
      const exists = await this.prisma.pharmacyProduct.findUnique({ where: { orgId_medicineId: { orgId, medicineId: m.id } } });
      if (exists) throw new ConflictException('This medicine is already in your catalogue');
      row = await this.prisma.pharmacyProduct.create({ data: { orgId, medicineId: m.id, ...data } });
    }
    await this.audit.log({ actorUserId: user.id, action: id ? 'pharmacy.product_updated' : 'pharmacy.product_added', entityType: 'PharmacyProduct', entityId: row.id, orgId, metadata: { medicine: m.name, pricePaise: input.pricePaise } });
    return row;
  }

  private async batchFor(user: AuthUser, batchId: string) {
    const b = await this.prisma.stockBatch.findUnique({ where: { id: batchId }, include: { product: { select: { orgId: true } } } });
    if (!b) throw new NotFoundException('Batch not found');
    await this.pharmacyOrg(user, b.product.orgId, 'STAFF');
    return b;
  }

  async receiveStock(user: AuthUser, orgId: string, input: StockReceiveInput) {
    await this.pharmacyOrg(user, orgId, 'STAFF');
    const p = await this.prisma.pharmacyProduct.findFirst({ where: { id: input.productId, orgId } });
    if (!p) throw new NotFoundException('Product not found');
    const batchNo = input.batchNo.toUpperCase();
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.stockBatch.findUnique({ where: { productId_batchNo: { productId: p.id, batchNo } } });
      if (existing && existing.expiresOn.toISOString().slice(0, 10) !== input.expiresOn.toISOString().slice(0, 10)) throw new BadRequestException('This batch number is already recorded with a different expiry date');
      if (existing?.recalledAt) throw new BadRequestException('This batch has been recalled');
      const b = existing
        ? await tx.stockBatch.update({ where: { id: existing.id }, data: { qtyOnHand: { increment: input.qty } } })
        : await tx.stockBatch.create({ data: { productId: p.id, batchNo, expiresOn: input.expiresOn, qtyOnHand: input.qty, purchasePricePaise: input.purchasePricePaise } });
      await tx.stockMovement.create({ data: { batchId: b.id, kind: 'RECEIPT', qty: input.qty, actorUserId: user.id } });
      await this.audit.log({ actorUserId: user.id, action: 'pharmacy.stock_received', entityType: 'StockBatch', entityId: b.id, orgId, metadata: { batchNo, qty: input.qty } }, tx);
      return b;
    });
  }

  async adjustStock(user: AuthUser, batchId: string, delta: number, reason: string) {
    const b = await this.batchFor(user, batchId);
    return this.prisma.$transaction(async (tx) => {
      const n = await tx.stockBatch.updateMany({ where: { id: b.id, qtyOnHand: { gte: delta < 0 ? -delta : 0 } }, data: { qtyOnHand: { increment: delta } } });
      if (n.count !== 1) throw new BadRequestException('There isn’t that much stock in this batch');
      await tx.stockMovement.create({ data: { batchId: b.id, kind: 'ADJUSTMENT', qty: delta, actorUserId: user.id, reason } });
      await this.audit.log({ actorUserId: user.id, action: 'pharmacy.stock_adjusted', entityType: 'StockBatch', entityId: b.id, orgId: b.product.orgId, metadata: { delta, reason } }, tx);
      return { ok: true };
    });
  }

  /** A recalled batch is never sold again. Orders already holding it are flagged to the pharmacy. */
  async recallBatch(user: AuthUser, batchId: string, reason: string) {
    const b = await this.batchFor(user, batchId);
    if (b.recalledAt) throw new BadRequestException('This batch is already recalled');
    await this.prisma.$transaction(async (tx) => {
      await tx.stockBatch.update({ where: { id: b.id }, data: { recalledAt: new Date(), recallReason: reason } });
      await tx.stockMovement.create({ data: { batchId: b.id, kind: 'RECALL', qty: 0, actorUserId: user.id, reason } });
      await this.audit.log({ actorUserId: user.id, action: 'pharmacy.batch_recalled', entityType: 'StockBatch', entityId: b.id, orgId: b.product.orgId, metadata: { batchNo: b.batchNo, reason } }, tx);
    });
    const open = await this.prisma.pharmacyOrder.findMany({ where: { orgId: b.product.orgId, status: { in: ['PLACED', 'CONFIRMED', 'PACKED'] } }, include: { items: true } });
    const hit = open.filter((o) => o.items.some((i) => (i.batches as unknown as Pick[]).some((p) => p.batchId === b.id)));
    return { ok: true, openOrdersWithBatch: hit.map((o) => o.code) };
  }

  async movements(user: AuthUser, batchId: string) {
    const b = await this.batchFor(user, batchId);
    return this.prisma.stockMovement.findMany({ where: { batchId: b.id }, orderBy: { at: 'desc' }, take: 100 });
  }

  async discounts(user: AuthUser, orgId: string) {
    await this.pharmacyOrg(user, orgId, 'VIEWER', true);
    return this.prisma.pharmacyDiscount.findMany({ where: { orgId }, orderBy: { createdAt: 'desc' } });
  }

  async saveDiscount(user: AuthUser, orgId: string, input: DiscountRuleInput, id?: string) {
    await this.pharmacyOrg(user, orgId, 'ADMIN');
    const data = { name: input.name, percentBps: input.percentBps, appliesTo: input.appliesTo, category: input.appliesTo === 'CATEGORY' ? input.category : null, minOrderPaise: input.minOrderPaise, startsAt: input.startsAt ?? null, endsAt: input.endsAt ?? null, active: input.active };
    let row;
    if (id) {
      const n = await this.prisma.pharmacyDiscount.updateMany({ where: { id, orgId }, data });
      if (!n.count) throw new NotFoundException('Offer not found');
      row = await this.prisma.pharmacyDiscount.findUniqueOrThrow({ where: { id } });
    } else row = await this.prisma.pharmacyDiscount.create({ data: { orgId, ...data } });
    await this.audit.log({ actorUserId: user.id, action: 'pharmacy.discount_saved', entityType: 'PharmacyDiscount', entityId: row.id, orgId, metadata: { percentBps: input.percentBps, appliesTo: input.appliesTo, active: input.active } });
    return row;
  }

  async orders(user: AuthUser, orgId: string, q: { status?: string; queue?: string }) {
    await this.pharmacyOrg(user, orgId, 'VIEWER', true);
    const where: Prisma.PharmacyOrderWhereInput = { orgId };
    if (q.queue === 'rx') Object.assign(where, { status: 'PLACED', rxStatus: 'PENDING' });
    else if (q.queue === 'accept') Object.assign(where, { status: 'PLACED', rxStatus: { in: ['NOT_REQUIRED', 'APPROVED'] } });
    else if (q.queue === 'pack') Object.assign(where, { status: 'CONFIRMED' });
    else if (q.queue === 'dispatch') Object.assign(where, { status: 'PACKED' });
    else if (q.queue === 'out') Object.assign(where, { status: { in: ['OUT_FOR_DELIVERY', 'READY_FOR_PICKUP'] } });
    else if (q.status) where.status = q.status as PharmacyOrderStatus;
    const rows = await this.prisma.pharmacyOrder.findMany({ where, orderBy: { createdAt: q.queue ? 'asc' : 'desc' }, take: 200, include: { items: { select: { name: true, qty: true, schedule: true } } } });
    return rows.map((o) => {
      const d = decryptJson<DeliveryInfo>(o.deliveryCipher);
      return { id: o.id, code: o.code, status: o.status, rxStatus: o.rxStatus, mode: o.mode, totalPaise: o.totalPaise, createdAt: o.createdAt, pincode: o.pincode, maskedName: maskName(d.patientName), items: o.items.map((i) => `${i.name} × ${i.qty}`), rxItems: o.items.filter((i) => medicineNeedsRx(i.schedule as DrugSchedule)).length, riderName: o.riderName, isDemo: o.isDemo };
    });
  }

  private async staffOrder(user: AuthUser, id: string, min: 'VIEWER' | 'STAFF' = 'STAFF') {
    const o = await this.loadOrder(id);
    requireOrgRole(user, o.orgId, min, { adminRead: min === 'VIEWER' });
    return o;
  }

  async staffOrderDetail(user: AuthUser, id: string) {
    const o = await this.staffOrder(user, id, 'VIEWER');
    if (!isSupport(user) || user.memberships.some((m) => m.orgId === o.orgId)) {
      await this.audit.log({ actorUserId: user.id, action: 'pharmacy.order_viewed', entityType: 'PharmacyOrder', entityId: o.id, orgId: o.orgId });
    }
    const supportOnly = isSupport(user) && !user.memberships.some((m) => m.orgId === o.orgId);
    const view = this.presentOrder(o, 'pharmacy');
    // HNW support staff see the order's progress, never the patient or the prescription.
    if (supportOnly) return { ...view, delivery: null, rx: view.rx ? { ...view.rx, patientName: 'Restricted', doctorName: 'Restricted', erx: null } : null };
    const me = await this.prisma.professional.findFirst({ where: { orgId: o.orgId, userId: user.id, role: 'PHARMACIST' } });
    return { ...view, iAmPharmacist: !!me };
  }

  async rxReview(user: AuthUser, id: string, decision: 'APPROVED' | 'REJECTED', note?: string) {
    const o = await this.staffOrder(user, id);
    const ph = await this.requirePharmacist(user, o.orgId);
    if (o.status !== 'PLACED' || o.rxStatus !== 'PENDING') throw new BadRequestException('This prescription has already been checked');
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      if (decision === 'APPROVED') {
        const n = await tx.pharmacyOrder.updateMany({ where: { id: o.id, status: 'PLACED', rxStatus: 'PENDING' }, data: { rxStatus: 'APPROVED', rxReviewedById: ph.id, rxReviewedAt: now, rxNote: note || null, status: 'CONFIRMED', confirmedAt: now } });
        if (n.count !== 1) throw new ConflictException('This order has just changed. Refresh and try again.');
        await tx.pharmacyOrderEvent.create({ data: { orderId: o.id, label: 'Prescription approved', note: `Checked by ${ph.fullName}, registered pharmacist. Order accepted.`, actorUserId: user.id } });
      } else {
        await tx.pharmacyOrder.update({ where: { id: o.id }, data: { rxStatus: 'REJECTED', rxReviewedById: ph.id, rxReviewedAt: now, rxNote: note } });
        await this.closeUnserved(tx, { ...o, rxStatus: 'REJECTED' }, 'REJECTED', `Prescription not accepted: ${note}`, user.id);
      }
      await this.audit.log({ actorUserId: user.id, action: 'pharmacy.rx_reviewed', entityType: 'PharmacyOrder', entityId: o.id, orgId: o.orgId, metadata: { decision, pharmacist: ph.id } }, tx);
      await this.notify.notifyUsers([o.userId], decision === 'APPROVED' ? 'Prescription approved' : 'Prescription not accepted', decision === 'APPROVED' ? `${o.code} is being prepared.` : `${o.code}: ${note}. You have been refunded in full.`, `/pharmacy/delivery-tracking?order=${o.id}`, tx);
    });
    if (decision === 'REJECTED' && o.gatewayRef) await this.gateway.refund(o.gatewayRef, o.totalPaise, `pharmacy_reject_${o.id}`);
    this.ping(o.userId, o.orgId, o.id);
    return { ok: true };
  }

  private async move(user: AuthUser, id: string, to: PharmacyOrderStatus, extra: Prisma.PharmacyOrderUpdateManyMutationInput, label: string, note?: string) {
    const o = await this.staffOrder(user, id);
    if (!canPharmacyTransition(o.status as never, to as never)) throw new BadRequestException(`This order is ${o.status.toLowerCase().replace(/_/g, ' ')}`);
    await this.prisma.$transaction(async (tx) => {
      const n = await tx.pharmacyOrder.updateMany({ where: { id: o.id, status: o.status }, data: { status: to, ...extra } });
      if (n.count !== 1) throw new ConflictException('This order has just changed. Refresh and try again.');
      await tx.pharmacyOrderEvent.create({ data: { orderId: o.id, label, note, actorUserId: user.id } });
      await this.audit.log({ actorUserId: user.id, action: `pharmacy.order_${to.toLowerCase()}`, entityType: 'PharmacyOrder', entityId: o.id, orgId: o.orgId }, tx);
      await this.notify.notifyUsers([o.userId], `Order ${label.toLowerCase()}`, o.code, `/pharmacy/delivery-tracking?order=${o.id}`, tx);
    });
    this.ping(o.userId, o.orgId, o.id);
    return o;
  }

  async accept(user: AuthUser, id: string) {
    const o = await this.staffOrder(user, id);
    if (o.rxStatus === 'PENDING') throw new BadRequestException('The pharmacist must check the prescription first');
    await this.move(user, id, 'CONFIRMED', { confirmedAt: new Date() }, 'Accepted', 'The pharmacy is preparing your order.');
    return { ok: true };
  }

  async pack(user: AuthUser, id: string) {
    const o = await this.staffOrder(user, id);
    const recalled = await this.prisma.stockBatch.findMany({ where: { id: { in: o.items.flatMap((i) => (i.batches as unknown as Pick[]).map((p) => p.batchId)) }, recalledAt: { not: null } }, select: { batchNo: true } });
    if (recalled.length) throw new BadRequestException(`Batch ${recalled.map((r) => r.batchNo).join(', ')} has been recalled. Reject this order or contact HNW support to swap the batch.`);
    await this.move(user, id, 'PACKED', { packedAt: new Date() }, 'Packed');
    return { ok: true };
  }

  async dispatch(user: AuthUser, id: string, rider?: { riderName: string; riderPhone: string }) {
    const o = await this.staffOrder(user, id);
    const otp = deliveryOtp();
    if (o.mode === 'HOME_DELIVERY') {
      if (!rider) throw new BadRequestException('Enter the delivery person’s name and phone');
      await this.move(user, id, 'OUT_FOR_DELIVERY', { dispatchedAt: new Date(), riderName: rider.riderName, riderPhone: rider.riderPhone, otpCipher: encryptJson({ otp }) }, 'Out for delivery', `With ${rider.riderName}. Share your 4-digit code only when you receive the medicines.`);
    } else {
      await this.move(user, id, 'READY_FOR_PICKUP', { dispatchedAt: new Date(), otpCipher: encryptJson({ otp }) }, 'Ready for pickup', 'Show your 4-digit code at the counter.');
    }
    return { ok: true };
  }

  /** The member's code proves the hand-over. Only then is the pharmacy paid. */
  async handover(user: AuthUser, id: string, otp: string) {
    const o = await this.staffOrder(user, id);
    if (o.status !== 'OUT_FOR_DELIVERY' && o.status !== 'READY_FOR_PICKUP') throw new BadRequestException('This order is not out for delivery or ready for pickup');
    const real = o.otpCipher ? decryptJson<{ otp: string }>(o.otpCipher).otp : null;
    if (!real || real !== otp) {
      await this.audit.log({ actorUserId: user.id, action: 'pharmacy.handover_code_wrong', entityType: 'PharmacyOrder', entityId: o.id, orgId: o.orgId });
      throw new BadRequestException('That code is not right. Ask the member for the code shown in their HNW app.');
    }
    const now = new Date();
    const s = pharmacySplit(o.totalPaise - o.deliveryFeePaise, o.deliveryFeePaise, o.commissionBps);
    await this.prisma.$transaction(async (tx) => {
      const n = await tx.pharmacyOrder.updateMany({ where: { id: o.id, status: o.status }, data: { status: 'DELIVERED', deliveredAt: now, settledAt: now, otpCipher: null } });
      if (n.count !== 1) throw new ConflictException('This order has just changed. Refresh and try again.');
      await this.ledger.post(tx, { kind: 'PHARMACY_SETTLED', memo: `${o.code} delivered`, entries: [{ account: ACCOUNTS.CUSTOMER_FUNDS_HELD, orgId: o.orgId, debitPaise: o.totalPaise }, { account: ACCOUNTS.PROVIDER_PAYABLE, orgId: o.orgId, creditPaise: s.providerNet }, { account: ACCOUNTS.COMMISSION_REVENUE, creditPaise: s.platformFee }, { account: ACCOUNTS.GST_OUTPUT, creditPaise: s.gst }] });
      await tx.pharmacyOrderEvent.create({ data: { orderId: o.id, label: o.mode === 'HOME_DELIVERY' ? 'Delivered' : 'Collected', note: 'Confirmed with your code.', actorUserId: user.id } });
      await this.audit.log({ actorUserId: user.id, action: 'pharmacy.order_delivered', entityType: 'PharmacyOrder', entityId: o.id, orgId: o.orgId, metadata: { net: s.providerNet, fee: s.platformFee } }, tx);
      await this.notify.notifyUsers([o.userId], 'Medicines delivered', `${o.code}. Set a refill reminder if you take these regularly.`, `/pharmacy/order-history`, tx);
    });
    this.ping(o.userId, o.orgId, o.id);
    return { ok: true };
  }

  async reject(user: AuthUser, id: string, reason: string) {
    const o = await this.staffOrder(user, id);
    if (!canPharmacyTransition(o.status as never, 'REJECTED')) throw new BadRequestException('This order can no longer be rejected');
    await this.prisma.$transaction(async (tx) => {
      await this.closeUnserved(tx, o, 'REJECTED', reason, user.id);
      await this.audit.log({ actorUserId: user.id, action: 'pharmacy.order_rejected', entityType: 'PharmacyOrder', entityId: o.id, orgId: o.orgId, metadata: { reason } }, tx);
      await this.notify.notifyUsers([o.userId], 'Order not accepted', `${o.code}: ${reason}. You have been refunded in full.`, `/pharmacy/delivery-tracking?order=${o.id}`, tx);
    });
    if (o.gatewayRef) await this.gateway.refund(o.gatewayRef, o.totalPaise, `pharmacy_reject_${o.id}`);
    this.ping(o.userId, o.orgId, o.id);
    return { ok: true };
  }

  async returns(user: AuthUser, orgId: string) {
    await this.pharmacyOrg(user, orgId, 'VIEWER', true);
    const rows = await this.prisma.pharmacyReturn.findMany({ where: { order: { orgId } }, orderBy: { createdAt: 'desc' }, include: { order: { select: { id: true, code: true, deliveredAt: true, items: { select: { id: true, name: true, strength: true, schedule: true, batches: true } } } } } });
    return rows.map((r) => ({ id: r.id, code: r.code, status: r.status, reason: r.reason, note: r.note, amountPaise: r.amountPaise, restocked: r.restocked, decisionNote: r.decisionNote, createdAt: r.createdAt, decidedAt: r.decidedAt, order: { id: r.order.id, code: r.order.code, deliveredAt: r.order.deliveredAt }, items: (r.items as unknown as Array<{ itemId: string; qty: number }>).map((x) => { const i = r.order.items.find((y) => y.id === x.itemId); return { name: i ? `${i.name} ${i.strength}` : 'Item', qty: x.qty, schedule: i?.schedule ?? null }; }) }));
  }

  /** Approving refunds the member and takes the amount back from the pharmacy's earnings, commission included. */
  async decideReturn(user: AuthUser, id: string, input: { decision: 'APPROVED' | 'REJECTED'; restock: boolean; note?: string }) {
    const r = await this.prisma.pharmacyReturn.findUnique({ where: { id }, include: { order: { include: { items: true } } } });
    if (!r) throw new NotFoundException('Return not found');
    requireOrgRole(user, r.order.orgId, 'STAFF');
    if (r.status !== 'REQUESTED') throw new BadRequestException('This return has already been decided');
    // Damaged, wrong or expired medicine never goes back on the shelf.
    const restock = input.decision === 'APPROVED' && input.restock && r.reason === 'NOT_NEEDED';
    const now = new Date();
    let refundRef: string | undefined;
    if (input.decision === 'APPROVED' && r.order.gatewayRef) refundRef = (await this.gateway.refund(r.order.gatewayRef, r.amountPaise, `pharmacy_return_${r.id}`)).gatewayRef;
    await this.prisma.$transaction(async (tx) => {
      const n = await tx.pharmacyReturn.updateMany({ where: { id: r.id, status: 'REQUESTED' }, data: { status: input.decision, decidedById: user.id, decidedAt: now, decisionNote: input.note, restocked: restock, refundRef } });
      if (n.count !== 1) throw new ConflictException('This return has just been decided');
      if (input.decision === 'APPROVED') {
        for (const x of r.items as unknown as Array<{ itemId: string; qty: number }>) {
          const it = r.order.items.find((i) => i.id === x.itemId);
          if (!it) continue;
          await tx.pharmacyOrderItem.update({ where: { id: it.id }, data: { returnedQty: { increment: x.qty } } });
          if (restock) {
            let left = x.qty;
            for (const p of (it.batches as unknown as Pick[]).slice().reverse()) {
              if (left <= 0) break;
              const back = Math.min(left, p.qty);
              await tx.stockBatch.update({ where: { id: p.batchId }, data: { qtyOnHand: { increment: back } } });
              await tx.stockMovement.create({ data: { batchId: p.batchId, kind: 'RETURN', qty: back, orderId: r.orderId, actorUserId: user.id, reason: r.code } });
              left -= back;
            }
          }
        }
        const s = pharmacySplit(r.amountPaise, 0, r.order.commissionBps);
        await this.ledger.post(tx, { kind: 'PHARMACY_RETURN_REFUNDED', memo: `${r.code} return for ${r.order.code}`, entries: [{ account: ACCOUNTS.PROVIDER_PAYABLE, orgId: r.order.orgId, debitPaise: s.providerNet }, { account: ACCOUNTS.COMMISSION_REVENUE, debitPaise: s.platformFee }, { account: ACCOUNTS.GST_OUTPUT, debitPaise: s.gst }, { account: ACCOUNTS.GATEWAY_CLEARING, creditPaise: r.amountPaise }] });
        await tx.pharmacyOrder.update({ where: { id: r.orderId }, data: { refundedPaise: { increment: r.amountPaise } } });
      }
      await tx.pharmacyOrderEvent.create({ data: { orderId: r.orderId, label: input.decision === 'APPROVED' ? 'Return approved' : 'Return declined', note: input.decision === 'APPROVED' ? `${r.code} · refund on its way` : input.note, actorUserId: user.id } });
      await this.audit.log({ actorUserId: user.id, action: 'pharmacy.return_decided', entityType: 'PharmacyOrder', entityId: r.orderId, orgId: r.order.orgId, metadata: { code: r.code, decision: input.decision, restock } }, tx);
      await this.notify.notifyUsers([r.userId], input.decision === 'APPROVED' ? 'Return approved' : 'Return declined', input.decision === 'APPROVED' ? `${r.code}: refund on its way.` : `${r.code}: ${input.note}`, '/pharmacy/returns', tx);
    });
    return { ok: true };
  }

  async questions(user: AuthUser, orgId: string) {
    await this.pharmacyOrg(user, orgId, 'STAFF');
    const rows = await this.prisma.pharmacistQuery.findMany({ where: { orgId }, orderBy: [{ answeredAt: { sort: 'asc', nulls: 'first' } }, { createdAt: 'desc' }], take: 100, include: { user: { select: { name: true } } } });
    const meds = await this.prisma.medicine.findMany({ where: { id: { in: rows.map((r) => r.medicineId).filter((x): x is string => !!x) } }, select: { id: true, name: true, strength: true } });
    return rows.map((r) => ({ id: r.id, member: maskName(r.user.name), medicine: meds.find((m) => m.id === r.medicineId) ?? null, question: decryptJson<{ text: string }>(r.questionCipher).text, answer: r.answerCipher ? decryptJson<{ text: string; by: string }>(r.answerCipher) : null, createdAt: r.createdAt, answeredAt: r.answeredAt }));
  }

  async answer(user: AuthUser, id: string, text: string) {
    const q = await this.prisma.pharmacistQuery.findUnique({ where: { id } });
    if (!q) throw new NotFoundException('Question not found');
    requireOrgRole(user, q.orgId, 'STAFF');
    const ph = await this.requirePharmacist(user, q.orgId);
    if (q.answeredAt) throw new BadRequestException('This question has already been answered');
    await this.prisma.pharmacistQuery.update({ where: { id }, data: { answerCipher: encryptJson({ text, by: ph.fullName }), answeredById: ph.id, answeredAt: new Date() } });
    await this.notify.notifyUsers([q.userId], 'The pharmacist replied', 'Your medicine question has an answer', '/pharmacy/pharmacist-request');
    return { ok: true };
  }

  async reports(user: AuthUser, orgId: string) {
    await this.pharmacyOrg(user, orgId, 'ADMIN', true);
    const now = new Date();
    const months = lastMonths(6, now);
    const since = new Date(now.getTime() - 190 * DAY);
    const orders = await this.prisma.pharmacyOrder.findMany({ where: { orgId, createdAt: { gte: since } }, include: { items: true, rx: { select: { cipher: true } } } });
    const byMonth = new Map(months.map((m) => [m, { month: m, orders: 0, grossPaise: 0, discountPaise: 0, salesPaise: 0, refundedPaise: 0 }]));
    const top = new Map<string, { name: string; qty: number; salesPaise: number }>();
    for (const o of orders) {
      const m = byMonth.get(monthKey(o.deliveredAt ?? o.createdAt));
      if (o.status === 'DELIVERED' && m) {
        m.orders++;
        m.grossPaise += o.grossPaise;
        m.discountPaise += o.discountPaise;
        m.salesPaise += o.totalPaise;
        m.refundedPaise += o.refundedPaise;
        for (const i of o.items) {
          const k = `${i.name} ${i.strength}`;
          const t = top.get(k) ?? { name: k, qty: 0, salesPaise: 0 };
          t.qty += i.qty - i.returnedQty;
          t.salesPaise += i.lineTotalPaise;
          top.set(k, t);
        }
      }
    }
    // Schedule H1 register: required by law, visible only to the pharmacy's admins. Viewing it is logged.
    const h1 = orders
      .filter((o) => o.status === 'DELIVERED' && o.items.some((i) => i.schedule === 'H1'))
      .flatMap((o) => {
        const d = decryptJson<DeliveryInfo>(o.deliveryCipher);
        const rx = o.rx ? decryptJson<RxStore>(o.rx.cipher) : null;
        return o.items.filter((i) => i.schedule === 'H1').map((i) => ({ date: o.deliveredAt, code: o.code, patient: d.patientName, prescriber: rx ? `${rx.doctorName}${rx.doctorRegNo ? ` (${rx.doctorRegNo})` : ''}` : '—', medicine: `${i.name} ${i.strength}`, qty: i.qty, batches: (i.batches as unknown as Pick[]).map((b) => b.batchNo).join(', ') }));
      });
    if (user.memberships.some((mm) => mm.orgId === orgId)) await this.audit.log({ actorUserId: user.id, action: 'pharmacy.h1_register_viewed', entityType: 'Organization', entityId: orgId, orgId });
    const supportOnly = !user.memberships.some((mm) => mm.orgId === orgId);
    const status = (s: string) => orders.filter((o) => o.status === s).length;
    return {
      months: Array.from(byMonth.values()),
      topMedicines: Array.from(top.values()).sort((a, b) => b.salesPaise - a.salesPaise).slice(0, 10),
      status: { delivered: status('DELIVERED'), cancelled: status('CANCELLED'), rejected: status('REJECTED'), active: orders.filter((o) => PHARMACY_ACTIVE.includes(o.status)).length },
      rx: { approved: orders.filter((o) => o.rxStatus === 'APPROVED').length, rejected: orders.filter((o) => o.rxStatus === 'REJECTED').length },
      h1Register: supportOnly ? [] : h1.sort((a, b) => (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0)),
    };
  }

  /* ============================== HNW admin ============================== */

  async adminPharmacies() {
    const since = new Date(Date.now() - 30 * DAY);
    const orgs = await this.prisma.organization.findMany({ where: { type: 'PHARMACY' }, include: { pharmacyProfile: true, _count: { select: { pharmacyProducts: true } } }, orderBy: { displayName: 'asc' } });
    const sales = await this.prisma.pharmacyOrder.groupBy({ by: ['orgId'], where: { status: 'DELIVERED', deliveredAt: { gte: since } }, _sum: { totalPaise: true }, _count: true });
    const open = await this.prisma.pharmacyOrder.groupBy({ by: ['orgId'], where: { status: { in: PHARMACY_ACTIVE } }, _count: true });
    const out = [];
    for (const o of orgs) {
      const check = await this.compliance.orgCheck(o);
      const s = sales.find((x) => x.orgId === o.id);
      out.push({ id: o.id, displayName: o.displayName, city: o.city, verificationStatus: o.verificationStatus, commissionBps: o.platformFeeBps, products: o._count.pharmacyProducts, homeDelivery: o.pharmacyProfile?.homeDelivery ?? false, storePickup: o.pharmacyProfile?.storePickup ?? false, sales30Paise: s?._sum.totalPaise ?? 0, orders30: s?._count ?? 0, openOrders: open.find((x) => x.orgId === o.id)?._count ?? 0, licencesOk: check.ok, problems: check.problems, isDemo: o.isDemo });
    }
    return out;
  }

  async setCommission(user: AuthUser, orgId: string, bps: number, reason: string) {
    const org = await this.prisma.organization.findFirst({ where: { id: orgId, type: 'PHARMACY' } });
    if (!org) throw new NotFoundException('Pharmacy not found');
    await this.prisma.organization.update({ where: { id: orgId }, data: { platformFeeBps: bps } });
    await this.audit.log({ actorUserId: user.id, action: 'pharmacy.commission_changed', entityType: 'Organization', entityId: orgId, orgId, metadata: { from: org.platformFeeBps, to: bps, reason } });
    await this.notify.notifyOrg(orgId, 'HNW commission updated', `New orders use ${(bps / 100).toFixed(2)}%. Orders already placed keep their rate.`, `/partner/${orgId}/pharmacy`);
    return { ok: true, commissionBps: bps };
  }

  async adminMedicines(q: string, page = 1) {
    const term = q.trim();
    const where: Prisma.MedicineWhereInput = term ? { OR: [{ name: { contains: term, mode: 'insensitive' } }, { genericName: { contains: term, mode: 'insensitive' } }] } : {};
    const [total, items] = await Promise.all([this.prisma.medicine.count({ where }), this.prisma.medicine.findMany({ where, orderBy: { name: 'asc' }, skip: (page - 1) * 50, take: 50, include: { _count: { select: { products: true } } } })]);
    return { total, page, items: items.map((m) => ({ ...m, pharmacies: m._count.products, _count: undefined })) };
  }

  async saveMedicine(user: AuthUser, input: MedicineInput, id?: string) {
    const data = { ...input, description: input.description || null };
    try {
      const row = id ? await this.prisma.medicine.update({ where: { id }, data }) : await this.prisma.medicine.create({ data });
      if (id && !sellableOnline(input.schedule)) await this.prisma.pharmacyProduct.updateMany({ where: { medicineId: id }, data: { active: false } });
      await this.audit.log({ actorUserId: user.id, action: id ? 'pharmacy.medicine_updated' : 'pharmacy.medicine_added', entityType: 'Medicine', entityId: row.id, metadata: { name: row.name, schedule: row.schedule } });
      return row;
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') throw new ConflictException('A medicine with this name, strength and form already exists');
      if ((e as { code?: string }).code === 'P2025') throw new NotFoundException('Medicine not found');
      throw e;
    }
  }

  /** Overview of pharmacy orders for HNW staff: progress and money only, never patients or prescriptions. */
  async adminOrders(status?: string) {
    const rows = await this.prisma.pharmacyOrder.findMany({ where: status ? { status: status as PharmacyOrderStatus } : {}, orderBy: { createdAt: 'desc' }, take: 100, include: { org: { select: { displayName: true } }, _count: { select: { items: true } } } });
    return rows.map((o) => ({ id: o.id, code: o.code, status: o.status, rxStatus: o.rxStatus, mode: o.mode, totalPaise: o.totalPaise, refundedPaise: o.refundedPaise, commissionBps: o.commissionBps, createdAt: o.createdAt, pharmacy: o.org.displayName, items: o._count.items, isDemo: o.isDemo }));
  }

  /** Used by the stale-order sweep and admin views. */
  isActive(s: string) {
    return PHARMACY_ACTIVE.includes(s as never);
  }
}
