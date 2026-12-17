import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { OrgRole, Prisma } from '@prisma/client';
import { z } from 'zod';
import {
  APP_OPEN,
  KIND_CATEGORIES,
  ORG_REQUIRED_CREDENTIALS,
  PARTNER_REGULATOR,
  WEALTH_LIMITS,
  advisorUpdateSchema,
  canMove,
  canMoveClaim,
  claimOverdue,
  claimUpdateSchema,
  completeSchema,
  docReviewSchema,
  evaluateCredentials,
  kycSchema,
  leadUpdateSchema,
  offerProblems,
  offerSchema,
  partnerProfileSchema,
  productProblems,
  productSchema,
  subtypeCategory,
  type AppStatus,
  type ClaimStatus,
  type PartnerKind,
  type ProductCategory,
  type ProductInput,
} from '@hnw/validation';
import { PrismaService } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { NotificationsService } from '../common/notifications.service';
import { nextSequence } from '../common/counters';
import { decryptJson, encryptJson } from '../common/crypto';
import { isSupport, requireOrgRole } from '../common/access';
import type { AuthUser } from '../common/auth.decorators';
import { pushHistory, presentProduct, type Applicant, type PolicyDetails, WealthService } from './wealth.service';

const DAY = 86_400_000;
const PRODUCT_INCLUDE = { org: { include: { financeProfile: true } } } as const;
const monthKey = (d: Date) => d.toISOString().slice(0, 7);

