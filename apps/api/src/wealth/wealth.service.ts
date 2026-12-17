import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { FinanceApplication, FinancialProduct, InsurancePolicy, Organization, Prisma } from '@prisma/client';
import { z } from 'zod';
import {
  APP_OPEN,
  PARTNER_REGULATOR,
  REQUIRED_DOCS,
  WEALTH_LIMITS,
  ageFrom,
  advisorBookingSchema,
  applicationSchema,
  canMove,
  claimSchema,
  externalPolicySchema,
  financeDocSchema,
  financialProfileSchema,
  goalSchema,
  indicativeEligibility,
  leadSchema,
  maskPan,
  monthlyToGoal,
  renewalDue,
  type AppStatus,
  type FinancialProfile,
  type PartnerKind,
  type ProductCategory,
  type ProductInput,
} from '@hnw/validation';
import { PrismaService, type Tx } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { NotificationsService } from '../common/notifications.service';
import { StorageService } from '../storage/storage.service';
import { nextSequence } from '../common/counters';
import { decryptJson, encryptJson } from '../common/crypto';
import type { AuthUser } from '../common/auth.decorators';

const DAY = 86_400_000;
type AppInput = z.infer<typeof applicationSchema>;
export interface Applicant {
  fullName: string; pan: string; aadhaarLast4?: string; addressLine: string; pincode: string; purpose?: string; hospitalName?: string; nominee?: string;
  phone: string | null; email: string; age: number | null; profile: FinancialProfile | null; sumInsuredPaise?: number;
}
export interface PolicyDetails { insurerName: string; policyNumber: string; planName?: string; sumInsuredPaise: number; premiumPaise: number; nominee?: string; holder?: string }
export interface ClaimDetails { hospitalName: string; admissionDate: string; dischargeDate?: string; reason: string; holder?: string }
export interface HistoryItem { at: string; status: string; by: 'MEMBER' | 'PARTNER' | 'SYSTEM'; note?: string }
export const pushHistory = (h: Prisma.JsonValue, item: Omit<HistoryItem, 'at'>) => [...((h as unknown as HistoryItem[]) ?? []), { at: new Date().toISOString(), ...item }] as unknown as Prisma.InputJsonValue;

type ProductWithOrg = FinancialProduct & { org: Organization & { financeProfile: { kind: string; regulator: string; registrationNo: string; grievanceOfficer: string; grievanceEmail: string; grievancePhone: string; website: string | null } | null } };

export function presentProduct(p: ProductWithOrg) {
  const d = p.details as unknown as ProductInput;
  return {
    id: p.id, code: p.code, category: p.category as ProductCategory, subtype: p.subtype, name: p.name, summary: p.summary, status: p.status, reviewNote: p.reviewNote,
    details: d, isDemo: p.isDemo, liveAt: p.liveAt,
    partner: { id: p.org.id, name: p.org.displayName, city: p.org.city, kind: p.org.financeProfile?.kind ?? null, regulator: p.org.financeProfile?.regulator ?? null, registrationNo: p.org.financeProfile?.registrationNo ?? null, grievanceOfficer: p.org.financeProfile?.grievanceOfficer ?? null, grievanceEmail: p.org.financeProfile?.grievanceEmail ?? null, grievancePhone: p.org.financeProfile?.grievancePhone ?? null, website: p.org.financeProfile?.website ?? null },
  };
}
const PRODUCT_INCLUDE = { org: { include: { financeProfile: true } } } as const;
/** Live products from verified partners only. */
export const LIVE_WHERE: Prisma.FinancialProductWhereInput = { status: 'LIVE', org: { verificationStatus: 'VERIFIED', type: 'FINANCIAL_PARTNER' } };

