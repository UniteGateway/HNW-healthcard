import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { MartOrderStatus, Organization, Prisma } from '@prisma/client';
import {
  MART_ACTIVE,
  MART_COMPARE_MAX,
  MART_DEFAULTS,
  MART_LOW_STOCK,
  MART_MAX_LINES,
  MART_STORES,
  canMartTransition,
  canMemberCancelMart,
  couponProblem,
  lastMonths,
  martCategory,
  martReturnAllowed,
  martSettingsSchema,
  martSettlement,
  monthKey,
  priceMartCart,
  recommend,
  settleAfter,
  taxableValue,
  type CouponLike,
  type MartCheckoutInput,
  type MartCouponInput,
  type MartProductInput,
  type MartReturnInput,
  type MartReturnReason,
  type MartSettings,
  type MartStore,
  type MartStoreProfileInput,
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
import { StorageService, type UploadPayload } from '../storage/storage.service';

const DAY = 86_400_000;
const SETTINGS_KEY = 'mart';

export interface MartDelivery { name: string; phone: string; line1: string; line2?: string; landmark?: string; city: string; state: string; pincode: string }

const sellerPublic = { id: true, displayName: true, slug: true, city: true, state: true, ratingAvg: true, ratingCount: true, isDemo: true } as const;
const productCard = {
  id: true, slug: true, name: true, brand: true, category: true, store: true, food: true, unit: true, mrpPaise: true, pricePaise: true, subscribeBps: true,
  stock: true, imageFileId: true, imageKey: true, ratingAvg: true, ratingCount: true, soldCount: true, returnDays: true, isDemo: true, orgId: true, createdAt: true,
  org: { select: sellerPublic },
} satisfies Prisma.MartProductSelect;
const orderInclude = {
  items: { include: { review: { select: { id: true, rating: true } } } },
  events: { orderBy: { at: 'asc' } },
  returns: { orderBy: { createdAt: 'desc' } },
  org: { select: { id: true, displayName: true, city: true, contactPhone: true, isDemo: true } },
  checkout: { select: { code: true } },
} satisfies Prisma.MartOrderInclude;
type OrderRow = Prisma.MartOrderGetPayload<{ include: typeof orderInclude }>;

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const offPct = (p: { mrpPaise: number; pricePaise: number }) => (p.mrpPaise > 0 ? Math.round(((p.mrpPaise - p.pricePaise) * 100) / p.mrpPaise) : 0);

@Injectable()
export class MartService {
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
    this.realtime.emit([`user:${userId}`, `org:${orgId}`], 'mart.updated', { orderId });
  }

  /* ============================== settings ============================== */

  async settings(db: Tx | PrismaService = this.prisma): Promise<MartSettings> {
    const row = await db.platformSetting.findUnique({ where: { key: SETTINGS_KEY } });
    const parsed = martSettingsSchema.safeParse({ ...MART_DEFAULTS, ...((row?.value as object) ?? {}) });
    return parsed.success ? parsed.data : { ...MART_DEFAULTS };
  }

  async saveSettings(user: AuthUser, input: MartSettings) {
    const before = await this.settings();
    await this.prisma.platformSetting.upsert({ where: { key: SETTINGS_KEY }, create: { key: SETTINGS_KEY, value: input, updatedById: user.id }, update: { value: input, updatedById: user.id } });
    await this.audit.log({ actorUserId: user.id, action: 'mart.settings_changed', entityType: 'PlatformSetting', entityId: SETTINGS_KEY, metadata: { before, after: input } });
    return input;
  }

  async publicSettings() {
    const s = await this.settings();
    return { shippingFeePaise: s.shippingFeePaise, freeShippingAbovePaise: s.freeShippingAbovePaise, salesEnabled: s.salesEnabled };
  }

  /* ============================== who can sell ============================== */

  /** Verified sellers whose business and GST registrations are valid today. */
  private async liveSellerIds(now = new Date()) {
    const orgs = await this.prisma.organization.findMany({ where: { type: 'SELLER', verificationStatus: 'VERIFIED' } });
    const ok: string[] = [];
    for (const o of orgs) if ((await this.compliance.orgCheck(o, now)).ok) ok.push(o.id);
    return ok;
  }

  private async hasFssai(orgId: string, now = new Date(), db: Tx | PrismaService = this.prisma) {
    const c = await db.credential.findFirst({ where: { orgId, professionalId: null, resourceId: null, type: 'FSSAI_LICENCE', status: 'VERIFIED', OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] } });
    return !!c;
  }

  private async liveWhere(now = new Date()): Promise<Prisma.MartProductWhereInput> {
    return { active: true, takenDownAt: null, orgId: { in: await this.liveSellerIds(now) } };
  }

  /* ============================== catalogue (public) ============================== */

  private card<T extends { mrpPaise: number; pricePaise: number; stock: number }>(p: T) {
    return { ...p, offPct: offPct(p), inStock: p.stock > 0, lowStock: p.stock > 0 && p.stock <= MART_LOW_STOCK };
  }

  async home(user?: AuthUser) {
    const live = await this.liveWhere();
    const [featured, fresh, deals, counts, coupons] = await Promise.all([
      this.prisma.martProduct.findMany({ where: { ...live, stock: { gt: 0 } }, select: productCard, orderBy: [{ ratingAvg: 'desc' }, { ratingCount: 'desc' }], take: 8 }),
      this.prisma.martProduct.findMany({ where: { ...live, stock: { gt: 0 } }, select: productCard, orderBy: { createdAt: 'desc' }, take: 8 }),
      this.prisma.martProduct.findMany({ where: { ...live, stock: { gt: 0 } }, select: productCard, take: 60 }),
      this.prisma.martProduct.groupBy({ by: ['store', 'category'], where: live, _count: true }),
      this.coupons(),
    ]);
    const stores = MART_STORES.map((s) => ({ store: s, products: counts.filter((c) => c.store === s).reduce((n, c) => n + c._count, 0) }));
    return {
      stores,
      categories: counts.map((c) => ({ store: c.store, category: c.category, products: c._count })),
      featured: featured.map((p) => this.card(p)),
      newArrivals: fresh.map((p) => this.card(p)),
      deals: deals.map((p) => this.card(p)).sort((a, b) => b.offPct - a.offPct).slice(0, 8),
      coupons: coupons.slice(0, 4),
      cartCount: user ? await this.prisma.martCartItem.count({ where: { userId: user.id } }) : 0,
    };
  }

  async categories() {
    const counts = await this.prisma.martProduct.groupBy({ by: ['store', 'category'], where: await this.liveWhere(), _count: true, _min: { pricePaise: true } });
    return counts.map((c) => ({ store: c.store, category: c.category, products: c._count, fromPaise: c._min.pricePaise ?? 0 }));
  }

  async search(q: { q?: string; store?: string; category?: string; orgId?: string; sort?: string; minPaise?: number; maxPaise?: number; inStock?: boolean; page?: number }) {
    const page = Math.max(1, q.page ?? 1);
    const term = (q.q ?? '').trim();
    const where: Prisma.MartProductWhereInput = {
      ...(await this.liveWhere()),
      ...(q.store && (MART_STORES as readonly string[]).includes(q.store) ? { store: q.store } : {}),
      ...(q.category ? { category: q.category } : {}),
      ...(q.orgId ? { orgId: q.orgId } : {}),
      ...(q.inStock ? { stock: { gt: 0 } } : {}),
      ...(q.minPaise || q.maxPaise ? { pricePaise: { ...(q.minPaise ? { gte: q.minPaise } : {}), ...(q.maxPaise ? { lte: q.maxPaise } : {}) } } : {}),
      ...(term ? { OR: [{ name: { contains: term, mode: 'insensitive' } }, { brand: { contains: term, mode: 'insensitive' } }, { category: { contains: term, mode: 'insensitive' } }, { description: { contains: term, mode: 'insensitive' } }] } : {}),
    };
    const orderBy: Prisma.MartProductOrderByWithRelationInput[] =
      q.sort === 'price_asc' ? [{ pricePaise: 'asc' }] : q.sort === 'price_desc' ? [{ pricePaise: 'desc' }] : q.sort === 'rating' ? [{ ratingAvg: 'desc' }, { ratingCount: 'desc' }] : q.sort === 'new' ? [{ createdAt: 'desc' }] : [{ soldCount: 'desc' }, { ratingCount: 'desc' }];
    const [total, rows] = await Promise.all([this.prisma.martProduct.count({ where }), this.prisma.martProduct.findMany({ where, select: productCard, orderBy, skip: (page - 1) * 24, take: q.sort === 'discount' ? 200 : 24 })]);
    let items = rows.map((p) => this.card(p));
    if (q.sort === 'discount') items = items.sort((a, b) => b.offPct - a.offPct).slice((page - 1) * 24, page * 24);
    return { total, page, pageSize: 24, items };
  }

  private async findLive(idOrSlug: string) {
    const p = await this.prisma.martProduct.findFirst({ where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] }, include: { org: { select: { ...sellerPublic, sellerProfile: true, verificationStatus: true } } } });
    if (!p) throw new NotFoundException('Product not found');
    const live = p.active && !p.takenDownAt && (await this.liveSellerIds()).includes(p.orgId);
    return { p, live };
  }

  async product(idOrSlug: string, user?: AuthUser) {
    const { p, live } = await this.findLive(idOrSlug);
    if (!live) throw new NotFoundException('This product is not available right now');
    const [dist, similar, wished, sub] = await Promise.all([
      this.prisma.martReview.groupBy({ by: ['rating'], where: { productId: p.id, hidden: false }, _count: true }),
      this.prisma.martProduct.findMany({ where: { ...(await this.liveWhere()), category: p.category, id: { not: p.id } }, select: productCard, orderBy: { ratingAvg: 'desc' }, take: 6 }),
      user ? this.prisma.martWishlist.findUnique({ where: { userId_productId: { userId: user.id, productId: p.id } } }) : null,
      user ? this.prisma.martSubscription.findUnique({ where: { userId_productId: { userId: user.id, productId: p.id } } }) : null,
    ]);
    const cat = martCategory(p.category);
    const prof = p.org.sellerProfile;
    return {
      ...this.card(p),
      description: p.description,
      highlights: p.highlights,
      attributes: p.attributes,
      gstRateBps: p.gstRateBps,
      hsnCode: p.hsnCode,
      shelfLifeMonths: p.shelfLifeMonths,
      returnPolicy: cat?.food || p.returnDays === 0 ? 'Returnable within 7 days only if it arrives damaged, wrong or expired.' : `Returnable within ${p.returnDays} days of delivery. Damaged, wrong or expired items: always.`,
      seller: { ...p.org, sellerProfile: undefined, verificationStatus: undefined, dispatchDays: prof?.dispatchDays ?? 2, shipsTo: prof?.shipsTo ?? 'ALL_INDIA', states: prof?.states ?? [] },
      ratingDistribution: [5, 4, 3, 2, 1].map((r) => ({ rating: r, count: dist.find((d) => d.rating === r)?._count ?? 0 })),
      similar: similar.map((s) => this.card(s)),
      wished: !!wished,
      subscription: sub && sub.status !== 'CANCELLED' ? { id: sub.id, status: sub.status, everyDays: sub.everyDays, nextOn: sub.nextOn } : null,
    };
  }

  async compare(ids: string[]) {
    const uniq = [...new Set(ids.filter(Boolean))].slice(0, MART_COMPARE_MAX);
    if (!uniq.length) return [];
    const rows = await this.prisma.martProduct.findMany({ where: { ...(await this.liveWhere()), id: { in: uniq } }, select: { ...productCard, description: true, highlights: true, attributes: true, gstRateBps: true, shelfLifeMonths: true } });
    return uniq.map((id) => rows.find((r) => r.id === id)).filter(Boolean).map((p) => this.card(p!));
  }

  async reviews(productId: string, page = 1) {
    const where = { productId, hidden: false };
    const [total, rows] = await Promise.all([
      this.prisma.martReview.count({ where }),
      this.prisma.martReview.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * 20, take: 20, include: { user: { select: { name: true } } } }),
    ]);
    return { total, page, items: rows.map((r) => ({ id: r.id, rating: r.rating, title: r.title, body: r.body, sellerReply: r.sellerReply, repliedAt: r.repliedAt, createdAt: r.createdAt, verifiedBuyer: true, author: shortName(r.user.name), isDemo: r.isDemo })) };
  }

  async storefront(orgId: string) {
    const org = await this.prisma.organization.findFirst({ where: { id: orgId, type: 'SELLER' }, select: { ...sellerPublic, sellerProfile: true, createdAt: true } });
    if (!org || !(await this.liveSellerIds()).includes(org.id)) throw new NotFoundException('This store is not open right now');
    const [cats, count] = await Promise.all([this.prisma.martProduct.groupBy({ by: ['category'], where: { orgId, active: true, takenDownAt: null }, _count: true }), this.prisma.martProduct.count({ where: { orgId, active: true, takenDownAt: null } })]);
    const coupons = (await this.coupons()).filter((c) => c.orgId === orgId);
    return { ...org, products: count, categories: cats.map((c) => ({ category: c.category, products: c._count })), coupons, fssai: await this.hasFssai(orgId) };
  }

  /** Coupons members can see: HNW coupons and live sellers' promotions. */
  async coupons() {
    const now = new Date();
    const live = await this.liveSellerIds(now);
    const rows = await this.prisma.martCoupon.findMany({
      where: { active: true, OR: [{ orgId: null }, { orgId: { in: live } }], AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gte: now } }] }] },
      include: { org: { select: { displayName: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return rows.filter((c) => c.usageLimit == null || c.usedCount < c.usageLimit).map((c) => ({ id: c.id, code: c.code, title: c.title, kind: c.kind, value: c.value, minOrderPaise: c.minOrderPaise, maxDiscountPaise: c.maxDiscountPaise, endsAt: c.endsAt, orgId: c.orgId, seller: c.org?.displayName ?? null, fundedBy: c.orgId ? 'SELLER' : 'HNW', isDemo: c.isDemo }));
  }

  async image(productId: string) {
    const p = await this.prisma.martProduct.findUnique({ where: { id: productId } });
    if (!p?.imageFileId) throw new NotFoundException('No photo');
    return this.storage.read(p.imageFileId);
  }

  /* ============================== cart & wishlist ============================== */

  private async cartRows(userId: string) {
    return this.prisma.martCartItem.findMany({ where: { userId }, include: { product: { include: { org: { select: { id: true, displayName: true, isDemo: true, sellerProfile: true } } } } }, orderBy: { createdAt: 'asc' } });
  }

  private async resolveCoupon(code: string | null | undefined, userId: string) {
    if (!code) return null;
    const c = await this.prisma.martCoupon.findUnique({ where: { code: code.trim().toUpperCase() } });
    if (!c) return { error: 'We could not find that coupon code', coupon: null };
    const used = await this.prisma.martCouponUse.count({ where: { couponId: c.id, userId } });
    return { coupon: c, used };
  }

  async cart(user: AuthUser, couponCode?: string) {
    const rows = await this.cartRows(user.id);
    const settings = await this.settings();
    const live = await this.liveSellerIds();
    const problems: Record<string, string> = {};
    for (const r of rows) {
      const p = r.product;
      if (!p.active || p.takenDownAt || !live.includes(p.orgId)) problems[r.productId] = 'No longer sold. Remove it to check out.';
      else if (p.stock < r.qty) problems[r.productId] = p.stock === 0 ? 'Out of stock. Remove it to check out.' : `Only ${p.stock} left. Lower the quantity.`;
    }
    const lines = rows.map((r) => ({ productId: r.productId, orgId: r.product.orgId, pricePaise: r.product.pricePaise, qty: r.qty, subscribeBps: r.subscribe ? r.product.subscribeBps : 0 }));
    let couponMsg: string | null = null;
    let applied: CouponLike | null = null;
    const res = await this.resolveCoupon(couponCode, user.id);
    if (res?.error) couponMsg = res.error;
    if (res?.coupon) {
      const c = res.coupon as unknown as CouponLike & { perUserLimit: number };
      const pre = priceMartCart(lines, settings);
      const eligible = c.orgId ? pre.groups.find((g) => g.orgId === c.orgId)?.goodsPaise ?? 0 : pre.goodsPaise;
      couponMsg = couponProblem(c, eligible, new Date(), res.used, c.perUserLimit);
      if (!couponMsg) applied = c;
    }
    const priced = priceMartCart(lines, settings, applied);
    return {
      items: rows.map((r) => ({ id: r.id, productId: r.productId, qty: r.qty, subscribe: r.subscribe, problem: problems[r.productId] ?? null, product: this.card({ id: r.product.id, slug: r.product.slug, name: r.product.name, brand: r.product.brand, unit: r.product.unit, category: r.product.category, mrpPaise: r.product.mrpPaise, pricePaise: r.product.pricePaise, stock: r.product.stock, subscribeBps: r.product.subscribeBps, imageFileId: r.product.imageFileId, imageKey: r.product.imageKey, returnDays: r.product.returnDays, food: r.product.food, orgId: r.product.orgId, isDemo: r.product.isDemo }) })),
      sellers: priced.groups.map((g) => ({ ...g, seller: rows.find((r) => r.product.orgId === g.orgId)?.product.org.displayName ?? '', dispatchDays: rows.find((r) => r.product.orgId === g.orgId)?.product.org.sellerProfile?.dispatchDays ?? 2 })),
      goodsPaise: priced.goodsPaise,
      couponPaise: priced.couponPaise,
      shippingPaise: priced.shippingPaise,
      totalPaise: priced.totalPaise,
      mrpSavingsPaise: rows.reduce((s, r) => s + (r.product.mrpPaise - r.product.pricePaise) * r.qty, 0),
      coupon: applied ? { code: applied.code, fundedBy: applied.orgId ? 'SELLER' : 'HNW' } : null,
      couponMessage: couponMsg,
      canCheckout: rows.length > 0 && Object.keys(problems).length === 0 && settings.salesEnabled,
      salesEnabled: settings.salesEnabled,
    };
  }

  async addToCart(user: AuthUser, input: { productId: string; qty: number; subscribe?: boolean }) {
    const { p, live } = await this.findLive(input.productId);
    if (!live) throw new BadRequestException('This product is not available right now');
    if (p.stock < 1) throw new BadRequestException('Out of stock');
    const count = await this.prisma.martCartItem.count({ where: { userId: user.id } });
    const existing = await this.prisma.martCartItem.findUnique({ where: { userId_productId: { userId: user.id, productId: p.id } } });
    if (!existing && count >= MART_MAX_LINES) throw new BadRequestException(`A cart can hold up to ${MART_MAX_LINES} products`);
    const qty = Math.min(p.stock, Math.min(10, (existing?.qty ?? 0) + input.qty));
    const subscribe = !!input.subscribe && p.subscribeBps > 0;
    await this.prisma.martCartItem.upsert({ where: { userId_productId: { userId: user.id, productId: p.id } }, create: { userId: user.id, productId: p.id, qty, subscribe }, update: { qty, ...(input.subscribe !== undefined ? { subscribe } : {}) } });
    return { ok: true, qty, cartCount: await this.prisma.martCartItem.count({ where: { userId: user.id } }) };
  }

  async setCartQty(user: AuthUser, productId: string, qty: number, subscribe?: boolean) {
    if (qty === 0) {
      await this.prisma.martCartItem.deleteMany({ where: { userId: user.id, productId } });
      return { ok: true };
    }
    const n = await this.prisma.martCartItem.updateMany({ where: { userId: user.id, productId }, data: { qty, ...(subscribe !== undefined ? { subscribe } : {}) } });
    if (!n.count) throw new NotFoundException('Not in your cart');
    return { ok: true };
  }

  async clearCart(user: AuthUser) {
    await this.prisma.martCartItem.deleteMany({ where: { userId: user.id } });
    return { ok: true };
  }

  async wishlist(user: AuthUser) {
    const rows = await this.prisma.martWishlist.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, include: { product: { select: { ...productCard, active: true, takenDownAt: true } } } });
    const live = await this.liveSellerIds();
    return rows.map((w) => ({ id: w.id, addedAt: w.createdAt, available: w.product.active && !w.product.takenDownAt && live.includes(w.product.orgId), product: this.card(w.product) }));
  }

  async wish(user: AuthUser, productId: string) {
    const p = await this.prisma.martProduct.findUnique({ where: { id: productId } });
    if (!p) throw new NotFoundException('Product not found');
    await this.prisma.martWishlist.upsert({ where: { userId_productId: { userId: user.id, productId } }, create: { userId: user.id, productId }, update: {} });
    return { ok: true };
  }

  async unwish(user: AuthUser, productId: string) {
    await this.prisma.martWishlist.deleteMany({ where: { userId: user.id, productId } });
    return { ok: true };
  }

  /* ============================== checkout ============================== */

  async checkout(user: AuthUser, input: MartCheckoutInput) {
    const prior = await this.prisma.martCheckout.findUnique({ where: { userId_idempotencyKey: { userId: user.id, idempotencyKey: input.idempotencyKey } }, include: { orders: { select: { id: true, code: true } } } });
    if (prior) return prior;
    const settings = await this.settings();
    if (!settings.salesEnabled) throw new ForbiddenException('HNWmart orders are paused right now. Please try again later.');
    const now = new Date();
    const rows = await this.cartRows(user.id);
    if (!rows.length) throw new BadRequestException('Your cart is empty');
    const live = await this.liveSellerIds(now);
    const a = await this.prisma.address.findFirst({ where: { id: input.addressId, userId: user.id } });
    if (!a) throw new BadRequestException('Choose one of your saved addresses');
    for (const r of rows) {
      const p = r.product;
      if (!p.active || p.takenDownAt || !live.includes(p.orgId)) throw new BadRequestException(`${p.name} is no longer sold. Remove it from your cart.`);
      if (p.food && !(await this.hasFssai(p.orgId, now))) throw new BadRequestException(`${p.org.displayName} cannot sell food products right now. Remove ${p.name} from your cart.`);
      const prof = p.org.sellerProfile;
      if (prof?.shipsTo === 'LISTED_STATES' && !prof.states.includes(a.state)) throw new BadRequestException(`${p.org.displayName} does not ship to ${a.state}. Remove their products or choose another address.`);
    }
    const lines = rows.map((r) => ({ productId: r.productId, orgId: r.product.orgId, pricePaise: r.product.pricePaise, qty: r.qty, subscribeBps: r.subscribe ? r.product.subscribeBps : 0 }));
    let coupon: (CouponLike & { perUserLimit: number }) | null = null;
    if (input.couponCode) {
      const res = await this.resolveCoupon(input.couponCode, user.id);
      if (!res?.coupon) throw new BadRequestException(res?.error ?? 'Coupon not found');
      const c = res.coupon as unknown as CouponLike & { perUserLimit: number };
      const pre = priceMartCart(lines, settings);
      const eligible = c.orgId ? pre.groups.find((g) => g.orgId === c.orgId)?.goodsPaise ?? 0 : pre.goodsPaise;
      const why = couponProblem(c, eligible, now, res.used, c.perUserLimit);
      if (why) throw new BadRequestException(why);
      coupon = c;
    }
    const priced = priceMartCart(lines, settings, coupon);
    if (priced.totalPaise <= 0) throw new BadRequestException('Nothing to pay for');
    const lines1 = decryptJson<{ line1: string; line2?: string; landmark?: string }>(a.linesCipher);
    const me = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { name: true, phone: true } });
    const delivery: MartDelivery = { name: me.name, phone: me.phone ?? '', ...lines1, city: a.city, state: a.state, pincode: a.pincode };

    const charge = await this.gateway.charge({ amountPaise: priced.totalPaise, currency: 'INR', idempotencyKey: `mart_${user.id}_${input.idempotencyKey}`, description: `HNWmart order (${priced.groups.length} seller${priced.groups.length > 1 ? 's' : ''})`, simulateFailure: input.simulateFailure });
    if (charge.status === 'FAILED') throw new BadRequestException(charge.failureReason ?? 'Payment failed');
    try {
      const result = await this.prisma.$transaction(async (tx) => {
        const cseq = await nextSequence(tx, 'mart_checkout');
        const co = await tx.martCheckout.create({ data: { code: `HNW-MC-${String(cseq).padStart(6, '0')}`, userId: user.id, totalPaise: priced.totalPaise, couponId: coupon?.id ?? null, couponPaise: priced.couponPaise, gateway: this.gateway.name, gatewayRef: charge.gatewayRef, paidAt: now, idempotencyKey: input.idempotencyKey, isDemo: rows.every((r) => r.product.isDemo) } });
        const entries: Array<{ account: string; orgId?: string; debitPaise?: number; creditPaise?: number }> = [{ account: ACCOUNTS.GATEWAY_CLEARING, debitPaise: priced.totalPaise }];
        const orders = [];
        for (const g of priced.groups) {
          // Lock and decrement stock; a concurrent buyer of the last unit gets a clear error and a refund.
          for (const l of g.lines) {
            const n = await tx.martProduct.updateMany({ where: { id: l.productId, stock: { gte: l.qty }, active: true, takenDownAt: null }, data: { stock: { decrement: l.qty }, soldCount: { increment: l.qty } } });
            if (n.count !== 1) throw new ConflictException(`${rows.find((r) => r.productId === l.productId)?.product.name} has just sold out. Update your cart.`);
          }
          const org = await tx.organization.findUniqueOrThrow({ where: { id: g.orgId } });
          const seq = await nextSequence(tx, 'mart_order');
          let sellerLeft = g.sellerCouponPaise;
          let platformLeft = g.platformCouponPaise;
          const items = g.lines.map((l, i) => {
            const p = rows.find((r) => r.productId === l.productId)!.product;
            const last = i === g.lines.length - 1;
            const sShare = last ? sellerLeft : Math.floor((g.sellerCouponPaise * l.total) / Math.max(1, g.goodsPaise));
            const pShare = last ? platformLeft : Math.floor((g.platformCouponPaise * l.total) / Math.max(1, g.goodsPaise));
            sellerLeft -= sShare;
            platformLeft -= pShare;
            return { productId: p.id, name: p.name, brand: p.brand, unit: p.unit, category: p.category, food: p.food, qty: l.qty, unitPricePaise: p.pricePaise, mrpPaise: p.mrpPaise, subscribeDiscountPaise: l.subscribeDiscount, lineTotalPaise: l.total, sellerCouponSharePaise: sShare, platformCouponSharePaise: pShare, gstRateBps: p.gstRateBps, hsnCode: p.hsnCode, returnDays: p.returnDays };
          });
          const taxable = items.reduce((s, it) => s + taxableValue(it.lineTotalPaise - it.sellerCouponSharePaise, it.gstRateBps), 0);
          const created = await tx.martOrder.create({
            data: {
              code: `HNW-MO-${String(seq).padStart(6, '0')}`,
              checkoutId: co.id,
              userId: user.id,
              orgId: g.orgId,
              deliveryCipher: encryptJson(delivery),
              city: a.city,
              state: a.state,
              pincode: a.pincode,
              goodsPaise: g.goodsPaise,
              sellerCouponPaise: g.sellerCouponPaise,
              platformCouponPaise: g.platformCouponPaise,
              shippingPaise: g.shippingPaise,
              totalPaise: g.totalPaise,
              taxablePaise: taxable,
              commissionBps: org.platformFeeBps,
              tcsBps: settings.tcsBps,
              tdsBps: settings.tdsBps,
              isDemo: org.isDemo,
              items: { create: items },
              events: { create: { label: 'Order placed', note: 'Waiting for the seller to accept.', actorUserId: user.id } },
            },
          });
          for (const l of g.lines) await tx.martStockMove.create({ data: { productId: l.productId, delta: -l.qty, reason: 'Sold', orderId: created.id, actorUserId: user.id } });
          entries.push({ account: ACCOUNTS.CUSTOMER_FUNDS_HELD, orgId: g.orgId, creditPaise: g.totalPaise + g.platformCouponPaise });
          if (g.platformCouponPaise) entries.push({ account: ACCOUNTS.PROMOTION_EXPENSE, debitPaise: g.platformCouponPaise });
          await this.notify.notifyOrg(g.orgId, 'New HNWmart order', `${created.code} · ${items.length} item${items.length > 1 ? 's' : ''}`, `/partner/${g.orgId}/seller/orders/${created.id}`, tx);
          orders.push(created);
        }
        await this.ledger.post(tx, { kind: 'MART_COLLECTED', memo: `${co.code} HNWmart checkout`, entries });
        if (coupon) {
          const n = await tx.martCoupon.updateMany({ where: { id: coupon.id, ...(coupon.usageLimit != null ? { usedCount: { lt: coupon.usageLimit } } : {}) }, data: { usedCount: { increment: 1 } } });
          if (n.count !== 1) throw new ConflictException('That coupon has just been fully used. Remove it and try again.');
          await tx.martCouponUse.create({ data: { couponId: coupon.id, userId: user.id, checkoutId: co.id } });
        }
        // Subscribe & save lines start (or refresh) a reminder.
        for (const r of rows.filter((x) => x.subscribe && x.product.subscribeBps > 0)) {
          await tx.martSubscription.upsert({ where: { userId_productId: { userId: user.id, productId: r.productId } }, create: { userId: user.id, productId: r.productId, qty: r.qty, everyDays: 30, nextOn: new Date(now.getTime() + 30 * DAY), lastOrderedAt: now }, update: { status: 'ACTIVE', qty: r.qty, lastOrderedAt: now, nextOn: new Date(now.getTime() + 30 * DAY) } });
        }
        await tx.martCartItem.deleteMany({ where: { userId: user.id } });
        await this.audit.log({ actorUserId: user.id, action: 'mart.checkout', entityType: 'MartCheckout', entityId: co.id, metadata: { code: co.code, orders: orders.map((o) => o.code), totalPaise: priced.totalPaise, coupon: coupon?.code ?? null } }, tx);
        return { ...co, orders: orders.map((o) => ({ id: o.id, code: o.code, orgId: o.orgId })) };
      });
      for (const o of result.orders) this.ping(user.id, o.orgId, o.id);
      return result;
    } catch (e) {
      await this.gateway.refund(charge.gatewayRef, priced.totalPaise, `mart_refund_${input.idempotencyKey}`);
      throw e;
    }
  }

  async checkoutDetail(user: AuthUser, code: string) {
    const co = await this.prisma.martCheckout.findFirst({ where: { code, userId: user.id }, include: { coupon: { select: { code: true, orgId: true } }, orders: { include: { org: { select: { displayName: true } }, items: { select: { name: true, qty: true, lineTotalPaise: true } } } } } });
    if (!co) throw new NotFoundException('Order not found');
    return co;
  }

  /* ============================== member orders ============================== */

  private present(o: OrderRow, view: 'member' | 'seller' | 'support') {
    const delivery = view === 'support' ? null : decryptJson<MartDelivery>(o.deliveryCipher);
    const window = o.deliveredAt ? settleAfter(o.deliveredAt, o.items.map((i) => i.returnDays)) : null;
    return {
      id: o.id,
      code: o.code,
      checkoutCode: o.checkout.code,
      status: o.status,
      seller: o.org,
      delivery,
      city: o.city,
      state: o.state,
      pincode: view === 'support' ? null : o.pincode,
      goodsPaise: o.goodsPaise,
      sellerCouponPaise: o.sellerCouponPaise,
      platformCouponPaise: o.platformCouponPaise,
      shippingPaise: o.shippingPaise,
      totalPaise: o.totalPaise,
      refundedPaise: o.refundedPaise,
      courier: o.courier,
      trackingNo: o.trackingNo,
      expectedOn: o.expectedOn,
      createdAt: o.createdAt,
      acceptedAt: o.acceptedAt,
      packedAt: o.packedAt,
      shippedAt: o.shippedAt,
      deliveredAt: o.deliveredAt,
      cancelledAt: o.cancelledAt,
      cancelReason: o.cancelReason,
      returnWindowEndsAt: window,
      settleAfter: o.settleAfter,
      settledAt: o.settledAt,
      sellerNetPaise: view === 'member' ? undefined : o.sellerNetPaise,
      commissionBps: view === 'member' ? undefined : o.commissionBps,
      canCancel: view === 'member' && canMemberCancelMart(o.status as never),
      items: o.items.map((i) => ({ ...i, reviewed: !!i.review, canReturn: !!o.deliveredAt && i.qty - i.returnedQty > 0 && (['DAMAGED', 'WRONG_ITEM', 'EXPIRED', 'SIZE_FIT', 'NOT_NEEDED'] as MartReturnReason[]).some((r) => martReturnAllowed(i, r, o.deliveredAt!)) && !o.returns.some((r) => r.itemId === i.id && r.status === 'REQUESTED') })),
      events: o.events,
      returns: o.returns,
      isDemo: o.isDemo,
    };
  }

  async myOrders(user: AuthUser, status?: string) {
    const rows = await this.prisma.martOrder.findMany({ where: { userId: user.id, ...(status === 'active' ? { status: { in: MART_ACTIVE } } : {}) }, orderBy: { createdAt: 'desc' }, include: orderInclude, take: 100 });
    return rows.map((o) => this.present(o, 'member'));
  }

  private async memberOrder(user: AuthUser, id: string) {
    const o = await this.prisma.martOrder.findFirst({ where: { OR: [{ id }, { code: id }], userId: user.id }, include: orderInclude });
    if (!o) throw new NotFoundException('Order not found');
    return o;
  }

  async myOrder(user: AuthUser, id: string) {
    return this.present(await this.memberOrder(user, id), 'member');
  }

  /** Cancels or rejects an order that has not shipped: restores stock, refunds the member and reverses any HNW coupon. */
  private async closeUnshipped(tx: Tx, o: OrderRow, to: 'CANCELLED' | 'REJECTED', reason: string, actorUserId: string) {
    const n = await tx.martOrder.updateMany({ where: { id: o.id, status: o.status }, data: { status: to, cancelledAt: new Date(), cancelReason: reason, refundedPaise: o.totalPaise } });
    if (n.count !== 1) throw new ConflictException('This order has just changed. Refresh and try again.');
    for (const it of o.items) {
      await tx.martProduct.update({ where: { id: it.productId }, data: { stock: { increment: it.qty }, soldCount: { decrement: it.qty } } });
      await tx.martStockMove.create({ data: { productId: it.productId, delta: it.qty, reason: to === 'CANCELLED' ? 'Order cancelled' : 'Order not accepted', orderId: o.id, actorUserId } });
    }
    const entries = [{ account: ACCOUNTS.CUSTOMER_FUNDS_HELD, orgId: o.orgId, debitPaise: o.totalPaise + o.platformCouponPaise }, { account: ACCOUNTS.GATEWAY_CLEARING, creditPaise: o.totalPaise }];
    if (o.platformCouponPaise) entries.push({ account: ACCOUNTS.PROMOTION_EXPENSE, creditPaise: o.platformCouponPaise } as never);
    await this.ledger.post(tx, { kind: 'MART_REFUNDED', memo: `${o.code} ${to === 'CANCELLED' ? 'cancelled' : 'not accepted'}`, entries });
    await tx.martOrderEvent.create({ data: { orderId: o.id, label: to === 'CANCELLED' ? 'Cancelled' : 'Not accepted by the seller', note: `${reason} · full refund of ₹${(o.totalPaise / 100).toFixed(2)}`, actorUserId } });
  }

  async cancel(user: AuthUser, id: string, reason: string) {
    const o = await this.memberOrder(user, id);
    if (!canMemberCancelMart(o.status as never)) throw new BadRequestException('This order has shipped and can no longer be cancelled. You can return it after delivery.');
    const charge = await this.prisma.martCheckout.findUniqueOrThrow({ where: { id: o.checkoutId } });
    await this.prisma.$transaction(async (tx) => {
      await this.closeUnshipped(tx, o, 'CANCELLED', reason, user.id);
      await this.audit.log({ actorUserId: user.id, action: 'mart.order_cancelled', entityType: 'MartOrder', entityId: o.id, orgId: o.orgId, metadata: { reason } }, tx);
      await this.notify.notifyOrg(o.orgId, 'Order cancelled by the member', o.code, `/partner/${o.orgId}/seller/orders/${o.id}`, tx);
    });
    if (charge.gatewayRef) await this.gateway.refund(charge.gatewayRef, o.totalPaise, `mart_cancel_${o.id}`);
    this.ping(o.userId, o.orgId, o.id);
    return { ok: true, refundedPaise: o.totalPaise };
  }

  async requestReturn(user: AuthUser, id: string, input: MartReturnInput) {
    const o = await this.memberOrder(user, id);
    if (o.status !== 'DELIVERED' || !o.deliveredAt) throw new BadRequestException('Returns open once the order is delivered');
    if (o.settledAt) throw new BadRequestException('The return window for this order has closed');
    const it = o.items.find((i) => i.id === input.itemId);
    if (!it) throw new BadRequestException('Choose an item from this order');
    if (input.qty > it.qty - it.returnedQty) throw new BadRequestException('You cannot return more than you received');
    if (!martReturnAllowed(it, input.reason, o.deliveredAt)) throw new BadRequestException(it.food || it.returnDays === 0 ? 'This item can be returned only if it arrived damaged, wrong or expired, within 7 days' : 'The return window for this item has closed');
    if (o.returns.some((r) => r.itemId === it.id && r.status === 'REQUESTED')) throw new ConflictException('There is already an open return for this item');
    const unit = (it.lineTotalPaise - it.sellerCouponSharePaise - it.platformCouponSharePaise) / it.qty;
    const amount = Math.round(unit * input.qty);
    const r = await this.prisma.$transaction(async (tx) => {
      const seq = await nextSequence(tx, 'mart_return');
      const row = await tx.martReturn.create({ data: { code: `HNW-MR-${String(seq).padStart(6, '0')}`, orderId: o.id, itemId: it.id, userId: user.id, qty: input.qty, reason: input.reason, details: input.details || null, amountPaise: amount } });
      await tx.martOrderEvent.create({ data: { orderId: o.id, label: 'Return requested', note: `${it.name} × ${input.qty}`, actorUserId: user.id } });
      await this.notify.notifyOrg(o.orgId, 'Return requested', `${row.code} on ${o.code}`, `/partner/${o.orgId}/seller/returns`, tx);
      return row;
    });
    this.ping(o.userId, o.orgId, o.id);
    return r;
  }

  async myReturns(user: AuthUser) {
    return this.prisma.martReturn.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, include: { item: { select: { name: true, unit: true } }, order: { select: { id: true, code: true, org: { select: { displayName: true } } } } } });
  }

  /* ============================== reviews ============================== */

  async reviewable(user: AuthUser) {
    const items = await this.prisma.martOrderItem.findMany({ where: { order: { userId: user.id, status: 'DELIVERED' }, review: null }, include: { order: { select: { id: true, code: true, deliveredAt: true } } }, orderBy: { order: { deliveredAt: 'desc' } }, take: 50 });
    const mine = await this.prisma.martReview.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, include: { product: { select: { id: true, name: true, slug: true } } } });
    return { toReview: items, reviews: mine };
  }

  async review(user: AuthUser, input: { itemId: string; rating: number; title: string; body: string }) {
    const it = await this.prisma.martOrderItem.findFirst({ where: { id: input.itemId, order: { userId: user.id } }, include: { order: true, review: true } });
    if (!it) throw new NotFoundException('Choose an item you bought');
    if (it.order.status !== 'DELIVERED') throw new BadRequestException('You can review an item once it is delivered');
    if (it.review) throw new ConflictException('You have already reviewed this item');
    const row = await this.prisma.$transaction(async (tx) => {
      const r = await tx.martReview.create({ data: { productId: it.productId, orgId: it.order.orgId, userId: user.id, itemId: it.id, rating: input.rating, title: input.title, body: input.body, isDemo: it.order.isDemo } });
      await this.refreshRatings(tx, it.productId, it.order.orgId);
      await this.notify.notifyOrg(it.order.orgId, 'New product review', `${input.rating}★ on ${it.name}`, `/partner/${it.order.orgId}/seller/reviews`, tx);
      return r;
    });
    return row;
  }

  private async refreshRatings(tx: Tx, productId: string, orgId: string) {
    const p = await tx.martReview.aggregate({ where: { productId, hidden: false }, _avg: { rating: true }, _count: true });
    await tx.martProduct.update({ where: { id: productId }, data: { ratingAvg: Math.round((p._avg.rating ?? 0) * 10) / 10, ratingCount: p._count } });
    const s = await tx.martReview.aggregate({ where: { orgId, hidden: false }, _avg: { rating: true }, _count: true });
    await tx.organization.update({ where: { id: orgId }, data: { ratingAvg: Math.round((s._avg.rating ?? 0) * 10) / 10, ratingCount: s._count } });
  }

  /* ============================== subscriptions ============================== */

  async subscriptions(user: AuthUser) {
    const rows = await this.prisma.martSubscription.findMany({ where: { userId: user.id, status: { not: 'CANCELLED' } }, orderBy: { nextOn: 'asc' }, include: { product: { select: productCard } } });
    const now = Date.now();
    return rows.map((s) => ({ ...s, due: s.status === 'ACTIVE' && s.nextOn.getTime() <= now + DAY, product: this.card(s.product) }));
  }

  async subscribe(user: AuthUser, input: { productId: string; qty: number; everyDays: number }) {
    const { p, live } = await this.findLive(input.productId);
    if (!live) throw new BadRequestException('This product is not available right now');
    if (p.subscribeBps <= 0) throw new BadRequestException('This product does not offer subscribe & save');
    const nextOn = new Date(Date.now() + input.everyDays * DAY);
    return this.prisma.martSubscription.upsert({ where: { userId_productId: { userId: user.id, productId: p.id } }, create: { userId: user.id, productId: p.id, qty: input.qty, everyDays: input.everyDays, nextOn }, update: { qty: input.qty, everyDays: input.everyDays, status: 'ACTIVE', nextOn } });
  }

  async updateSubscription(user: AuthUser, id: string, action: 'pause' | 'resume' | 'cancel' | 'skip' | 'order', patch?: { qty?: number; everyDays?: number }) {
    const s = await this.prisma.martSubscription.findFirst({ where: { id, userId: user.id } });
    if (!s) throw new NotFoundException('Subscription not found');
    if (action === 'order') {
      await this.addToCart(user, { productId: s.productId, qty: s.qty, subscribe: true });
      return { ok: true, goTo: '/mart/cart' };
    }
    const data: Prisma.MartSubscriptionUpdateInput =
      action === 'pause' ? { status: 'PAUSED' } : action === 'resume' ? { status: 'ACTIVE', nextOn: new Date(Math.max(s.nextOn.getTime(), Date.now() + DAY)) } : action === 'cancel' ? { status: 'CANCELLED' } : { nextOn: new Date(s.nextOn.getTime() + s.everyDays * DAY) };
    if (patch?.qty) data.qty = patch.qty;
    if (patch?.everyDays) data.everyDays = patch.everyDays;
    await this.prisma.martSubscription.update({ where: { id }, data });
    return { ok: true };
  }

  /* ============================== recommendations & payments ============================== */

  /** Uses only shopping activity: wishlist, cart and past orders. Never health records. */
  async recommendations(user: AuthUser) {
    const [wish, cart, bought] = await Promise.all([
      this.prisma.martWishlist.findMany({ where: { userId: user.id }, select: { productId: true, product: { select: { category: true, store: true } } } }),
      this.prisma.martCartItem.findMany({ where: { userId: user.id }, select: { productId: true, product: { select: { category: true, store: true } } } }),
      this.prisma.martOrderItem.findMany({ where: { order: { userId: user.id } }, select: { productId: true, category: true }, take: 100 }),
    ]);
    const signals = {
      categories: [...wish.map((w) => w.product.category), ...cart.map((c) => c.product.category), ...bought.map((b) => b.category)],
      stores: [...wish.map((w) => w.product.store), ...cart.map((c) => c.product.store)],
      exclude: [...wish.map((w) => w.productId), ...cart.map((c) => c.productId)],
    };
    const pool = await this.prisma.martProduct.findMany({ where: { ...(await this.liveWhere()), stock: { gt: 0 } }, select: productCard, take: 300 });
    const picks = recommend(pool, signals, 12).map((p) => this.card(p));
    return { basedOn: signals.categories.length ? [...new Set(signals.categories)].slice(0, 4) : [], items: picks, note: 'Based only on your HNWmart wishlist, cart and orders. HNW never uses your health records for product suggestions.' };
  }

  async payments(user: AuthUser) {
    const rows = await this.prisma.martCheckout.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, include: { coupon: { select: { code: true } }, orders: { select: { id: true, code: true, status: true, totalPaise: true, refundedPaise: true, org: { select: { displayName: true } }, returns: { where: { status: 'APPROVED' }, select: { code: true, amountPaise: true, decidedAt: true } } } } } });
    return rows.map((c) => ({ id: c.id, code: c.code, paidAt: c.paidAt, totalPaise: c.totalPaise, couponPaise: c.couponPaise, coupon: c.coupon?.code ?? null, gateway: c.gateway, gatewayRef: c.gatewayRef, orders: c.orders, refundedPaise: c.orders.reduce((s, o) => s + o.refundedPaise, 0) }));
  }

  /* ============================== seller workspace ============================== */

  private async sellerOrg(user: AuthUser, orgId: string, min: 'VIEWER' | 'STAFF' | 'ADMIN', adminRead = false) {
    requireOrgRole(user, orgId, min, { adminRead });
    const org = await this.prisma.organization.findFirst({ where: { id: orgId, type: 'SELLER' }, include: { sellerProfile: true } });
    if (!org) throw new NotFoundException('Seller not found');
    return org;
  }

  async overview(user: AuthUser, orgId: string) {
    const org = await this.sellerOrg(user, orgId, 'VIEWER', true);
    const now = new Date();
    const since30 = new Date(now.getTime() - 30 * DAY);
    const count = (where: Prisma.MartOrderWhereInput) => this.prisma.martOrder.count({ where: { orgId, ...where } });
    const [toAccept, toPack, toShip, inTransit, returnsOpen, sales, products, lowStock, reviewsToReply, held] = await Promise.all([
      count({ status: 'PLACED' }),
      count({ status: 'ACCEPTED' }),
      count({ status: 'PACKED' }),
      count({ status: 'SHIPPED' }),
      this.prisma.martReturn.count({ where: { order: { orgId }, status: 'REQUESTED' } }),
      this.prisma.martOrder.aggregate({ where: { orgId, status: { in: ['DELIVERED', ...MART_ACTIVE] }, createdAt: { gte: since30 } }, _sum: { goodsPaise: true }, _count: true }),
      this.prisma.martProduct.count({ where: { orgId, active: true, takenDownAt: null } }),
      this.prisma.martProduct.findMany({ where: { orgId, active: true, takenDownAt: null, stock: { lte: MART_LOW_STOCK } }, select: { id: true, name: true, stock: true, unit: true }, orderBy: { stock: 'asc' }, take: 10 }),
      this.prisma.martReview.count({ where: { orgId, sellerReply: null, hidden: false } }),
      this.prisma.martOrder.aggregate({ where: { orgId, status: 'DELIVERED', settledAt: null }, _sum: { goodsPaise: true, sellerCouponPaise: true } }),
    ]);
    const check = await this.compliance.orgCheck(org, now);
    const recent = await this.prisma.martOrder.findMany({ where: { orgId }, orderBy: { createdAt: 'desc' }, take: 6, include: { _count: { select: { items: true } } } });
    return {
      org: { id: org.id, displayName: org.displayName, verificationStatus: org.verificationStatus, ratingAvg: org.ratingAvg, ratingCount: org.ratingCount, commissionBps: org.platformFeeBps, isDemo: org.isDemo },
      live: org.verificationStatus === 'VERIFIED' && check.ok,
      problems: check.problems,
      fssai: await this.hasFssai(orgId, now),
      queues: { toAccept, toPack, toShip, inTransit, returnsOpen, reviewsToReply },
      sales30Paise: sales._sum.goodsPaise ?? 0,
      orders30: sales._count,
      products,
      lowStock,
      awaitingSettlementPaise: (held._sum.goodsPaise ?? 0) - (held._sum.sellerCouponPaise ?? 0),
      recent: recent.map((o) => ({ id: o.id, code: o.code, status: o.status, totalPaise: o.goodsPaise - o.sellerCouponPaise + o.shippingPaise, items: o._count.items, createdAt: o.createdAt, city: o.city })),
    };
  }

  async profile(user: AuthUser, orgId: string) {
    const org = await this.sellerOrg(user, orgId, 'VIEWER', true);
    return org.sellerProfile ?? { orgId, tagline: null, about: null, dispatchDays: 2, shipsTo: 'ALL_INDIA', states: [], returnAddress: null };
  }

  async saveProfile(user: AuthUser, orgId: string, input: MartStoreProfileInput) {
    await this.sellerOrg(user, orgId, 'ADMIN');
    const data = { ...input, states: input.shipsTo === 'LISTED_STATES' ? input.states : [] };
    if (input.shipsTo === 'LISTED_STATES' && !data.states.length) throw new BadRequestException('List at least one state you ship to');
    const row = await this.prisma.sellerProfile.upsert({ where: { orgId }, create: { orgId, ...data }, update: data });
    await this.audit.log({ actorUserId: user.id, action: 'mart.store_profile_saved', entityType: 'SellerProfile', entityId: row.id, orgId });
    return row;
  }

  async products(user: AuthUser, orgId: string, q?: string) {
    await this.sellerOrg(user, orgId, 'VIEWER', true);
    const term = (q ?? '').trim();
    return this.prisma.martProduct.findMany({ where: { orgId, ...(term ? { OR: [{ name: { contains: term, mode: 'insensitive' } }, { brand: { contains: term, mode: 'insensitive' } }] } : {}) }, orderBy: [{ active: 'desc' }, { updatedAt: 'desc' }] });
  }

  async productForEdit(user: AuthUser, id: string) {
    const p = await this.prisma.martProduct.findUnique({ where: { id } });
    if (!p) throw new NotFoundException('Product not found');
    await this.sellerOrg(user, p.orgId, 'VIEWER', true);
    return p;
  }

  async saveProduct(user: AuthUser, orgId: string, input: MartProductInput, id?: string) {
    const org = await this.sellerOrg(user, orgId, 'STAFF');
    const cat = martCategory(input.category)!;
    if (cat.food && input.active && !(await this.hasFssai(orgId))) throw new BadRequestException({ message: 'Food products need your verified FSSAI licence. Add it under Verification, then publish.', code: 'FSSAI_REQUIRED' });
    let existing = null;
    if (id) {
      existing = await this.prisma.martProduct.findFirst({ where: { id, orgId } });
      if (!existing) throw new NotFoundException('Product not found');
      if (existing.takenDownAt && input.active) throw new ForbiddenException('HNW has taken this product down. Contact HNW support to have it reviewed.');
    }
    if (input.imageFileId) {
      const f = await this.prisma.storedFile.findFirst({ where: { id: input.imageFileId, orgId } });
      if (!f || !['image/png', 'image/jpeg'].includes(f.mime)) throw new BadRequestException('Upload a PNG or JPEG photo');
    }
    const { stock, ...rest } = input;
    const data = { ...rest, store: cat.store, food: cat.food, attributes: input.attributes as Prisma.InputJsonValue, imageFileId: input.imageFileId || null, shelfLifeMonths: input.shelfLifeMonths ?? null };
    const row = await this.prisma.$transaction(async (tx) => {
      if (existing) {
        const updated = await tx.martProduct.update({ where: { id: existing.id }, data: { ...data, stock } });
        if (stock !== existing.stock) await tx.martStockMove.create({ data: { productId: existing.id, delta: stock - existing.stock, reason: 'Edited in catalogue', actorUserId: user.id } });
        return updated;
      }
      const base = slugify(`${input.brand} ${input.name}`) || 'product';
      const taken = await tx.martProduct.count({ where: { slug: { startsWith: base } } });
      const created = await tx.martProduct.create({ data: { ...data, stock, orgId, slug: taken ? `${base}-${taken + 1}` : base, imageKey: cat.store.toLowerCase(), isDemo: org.isDemo } });
      if (stock) await tx.martStockMove.create({ data: { productId: created.id, delta: stock, reason: 'Opening stock', actorUserId: user.id } });
      return created;
    });
    await this.audit.log({ actorUserId: user.id, action: id ? 'mart.product_updated' : 'mart.product_added', entityType: 'MartProduct', entityId: row.id, orgId, metadata: { name: row.name, pricePaise: row.pricePaise, active: row.active } });
    return row;
  }

  async uploadImage(user: AuthUser, orgId: string, upload: UploadPayload) {
    await this.sellerOrg(user, orgId, 'STAFF');
    if (!['image/png', 'image/jpeg'].includes(upload.mime)) throw new BadRequestException('Upload a PNG or JPEG photo');
    const f = await this.storage.save(upload, { userId: user.id, orgId });
    return { fileId: f.id };
  }

  async adjustStock(user: AuthUser, id: string, delta: number, reason: string) {
    const p = await this.productForEdit(user, id);
    await this.sellerOrg(user, p.orgId, 'STAFF');
    return this.prisma.$transaction(async (tx) => {
      const n = await tx.martProduct.updateMany({ where: { id, stock: { gte: -delta } }, data: { stock: { increment: delta } } });
      if (n.count !== 1) throw new BadRequestException('Stock cannot go below zero');
      await tx.martStockMove.create({ data: { productId: id, delta, reason, actorUserId: user.id } });
      return tx.martProduct.findUniqueOrThrow({ where: { id } });
    });
  }

  async stockMoves(user: AuthUser, id: string) {
    await this.productForEdit(user, id);
    return this.prisma.martStockMove.findMany({ where: { productId: id }, orderBy: { at: 'desc' }, take: 50 });
  }

  /* ---------- seller orders ---------- */

  async sellerOrders(user: AuthUser, orgId: string, q: { status?: string; queue?: string }) {
    await this.sellerOrg(user, orgId, 'VIEWER', true);
    const queue: Record<string, MartOrderStatus[]> = { accept: ['PLACED'], pack: ['ACCEPTED'], ship: ['PACKED'], transit: ['SHIPPED'], open: ['PLACED', 'ACCEPTED', 'PACKED', 'SHIPPED'] };
    const statuses = q.queue && queue[q.queue] ? queue[q.queue] : q.status ? [q.status as MartOrderStatus] : undefined;
    const rows = await this.prisma.martOrder.findMany({ where: { orgId, ...(statuses ? { status: { in: statuses } } : {}) }, orderBy: { createdAt: statuses ? 'asc' : 'desc' }, include: orderInclude, take: 200 });
    const view = isSupport(user) && !user.memberships.some((o) => o.orgId === orgId) ? 'support' : 'seller';
    return rows.map((o) => this.present(o, view));
  }

  private async sellerOrder(user: AuthUser, id: string, min: 'VIEWER' | 'STAFF' = 'STAFF') {
    const o = await this.prisma.martOrder.findUnique({ where: { id }, include: orderInclude });
    if (!o) throw new NotFoundException('Order not found');
    requireOrgRole(user, o.orgId, min, { adminRead: min === 'VIEWER' });
    return o;
  }

  async sellerOrderDetail(user: AuthUser, id: string) {
    const o = await this.sellerOrder(user, id, 'VIEWER');
    const own = user.memberships.some((m) => m.orgId === o.orgId);
    if (own) await this.audit.log({ actorUserId: user.id, action: 'mart.order_viewed', entityType: 'MartOrder', entityId: o.id, orgId: o.orgId });
    return this.present(o, own ? 'seller' : 'support');
  }

  private async move(user: AuthUser, id: string, to: MartOrderStatus, data: Prisma.MartOrderUpdateManyMutationInput, label: string, note: string | undefined, memberMsg: string) {
    const o = await this.sellerOrder(user, id);
    if (!canMartTransition(o.status as never, to as never)) throw new BadRequestException(`An order that is ${o.status.toLowerCase()} cannot be marked ${to.toLowerCase()}`);
    await this.prisma.$transaction(async (tx) => {
      const n = await tx.martOrder.updateMany({ where: { id, status: o.status }, data: { ...data, status: to } });
      if (n.count !== 1) throw new ConflictException('This order has just changed. Refresh and try again.');
      await tx.martOrderEvent.create({ data: { orderId: id, label, note, actorUserId: user.id } });
      await this.audit.log({ actorUserId: user.id, action: `mart.order_${to.toLowerCase()}`, entityType: 'MartOrder', entityId: id, orgId: o.orgId }, tx);
      await this.notify.notifyUsers([o.userId], memberMsg, o.code, `/mart/tracking?order=${o.id}`, tx);
    });
    this.ping(o.userId, o.orgId, id);
    return { ok: true };
  }

  accept(user: AuthUser, id: string) {
    return this.move(user, id, 'ACCEPTED', { acceptedAt: new Date() }, 'Accepted by the seller', undefined, 'Your HNWmart order was accepted');
  }
  pack(user: AuthUser, id: string) {
    return this.move(user, id, 'PACKED', { packedAt: new Date() }, 'Packed', undefined, 'Your HNWmart order is packed');
  }
  ship(user: AuthUser, id: string, input: { courier: string; trackingNo: string; expectedOn?: Date | null }) {
    if (input.expectedOn && input.expectedOn.getTime() < Date.now() - DAY) throw new BadRequestException('Expected delivery cannot be in the past');
    return this.move(user, id, 'SHIPPED', { shippedAt: new Date(), courier: input.courier, trackingNo: input.trackingNo, expectedOn: input.expectedOn ?? null }, 'Shipped', `${input.courier} · ${input.trackingNo}`, 'Your HNWmart order has shipped');
  }

  /** The seller confirms delivery from the courier's proof, or the member confirms receipt. Payment waits for the return window. */
  private async markDelivered(o: OrderRow, actorUserId: string, by: 'seller' | 'member') {
    if (o.status !== 'SHIPPED') throw new BadRequestException('Only a shipped order can be marked delivered');
    const now = new Date();
    const after = settleAfter(now, o.items.map((i) => i.returnDays));
    await this.prisma.$transaction(async (tx) => {
      const n = await tx.martOrder.updateMany({ where: { id: o.id, status: 'SHIPPED' }, data: { status: 'DELIVERED', deliveredAt: now, settleAfter: after } });
      if (n.count !== 1) throw new ConflictException('This order has just changed. Refresh and try again.');
      await tx.martOrderEvent.create({ data: { orderId: o.id, label: 'Delivered', note: by === 'member' ? 'Confirmed by you.' : 'Confirmed by the seller from the courier’s delivery record.', actorUserId } });
      await this.audit.log({ actorUserId, action: 'mart.order_delivered', entityType: 'MartOrder', entityId: o.id, orgId: o.orgId, metadata: { by, settleAfter: after } }, tx);
      if (by === 'seller') await this.notify.notifyUsers([o.userId], 'HNWmart order delivered', `${o.code}. Not received? Tell us from the order page.`, `/mart/tracking?order=${o.id}`, tx);
      else await this.notify.notifyOrg(o.orgId, 'Member confirmed delivery', o.code, `/partner/${o.orgId}/seller/orders/${o.id}`, tx);
    });
    this.ping(o.userId, o.orgId, o.id);
    return { ok: true, settleAfter: after };
  }

  async sellerDelivered(user: AuthUser, id: string) {
    const o = await this.sellerOrder(user, id);
    return this.markDelivered(o, user.id, 'seller');
  }

  async memberReceived(user: AuthUser, id: string) {
    const o = await this.memberOrder(user, id);
    return this.markDelivered(o, user.id, 'member');
  }

  async reject(user: AuthUser, id: string, reason: string) {
    const o = await this.sellerOrder(user, id);
    if (o.status !== 'PLACED' && o.status !== 'ACCEPTED' && o.status !== 'PACKED') throw new BadRequestException('A shipped order cannot be declined');
    const to = o.status === 'PLACED' ? 'REJECTED' : 'CANCELLED';
    const co = await this.prisma.martCheckout.findUniqueOrThrow({ where: { id: o.checkoutId } });
    await this.prisma.$transaction(async (tx) => {
      await this.closeUnshipped(tx, o, to, reason, user.id);
      await this.audit.log({ actorUserId: user.id, action: 'mart.order_declined_by_seller', entityType: 'MartOrder', entityId: o.id, orgId: o.orgId, metadata: { reason } }, tx);
      await this.notify.notifyUsers([o.userId], 'The seller could not fulfil your order', `${o.code}. You get a full refund.`, `/mart/tracking?order=${o.id}`, tx);
    });
    if (co.gatewayRef) await this.gateway.refund(co.gatewayRef, o.totalPaise, `mart_reject_${o.id}`);
    this.ping(o.userId, o.orgId, o.id);
    return { ok: true };
  }

  /* ---------- returns ---------- */

  async sellerReturns(user: AuthUser, orgId: string) {
    await this.sellerOrg(user, orgId, 'VIEWER', true);
    return this.prisma.martReturn.findMany({ where: { order: { orgId } }, orderBy: [{ status: 'desc' }, { createdAt: 'desc' }], include: { item: { select: { name: true, unit: true, food: true, productId: true } }, order: { select: { id: true, code: true, deliveredAt: true } } }, take: 200 });
  }

  async decideReturn(user: AuthUser, id: string, input: { decision: 'APPROVED' | 'REJECTED'; restock: boolean; note?: string }) {
    const r = await this.prisma.martReturn.findUnique({ where: { id }, include: { item: true, order: { include: { checkout: true } } } });
    if (!r) throw new NotFoundException('Return not found');
    await this.sellerOrg(user, r.order.orgId, 'STAFF');
    if (r.status !== 'REQUESTED') throw new ConflictException('This return has already been decided');
    if (input.decision === 'APPROVED' && input.restock && (r.item.food || r.reason === 'DAMAGED' || r.reason === 'EXPIRED')) throw new BadRequestException('Damaged, expired and food items cannot go back into stock');
    const now = new Date();
    const it = r.item;
    const sellerValue = Math.round(((it.lineTotalPaise - it.sellerCouponSharePaise) * r.qty) / it.qty);
    const platformShare = sellerValue - r.amountPaise;
    await this.prisma.$transaction(async (tx) => {
      const n = await tx.martReturn.updateMany({ where: { id, status: 'REQUESTED' }, data: { status: input.decision, restocked: input.decision === 'APPROVED' && input.restock, decisionNote: input.note || null, decidedById: user.id, decidedAt: now } });
      if (n.count !== 1) throw new ConflictException('This return has already been decided');
      if (input.decision === 'APPROVED') {
        await tx.martOrderItem.update({ where: { id: it.id }, data: { returnedQty: { increment: r.qty } } });
        await tx.martOrder.update({ where: { id: r.orderId }, data: { refundedPaise: { increment: r.amountPaise } } });
        const entries = [{ account: ACCOUNTS.CUSTOMER_FUNDS_HELD, orgId: r.order.orgId, debitPaise: sellerValue }, { account: ACCOUNTS.GATEWAY_CLEARING, creditPaise: r.amountPaise }];
        if (platformShare > 0) entries.push({ account: ACCOUNTS.PROMOTION_EXPENSE, creditPaise: platformShare } as never);
        await this.ledger.post(tx, { kind: 'MART_RETURN_REFUNDED', memo: `${r.code} return on ${r.order.code}`, entries });
        if (input.decision === 'APPROVED' && input.restock) {
          await tx.martProduct.update({ where: { id: it.productId }, data: { stock: { increment: r.qty } } });
          await tx.martStockMove.create({ data: { productId: it.productId, delta: r.qty, reason: `Return ${r.code} restocked`, orderId: r.orderId, actorUserId: user.id } });
        }
      }
      await tx.martOrderEvent.create({ data: { orderId: r.orderId, label: input.decision === 'APPROVED' ? 'Return approved' : 'Return declined', note: input.decision === 'APPROVED' ? `Refund ₹${(r.amountPaise / 100).toFixed(2)}` : input.note, actorUserId: user.id } });
      await this.audit.log({ actorUserId: user.id, action: `mart.return_${input.decision.toLowerCase()}`, entityType: 'MartReturn', entityId: id, orgId: r.order.orgId, metadata: { amountPaise: r.amountPaise } }, tx);
      await this.notify.notifyUsers([r.userId], input.decision === 'APPROVED' ? 'Return approved' : 'Return declined', input.decision === 'APPROVED' ? `${r.code}: ₹${(r.amountPaise / 100).toFixed(2)} refunded` : `${r.code}: ${input.note}`, `/mart/returns`, tx);
    });
    if (input.decision === 'APPROVED' && r.order.checkout.gatewayRef) await this.gateway.refund(r.order.checkout.gatewayRef, r.amountPaise, `mart_return_${r.id}`);
    return { ok: true };
  }

  /* ---------- promotions ---------- */

  async sellerCoupons(user: AuthUser, orgId: string) {
    await this.sellerOrg(user, orgId, 'VIEWER', true);
    return this.prisma.martCoupon.findMany({ where: { orgId }, orderBy: { createdAt: 'desc' } });
  }

  async saveCoupon(user: AuthUser, orgId: string | null, input: MartCouponInput, id?: string) {
    if (orgId) await this.sellerOrg(user, orgId, 'ADMIN');
    try {
      const data = { ...input, maxDiscountPaise: input.maxDiscountPaise ?? null, startsAt: input.startsAt ?? null, endsAt: input.endsAt ?? null, usageLimit: input.usageLimit ?? null };
      let row;
      if (id) {
        const c = await this.prisma.martCoupon.findFirst({ where: { id, orgId } });
        if (!c) throw new NotFoundException('Coupon not found');
        if (c.usedCount > 0 && (c.code !== input.code || c.kind !== input.kind || c.value !== input.value)) throw new BadRequestException('A coupon that has been used cannot change its code or value. Create a new one.');
        row = await this.prisma.martCoupon.update({ where: { id }, data });
      } else {
        const org = orgId ? await this.prisma.organization.findUniqueOrThrow({ where: { id: orgId } }) : null;
        row = await this.prisma.martCoupon.create({ data: { ...data, orgId, createdById: user.id, isDemo: org?.isDemo ?? false } });
      }
      await this.audit.log({ actorUserId: user.id, action: id ? 'mart.coupon_updated' : 'mart.coupon_created', entityType: 'MartCoupon', entityId: row.id, orgId: orgId ?? undefined, metadata: { code: row.code, kind: row.kind, value: row.value, fundedBy: orgId ? 'SELLER' : 'HNW' } });
      return row;
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') throw new ConflictException('That coupon code is already taken');
      throw e;
    }
  }

  /* ---------- settlements, analytics, reviews ---------- */

  async settlements(user: AuthUser, orgId: string) {
    await this.sellerOrg(user, orgId, 'ADMIN', true);
    const rows = await this.prisma.martOrder.findMany({ where: { orgId, status: 'DELIVERED' }, orderBy: { deliveredAt: 'desc' }, include: { items: true, returns: { where: { status: 'REQUESTED' }, select: { id: true } } }, take: 200 });
    const settings = await this.settings();
    const lines = rows.map((o) => {
      const est = this.settlementFor(o, settings);
      return { id: o.id, code: o.code, deliveredAt: o.deliveredAt, settleAfter: o.settleAfter, settledAt: o.settledAt, openReturns: o.returns.length, refundedPaise: o.refundedPaise, ...est, sellerNetPaise: o.sellerNetPaise ?? est.sellerNet };
    });
    const sum = (f: (l: (typeof lines)[number]) => boolean) => lines.filter(f).reduce((s, l) => s + l.sellerNetPaise, 0);
    const now = Date.now();
    const payable = await this.prisma.ledgerEntry.aggregate({ where: { account: ACCOUNTS.PROVIDER_PAYABLE, orgId }, _sum: { creditPaise: true, debitPaise: true } });
    return {
      totals: {
        settledPaise: sum((l) => !!l.settledAt),
        dueNowPaise: sum((l) => !l.settledAt && !!l.settleAfter && l.settleAfter.getTime() <= now && !l.openReturns),
        inReturnWindowPaise: sum((l) => !l.settledAt && (!l.settleAfter || l.settleAfter.getTime() > now || l.openReturns > 0)),
        payableBalancePaise: (payable._sum.creditPaise ?? 0) - (payable._sum.debitPaise ?? 0),
      },
      rates: { commissionBps: (await this.prisma.organization.findUniqueOrThrow({ where: { id: orgId } })).platformFeeBps, tcsBps: settings.tcsBps, tdsBps: settings.tdsBps },
      lines,
      note: 'Payouts to your bank start once HNW connects its payment provider. Until then amounts are recorded in HNW’s ledger.',
    };
  }

  /** What the seller earns on the items not returned. */
  private settlementFor(o: { goodsPaise: number; sellerCouponPaise: number; shippingPaise: number; commissionBps: number; tcsBps: number; tdsBps: number; items: Array<{ qty: number; returnedQty: number; lineTotalPaise: number; sellerCouponSharePaise: number; gstRateBps: number }> }, _s?: MartSettings) {
    let sellerValue = 0;
    let taxable = 0;
    for (const it of o.items) {
      const keep = it.qty - it.returnedQty;
      const v = Math.round(((it.lineTotalPaise - it.sellerCouponSharePaise) * keep) / it.qty);
      sellerValue += v;
      taxable += taxableValue(v, it.gstRateBps);
    }
    const s = martSettlement({ sellerValuePaise: sellerValue, shippingPaise: o.shippingPaise, taxablePaise: taxable, commissionBps: o.commissionBps, tcsBps: o.tcsBps, tdsBps: o.tdsBps });
    return { sellerValuePaise: sellerValue, taxablePaise: taxable, ...s };
  }

  /** Settles delivered orders whose return window has closed and that have no open return. Run by HNW admins (and later on a schedule). */
  async settleDue(user: AuthUser) {
    const now = new Date();
    const due = await this.prisma.martOrder.findMany({ where: { status: 'DELIVERED', settledAt: null, settleAfter: { lte: now }, returns: { none: { status: 'REQUESTED' } } }, include: { items: true } });
    let count = 0;
    let paid = 0;
    for (const o of due) {
      const s = this.settlementFor(o);
      const held = s.sellerValuePaise + o.shippingPaise;
      await this.prisma.$transaction(async (tx) => {
        const n = await tx.martOrder.updateMany({ where: { id: o.id, settledAt: null }, data: { settledAt: now, sellerNetPaise: s.sellerNet } });
        if (n.count !== 1) return;
        const entries = [
          { account: ACCOUNTS.CUSTOMER_FUNDS_HELD, orgId: o.orgId, debitPaise: held },
          { account: ACCOUNTS.PROVIDER_PAYABLE, orgId: o.orgId, creditPaise: s.sellerNet },
          { account: ACCOUNTS.COMMISSION_REVENUE, creditPaise: s.platformFee },
          { account: ACCOUNTS.GST_OUTPUT, creditPaise: s.gst },
          { account: ACCOUNTS.GST_TCS_PAYABLE, creditPaise: s.tcs },
          { account: ACCOUNTS.TDS_PAYABLE, creditPaise: s.tds },
        ].filter((e) => (e.debitPaise ?? 0) + (e.creditPaise ?? 0) > 0);
        await this.ledger.post(tx, { kind: 'MART_SETTLED', memo: `${o.code} settled after return window`, entries });
        await tx.martOrderEvent.create({ data: { orderId: o.id, label: 'Seller paid', note: 'Return window closed', actorUserId: user.id } });
        await this.audit.log({ actorUserId: user.id, action: 'mart.order_settled', entityType: 'MartOrder', entityId: o.id, orgId: o.orgId, metadata: s }, tx);
        count += 1;
        paid += s.sellerNet;
      });
    }
    return { settled: count, sellerNetPaise: paid };
  }

  async analytics(user: AuthUser, orgId: string) {
    await this.sellerOrg(user, orgId, 'VIEWER', true);
    const months = lastMonths(6);
    const since = new Date(`${months[0]}-01T00:00:00Z`);
    const [orders, items, ratings, wishes, returns] = await Promise.all([
      this.prisma.martOrder.findMany({ where: { orgId, createdAt: { gte: since } }, select: { status: true, createdAt: true, goodsPaise: true, sellerCouponPaise: true, state: true } }),
      this.prisma.martOrderItem.groupBy({ by: ['productId', 'name'], where: { order: { orgId, status: { notIn: ['CANCELLED', 'REJECTED'] } } }, _sum: { qty: true, lineTotalPaise: true }, orderBy: { _sum: { lineTotalPaise: 'desc' } }, take: 8 }),
      this.prisma.martReview.groupBy({ by: ['rating'], where: { orgId, hidden: false }, _count: true }),
      this.prisma.martWishlist.count({ where: { product: { orgId } } }),
      this.prisma.martReturn.groupBy({ by: ['reason'], where: { order: { orgId } }, _count: true }),
    ]);
    const good = orders.filter((o) => o.status !== 'CANCELLED' && o.status !== 'REJECTED');
    return {
      monthly: months.map((m) => {
        const os = good.filter((o) => monthKey(o.createdAt) === m);
        return { month: m, orders: os.length, salesRupees: Math.round(os.reduce((s, o) => s + o.goodsPaise - o.sellerCouponPaise, 0) / 100) };
      }),
      topProducts: items.map((i) => ({ productId: i.productId, name: i.name, units: i._sum.qty ?? 0, salesPaise: i._sum.lineTotalPaise ?? 0 })),
      ratings: [5, 4, 3, 2, 1].map((r) => ({ rating: r, count: ratings.find((x) => x.rating === r)?._count ?? 0 })),
      byState: Object.entries(good.reduce<Record<string, number>>((a, o) => ({ ...a, [o.state ?? 'Unknown']: (a[o.state ?? 'Unknown'] ?? 0) + 1 }), {})).map(([state, orders]) => ({ state, orders })).sort((a, b) => b.orders - a.orders).slice(0, 6),
      cancelRate: orders.length ? Math.round(((orders.length - good.length) * 100) / orders.length) : 0,
      wishlistAdds: wishes,
      returnsByReason: returns.map((r) => ({ reason: r.reason, count: r._count })),
    };
  }

  async sellerReviews(user: AuthUser, orgId: string) {
    await this.sellerOrg(user, orgId, 'VIEWER', true);
    const rows = await this.prisma.martReview.findMany({ where: { orgId }, orderBy: { createdAt: 'desc' }, include: { product: { select: { id: true, name: true } }, user: { select: { name: true } } }, take: 200 });
    return rows.map((r) => ({ ...r, user: undefined, userId: undefined, author: shortName(r.user.name) }));
  }

  async reply(user: AuthUser, id: string, text: string) {
    const r = await this.prisma.martReview.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('Review not found');
    await this.sellerOrg(user, r.orgId, 'STAFF');
    await this.prisma.martReview.update({ where: { id }, data: { sellerReply: text, repliedAt: new Date() } });
    await this.notify.notifyUsers([r.userId], 'The seller replied to your review', r.title, `/mart/reviews?product=${r.productId}`);
    return { ok: true };
  }

  /* ============================== admin ============================== */

  async adminSellers() {
    const since = new Date(Date.now() - 30 * DAY);
    const orgs = await this.prisma.organization.findMany({ where: { type: 'SELLER' }, include: { _count: { select: { martProducts: true } } }, orderBy: { displayName: 'asc' } });
    const sales = await this.prisma.martOrder.groupBy({ by: ['orgId'], where: { status: { notIn: ['CANCELLED', 'REJECTED'] }, createdAt: { gte: since } }, _sum: { goodsPaise: true }, _count: true });
    const down = await this.prisma.martProduct.groupBy({ by: ['orgId'], where: { takenDownAt: { not: null } }, _count: true });
    const out = [];
    for (const o of orgs) {
      const check = await this.compliance.orgCheck(o as Organization);
      const s = sales.find((x) => x.orgId === o.id);
      out.push({ id: o.id, displayName: o.displayName, city: o.city, state: o.state, verificationStatus: o.verificationStatus, commissionBps: o.platformFeeBps, ratingAvg: o.ratingAvg, ratingCount: o.ratingCount, products: o._count.martProducts, takenDown: down.find((d) => d.orgId === o.id)?._count ?? 0, sales30Paise: s?._sum.goodsPaise ?? 0, orders30: s?._count ?? 0, licencesOk: check.ok, problems: check.problems, fssai: await this.hasFssai(o.id), isDemo: o.isDemo });
    }
    return out;
  }

  async setCommission(user: AuthUser, orgId: string, bps: number, reason: string) {
    const org = await this.prisma.organization.findFirst({ where: { id: orgId, type: 'SELLER' } });
    if (!org) throw new NotFoundException('Seller not found');
    await this.prisma.organization.update({ where: { id: orgId }, data: { platformFeeBps: bps } });
    await this.audit.log({ actorUserId: user.id, action: 'mart.commission_changed', entityType: 'Organization', entityId: orgId, orgId, metadata: { from: org.platformFeeBps, to: bps, reason } });
    await this.notify.notifyOrg(orgId, 'HNW commission updated', `New orders use ${(bps / 100).toFixed(2)}%. Orders already placed keep their rate.`, `/partner/${orgId}/seller/settlements`);
    return { ok: true, commissionBps: bps };
  }

  async adminProducts(q: { q?: string; status?: string; page?: number }) {
    const page = Math.max(1, q.page ?? 1);
    const term = (q.q ?? '').trim();
    const where: Prisma.MartProductWhereInput = { ...(q.status === 'down' ? { takenDownAt: { not: null } } : {}), ...(term ? { OR: [{ name: { contains: term, mode: 'insensitive' } }, { brand: { contains: term, mode: 'insensitive' } }, { org: { displayName: { contains: term, mode: 'insensitive' } } }] } : {}) };
    const [total, items] = await Promise.all([this.prisma.martProduct.count({ where }), this.prisma.martProduct.findMany({ where, orderBy: [{ takenDownAt: { sort: 'desc', nulls: 'last' } }, { updatedAt: 'desc' }], skip: (page - 1) * 50, take: 50, include: { org: { select: { displayName: true } } } })]);
    return { total, page, items };
  }

  async takedown(user: AuthUser, id: string, reason: string, restore = false) {
    const p = await this.prisma.martProduct.findUnique({ where: { id } });
    if (!p) throw new NotFoundException('Product not found');
    await this.prisma.$transaction(async (tx) => {
      await tx.martProduct.update({ where: { id }, data: restore ? { takenDownAt: null, takedownReason: null } : { takenDownAt: new Date(), takedownReason: reason } });
      if (!restore) await tx.martCartItem.deleteMany({ where: { productId: id } });
      await this.audit.log({ actorUserId: user.id, action: restore ? 'mart.product_restored' : 'mart.product_taken_down', entityType: 'MartProduct', entityId: id, orgId: p.orgId, metadata: { reason, name: p.name } }, tx);
      await this.notify.notifyOrg(p.orgId, restore ? 'Product restored by HNW' : 'Product taken down by HNW', `${p.name}: ${reason}`, `/partner/${p.orgId}/seller/catalogue`, tx);
    });
    return { ok: true };
  }

  async hideReview(user: AuthUser, id: string, reason: string) {
    const r = await this.prisma.martReview.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('Review not found');
    await this.prisma.$transaction(async (tx) => {
      await tx.martReview.update({ where: { id }, data: { hidden: true, hiddenReason: reason } });
      await this.refreshRatings(tx, r.productId, r.orgId);
      await this.audit.log({ actorUserId: user.id, action: 'mart.review_hidden', entityType: 'MartReview', entityId: id, orgId: r.orgId, metadata: { reason } }, tx);
    });
    return { ok: true };
  }

  async adminCoupons() {
    return this.prisma.martCoupon.findMany({ where: { orgId: null }, orderBy: { createdAt: 'desc' } });
  }

  /** HNWmart orders for HNW staff: progress and money only, never addresses. */
  async adminOrders(status?: string) {
    const rows = await this.prisma.martOrder.findMany({ where: status ? { status: status as MartOrderStatus } : {}, orderBy: { createdAt: 'desc' }, take: 100, include: { org: { select: { displayName: true } }, _count: { select: { items: true } } } });
    const now = Date.now();
    return rows.map((o) => ({ id: o.id, code: o.code, status: o.status, seller: o.org.displayName, items: o._count.items, totalPaise: o.totalPaise, refundedPaise: o.refundedPaise, platformCouponPaise: o.platformCouponPaise, commissionBps: o.commissionBps, city: o.city, createdAt: o.createdAt, settledAt: o.settledAt, settleDue: !o.settledAt && !!o.settleAfter && o.settleAfter.getTime() <= now, isDemo: o.isDemo }));
  }
}

function shortName(name: string) {
  const parts = name.replace(/\(.*?\)/g, '').trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0];
}