@Injectable()
export class FinancePartnerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
    private readonly wealth: WealthService,
  ) {}

  /* ================================================================ access */

  private async partner(user: AuthUser, orgId: string, min: OrgRole, adminRead = false) {
    requireOrgRole(user, orgId, min, { adminRead });
    const org = await this.prisma.organization.findUnique({ where: { id: orgId }, include: { financeProfile: true, credentials: { where: { professionalId: null, resourceId: null } } } });
    if (!org || org.type !== 'FINANCIAL_PARTNER') throw new NotFoundException('Financial partner not found');
    return org;
  }

  private requireVerified(org: { verificationStatus: string; financeProfile: unknown }) {
    if (org.verificationStatus !== 'VERIFIED') throw new ForbiddenException('HNW must verify your licences before you can do this.');
    if (!org.financeProfile) throw new BadRequestException('Add your regulator registration and grievance officer under Verification first.');
  }

  /* ================================================================ profile & overview */

  async profile(user: AuthUser, orgId: string) {
    const org = await this.partner(user, orgId, 'VIEWER', true);
    const creds = org.credentials.map((c) => ({ type: c.type, status: c.status, expiresAt: c.expiresAt }));
    return {
      org: { id: org.id, displayName: org.displayName, legalName: org.legalName, city: org.city, state: org.state, verificationStatus: org.verificationStatus, reviewNote: org.reviewNote },
      profile: org.financeProfile,
      required: ORG_REQUIRED_CREDENTIALS.FINANCIAL_PARTNER,
      licences: evaluateCredentials(ORG_REQUIRED_CREDENTIALS.FINANCIAL_PARTNER, creds, new Date()),
      categories: org.financeProfile ? KIND_CATEGORIES[org.financeProfile.kind as PartnerKind] : [],
    };
  }

  async saveProfile(user: AuthUser, orgId: string, input: z.infer<typeof partnerProfileSchema>) {
    const org = await this.partner(user, orgId, 'ADMIN');
    if (org.financeProfile && org.financeProfile.kind !== input.kind) {
      const live = await this.prisma.financialProduct.count({ where: { orgId, status: { in: ['LIVE', 'PENDING_REVIEW'] } } });
      if (live) throw new ConflictException('Pause your products before changing the kind of licence.');
    }
    const data = { kind: input.kind, regulator: PARTNER_REGULATOR[input.kind], registrationNo: input.registrationNo, grievanceOfficer: input.grievanceOfficer, grievanceEmail: input.grievanceEmail, grievancePhone: input.grievancePhone, website: input.website || null, about: input.about || null };
    await this.prisma.financePartnerProfile.upsert({ where: { orgId }, create: { orgId, ...data }, update: data });
    await this.audit.log({ actorUserId: user.id, action: 'finance.profile_saved', entityType: 'Organization', entityId: orgId, orgId });
    return this.profile(user, orgId);
  }

  async overview(user: AuthUser, orgId: string) {
    const org = await this.partner(user, orgId, 'VIEWER', true);
    await this.wealth.sweep({ orgId });
    const [products, apps, leads, claims, bookings, policies] = await Promise.all([
      this.prisma.financialProduct.groupBy({ by: ['status'], where: { orgId }, _count: true }),
      this.prisma.financeApplication.groupBy({ by: ['status'], where: { orgId }, _count: true }),
      this.prisma.financeLead.count({ where: { orgId, status: 'NEW' } }),
      this.prisma.insuranceClaim.findMany({ where: { orgId, status: { in: ['INTIMATED', 'DOCS_REQUESTED', 'UNDER_REVIEW'] } }, select: { status: true, clockFrom: true } }),
      this.prisma.advisorBooking.findMany({ where: { orgId, status: { in: ['REQUESTED', 'CONFIRMED'] } }, orderBy: { preferredDate: 'asc' }, take: 10 }),
      this.prisma.insurancePolicy.count({ where: { orgId, status: 'ACTIVE' } }),
    ]);
    const appCount = (s: string[]) => apps.filter((a) => s.includes(a.status)).reduce((n, a) => n + a._count, 0);
    return {
      kind: org.financeProfile?.kind ?? null,
      verificationStatus: org.verificationStatus,
      products: Object.fromEntries(products.map((p) => [p.status, p._count])),
      queue: {
        newLeads: leads,
        kyc: appCount(['SUBMITTED']),
        waitingOnApplicant: appCount(['INFO_REQUESTED', 'OFFERED']),
        underwriting: appCount(['KYC_VERIFIED']),
        toComplete: appCount(['ACCEPTED']),
        claimsOpen: claims.length,
        claimsOverdue: claims.filter((c) => claimOverdue(c.status as ClaimStatus, c.clockFrom)).length,
      },
      policies,
      bookings: bookings.map((b) => ({ id: b.id, code: b.code, status: b.status, preferredDate: b.preferredDate, preferredSlot: b.preferredSlot, scheduledAt: b.scheduledAt, note: b.note, ...decryptJson<{ topic: string; name: string; phone: string | null }>(b.cipher) })),
    };
  }

  /* ================================================================ products */

  async products(user: AuthUser, orgId: string) {
    await this.partner(user, orgId, 'VIEWER', true);
    const rows = await this.prisma.financialProduct.findMany({ where: { orgId }, include: PRODUCT_INCLUDE, orderBy: { updatedAt: 'desc' } });
    return rows.map(presentProduct);
  }

  async saveProduct(user: AuthUser, orgId: string, input: ProductInput, id?: string) {
    const org = await this.partner(user, orgId, 'ADMIN');
    if (!org.financeProfile) throw new BadRequestException('Add your regulator registration and grievance officer under Verification first.');
    const cat = subtypeCategory(input.subtype);
    if (!KIND_CATEGORIES[org.financeProfile.kind as PartnerKind].includes(cat)) throw new BadRequestException(productProblems(input, org.financeProfile.kind as PartnerKind)[0]);
    const data = { category: cat, subtype: input.subtype, name: input.name, summary: input.summary, details: input as unknown as Prisma.InputJsonValue, minRateBps: input.minRateBps ?? null, maxRateBps: input.maxRateBps ?? null };
    let row;
    if (id) {
      const p = await this.prisma.financialProduct.findFirst({ where: { id, orgId } });
      if (!p) throw new NotFoundException('Product not found');
      // Any change to a live product goes back to HNW for review before members see it.
      row = await this.prisma.financialProduct.update({ where: { id }, data: { ...data, status: 'DRAFT', reviewNote: null, liveAt: null } });
    } else {
      const seq = await this.prisma.$transaction((tx) => nextSequence(tx, 'finance-product'));
      row = await this.prisma.financialProduct.create({ data: { ...data, code: `FP${String(seq).padStart(5, '0')}`, orgId } });
    }
    await this.audit.log({ actorUserId: user.id, action: id ? 'finance.product_updated' : 'finance.product_created', entityType: 'FinancialProduct', entityId: row.id, orgId });
    return presentProduct(await this.prisma.financialProduct.findUniqueOrThrow({ where: { id: row.id }, include: PRODUCT_INCLUDE }));
  }

  async productAction(user: AuthUser, orgId: string, id: string, action: 'SUBMIT' | 'PAUSE' | 'RESUME') {
    const org = await this.partner(user, orgId, 'ADMIN');
    const p = await this.prisma.financialProduct.findFirst({ where: { id, orgId } });
    if (!p) throw new NotFoundException('Product not found');
    let data: Prisma.FinancialProductUpdateInput;
    if (action === 'SUBMIT') {
      this.requireVerified(org);
      if (!['DRAFT', 'REJECTED'].includes(p.status)) throw new BadRequestException('Only drafts can be sent for review.');
      const problems = productProblems(p.details as unknown as ProductInput, org.financeProfile!.kind as PartnerKind);
      if (problems.length) throw new BadRequestException(problems.join(' '));
      data = { status: 'PENDING_REVIEW', submittedAt: new Date(), reviewNote: null };
    } else if (action === 'PAUSE') {
      if (p.status !== 'LIVE') throw new BadRequestException('Only live products can be paused.');
      data = { status: 'PAUSED' };
    } else {
      if (p.status !== 'PAUSED') throw new BadRequestException('Only paused products can be resumed.');
      this.requireVerified(org);
      data = { status: 'LIVE' };
    }
    await this.prisma.financialProduct.update({ where: { id }, data });
    await this.audit.log({ actorUserId: user.id, action: `finance.product_${action.toLowerCase()}`, entityType: 'FinancialProduct', entityId: id, orgId });
    return this.products(user, orgId);
  }

  /* ================================================================ leads */

  async leads(user: AuthUser, orgId: string) {
    await this.partner(user, orgId, 'STAFF');
    await this.wealth.sweep({ orgId });
    const rows = await this.prisma.financeLead.findMany({ where: { orgId }, orderBy: { createdAt: 'desc' }, take: 200 });
    const products = await this.prisma.financialProduct.findMany({ where: { id: { in: rows.map((r) => r.productId) } }, select: { id: true, name: true, code: true } });
    const pm = new Map(products.map((p) => [p.id, p]));
    const active = rows.filter((r) => ['NEW', 'CONTACTED'].includes(r.status));
    if (active.length) await this.audit.log({ actorUserId: user.id, action: 'finance.leads_viewed', entityType: 'Organization', entityId: orgId, orgId, metadata: { count: active.length } });
    // Contact details are shown only while the member's consent is live.
    return rows.map((r) => ({
      id: r.id, code: r.code, status: r.status, createdAt: r.createdAt, expiresAt: r.expiresAt, note: r.note, product: pm.get(r.productId) ?? null,
      contact: ['NEW', 'CONTACTED'].includes(r.status) ? decryptJson<{ name: string; phone: string; email: string; preferredTime: string; message?: string }>(r.cipher) : null,
    }));
  }

  async updateLead(user: AuthUser, orgId: string, id: string, input: z.infer<typeof leadUpdateSchema>) {
    await this.partner(user, orgId, 'STAFF');
    const l = await this.prisma.financeLead.findFirst({ where: { id, orgId } });
    if (!l) throw new NotFoundException('Lead not found');
    if (!['NEW', 'CONTACTED'].includes(l.status)) throw new BadRequestException('This lead is closed.');
    const closing = input.status !== 'CONTACTED';
    await this.prisma.financeLead.update({ where: { id }, data: { status: input.status, note: input.note || l.note, ...(closing ? { cipher: encryptJson({ closed: true }) } : {}) } });
    await this.audit.log({ actorUserId: user.id, action: 'finance.lead_updated', entityType: 'FinanceLead', entityId: id, orgId, metadata: { status: input.status } });
    return this.leads(user, orgId);
  }

  /* ================================================================ applications */

  async applications(user: AuthUser, orgId: string, status?: string) {
    await this.partner(user, orgId, 'STAFF', true);
    await this.wealth.sweep({ orgId });
    const where: Prisma.FinanceApplicationWhereInput = { orgId };
    if (status === 'OPEN') where.status = { in: APP_OPEN };
    else if (status) where.status = status;
    const rows = await this.prisma.financeApplication.findMany({ where, include: { product: { select: { name: true, code: true, subtype: true } }, documents: { select: { status: true } } }, orderBy: { updatedAt: 'desc' }, take: 300 });
    return rows.map((a) => {
      const ap = decryptJson<Applicant>(a.cipher);
      return {
        id: a.id, code: a.code, status: a.status, category: a.category, amountPaise: a.amountPaise, tenureMonths: a.tenureMonths, createdAt: a.createdAt, updatedAt: a.updatedAt, offerExpiresAt: a.offerExpiresAt,
        product: a.product, applicantName: ap.fullName, city: ap.profile?.city ?? null, docs: a.documents.length, docsAccepted: a.documents.filter((d) => d.status === 'ACCEPTED').length,
      };
    });
  }

  private async app(orgId: string, id: string) {
    const a = await this.prisma.financeApplication.findFirst({ where: { id, orgId }, include: { product: { include: PRODUCT_INCLUDE }, documents: { orderBy: { createdAt: 'asc' } } } });
    if (!a) throw new NotFoundException('Application not found');
    return a;
  }

  async application(user: AuthUser, orgId: string, id: string) {
    await this.partner(user, orgId, 'STAFF', true);
    await this.wealth.sweep({ orgId });
    const a = await this.app(orgId, id);
    await this.audit.log({ actorUserId: user.id, action: 'finance.application_viewed', entityType: 'FinanceApplication', entityId: a.id, orgId });
    const applicant = decryptJson<Applicant>(a.cipher);
    // Support staff looking at a partner workspace never see PAN or the health declaration.
    const staffView = !user.memberships.some((m) => m.orgId === orgId) && isSupport(user);
    return {
      id: a.id, code: a.code, status: a.status, category: a.category, amountPaise: a.amountPaise, tenureMonths: a.tenureMonths, offer: a.offer, completion: a.completion,
      offerExpiresAt: a.offerExpiresAt, completedAt: a.completedAt, createdAt: a.createdAt, history: a.history, product: presentProduct(a.product),
      applicant: staffView ? { fullName: applicant.fullName, restricted: true } : applicant,
      healthDeclaration: !staffView && a.healthCipher ? decryptJson<{ answers: Record<string, boolean>; details?: string }>(a.healthCipher) : null,
      documents: a.documents.map((d) => ({ id: d.id, kind: d.kind, status: d.status, note: d.note, createdAt: d.createdAt })),
    };
  }

  private async move(user: AuthUser, orgId: string, id: string, to: AppStatus, extra: Prisma.FinanceApplicationUpdateInput, note: string | undefined, memberMsg: string) {
    const a = await this.app(orgId, id);
    if (!canMove('PARTNER', a.status as AppStatus, to)) throw new BadRequestException('This can’t be done at this stage.');
    const r = await this.prisma.$transaction(async (tx) => {
      const u = await tx.financeApplication.update({ where: { id: a.id }, data: { ...extra, status: to, history: pushHistory(a.history, { status: to, by: 'PARTNER', note }) } });
      await this.audit.log({ actorUserId: user.id, action: `finance.application_${to.toLowerCase()}`, entityType: 'FinanceApplication', entityId: a.id, orgId }, tx);
      await this.notify.notifyUsers([a.userId], `Application ${a.code}: ${memberMsg}`, note ?? memberMsg, `/wealth/status?id=${a.id}`, tx);
      return u;
    });
    return { a, r };
  }

  async kyc(user: AuthUser, orgId: string, id: string, input: z.infer<typeof kycSchema>) {
    const org = await this.partner(user, orgId, 'STAFF');
    this.requireVerified(org);
    const to: AppStatus = input.decision === 'VERIFIED' ? 'KYC_VERIFIED' : input.decision;
    const msg = { KYC_VERIFIED: 'identity checks complete', INFO_REQUESTED: 'more information needed', REJECTED: 'not approved' }[to as 'KYC_VERIFIED'];
    await this.move(user, orgId, id, to, {}, input.note || undefined, msg);
    return this.application(user, orgId, id);
  }

  async reviewDoc(user: AuthUser, orgId: string, docId: string, input: z.infer<typeof docReviewSchema>) {
    await this.partner(user, orgId, 'STAFF');
    const d = await this.prisma.financeDocument.findFirst({ where: { id: docId, application: { orgId } }, include: { application: { select: { id: true, status: true } } } });
    if (!d) throw new NotFoundException('Document not found');
    if (!APP_OPEN.includes(d.application.status as AppStatus)) throw new BadRequestException('This application is closed.');
    if (input.status === 'REJECTED' && !input.note) throw new BadRequestException('Tell the applicant what is wrong with the document.');
    await this.prisma.financeDocument.update({ where: { id: docId }, data: { status: input.status, note: input.note || null } });
    await this.audit.log({ actorUserId: user.id, action: 'finance.document_reviewed', entityType: 'FinanceApplication', entityId: d.application.id, orgId, metadata: { kind: d.kind, status: input.status } });
    return this.application(user, orgId, d.application.id);
  }

  async offer(user: AuthUser, orgId: string, id: string, input: z.infer<typeof offerSchema>) {
    const org = await this.partner(user, orgId, 'ADMIN');
    this.requireVerified(org);
    const a = await this.app(orgId, id);
    if (input.decision === 'REJECT') {
      await this.move(user, orgId, id, 'REJECTED', {}, input.reason || undefined, 'not approved');
      return this.application(user, orgId, id);
    }
    const problems = offerProblems(a.category as ProductCategory, input);
    if (problems.length) throw new BadRequestException(problems.join(' '));
    const d = a.product.details as unknown as ProductInput;
    if (a.category === 'LOAN' && input.amountPaise! > (a.amountPaise ?? 0)) throw new BadRequestException('The offer can’t be more than the applicant asked for.');
    if (a.category === 'LOAN' && d.minRateBps != null && d.maxRateBps != null && (input.rateBps! < d.minRateBps || input.rateBps! > d.maxRateBps)) throw new BadRequestException('The rate must be within the range you published.');
    const offer = { amountPaise: input.amountPaise, rateBps: input.rateBps, tenureMonths: input.tenureMonths, feePaise: input.feePaise, premiumPaise: input.premiumPaise, sumInsuredPaise: input.sumInsuredPaise, conditions: input.conditions || undefined, grievanceOfficer: org.financeProfile!.grievanceOfficer, grievanceEmail: org.financeProfile!.grievanceEmail, coolingOffDays: a.category === 'LOAN' ? WEALTH_LIMITS.coolingOffDays : undefined, offeredAt: new Date().toISOString() };
    await this.move(user, orgId, id, 'OFFERED', { offer: offer as Prisma.InputJsonValue, offerExpiresAt: new Date(Date.now() + WEALTH_LIMITS.offerDays * DAY) }, input.conditions || undefined, 'your offer is ready');
    return this.application(user, orgId, id);
  }

  async complete(user: AuthUser, orgId: string, id: string, input: z.infer<typeof completeSchema>) {
    const org = await this.partner(user, orgId, 'ADMIN');
    this.requireVerified(org);
    const a = await this.app(orgId, id);
    if (!canMove('PARTNER', a.status as AppStatus, 'COMPLETED')) throw new BadRequestException('The applicant must accept the offer first.');
    const offer = (a.offer ?? {}) as { amountPaise?: number; premiumPaise?: number; sumInsuredPaise?: number; rateBps?: number; tenureMonths?: number };
    const cat = a.category as ProductCategory;
    if (cat === 'LOAN') {
      if (!input.amountPaise) throw new BadRequestException('Enter the amount disbursed.');
      if (input.amountPaise > (offer.amountPaise ?? 0)) throw new BadRequestException('You can’t disburse more than the accepted offer.');
    }
    if (cat === 'INSURANCE' && (!input.policyNumber || !input.startDate || !input.endDate || input.endDate <= input.startDate)) throw new BadRequestException('Enter the policy number and a valid policy period.');
    const applicant = decryptJson<Applicant>(a.cipher);
    await this.prisma.$transaction(async (tx) => {
      const completion = { reference: input.reference, amountPaise: input.amountPaise ?? null, policyNumber: input.policyNumber || null, at: new Date().toISOString() };
      await tx.financeApplication.update({ where: { id: a.id }, data: { status: 'COMPLETED', completedAt: new Date(), completion, history: pushHistory(a.history, { status: 'COMPLETED', by: 'PARTNER', note: `Reference ${input.reference}` }) } });
      if (cat === 'LOAN') await tx.financeEvent.create({ data: { userId: a.userId, orgId, kind: 'DISBURSED', amountPaise: input.amountPaise!, reference: input.reference, applicationId: a.id } });
      if (cat === 'CARD') await tx.financeEvent.create({ data: { userId: a.userId, orgId, kind: 'CARD_ISSUED', amountPaise: 0, reference: input.reference, applicationId: a.id } });
      if (cat === 'INSURANCE') {
        const subtype = a.product.subtype;
        const details: PolicyDetails = { insurerName: org.displayName, policyNumber: input.policyNumber!, planName: a.product.name, sumInsuredPaise: offer.sumInsuredPaise ?? a.amountPaise ?? 0, premiumPaise: offer.premiumPaise ?? 0, nominee: applicant.nominee, holder: applicant.fullName };
        const pol = await tx.insurancePolicy.create({ data: { userId: a.userId, orgId, applicationId: a.id, source: 'HNW', kind: subtype, cipher: encryptJson(details), startDate: input.startDate!, endDate: input.endDate! } });
        await tx.financeEvent.create({ data: { userId: a.userId, orgId, kind: 'PREMIUM_PAID', amountPaise: offer.premiumPaise ?? 0, reference: input.reference, applicationId: a.id, policyId: pol.id } });
      }
      await this.audit.log({ actorUserId: user.id, action: 'finance.application_completed', entityType: 'FinanceApplication', entityId: a.id, orgId, metadata: { reference: input.reference } }, tx);
      const msg = cat === 'LOAN' ? `${org.displayName} has disbursed your loan to your bank account. You have ${WEALTH_LIMITS.coolingOffDays} days to exit without penalty, as your key fact statement says.` : cat === 'INSURANCE' ? `${org.displayName} has issued your policy. It is now in your policy vault.` : `${org.displayName} has issued your card.`;
      await this.notify.notifyUsers([a.userId], `Application ${a.code} completed`, msg, `/wealth/status?id=${a.id}`, tx);
    });
    return this.application(user, orgId, id);
  }

  /* ================================================================ insurance */

  async policies(user: AuthUser, orgId: string) {
    await this.partner(user, orgId, 'STAFF');
    const rows = await this.prisma.insurancePolicy.findMany({ where: { orgId }, include: { claims: { select: { id: true, status: true } } }, orderBy: { endDate: 'asc' } });
    return rows.map((p) => {
      const d = decryptJson<PolicyDetails>(p.cipher);
      const days = Math.ceil((p.endDate.getTime() - Date.now()) / DAY);
      return { id: p.id, kind: p.kind, status: p.status, startDate: p.startDate, endDate: p.endDate, policyNumber: d.policyNumber, planName: d.planName, holder: d.holder ?? '—', sumInsuredPaise: d.sumInsuredPaise, premiumPaise: d.premiumPaise, renewalInDays: days, claims: p.claims.length, openClaims: p.claims.filter((c) => ['INTIMATED', 'DOCS_REQUESTED', 'UNDER_REVIEW'].includes(c.status)).length };
    });
  }

  async recordPremium(user: AuthUser, orgId: string, policyId: string, input: { reference: string; amountPaise: number; endDate: Date }) {
    await this.partner(user, orgId, 'ADMIN');
    const p = await this.prisma.insurancePolicy.findFirst({ where: { id: policyId, orgId } });
    if (!p) throw new NotFoundException('Policy not found');
    if (input.endDate <= p.endDate) throw new BadRequestException('A renewal must extend the policy end date.');
    await this.prisma.$transaction(async (tx) => {
      await tx.insurancePolicy.update({ where: { id: p.id }, data: { endDate: input.endDate, status: 'ACTIVE' } });
      await tx.financeEvent.create({ data: { userId: p.userId, orgId, kind: 'PREMIUM_PAID', amountPaise: input.amountPaise, reference: input.reference, policyId: p.id } });
      await this.audit.log({ actorUserId: user.id, action: 'finance.policy_renewed', entityType: 'InsurancePolicy', entityId: p.id, orgId }, tx);
      await this.notify.notifyUsers([p.userId], 'Policy renewed', 'Your insurer recorded your renewal premium. The new end date is in your policy vault.', '/wealth/policy-vault', tx);
    });
    return this.policies(user, orgId);
  }

  async claims(user: AuthUser, orgId: string) {
    await this.partner(user, orgId, 'STAFF');
    const rows = await this.prisma.insuranceClaim.findMany({ where: { orgId }, include: { policy: true }, orderBy: { createdAt: 'desc' }, take: 300 });
    const names = new Map([[orgId, '']]);
    if (rows.length) await this.audit.log({ actorUserId: user.id, action: 'finance.claims_viewed', entityType: 'Organization', entityId: orgId, orgId, metadata: { count: rows.length } });
    return rows.map((c) => ({ ...this.wealth.presentClaim(c, names), overdue: claimOverdue(c.status as ClaimStatus, c.clockFrom) }));
  }

  async updateClaim(user: AuthUser, orgId: string, id: string, input: z.infer<typeof claimUpdateSchema>) {
    const org = await this.partner(user, orgId, 'STAFF');
    this.requireVerified(org);
    const c = await this.prisma.insuranceClaim.findFirst({ where: { id, orgId }, include: { policy: true } });
    if (!c) throw new NotFoundException('Claim not found');
    if (!canMoveClaim(c.status as ClaimStatus, input.status)) throw new BadRequestException('This can’t be done at this stage.');
    if (input.approvedPaise != null && input.approvedPaise > c.claimedPaise) throw new BadRequestException('The approved amount can’t be more than the claim.');
    if (input.status === 'APPROVED' && input.approvedPaise !== c.claimedPaise) throw new BadRequestException('For a lower amount, choose “Partly approved” and explain the deductions.');
    await this.prisma.$transaction(async (tx) => {
      await tx.insuranceClaim.update({
        where: { id },
        data: { status: input.status, approvedPaise: input.approvedPaise ?? c.approvedPaise, history: pushHistory(c.history, { status: input.status, by: 'PARTNER', note: input.note || (input.reference ? `Reference ${input.reference}` : undefined) }) },
      });
      if (input.status === 'SETTLED') await tx.financeEvent.create({ data: { userId: c.userId, orgId, kind: 'CLAIM_SETTLED', amountPaise: c.approvedPaise ?? 0, reference: input.reference!, policyId: c.policyId, claimId: c.id } });
      await this.audit.log({ actorUserId: user.id, action: 'finance.claim_updated', entityType: 'InsuranceClaim', entityId: id, orgId, metadata: { status: input.status } }, tx);
      await this.notify.notifyUsers([c.userId], `Claim ${c.code} update`, input.note || `Your claim is now: ${input.status.replace(/_/g, ' ').toLowerCase()}.`, '/wealth/claim-assistance', tx);
    });
    return this.claims(user, orgId);
  }

  /* ================================================================ advice */

  async updateBooking(user: AuthUser, orgId: string, id: string, input: z.infer<typeof advisorUpdateSchema>) {
    await this.partner(user, orgId, 'STAFF');
    const b = await this.prisma.advisorBooking.findFirst({ where: { id, orgId } });
    if (!b) throw new NotFoundException('Booking not found');
    const ok = (b.status === 'REQUESTED' && ['CONFIRMED', 'CANCELLED'].includes(input.status)) || (b.status === 'CONFIRMED' && ['COMPLETED', 'CANCELLED'].includes(input.status));
    if (!ok) throw new BadRequestException('This can’t be done at this stage.');
    if (input.status === 'CONFIRMED' && (!input.scheduledAt || input.scheduledAt.getTime() < Date.now())) throw new BadRequestException('Pick a future time for the session.');
    if (input.status === 'CANCELLED' && !input.note) throw new BadRequestException('Tell the member why.');
    await this.prisma.advisorBooking.update({ where: { id }, data: { status: input.status, scheduledAt: input.scheduledAt ?? b.scheduledAt, note: input.note || b.note, history: pushHistory(b.history, { status: input.status, by: 'PARTNER', note: input.note || undefined }) } });
    await this.notify.notifyUsers([b.userId], `Advice session ${b.code}`, input.status === 'CONFIRMED' ? `Confirmed for ${input.scheduledAt!.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}.` : input.note || `Session ${input.status.toLowerCase()}.`, '/wealth/advisor-booking');
    return this.overview(user, orgId);
  }

  /* ================================================================ analytics */

  async analytics(user: AuthUser, orgId: string) {
    await this.partner(user, orgId, 'VIEWER', true);
    const since = new Date(Date.now() - 365 * DAY);
    const [apps, leads, events, claims] = await Promise.all([
      this.prisma.financeApplication.findMany({ where: { orgId, createdAt: { gte: since } }, select: { status: true, category: true, history: true, createdAt: true } }),
      this.prisma.financeLead.groupBy({ by: ['status'], where: { orgId, createdAt: { gte: since } }, _count: true }),
      this.prisma.financeEvent.findMany({ where: { orgId, at: { gte: since } }, select: { kind: true, amountPaise: true, at: true } }),
      this.prisma.insuranceClaim.findMany({ where: { orgId, createdAt: { gte: since } }, select: { status: true, claimedPaise: true, approvedPaise: true } }),
    ]);
    const decided = apps.filter((a) => ['OFFERED', 'ACCEPTED', 'COMPLETED', 'DECLINED', 'EXPIRED', 'REJECTED'].includes(a.status));
    const approved = decided.filter((a) => a.status !== 'REJECTED');
    const days = decided.map((a) => {
      const h = a.history as unknown as { at: string; status: string }[];
      const d = h.find((x) => x.status === 'OFFERED' || x.status === 'REJECTED');
      return d ? (new Date(d.at).getTime() - a.createdAt.getTime()) / DAY : null;
    }).filter((x): x is number => x != null);
    const months: Record<string, { month: string; disbursedPaise: number; premiumPaise: number; claimsPaidPaise: number; applications: number }> = {};
    for (let i = 11; i >= 0; i--) { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - i); months[monthKey(d)] = { month: monthKey(d), disbursedPaise: 0, premiumPaise: 0, claimsPaidPaise: 0, applications: 0 }; }
    for (const e of events) { const m = months[monthKey(e.at)]; if (!m) continue; if (e.kind === 'DISBURSED') m.disbursedPaise += e.amountPaise; if (e.kind === 'PREMIUM_PAID') m.premiumPaise += e.amountPaise; if (e.kind === 'CLAIM_SETTLED') m.claimsPaidPaise += e.amountPaise; }
    for (const a of apps) { const m = months[monthKey(a.createdAt)]; if (m) m.applications++; }
    const settledClaims = claims.filter((c) => c.status === 'SETTLED');
    const decidedClaims = claims.filter((c) => ['APPROVED', 'PARTIALLY_APPROVED', 'REJECTED', 'SETTLED'].includes(c.status));
    return {
      funnel: {
        leads: leads.reduce((n, l) => n + l._count, 0),
        leadsConverted: leads.find((l) => l.status === 'CONVERTED')?._count ?? 0,
        applications: apps.length,
        decided: decided.length,
        approved: approved.length,
        completed: apps.filter((a) => a.status === 'COMPLETED').length,
      },
      approvalRatePct: decided.length ? Math.round((approved.length / decided.length) * 100) : null,
      avgDaysToDecision: days.length ? Math.round((days.reduce((s, d) => s + d, 0) / days.length) * 10) / 10 : null,
      byCategory: Object.entries(apps.reduce<Record<string, number>>((m, a) => ({ ...m, [a.category]: (m[a.category] ?? 0) + 1 }), {})).map(([category, count]) => ({ category, count })),
      months: Object.values(months),
      claims: { total: claims.length, settled: settledClaims.length, decided: decidedClaims.length, rejected: claims.filter((c) => c.status === 'REJECTED').length, paidPaise: settledClaims.reduce((s, c) => s + (c.approvedPaise ?? 0), 0) },
    };
  }

  /* ================================================================ HNW admin */

  async adminPartners(user: AuthUser) {
    const orgs = await this.prisma.organization.findMany({
      where: { type: 'FINANCIAL_PARTNER' },
      include: { financeProfile: true, credentials: { where: { professionalId: null, resourceId: null } }, financeProducts: { select: { status: true } } },
      orderBy: { createdAt: 'desc' },
    });
    const [apps, claims] = await Promise.all([
      this.prisma.financeApplication.groupBy({ by: ['orgId'], _count: true }),
      this.prisma.insuranceClaim.findMany({ where: { status: { in: ['INTIMATED', 'UNDER_REVIEW'] } }, select: { orgId: true, status: true, clockFrom: true } }),
    ]);
    await this.audit.log({ actorUserId: user.id, action: 'admin.finance_partners_viewed', entityType: 'Organization', entityId: 'FINANCIAL_PARTNER' });
    return orgs.map((o) => ({
      id: o.id, name: o.displayName, legalName: o.legalName, city: o.city, verificationStatus: o.verificationStatus, isDemo: o.isDemo, createdAt: o.createdAt,
      kind: o.financeProfile?.kind ?? null, regulator: o.financeProfile?.regulator ?? null, registrationNo: o.financeProfile?.registrationNo ?? null, grievanceOfficer: o.financeProfile?.grievanceOfficer ?? null,
      licences: evaluateCredentials(ORG_REQUIRED_CREDENTIALS.FINANCIAL_PARTNER, o.credentials.map((c) => ({ type: c.type, status: c.status, expiresAt: c.expiresAt })), new Date()),
      products: o.financeProducts.reduce<Record<string, number>>((m, p) => ({ ...m, [p.status]: (m[p.status] ?? 0) + 1 }), {}),
      applications: apps.find((a) => a.orgId === o.id)?._count ?? 0,
      overdueClaims: claims.filter((c) => c.orgId === o.id && claimOverdue(c.status as ClaimStatus, c.clockFrom)).length,
    }));
  }

  async adminProducts(status = 'PENDING_REVIEW') {
    const rows = await this.prisma.financialProduct.findMany({ where: { status, org: { type: 'FINANCIAL_PARTNER' } }, include: PRODUCT_INCLUDE, orderBy: { submittedAt: 'asc' }, take: 200 });
    return rows.map((p) => ({ ...presentProduct(p), submittedAt: p.submittedAt, partnerStatus: p.org.verificationStatus, problems: p.org.financeProfile ? productProblems(p.details as unknown as ProductInput, p.org.financeProfile.kind as PartnerKind) : ['No regulator profile'] }));
  }

  async reviewProduct(user: AuthUser, id: string, input: { decision: 'APPROVE' | 'REJECT' | 'PAUSE'; note?: string }) {
    const p = await this.prisma.financialProduct.findUnique({ where: { id }, include: { org: { include: { financeProfile: true, credentials: { where: { professionalId: null, resourceId: null } } } } } });
    if (!p) throw new NotFoundException('Product not found');
    let data: Prisma.FinancialProductUpdateInput;
    if (input.decision === 'APPROVE') {
      if (p.status !== 'PENDING_REVIEW') throw new BadRequestException('Only products waiting for review can be approved.');
      if (p.org.verificationStatus !== 'VERIFIED') throw new BadRequestException('Verify the partner first.');
      const lic = evaluateCredentials(ORG_REQUIRED_CREDENTIALS.FINANCIAL_PARTNER, p.org.credentials.map((c) => ({ type: c.type, status: c.status, expiresAt: c.expiresAt })), new Date());
      if (!lic.ok) throw new BadRequestException('The partner’s regulator licence is missing, unverified or expired.');
      const problems = p.org.financeProfile ? productProblems(p.details as unknown as ProductInput, p.org.financeProfile.kind as PartnerKind) : ['Add a regulator profile.'];
      if (problems.length) throw new BadRequestException(problems.join(' '));
      data = { status: 'LIVE', liveAt: new Date(), reviewNote: input.note || null };
    } else {
      if (!input.note || input.note.trim().length < 5) throw new BadRequestException('Give the partner a reason.');
      if (input.decision === 'REJECT' && p.status !== 'PENDING_REVIEW') throw new BadRequestException('Only products waiting for review can be rejected.');
      if (input.decision === 'PAUSE' && p.status !== 'LIVE') throw new BadRequestException('Only live products can be paused.');
      data = { status: input.decision === 'REJECT' ? 'REJECTED' : 'PAUSED', reviewNote: input.note };
    }
    await this.prisma.financialProduct.update({ where: { id }, data });
    await this.audit.log({ actorUserId: user.id, action: `admin.finance_product_${input.decision.toLowerCase()}`, entityType: 'FinancialProduct', entityId: id, orgId: p.orgId, metadata: { note: input.note } });
    const word = { APPROVE: 'is live', REJECT: 'needs changes', PAUSE: 'was paused by HNW' }[input.decision];
    await this.notify.notifyOrg(p.orgId, `${p.name} ${word}`, input.note || `${p.name} ${word}.`, '/portal/finance-partner/offers');
    return this.adminProducts(input.decision === 'APPROVE' ? 'PENDING_REVIEW' : 'PENDING_REVIEW');
  }
}