@Injectable()
export class WealthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
    private readonly storage: StorageService,
  ) {}

  /** Offers older than 7 days and leads older than 30 days lapse. */
  async sweep(where: { userId?: string; orgId?: string } = {}) {
    const now = new Date();
    const stale = await this.prisma.financeApplication.findMany({ where: { ...where, status: 'OFFERED', offerExpiresAt: { lt: now } }, select: { id: true, history: true } });
    for (const a of stale) await this.prisma.financeApplication.update({ where: { id: a.id }, data: { status: 'EXPIRED', history: pushHistory(a.history, { status: 'EXPIRED', by: 'SYSTEM', note: 'The offer was not accepted within 7 days.' }) } });
    await this.prisma.financeLead.updateMany({ where: { ...where, status: { in: ['NEW', 'CONTACTED'] }, expiresAt: { lt: now } }, data: { status: 'EXPIRED' } });
  }

  /* ================================================================ profile */

  private async me(user: AuthUser) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { id: true, name: true, email: true, phone: true, phoneVerifiedAt: true, dateOfBirth: true } });
    return { ...u, age: ageFrom(u.dateOfBirth) };
  }

  async readProfile(userId: string): Promise<FinancialProfile | null> {
    const r = await this.prisma.financeProfile.findUnique({ where: { userId } });
    return r ? decryptJson<FinancialProfile>(r.cipher) : null;
  }

  async profile(user: AuthUser) {
    const [me, profile, row] = await Promise.all([this.me(user), this.readProfile(user.id), this.prisma.financeProfile.findUnique({ where: { userId: user.id }, select: { updatedAt: true } })]);
    return { profile, updatedAt: row?.updatedAt ?? null, age: me.age, hasDob: !!me.dateOfBirth, phoneVerified: !!me.phoneVerifiedAt };
  }

  async saveProfile(user: AuthUser, input: FinancialProfile) {
    const cipher = encryptJson(input);
    await this.prisma.financeProfile.upsert({ where: { userId: user.id }, create: { userId: user.id, cipher }, update: { cipher } });
    await this.audit.log({ actorUserId: user.id, action: 'wealth.profile_saved', entityType: 'FinanceProfile', entityId: user.id });
    return this.profile(user);
  }

  /* ================================================================ catalogue */

  async dashboard(user: AuthUser) {
    await this.sweep({ userId: user.id });
    const [profile, goals, apps, policies, events, counts, leads, bookings] = await Promise.all([
      this.readProfile(user.id),
      this.prisma.savingsGoal.findMany({ where: { userId: user.id, status: 'ACTIVE' }, orderBy: { targetDate: 'asc' } }),
      this.prisma.financeApplication.findMany({ where: { userId: user.id }, include: { product: { include: PRODUCT_INCLUDE } }, orderBy: { updatedAt: 'desc' }, take: 5 }),
      this.prisma.insurancePolicy.findMany({ where: { userId: user.id, status: 'ACTIVE' } }),
      this.prisma.financeEvent.findMany({ where: { userId: user.id }, orderBy: { at: 'desc' }, take: 5 }),
      this.prisma.financialProduct.groupBy({ by: ['category'], where: LIVE_WHERE, _count: true }),
      this.prisma.financeLead.count({ where: { userId: user.id, status: { in: ['NEW', 'CONTACTED'] } } }),
      this.prisma.advisorBooking.count({ where: { userId: user.id, status: { in: ['REQUESTED', 'CONFIRMED'] } } }),
    ]);
    const cover = policies.map((p) => ({ kind: p.kind, ...decryptJson<PolicyDetails>(p.cipher), endDate: p.endDate }));
    const orgNames = await this.orgNames(events.map((e) => e.orgId));
    return {
      hasProfile: !!profile,
      foirPct: profile && profile.monthlyIncomePaise ? Math.round((profile.existingEmiPaise / profile.monthlyIncomePaise) * 100) : null,
      goals: goals.map((g) => this.presentGoal(g)),
      saved: goals.reduce((s, g) => s + g.savedPaise, 0),
      target: goals.reduce((s, g) => s + g.targetPaise, 0),
      openApplications: apps.filter((a) => APP_OPEN.includes(a.status as AppStatus)).length,
      recentApplications: apps.map((a) => this.presentApp(a, false)),
      cover: {
        health: cover.filter((c) => c.kind === 'HEALTH').reduce((s, c) => s + c.sumInsuredPaise, 0),
        life: cover.filter((c) => c.kind === 'TERM_LIFE').reduce((s, c) => s + c.sumInsuredPaise, 0),
        policies: policies.length,
        renewalsDue: cover.filter((c) => renewalDue(c.endDate).due).length,
      },
      events: events.map((e) => ({ ...e, partner: orgNames.get(e.orgId) ?? '' })),
      live: Object.fromEntries(counts.map((c) => [c.category, c._count])),
      activeLeads: leads,
      activeBookings: bookings,
    };
  }

  private async orgNames(ids: string[]) {
    const orgs = await this.prisma.organization.findMany({ where: { id: { in: [...new Set(ids)] } }, select: { id: true, displayName: true } });
    return new Map(orgs.map((o) => [o.id, o.displayName]));
  }

  async partners() {
    const orgs = await this.prisma.organization.findMany({
      where: { type: 'FINANCIAL_PARTNER', verificationStatus: 'VERIFIED', financeProfile: { isNot: null } },
      include: { financeProfile: true, financeProducts: { where: { status: 'LIVE' }, select: { category: true } } },
      orderBy: { displayName: 'asc' },
    });
    return orgs.map((o) => ({
      id: o.id, name: o.displayName, city: o.city, state: o.state, isDemo: o.isDemo,
      kind: o.financeProfile!.kind, regulator: o.financeProfile!.regulator, registrationNo: o.financeProfile!.registrationNo,
      grievanceOfficer: o.financeProfile!.grievanceOfficer, grievanceEmail: o.financeProfile!.grievanceEmail, grievancePhone: o.financeProfile!.grievancePhone,
      website: o.financeProfile!.website, about: o.financeProfile!.about,
      categories: [...new Set(o.financeProducts.map((p) => p.category))], products: o.financeProducts.length,
    }));
  }

  async products(q: { category?: string; subtype?: string; q?: string; partner?: string }) {
    const where: Prisma.FinancialProductWhereInput = { ...LIVE_WHERE };
    if (q.category) where.category = q.category;
    if (q.subtype) where.subtype = q.subtype;
    if (q.partner) where.orgId = q.partner;
    if (q.q) where.OR = [{ name: { contains: q.q, mode: 'insensitive' } }, { summary: { contains: q.q, mode: 'insensitive' } }, { org: { displayName: { contains: q.q, mode: 'insensitive' } } }];
    const rows = await this.prisma.financialProduct.findMany({ where, include: PRODUCT_INCLUDE, orderBy: [{ minRateBps: 'asc' }, { name: 'asc' }] });
    return rows.map(presentProduct);
  }

  async product(code: string) {
    const p = await this.prisma.financialProduct.findFirst({ where: { ...LIVE_WHERE, code: code.toUpperCase() }, include: PRODUCT_INCLUDE });
    if (!p) throw new NotFoundException('This product isn’t available on HNW right now.');
    return presentProduct(p);
  }

  async eligibility(user: AuthUser, code: string, amountPaise?: number, tenureMonths?: number) {
    const p = await this.product(code);
    const [profile, me] = await Promise.all([this.readProfile(user.id), this.me(user)]);
    const d = p.details;
    const r = indicativeEligibility({ ...d, subtype: d.subtype, employmentTypes: d.employmentTypes ?? [] }, profile, me.age, amountPaise, tenureMonths);
    return { ...r, product: p, note: 'This is an indicative check, not an approval. Only the lender decides, after its own checks.' };
  }

  /* ================================================================ applications */

  private presentApp(a: FinanceApplication & { product: ProductWithOrg; documents?: { id: string; kind: string; status: string; note: string | null; createdAt: Date }[] }, full = true) {
    const applicant = full ? decryptJson<Applicant>(a.cipher) : null;
    return {
      id: a.id, code: a.code, status: a.status, category: a.category, amountPaise: a.amountPaise, tenureMonths: a.tenureMonths,
      offer: a.offer, completion: a.completion, offerExpiresAt: a.offerExpiresAt, completedAt: a.completedAt, createdAt: a.createdAt, updatedAt: a.updatedAt,
      history: a.history, product: presentProduct(a.product),
      applicant: applicant && { ...applicant, pan: maskPan(applicant.pan) },
      healthShared: !!a.healthCipher,
      documents: a.documents?.map((d) => ({ id: d.id, kind: d.kind, status: d.status, note: d.note, createdAt: d.createdAt })),
      requiredDocs: REQUIRED_DOCS[a.category as ProductCategory] ?? [],
    };
  }

  async apply(user: AuthUser, input: AppInput) {
    const product = await this.prisma.financialProduct.findFirst({ where: { ...LIVE_WHERE, id: input.productId }, include: PRODUCT_INCLUDE });
    if (!product) throw new NotFoundException('This product isn’t available on HNW right now.');
    const cat = product.category as ProductCategory;
    if (cat === 'INVESTMENT' || cat === 'ADVISORY') throw new BadRequestException('Ask the partner to contact you for this product instead.');
    const me = await this.me(user);
    if (me.age == null) throw new BadRequestException('Add your date of birth in your profile first.');
    if (me.age < WEALTH_LIMITS.minAge) throw new ForbiddenException('Financial products are for adults (18 and over) only.');
    if (!me.phoneVerifiedAt) throw new ForbiddenException('Verify your mobile number first, so the partner can reach you.');
    const d = product.details as unknown as ProductInput;
    if (cat === 'LOAN') {
      if (!input.amountPaise || !input.tenureMonths) throw new BadRequestException('Choose an amount and tenure.');
      if ((d.minAmountPaise != null && input.amountPaise < d.minAmountPaise) || (d.maxAmountPaise != null && input.amountPaise > d.maxAmountPaise)) throw new BadRequestException('The amount is outside this loan’s range.');
      if ((d.minTenureMonths != null && input.tenureMonths < d.minTenureMonths) || (d.maxTenureMonths != null && input.tenureMonths > d.maxTenureMonths)) throw new BadRequestException('The tenure is outside this loan’s range.');
    }
    if (cat === 'INSURANCE' && (!input.sumInsuredPaise || !d.sumInsuredOptionsPaise.includes(input.sumInsuredPaise))) throw new BadRequestException('Choose one of the sum-insured options.');
    if (product.subtype === 'MEDICAL' && !input.hospitalName) throw new BadRequestException('Name the hospital for a medical loan.');
    const profile = await this.readProfile(user.id);
    if (!profile) throw new BadRequestException('Complete your financial profile first.');

    const applicant: Applicant = {
      fullName: input.fullName, pan: input.pan, aadhaarLast4: input.aadhaarLast4 || undefined, addressLine: input.addressLine, pincode: input.pincode,
      purpose: input.purpose || undefined, hospitalName: input.hospitalName || undefined, nominee: input.nominee || undefined,
      phone: me.phone, email: me.email, age: me.age, profile, sumInsuredPaise: cat === 'INSURANCE' ? input.sumInsuredPaise : undefined,
    };
    // A health declaration goes to the insurer only, and only if the member chose to send it.
    const health = cat === 'INSURANCE' && input.shareHealthDeclaration ? { answers: input.healthDeclaration ?? {}, details: input.healthDetails || undefined } : null;

    const app = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'finapp:' + user.id}))`;
      const open = await tx.financeApplication.findMany({ where: { userId: user.id, status: { in: APP_OPEN } }, select: { productId: true } });
      if (open.length >= WEALTH_LIMITS.maxOpenApplications) throw new ConflictException(`You can have at most ${WEALTH_LIMITS.maxOpenApplications} open applications. Withdraw one first.`);
      if (open.some((o) => o.productId === product.id)) throw new ConflictException('You already have an open application for this product.');
      const seq = await nextSequence(tx, 'finance-application');
      const consent = await tx.consentRecord.create({ data: { userId: user.id, purpose: 'FINANCE_SHARE', version: `v1:${product.orgId}`, granted: true } });
      const row = await tx.financeApplication.create({
        data: {
          code: `FA${String(seq).padStart(6, '0')}`, userId: user.id, orgId: product.orgId, productId: product.id, category: cat,
          cipher: encryptJson(applicant), healthCipher: health ? encryptJson(health) : null,
          amountPaise: cat === 'LOAN' ? input.amountPaise : cat === 'INSURANCE' ? input.sumInsuredPaise : null, tenureMonths: cat === 'LOAN' ? input.tenureMonths : null,
          history: [{ at: new Date().toISOString(), status: 'SUBMITTED', by: 'MEMBER', note: `Details shared with ${product.org.displayName} (consent ${consent.id.slice(-6)}).` }],
        },
        include: { product: { include: PRODUCT_INCLUDE }, documents: true },
      });
      await this.audit.log({ actorUserId: user.id, action: 'wealth.application_submitted', entityType: 'FinanceApplication', entityId: row.id, orgId: product.orgId, metadata: { code: row.code, product: product.code, healthShared: !!health } }, tx);
      await this.notify.notifyOrg(product.orgId, `New application ${row.code}`, `${SUBTYPE(product.subtype)} application received through HNW.`, `/portal/finance-partner/applications?id=${row.id}`, tx);
      return row;
    });
    return this.presentApp(app);
  }

  async applications(user: AuthUser) {
    await this.sweep({ userId: user.id });
    const rows = await this.prisma.financeApplication.findMany({ where: { userId: user.id }, include: { product: { include: PRODUCT_INCLUDE }, documents: true }, orderBy: { createdAt: 'desc' } });
    return rows.map((a) => this.presentApp(a, false));
  }

  private async ownApp(user: AuthUser, id: string) {
    const a = await this.prisma.financeApplication.findFirst({ where: { OR: [{ id }, { code: id.toUpperCase() }], userId: user.id }, include: { product: { include: PRODUCT_INCLUDE }, documents: true } });
    if (!a) throw new NotFoundException('Application not found');
    return a;
  }

  async application(user: AuthUser, id: string) {
    await this.sweep({ userId: user.id });
    return this.presentApp(await this.ownApp(user, id));
  }

  async act(user: AuthUser, id: string, action: 'WITHDRAW' | 'ACCEPT' | 'DECLINE' | 'RESPOND', note?: string) {
    await this.sweep({ userId: user.id });
    const a = await this.ownApp(user, id);
    const to: AppStatus = action === 'WITHDRAW' ? 'WITHDRAWN' : action === 'ACCEPT' ? 'ACCEPTED' : action === 'DECLINE' ? 'DECLINED' : 'SUBMITTED';
    if (!canMove('MEMBER', a.status as AppStatus, to)) throw new BadRequestException(a.status === 'EXPIRED' ? 'This offer has expired. You can apply again.' : 'This can’t be done at this stage.');
    if (action === 'RESPOND' && (!note || note.trim().length < 3)) throw new BadRequestException('Add a short reply for the partner.');
    const updated = await this.prisma.financeApplication.update({
      where: { id: a.id },
      data: { status: to, history: pushHistory(a.history, { status: to, by: 'MEMBER', note: note?.trim() || undefined }) },
      include: { product: { include: PRODUCT_INCLUDE }, documents: true },
    });
    if (action === 'WITHDRAW') await this.prisma.consentRecord.create({ data: { userId: user.id, purpose: 'FINANCE_SHARE', version: `v1:${a.orgId}`, granted: false } });
    await this.audit.log({ actorUserId: user.id, action: `wealth.application_${action.toLowerCase()}`, entityType: 'FinanceApplication', entityId: a.id, orgId: a.orgId });
    const verb = { WITHDRAW: 'withdrew', ACCEPT: 'accepted your offer on', DECLINE: 'declined your offer on', RESPOND: 'replied on' }[action];
    await this.notify.notifyOrg(a.orgId, `Application ${a.code} updated`, `The applicant ${verb} ${a.code}.`, `/portal/finance-partner/applications?id=${a.id}`);
    return this.presentApp(updated);
  }

  async uploadDoc(user: AuthUser, id: string, input: z.infer<typeof financeDocSchema>) {
    const a = await this.ownApp(user, id);
    if (!APP_OPEN.includes(a.status as AppStatus)) throw new BadRequestException('Documents can only be added to an open application.');
    if ((a.documents?.length ?? 0) >= 12) throw new BadRequestException('Up to 12 documents per application.');
    let fileId: string | undefined;
    try {
      await this.prisma.$transaction(async (tx) => {
        const f = await this.storage.save(input.file, { userId: user.id, orgId: a.orgId }, tx);
        fileId = f.id;
        const d = await tx.financeDocument.create({ data: { applicationId: a.id, userId: user.id, kind: input.kind, fileId: f.id } });
        await this.audit.log({ actorUserId: user.id, action: 'wealth.document_uploaded', entityType: 'FinanceDocument', entityId: d.id, orgId: a.orgId, metadata: { kind: input.kind } }, tx);
      });
    } catch (e) {
      if (fileId) await this.storage.remove(fileId);
      throw e;
    }
    return this.application(user, a.id);
  }

  async removeDoc(user: AuthUser, docId: string) {
    const d = await this.prisma.financeDocument.findUnique({ where: { id: docId } });
    if (!d || d.userId !== user.id) throw new NotFoundException('Document not found');
    if (d.status === 'ACCEPTED') throw new BadRequestException('The partner has already accepted this document.');
    await this.prisma.financeDocument.delete({ where: { id: d.id } });
    await this.storage.remove(d.fileId);
    return { ok: true };
  }

  /** The member, or staff of the partner the application went to (logged). */
  async docFile(user: AuthUser, docId: string) {
    const d = await this.prisma.financeDocument.findUnique({ where: { id: docId }, include: { application: { select: { orgId: true, id: true } } } });
    if (!d) throw new NotFoundException('Document not found');
    if (d.userId !== user.id) {
      if (!user.memberships.some((m) => m.orgId === d.application.orgId && m.role !== 'VIEWER')) throw new NotFoundException('Document not found');
      await this.audit.log({ actorUserId: user.id, action: 'finance.document_viewed', entityType: 'FinanceApplication', entityId: d.application.id, orgId: d.application.orgId, metadata: { kind: d.kind } });
    }
    return this.storage.read(d.fileId);
  }

  /* ================================================================ leads & advice */

  async createLead(user: AuthUser, input: z.infer<typeof leadSchema>) {
    const p = await this.prisma.financialProduct.findFirst({ where: { ...LIVE_WHERE, id: input.productId }, include: PRODUCT_INCLUDE });
    if (!p) throw new NotFoundException('This product isn’t available on HNW right now.');
    const me = await this.me(user);
    if (me.age != null && me.age < WEALTH_LIMITS.minAge) throw new ForbiddenException('Financial products are for adults (18 and over) only.');
    if (!me.phoneVerifiedAt || !me.phone) throw new ForbiddenException('Verify your mobile number first, so the partner can call you.');
    const existing = await this.prisma.financeLead.findFirst({ where: { userId: user.id, productId: p.id, status: { in: ['NEW', 'CONTACTED'] } } });
    if (existing) throw new ConflictException('You’ve already asked this partner to call you about this product.');
    const lead = await this.prisma.$transaction(async (tx) => {
      const seq = await nextSequence(tx, 'finance-lead');
      await tx.consentRecord.create({ data: { userId: user.id, purpose: 'FINANCE_CONTACT', version: `v1:${p.orgId}`, granted: true } });
      const row = await tx.financeLead.create({
        data: { code: `FL${String(seq).padStart(6, '0')}`, userId: user.id, orgId: p.orgId, productId: p.id, cipher: encryptJson({ name: me.name, phone: me.phone, email: me.email, preferredTime: input.preferredTime, message: input.message || undefined }), expiresAt: new Date(Date.now() + WEALTH_LIMITS.leadDays * DAY) },
      });
      await this.audit.log({ actorUserId: user.id, action: 'wealth.lead_created', entityType: 'FinanceLead', entityId: row.id, orgId: p.orgId }, tx);
      await this.notify.notifyOrg(p.orgId, `New callback request ${row.code}`, `A member asked about ${p.name}.`, '/portal/finance-partner/consented-leads', tx);
      return row;
    });
    return { id: lead.id, code: lead.code, expiresAt: lead.expiresAt };
  }

  async leads(user: AuthUser) {
    await this.sweep({ userId: user.id });
    const rows = await this.prisma.financeLead.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' } });
    const products = await this.prisma.financialProduct.findMany({ where: { id: { in: rows.map((r) => r.productId) } }, include: PRODUCT_INCLUDE });
    const pm = new Map(products.map((p) => [p.id, presentProduct(p)]));
    return rows.map((r) => ({ id: r.id, code: r.code, status: r.status, createdAt: r.createdAt, expiresAt: r.expiresAt, product: pm.get(r.productId) ?? null }));
  }

  async withdrawLead(user: AuthUser, id: string) {
    const l = await this.prisma.financeLead.findFirst({ where: { id, userId: user.id } });
    if (!l) throw new NotFoundException('Request not found');
    if (!['NEW', 'CONTACTED'].includes(l.status)) throw new BadRequestException('This request is already closed.');
    await this.prisma.financeLead.update({ where: { id }, data: { status: 'WITHDRAWN', cipher: encryptJson({ withdrawn: true }) } });
    await this.prisma.consentRecord.create({ data: { userId: user.id, purpose: 'FINANCE_CONTACT', version: `v1:${l.orgId}`, granted: false } });
    return { ok: true };
  }

  async bookAdvisor(user: AuthUser, input: z.infer<typeof advisorBookingSchema>) {
    const p = await this.prisma.financialProduct.findFirst({ where: { ...LIVE_WHERE, id: input.productId, category: 'ADVISORY' }, include: PRODUCT_INCLUDE });
    if (!p) throw new NotFoundException('This adviser isn’t available on HNW right now.');
    const now = Date.now();
    if (input.preferredDate.getTime() < now - DAY || input.preferredDate.getTime() > now + 60 * DAY) throw new BadRequestException('Pick a date within the next 60 days.');
    const me = await this.me(user);
    if (me.age != null && me.age < WEALTH_LIMITS.minAge) throw new ForbiddenException('Advice sessions are for adults (18 and over) only.');
    const open = await this.prisma.advisorBooking.count({ where: { userId: user.id, status: { in: ['REQUESTED', 'CONFIRMED'] } } });
    if (open >= 3) throw new ConflictException('You can have at most 3 upcoming advice sessions.');
    const b = await this.prisma.$transaction(async (tx) => {
      const seq = await nextSequence(tx, 'advisor-booking');
      await tx.consentRecord.create({ data: { userId: user.id, purpose: 'FINANCE_SHARE', version: `v1:${p.orgId}`, granted: true } });
      const row = await tx.advisorBooking.create({
        data: { code: `AB${String(seq).padStart(6, '0')}`, userId: user.id, orgId: p.orgId, productId: p.id, cipher: encryptJson({ topic: input.topic, name: me.name, phone: me.phone, email: me.email }), preferredDate: input.preferredDate, preferredSlot: input.preferredSlot, history: [{ at: new Date().toISOString(), status: 'REQUESTED', by: 'MEMBER' }] },
      });
      await this.notify.notifyOrg(p.orgId, `Advice session request ${row.code}`, `A member asked for ${p.name}.`, '/portal/finance-partner/overview', tx);
      return row;
    });
    return { id: b.id, code: b.code };
  }

  async bookings(user: AuthUser) {
    const rows = await this.prisma.advisorBooking.findMany({ where: { userId: user.id }, orderBy: { preferredDate: 'desc' } });
    const products = await this.prisma.financialProduct.findMany({ where: { id: { in: rows.map((r) => r.productId) } }, include: PRODUCT_INCLUDE });
    const pm = new Map(products.map((p) => [p.id, presentProduct(p)]));
    return rows.map((r) => ({ id: r.id, code: r.code, status: r.status, preferredDate: r.preferredDate, preferredSlot: r.preferredSlot, scheduledAt: r.scheduledAt, note: r.note, topic: decryptJson<{ topic: string }>(r.cipher).topic, product: pm.get(r.productId) ?? null }));
  }

  async cancelBooking(user: AuthUser, id: string) {
    const b = await this.prisma.advisorBooking.findFirst({ where: { id, userId: user.id } });
    if (!b) throw new NotFoundException('Booking not found');
    if (!['REQUESTED', 'CONFIRMED'].includes(b.status)) throw new BadRequestException('This session can’t be cancelled now.');
    await this.prisma.advisorBooking.update({ where: { id }, data: { status: 'CANCELLED', history: pushHistory(b.history, { status: 'CANCELLED', by: 'MEMBER' }) } });
    await this.notify.notifyOrg(b.orgId, `Session ${b.code} cancelled`, 'The member cancelled this advice session.', '/portal/finance-partner/overview');
    return { ok: true };
  }

  /* ================================================================ policies & claims */

  private presentPolicy(p: InsurancePolicy & { claims?: { id: string; code: string; status: string }[] }, orgs: Map<string, string>) {
    const d = decryptJson<PolicyDetails>(p.cipher);
    return { id: p.id, source: p.source, kind: p.kind, status: p.status, startDate: p.startDate, endDate: p.endDate, ...d, partner: p.orgId ? orgs.get(p.orgId) ?? null : null, orgId: p.orgId, renewal: renewalDue(p.endDate), claims: p.claims ?? [] };
  }

  async policies(user: AuthUser) {
    const rows = await this.prisma.insurancePolicy.findMany({ where: { userId: user.id }, include: { claims: { select: { id: true, code: true, status: true } } }, orderBy: { endDate: 'asc' } });
    const orgs = await this.orgNames(rows.map((r) => r.orgId).filter(Boolean) as string[]);
    return rows.map((p) => this.presentPolicy(p, orgs));
  }

  async addPolicy(user: AuthUser, input: z.infer<typeof externalPolicySchema>) {
    const count = await this.prisma.insurancePolicy.count({ where: { userId: user.id, source: 'EXTERNAL' } });
    if (count >= 20) throw new BadRequestException('You can keep up to 20 policies in your vault.');
    const d: PolicyDetails = { insurerName: input.insurerName, policyNumber: input.policyNumber, planName: input.planName || undefined, sumInsuredPaise: input.sumInsuredPaise, premiumPaise: input.premiumPaise, nominee: input.nominee || undefined };
    const p = await this.prisma.insurancePolicy.create({ data: { userId: user.id, source: 'EXTERNAL', kind: input.kind, cipher: encryptJson(d), startDate: input.startDate, endDate: input.endDate, status: input.endDate < new Date() ? 'EXPIRED' : 'ACTIVE' } });
    await this.audit.log({ actorUserId: user.id, action: 'wealth.policy_added', entityType: 'InsurancePolicy', entityId: p.id });
    return this.presentPolicy(p, new Map());
  }

  async removePolicy(user: AuthUser, id: string) {
    const p = await this.prisma.insurancePolicy.findFirst({ where: { id, userId: user.id } });
    if (!p) throw new NotFoundException('Policy not found');
    if (p.source !== 'EXTERNAL') throw new BadRequestException('Policies issued through HNW stay in your vault. Contact the insurer to cancel one.');
    await this.prisma.insurancePolicy.delete({ where: { id } });
    return { ok: true };
  }

  async claims(user: AuthUser) {
    const rows = await this.prisma.insuranceClaim.findMany({ where: { userId: user.id }, include: { policy: true }, orderBy: { createdAt: 'desc' } });
    const orgs = await this.orgNames(rows.map((r) => r.orgId));
    return rows.map((c) => this.presentClaim(c, orgs));
  }

  presentClaim(c: { id: string; code: string; type: string; status: string; cipher: string; claimedPaise: number; approvedPaise: number | null; history: Prisma.JsonValue; clockFrom: Date; createdAt: Date; orgId: string; policy: InsurancePolicy }, orgs: Map<string, string>) {
    const d = decryptJson<ClaimDetails>(c.cipher);
    const pol = decryptJson<PolicyDetails>(c.policy.cipher);
    return { id: c.id, code: c.code, type: c.type, status: c.status, claimedPaise: c.claimedPaise, approvedPaise: c.approvedPaise, history: c.history, clockFrom: c.clockFrom, createdAt: c.createdAt, ...d, insurer: orgs.get(c.orgId) ?? pol.insurerName, policy: { id: c.policy.id, kind: c.policy.kind, policyNumber: pol.policyNumber, planName: pol.planName, sumInsuredPaise: pol.sumInsuredPaise } };
  }

  async createClaim(user: AuthUser, input: z.infer<typeof claimSchema>) {
    const pol = await this.prisma.insurancePolicy.findFirst({ where: { id: input.policyId, userId: user.id } });
    if (!pol) throw new NotFoundException('Policy not found');
    if (pol.source !== 'HNW' || !pol.orgId) throw new BadRequestException('This insurer isn’t on HNW. Call the claims number on your policy document; the claim guide below shows what to keep ready.');
    if (pol.status !== 'ACTIVE' && input.admissionDate > pol.endDate) throw new BadRequestException('The admission is after this policy ended.');
    if (input.admissionDate < pol.startDate || input.admissionDate > new Date(Date.now() + 30 * DAY)) throw new BadRequestException('The admission date must fall within the policy period.');
    const d = decryptJson<PolicyDetails>(pol.cipher);
    if (input.amountPaise > d.sumInsuredPaise) throw new BadRequestException('The amount is more than the sum insured.');
    const open = await this.prisma.insuranceClaim.count({ where: { policyId: pol.id, status: { in: ['INTIMATED', 'DOCS_REQUESTED', 'UNDER_REVIEW'] } } });
    if (open >= 3) throw new ConflictException('This policy already has 3 open claims.');
    const me = await this.me(user);
    const c = await this.prisma.$transaction(async (tx) => {
      const seq = await nextSequence(tx, 'insurance-claim');
      await tx.consentRecord.create({ data: { userId: user.id, purpose: 'FINANCE_SHARE', version: `v1:${pol.orgId}:claim`, granted: true } });
      const row = await tx.insuranceClaim.create({
        data: { code: `CL${String(seq).padStart(6, '0')}`, userId: user.id, policyId: pol.id, orgId: pol.orgId!, type: input.type, claimedPaise: input.amountPaise, cipher: encryptJson({ hospitalName: input.hospitalName, admissionDate: input.admissionDate.toISOString(), dischargeDate: input.dischargeDate?.toISOString(), reason: input.reason, holder: me.name }), history: [{ at: new Date().toISOString(), status: 'INTIMATED', by: 'MEMBER' }] },
        include: { policy: true },
      });
      await this.audit.log({ actorUserId: user.id, action: 'wealth.claim_intimated', entityType: 'InsuranceClaim', entityId: row.id, orgId: pol.orgId }, tx);
      await this.notify.notifyOrg(pol.orgId!, `New claim ${row.code}`, `${input.type === 'CASHLESS' ? 'Cashless' : 'Reimbursement'} claim reported through HNW.`, '/portal/finance-partner/claims', tx);
      return row;
    });
    return this.presentClaim(c, await this.orgNames([c.orgId]));
  }

  async claimAct(user: AuthUser, id: string, action: 'WITHDRAW' | 'RESPOND', note?: string) {
    const c = await this.prisma.insuranceClaim.findFirst({ where: { id, userId: user.id }, include: { policy: true } });
    if (!c) throw new NotFoundException('Claim not found');
    if (action === 'WITHDRAW' && !['INTIMATED', 'DOCS_REQUESTED'].includes(c.status)) throw new BadRequestException('This claim can’t be withdrawn now.');
    if (action === 'RESPOND' && c.status !== 'DOCS_REQUESTED') throw new BadRequestException('The insurer hasn’t asked for anything.');
    if (action === 'RESPOND' && (!note || note.trim().length < 3)) throw new BadRequestException('Tell the insurer what you’ve sent.');
    const to = action === 'WITHDRAW' ? 'WITHDRAWN' : 'UNDER_REVIEW';
    // Answering a document request restarts the insurer's 30-day decision clock.
    const updated = await this.prisma.insuranceClaim.update({ where: { id }, data: { status: to, clockFrom: action === 'RESPOND' ? new Date() : c.clockFrom, history: pushHistory(c.history, { status: to, by: 'MEMBER', note: note?.trim() || undefined }) }, include: { policy: true } });
    await this.notify.notifyOrg(c.orgId, `Claim ${c.code} updated`, action === 'WITHDRAW' ? 'The policyholder withdrew this claim.' : 'The policyholder sent the requested documents.', '/portal/finance-partner/claims');
    return this.presentClaim(updated, await this.orgNames([c.orgId]));
  }

  /* ================================================================ goals & transactions */

  private presentGoal(g: { id: string; name: string; kind: string; targetPaise: number; savedPaise: number; targetDate: Date; status: string; createdAt: Date }) {
    return { ...g, pct: Math.min(100, Math.round((g.savedPaise / g.targetPaise) * 100)), monthlyPaise: monthlyToGoal(g.targetPaise, g.savedPaise, g.targetDate) };
  }

  async goals(user: AuthUser) {
    const rows = await this.prisma.savingsGoal.findMany({ where: { userId: user.id, status: { not: 'ARCHIVED' } }, orderBy: [{ status: 'asc' }, { targetDate: 'asc' }] });
    return rows.map((g) => this.presentGoal(g));
  }

  async addGoal(user: AuthUser, input: z.infer<typeof goalSchema>) {
    if ((await this.prisma.savingsGoal.count({ where: { userId: user.id, status: 'ACTIVE' } })) >= WEALTH_LIMITS.maxGoals) throw new BadRequestException(`You can track up to ${WEALTH_LIMITS.maxGoals} goals.`);
    const g = await this.prisma.savingsGoal.create({ data: { userId: user.id, ...input, status: input.savedPaise >= input.targetPaise ? 'DONE' : 'ACTIVE' } });
    return this.presentGoal(g);
  }

  async updateGoal(user: AuthUser, id: string, savedPaise: number) {
    const g = await this.prisma.savingsGoal.findFirst({ where: { id, userId: user.id } });
    if (!g) throw new NotFoundException('Goal not found');
    const u = await this.prisma.savingsGoal.update({ where: { id }, data: { savedPaise, status: savedPaise >= g.targetPaise ? 'DONE' : 'ACTIVE' } });
    return this.presentGoal(u);
  }

  async removeGoal(user: AuthUser, id: string) {
    const g = await this.prisma.savingsGoal.findFirst({ where: { id, userId: user.id } });
    if (!g) throw new NotFoundException('Goal not found');
    await this.prisma.savingsGoal.delete({ where: { id } });
    return { ok: true };
  }

  async events(user: AuthUser) {
    const rows = await this.prisma.financeEvent.findMany({ where: { userId: user.id }, orderBy: { at: 'desc' }, take: 200 });
    const orgs = await this.orgNames(rows.map((r) => r.orgId));
    return rows.map((e) => ({ ...e, partner: orgs.get(e.orgId) ?? '' }));
  }

  /** The bank cards members can apply for (issued by banks, never by HNW). */
  cards() { return this.products({ category: 'CARD' }); }

  /* used by partner service */
  readonly regulatorFor = (kind: PartnerKind) => PARTNER_REGULATOR[kind];
}

const SUBTYPE = (s: string) => s.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
export type WealthTx = Tx;
