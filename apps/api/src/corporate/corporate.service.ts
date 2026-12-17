import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { MembershipTier, OrgRole, Prisma } from '@prisma/client';
import { randomBytes, randomInt } from 'node:crypto';
import {
  CORPORATE_LIMITS,
  VOUCHER_ALPHABET,
  shortName,
  suppressSmall,
  volumeDiscountBps,
  voucherExpiry,
  voucherQuote,
  voucherRedeemable,
  type CorporateEmployeeInput,
  type VoucherGiftInput,
  type VoucherOrderInput,
  type VoucherRedeemInput,
} from '@hnw/validation';
import { PrismaService, Tx } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { NotificationsService } from '../common/notifications.service';
import { nextSequence } from '../common/counters';
import { encryptJson, sha256 } from '../common/crypto';
import { requireOrgRole } from '../common/access';
import type { AuthUser } from '../common/auth.decorators';
import { LedgerService } from '../finance/ledger.service';
import { PAYMENT_GATEWAY, type PaymentGateway } from '../finance/payment-gateway';
import { MEMBERSHIP_ACCOUNTS, newCardNumber } from '../membership/membership.service';

/** Voucher accounting: plan-specific vouchers are taxed at sale; revenue is recognised when one is redeemed. */
export const VOUCHER_ACCOUNTS = {
  GATEWAY_CLEARING: MEMBERSHIP_ACCOUNTS.GATEWAY_CLEARING,
  GST_OUTPUT: MEMBERSHIP_ACCOUNTS.GST_OUTPUT,
  MEMBERSHIP_REVENUE: MEMBERSHIP_ACCOUNTS.MEMBERSHIP_REVENUE,
  UNREDEEMED: 'LIABILITY:MEMBERSHIP_VOUCHERS_UNREDEEMED',
  BREAKAGE: 'REVENUE:EXPIRED_MEMBERSHIP_VOUCHERS',
} as const;

const maskPhone = (p: string) => `••••••${p.replace(/\D/g, '').slice(-4)}`;
const addMonths = (d: Date, n: number) => { const x = new Date(d); x.setMonth(x.getMonth() + n); return x; };

export function newVoucherCode(): string {
  let s = '';
  for (let i = 0; i < 12; i++) s += VOUCHER_ALPHABET[randomInt(VOUCHER_ALPHABET.length)];
  return `HNWG-${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
}

const orderSelect = {
  id: true, code: true, quantity: true, unitPaise: true, discountBps: true, discountPaise: true, basePaise: true, gstRateBps: true, gstPaise: true, totalPaise: true,
  buyerGstin: true, poNumber: true, invoiceNumber: true, status: true, failureReason: true, paidAt: true, createdAt: true, isDemo: true,
  plan: { select: { tier: true, name: true, durationMonths: true } },
} satisfies Prisma.VoucherOrderSelect;

@Injectable()
export class CorporateService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
    private readonly ledger: LedgerService,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
  ) {}

  /* ------------------------------------------------------------------ shared */

  private async corp(user: AuthUser, orgId: string, min: OrgRole, adminRead = false) {
    requireOrgRole(user, orgId, min, { adminRead });
    const org = await this.prisma.organization.findUnique({ where: { id: orgId } });
    if (!org || org.type !== 'CORPORATE') throw new NotFoundException('Company not found');
    return org;
  }

  private async plan(tier: MembershipTier) {
    const plan = await this.prisma.membershipPlan.findUnique({ where: { tier } });
    if (!plan) throw new NotFoundException('Plan not found');
    if (plan.status !== 'ACTIVE') throw new BadRequestException(`${plan.name} can't be bought yet`);
    return plan;
  }

  /** Issues a fresh code for a voucher; the old one, if any, stops working. Returns the code once. */
  private async issueCode(tx: Tx, voucherId: string) {
    const code = newVoucherCode();
    await tx.membershipVoucher.update({ where: { id: voucherId }, data: { codeHash: sha256(code), codeLast4: code.slice(-4), codeIssuedAt: new Date() } });
    return code;
  }

  /** Locks a voucher row and checks it belongs to the buyer (company or member). */
  private async lockVoucher(tx: Tx, voucherId: string, owner: { orgId?: string; userId?: string }) {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "MembershipVoucher" WHERE "id" = ${voucherId} FOR UPDATE`;
    if (!rows.length) throw new NotFoundException('Voucher not found');
    const v = await tx.membershipVoucher.findUniqueOrThrow({ where: { id: voucherId }, include: { plan: true } });
    if (owner.orgId && v.orgId !== owner.orgId) throw new NotFoundException('Voucher not found');
    if (owner.userId && (v.orgId || v.purchaserUserId !== owner.userId)) throw new NotFoundException('Voucher not found');
    if (v.expiresAt <= new Date() && (v.status === 'AVAILABLE' || v.status === 'ASSIGNED')) throw new BadRequestException('This voucher has expired');
    return v;
  }

  /** Unredeemed vouchers past their expiry become EXPIRED; the unearned amount is released as breakage. */
  async expireDue(where: Prisma.MembershipVoucherWhereInput = {}) {
    const due = await this.prisma.membershipVoucher.findMany({ where: { ...where, status: { in: ['AVAILABLE', 'ASSIGNED'] }, expiresAt: { lte: new Date() } }, select: { id: true } });
    let n = 0;
    for (const { id } of due) {
      await this.prisma.$transaction(async (tx) => {
        const [r] = await tx.$queryRaw<Array<{ status: string }>>`SELECT "status" FROM "MembershipVoucher" WHERE "id" = ${id} FOR UPDATE`;
        if (r.status !== 'AVAILABLE' && r.status !== 'ASSIGNED') return;
        const v = await tx.membershipVoucher.update({ where: { id }, data: { status: 'EXPIRED', codeHash: null } });
        await this.ledger.post(tx, { kind: 'VOUCHER_EXPIRED', memo: `${v.reference} expired unused`, entries: [
          { account: VOUCHER_ACCOUNTS.UNREDEEMED, debitPaise: v.basePaise },
          { account: VOUCHER_ACCOUNTS.BREAKAGE, creditPaise: v.basePaise },
        ] });
        n++;
      });
    }
    return n;
  }

  quote(tier: MembershipTier, quantity: number, corporate: boolean) {
    return this.plan(tier).then((p) => ({
      plan: { tier: p.tier, name: p.name, durationMonths: p.durationMonths, priceApproved: p.priceApproved },
      ...voucherQuote(p.pricePaise, p.gstRateBps, quantity, volumeDiscountBps(quantity, corporate)),
    }));
  }

  /* ------------------------------------------------------------------ orders (company or member gift) */

  private async createOrder(buyer: { userId: string; org?: { id: string; gstin: string | null } }, input: { tier: MembershipTier; quantity: number; idempotencyKey: string; poNumber?: string }) {
    const prior = await this.prisma.voucherOrder.findUnique({ where: { idempotencyKey: input.idempotencyKey }, select: { ...orderSelect, buyerUserId: true, buyerOrgId: true } });
    if (prior) {
      if (prior.buyerUserId !== buyer.userId || (prior.buyerOrgId ?? undefined) !== buyer.org?.id) throw new ConflictException('Idempotency key already used');
      return prior;
    }
    const plan = await this.plan(input.tier);
    const q = voucherQuote(plan.pricePaise, plan.gstRateBps, input.quantity, volumeDiscountBps(input.quantity, !!buyer.org));
    return this.prisma.$transaction(async (tx) => {
      const code = `HNW-VO-${String(await nextSequence(tx, 'voucher-order')).padStart(6, '0')}`;
      const o = await tx.voucherOrder.create({
        data: {
          code, buyerOrgId: buyer.org?.id, buyerUserId: buyer.userId, planId: plan.id, quantity: q.quantity, unitPaise: q.unitPaise,
          discountBps: q.discountBps, discountPaise: q.discountPaise, basePaise: q.basePaise, gstRateBps: q.gstRateBps, gstPaise: q.gstPaise, totalPaise: q.totalPaise,
          buyerGstin: buyer.org?.gstin ?? null, poNumber: input.poNumber, idempotencyKey: input.idempotencyKey,
        },
        select: orderSelect,
      });
      await this.audit.log({ actorUserId: buyer.userId, action: 'voucher.order.created', entityType: 'VoucherOrder', entityId: o.id, orgId: buyer.org?.id, metadata: { tier: plan.tier, quantity: q.quantity, totalPaise: q.totalPaise } }, tx);
      return o;
    });
  }

  /** Charges the order; on success creates its vouchers and posts the sale to the ledger. Idempotent. */
  private async payOrder(actor: AuthUser, orderId: string, owner: { orgId?: string; userId?: string }, simulateFailure?: boolean) {
    const o = await this.prisma.voucherOrder.findUnique({ where: { id: orderId }, include: { plan: true, buyerOrg: { select: { displayName: true } } } });
    if (!o || (owner.orgId ? o.buyerOrgId !== owner.orgId : o.buyerUserId !== owner.userId || o.buyerOrgId)) throw new NotFoundException('Order not found');
    if (o.status === 'SUCCEEDED') return this.prisma.voucherOrder.findUniqueOrThrow({ where: { id: o.id }, select: orderSelect });
    const charge = await this.gateway.charge({ amountPaise: o.totalPaise, currency: 'INR', idempotencyKey: `vo_${o.id}_${Date.now()}`, description: `${o.quantity} × ${o.plan.name} membership voucher`, simulateFailure });
    if (charge.status === 'FAILED') {
      await this.prisma.voucherOrder.update({ where: { id: o.id }, data: { status: 'FAILED', gateway: this.gateway.name, gatewayRef: charge.gatewayRef, failureReason: charge.failureReason } });
      throw new BadRequestException(charge.failureReason ?? 'Payment failed');
    }
    const result = await this.prisma.$transaction(async (tx) => {
      const [locked] = await tx.$queryRaw<Array<{ status: string }>>`SELECT "status" FROM "VoucherOrder" WHERE "id" = ${o.id} FOR UPDATE`;
      if (locked.status === 'SUCCEEDED') return null;
      const now = new Date();
      const fy = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
      const invoiceNumber = `HNW/VO/${fy}-${String((fy + 1) % 100).padStart(2, '0')}/${String(await nextSequence(tx, `voucher-invoice-${fy}`)).padStart(6, '0')}`;
      await tx.voucherOrder.update({ where: { id: o.id }, data: { status: 'SUCCEEDED', gateway: this.gateway.name, gatewayRef: charge.gatewayRef, failureReason: null, paidAt: now, invoiceNumber } });
      const per = Math.floor(o.basePaise / o.quantity);
      const rem = o.basePaise % o.quantity;
      const expiresAt = voucherExpiry(now);
      await tx.membershipVoucher.createMany({
        data: Array.from({ length: o.quantity }, (_, i) => ({
          reference: `${o.code.replace('HNW-VO-', 'HNW-GV-')}-${String(i + 1).padStart(4, '0')}`,
          orderId: o.id, orgId: o.buyerOrgId, purchaserUserId: o.buyerOrgId ? null : o.buyerUserId, planId: o.planId,
          purpose: o.buyerOrgId ? 'EMPLOYEE' : 'GIFT', basePaise: per + (i < rem ? 1 : 0), expiresAt, isDemo: o.isDemo,
        })),
      });
      await this.ledger.post(tx, { kind: 'VOUCHER_SALE', memo: `${o.code} ${o.quantity} × ${o.plan.name} voucher`, entries: [
        { account: VOUCHER_ACCOUNTS.GATEWAY_CLEARING, debitPaise: o.totalPaise },
        { account: VOUCHER_ACCOUNTS.UNREDEEMED, creditPaise: o.basePaise },
        { account: VOUCHER_ACCOUNTS.GST_OUTPUT, creditPaise: o.gstPaise },
      ] });
      await this.audit.log({ actorUserId: actor.id, action: 'voucher.order.paid', entityType: 'VoucherOrder', entityId: o.id, orgId: o.buyerOrgId, metadata: { totalPaise: o.totalPaise, quantity: o.quantity } }, tx);
      return true;
    });
    if (result) {
      if (o.buyerOrgId) await this.notify.notifyOrg(o.buyerOrgId, 'Memberships purchased', `${o.quantity} ${o.plan.name} memberships are ready to assign.`, '/portal/corporate/card-allocation');
      else await this.notify.notifyUsers([o.buyerUserId], 'Gift memberships ready', `Your ${o.quantity} ${o.plan.name} gift membership${o.quantity > 1 ? 's are' : ' is'} ready to send.`, '/membership/gift-membership');
    }
    return this.prisma.voucherOrder.findUniqueOrThrow({ where: { id: o.id }, select: orderSelect });
  }

  private presentVoucher(v: Prisma.MembershipVoucherGetPayload<{ include: { plan: { select: { tier: true; name: true } }; employee: { select: { id: true; name: true; employeeCode: true; department: true } } } }>) {
    return {
      id: v.id, reference: v.reference, status: v.status, purpose: v.purpose, plan: v.plan, expiresAt: v.expiresAt, codeLast4: v.codeLast4, codeIssuedAt: v.codeIssuedAt,
      employee: v.employee, recipientName: v.recipientName, recipientMasked: v.recipientMasked, message: v.message, redeemedAt: v.redeemedAt, revokedAt: v.revokedAt, revokeReason: v.revokeReason, isDemo: v.isDemo,
    };
  }

  /* ------------------------------------------------------------------ company: profile & dashboard */

  async dashboard(user: AuthUser, orgId: string) {
    const org = await this.corp(user, orgId, 'VIEWER', true);
    await this.expireDue({ orgId });
    const [byStatus, employees, orders, expiring, recent] = await Promise.all([
      this.prisma.membershipVoucher.groupBy({ by: ['status', 'purpose'], where: { orgId }, _count: { _all: true } }),
      this.prisma.corporateEmployee.groupBy({ by: ['status'], where: { orgId }, _count: { _all: true } }),
      this.prisma.voucherOrder.aggregate({ where: { buyerOrgId: orgId, status: 'SUCCEEDED' }, _sum: { totalPaise: true, quantity: true }, _count: { _all: true } }),
      this.prisma.membershipVoucher.count({ where: { orgId, status: { in: ['AVAILABLE', 'ASSIGNED'] }, expiresAt: { lte: new Date(Date.now() + 30 * 86_400_000) } } }),
      this.prisma.membershipVoucher.findMany({ where: { orgId, status: 'REDEEMED' }, orderBy: { redeemedAt: 'desc' }, take: 6, include: { plan: { select: { tier: true, name: true } }, employee: { select: { id: true, name: true, employeeCode: true, department: true } } } }),
    ]);
    const count = (s: string, p?: string) => byStatus.filter((r) => r.status === s && (!p || r.purpose === p)).reduce((a, r) => a + r._count._all, 0);
    const employeeVouchers = byStatus.filter((r) => r.purpose === 'EMPLOYEE' && r.status !== 'EXPIRED' && r.status !== 'REVOKED' && r.status !== 'AVAILABLE').reduce((a, r) => a + r._count._all, 0);
    return {
      org: { id: org.id, displayName: org.displayName, legalName: org.legalName, city: org.city, state: org.state, gstin: org.gstin, verificationStatus: org.verificationStatus, isDemo: org.isDemo },
      vouchers: { available: count('AVAILABLE'), assigned: count('ASSIGNED'), redeemed: count('REDEEMED'), expired: count('EXPIRED'), revoked: count('REVOKED'), giftsSent: count('ASSIGNED', 'GIFT') + count('REDEEMED', 'GIFT'), expiringSoon: expiring },
      employees: { active: employees.find((e) => e.status === 'ACTIVE')?._count._all ?? 0, left: employees.find((e) => e.status === 'LEFT')?._count._all ?? 0 },
      activationRateBps: employeeVouchers ? Math.round((count('REDEEMED', 'EMPLOYEE') * 10_000) / employeeVouchers) : null,
      spend: { orders: orders._count._all, seats: orders._sum.quantity ?? 0, totalPaise: orders._sum.totalPaise ?? 0 },
      recentActivations: recent.map((v) => ({ reference: v.reference, plan: v.plan, redeemedAt: v.redeemedAt, purpose: v.purpose, who: v.employee ? v.employee.name : v.recipientName })),
    };
  }

  async updateProfile(user: AuthUser, orgId: string, input: { displayName?: string; contactEmail?: string; contactPhone?: string; description?: string }) {
    await this.corp(user, orgId, 'ADMIN');
    const org = await this.prisma.organization.update({ where: { id: orgId }, data: input });
    await this.audit.log({ actorUserId: user.id, action: 'corporate.profile.updated', entityType: 'Organization', entityId: orgId, orgId, metadata: { fields: Object.keys(input) } });
    return org;
  }

  /* ------------------------------------------------------------------ company: employees */

  async employees(user: AuthUser, orgId: string, q: { search?: string; status?: string; department?: string }) {
    await this.corp(user, orgId, 'VIEWER', true);
    const where: Prisma.CorporateEmployeeWhereInput = {
      orgId,
      ...(q.status === 'ACTIVE' || q.status === 'LEFT' ? { status: q.status } : {}),
      ...(q.department ? { department: q.department } : {}),
      ...(q.search ? { OR: [{ name: { contains: q.search, mode: 'insensitive' } }, { employeeCode: { contains: q.search, mode: 'insensitive' } }, { workEmail: { contains: q.search, mode: 'insensitive' } }] } : {}),
    };
    const [rows, departments] = await Promise.all([
      this.prisma.corporateEmployee.findMany({ where, orderBy: [{ status: 'asc' }, { name: 'asc' }], take: 500, include: { vouchers: { where: { status: { in: ['ASSIGNED', 'REDEEMED'] } }, include: { plan: { select: { tier: true, name: true } } }, orderBy: { updatedAt: 'desc' }, take: 1 } } }),
      this.prisma.corporateEmployee.findMany({ where: { orgId, department: { not: null } }, distinct: ['department'], select: { department: true }, orderBy: { department: 'asc' } }),
    ]);
    return {
      rows: rows.map((e) => ({ id: e.id, employeeCode: e.employeeCode, name: e.name, workEmail: e.workEmail, department: e.department, status: e.status, leftAt: e.leftAt, isDemo: e.isDemo,
        voucher: e.vouchers[0] ? { id: e.vouchers[0].id, reference: e.vouchers[0].reference, status: e.vouchers[0].status, plan: e.vouchers[0].plan, redeemedAt: e.vouchers[0].redeemedAt } : null })),
      departments: departments.map((d) => d.department!),
    };
  }

  async addEmployees(user: AuthUser, orgId: string, rows: CorporateEmployeeInput[]) {
    await this.corp(user, orgId, 'STAFF');
    const added: string[] = [];
    const skipped: Array<{ employeeCode: string; reason: string }> = [];
    const seen = new Set<string>();
    for (const r of rows) {
      const key = r.employeeCode.toLowerCase();
      if (seen.has(key) || seen.has(r.workEmail)) { skipped.push({ employeeCode: r.employeeCode, reason: 'Listed twice in this upload' }); continue; }
      seen.add(key); seen.add(r.workEmail);
      const clash = await this.prisma.corporateEmployee.findFirst({ where: { orgId, OR: [{ employeeCode: r.employeeCode }, { workEmail: r.workEmail }] }, select: { employeeCode: true } });
      if (clash) { skipped.push({ employeeCode: r.employeeCode, reason: clash.employeeCode === r.employeeCode ? 'Employee ID already on the roster' : 'Work email already on the roster' }); continue; }
      const e = await this.prisma.corporateEmployee.create({ data: { orgId, ...r } });
      added.push(e.id);
    }
    await this.audit.log({ actorUserId: user.id, action: 'corporate.employees.added', entityType: 'Organization', entityId: orgId, orgId, metadata: { added: added.length, skipped: skipped.length } });
    return { added: added.length, skipped };
  }

  /** Marking an employee as left frees an unactivated voucher; an activated membership stays with them until its term ends. */
  async updateEmployee(user: AuthUser, orgId: string, id: string, input: { department?: string; status?: 'ACTIVE' | 'LEFT' }) {
    await this.corp(user, orgId, 'STAFF');
    return this.prisma.$transaction(async (tx) => {
      const e = await tx.corporateEmployee.findFirst({ where: { id, orgId } });
      if (!e) throw new NotFoundException('Employee not found');
      let freed = 0;
      if (input.status === 'LEFT' && e.status !== 'LEFT') {
        const open = await tx.membershipVoucher.findMany({ where: { employeeId: id, status: 'ASSIGNED' }, select: { id: true } });
        for (const v of open) {
          await tx.membershipVoucher.update({ where: { id: v.id }, data: { status: 'AVAILABLE', employeeId: null, codeHash: null, codeLast4: null, codeIssuedAt: null } });
          freed++;
        }
      }
      const updated = await tx.corporateEmployee.update({ where: { id }, data: { ...(input.department !== undefined ? { department: input.department || null } : {}), ...(input.status ? { status: input.status, leftAt: input.status === 'LEFT' ? new Date() : null } : {}) } });
      await this.audit.log({ actorUserId: user.id, action: 'corporate.employee.updated', entityType: 'CorporateEmployee', entityId: id, orgId, metadata: { ...input, freedVouchers: freed } }, tx);
      return { ...updated, freedVouchers: freed };
    });
  }

  /* ------------------------------------------------------------------ company: purchase, vouchers, gifting */

  async companyOrder(user: AuthUser, orgId: string, input: VoucherOrderInput) {
    const org = await this.corp(user, orgId, 'ADMIN');
    if (org.verificationStatus !== 'VERIFIED') throw new ForbiddenException('HNW must verify your company before you can buy memberships');
    if (!org.gstin) throw new BadRequestException('Add your GSTIN to the company profile; it is needed for the tax invoice');
    return this.createOrder({ userId: user.id, org: { id: org.id, gstin: org.gstin } }, input);
  }

  async companyPay(user: AuthUser, orgId: string, orderId: string, simulateFailure?: boolean) {
    await this.corp(user, orgId, 'ADMIN');
    return this.payOrder(user, orderId, { orgId }, simulateFailure);
  }

  async companyOrders(user: AuthUser, orgId: string) {
    await this.corp(user, orgId, 'VIEWER', true);
    return this.prisma.voucherOrder.findMany({ where: { buyerOrgId: orgId }, orderBy: { createdAt: 'desc' }, select: orderSelect, take: 100 });
  }

  async invoice(user: AuthUser, orgId: string, orderId: string) {
    const org = await this.corp(user, orgId, 'VIEWER', true);
    const o = await this.prisma.voucherOrder.findFirst({ where: { id: orderId, buyerOrgId: orgId }, select: orderSelect });
    if (!o) throw new NotFoundException('Order not found');
    if (o.status !== 'SUCCEEDED') throw new BadRequestException('An invoice is issued once the order is paid');
    const hnwState = process.env.HNW_STATE ?? 'Maharashtra';
    const intra = org.state.trim().toLowerCase() === hnwState.toLowerCase();
    return {
      order: o,
      issuer: { name: 'HNW — Health & Wealth (sample entity)', gstin: process.env.HNW_GSTIN ?? null, state: hnwState },
      buyer: { legalName: org.legalName, gstin: o.buyerGstin, address: `${org.addressLine}, ${org.city}, ${org.state} ${org.pincode}` },
      tax: intra ? { cgstPaise: Math.floor(o.gstPaise / 2), sgstPaise: o.gstPaise - Math.floor(o.gstPaise / 2), igstPaise: 0 } : { cgstPaise: 0, sgstPaise: 0, igstPaise: o.gstPaise },
      sacCode: '999799',
    };
  }

  async companyVouchers(user: AuthUser, orgId: string, q: { status?: string; purpose?: string }) {
    await this.corp(user, orgId, 'VIEWER', true);
    await this.expireDue({ orgId });
    const rows = await this.prisma.membershipVoucher.findMany({
      where: { orgId, ...(q.status ? { status: q.status as never } : {}), ...(q.purpose ? { purpose: q.purpose as never } : {}) },
      orderBy: [{ status: 'asc' }, { reference: 'asc' }], take: 1000,
      include: { plan: { select: { tier: true, name: true } }, employee: { select: { id: true, name: true, employeeCode: true, department: true } } },
    });
    return rows.map((v) => this.presentVoucher(v));
  }

  async assign(user: AuthUser, orgId: string, voucherId: string, employeeId: string) {
    await this.corp(user, orgId, 'STAFF');
    const out = await this.prisma.$transaction(async (tx) => {
      const v = await this.lockVoucher(tx, voucherId, { orgId });
      if (v.status !== 'AVAILABLE') throw new ConflictException('This voucher has already been used');
      const e = await tx.corporateEmployee.findFirst({ where: { id: employeeId, orgId } });
      if (!e) throw new NotFoundException('Employee not found');
      if (e.status !== 'ACTIVE') throw new BadRequestException('This employee has left');
      const holding = await tx.membershipVoucher.findFirst({ where: { employeeId, status: { in: ['ASSIGNED', 'REDEEMED'] }, OR: [{ status: 'ASSIGNED' }, { membership: { status: 'ACTIVE' } }] } });
      if (holding) throw new ConflictException(`${e.name} already has a membership from your company (${holding.reference})`);
      await tx.membershipVoucher.update({ where: { id: v.id }, data: { status: 'ASSIGNED', purpose: 'EMPLOYEE', employeeId, recipientName: e.name } });
      const code = await this.issueCode(tx, v.id);
      await this.audit.log({ actorUserId: user.id, action: 'voucher.assigned', entityType: 'MembershipVoucher', entityId: v.id, orgId, metadata: { employeeId } }, tx);
      return { code, reference: v.reference, employee: { name: e.name, workEmail: e.workEmail }, plan: v.plan.name, expiresAt: v.expiresAt };
    });
    return out;
  }

  async gift(user: AuthUser, orgId: string, voucherId: string, input: VoucherGiftInput) {
    await this.corp(user, orgId, 'STAFF');
    return this.prisma.$transaction(async (tx) => {
      const v = await this.lockVoucher(tx, voucherId, { orgId });
      if (v.status !== 'AVAILABLE') throw new ConflictException('This voucher has already been used');
      await tx.membershipVoucher.update({ where: { id: v.id }, data: { status: 'ASSIGNED', purpose: 'GIFT', employeeId: null, recipientName: input.recipientName, recipientPhoneCipher: encryptJson(input.recipientPhone), recipientMasked: maskPhone(input.recipientPhone), message: input.message } });
      const code = await this.issueCode(tx, v.id);
      await this.audit.log({ actorUserId: user.id, action: 'voucher.gifted', entityType: 'MembershipVoucher', entityId: v.id, orgId }, tx);
      return { code, reference: v.reference, recipientName: input.recipientName, plan: v.plan.name, expiresAt: v.expiresAt };
    });
  }

  async reissue(user: AuthUser, owner: { orgId?: string; userId?: string }, voucherId: string) {
    if (owner.orgId) await this.corp(user, owner.orgId, 'STAFF');
    return this.prisma.$transaction(async (tx) => {
      const v = await this.lockVoucher(tx, voucherId, owner);
      if (v.status !== 'ASSIGNED') throw new BadRequestException('Only a code that has been sent and not yet used can be replaced');
      const code = await this.issueCode(tx, v.id);
      await this.audit.log({ actorUserId: user.id, action: 'voucher.code.reissued', entityType: 'MembershipVoucher', entityId: v.id, orgId: owner.orgId }, tx);
      return { code, reference: v.reference, plan: v.plan.name, expiresAt: v.expiresAt };
    });
  }

  /** Takes back a sent but unused voucher; its code stops working and it can be assigned again. */
  async recall(user: AuthUser, owner: { orgId?: string; userId?: string }, voucherId: string) {
    if (owner.orgId) await this.corp(user, owner.orgId, 'STAFF');
    return this.prisma.$transaction(async (tx) => {
      const v = await this.lockVoucher(tx, voucherId, owner);
      if (v.status !== 'ASSIGNED') throw new BadRequestException('Only a code that has been sent and not yet used can be taken back');
      await tx.membershipVoucher.update({ where: { id: v.id }, data: { status: 'AVAILABLE', employeeId: null, recipientName: null, recipientPhoneCipher: null, recipientMasked: null, message: null, codeHash: null, codeLast4: null, codeIssuedAt: null } });
      await this.audit.log({ actorUserId: user.id, action: 'voucher.recalled', entityType: 'MembershipVoucher', entityId: v.id, orgId: owner.orgId }, tx);
      return { ok: true };
    });
  }

  /* ------------------------------------------------------------------ company: reports (counts only) */

  /** Benefit use by sponsored employees, as counts. Any figure drawn from fewer than five people is hidden. */
  async utilization(user: AuthUser, orgId: string) {
    await this.corp(user, orgId, 'VIEWER', true);
    const sponsored = await this.prisma.membershipVoucher.findMany({ where: { orgId, purpose: 'EMPLOYEE', status: 'REDEEMED', membershipId: { not: null } }, select: { membershipId: true, employee: { select: { department: true } } } });
    const ids = sponsored.map((s) => s.membershipId!);
    const groupSize = ids.length;
    const min = CORPORATE_LIMITS.minGroup;
    const usage = groupSize >= min ? await this.prisma.benefitUsage.findMany({ where: { membershipId: { in: ids }, familyCardId: null }, select: { membershipId: true, quantity: true, usedAt: true, benefit: { select: { category: true } } } }) : [];
    const cats = new Map<string, { uses: number; people: Set<string> }>();
    for (const u of usage) {
      const c = cats.get(u.benefit.category) ?? { uses: 0, people: new Set<string>() };
      c.uses += u.quantity; c.people.add(u.membershipId); cats.set(u.benefit.category, c);
    }
    const months = new Map<string, Set<string>>();
    for (const u of usage) { const k = u.usedAt.toISOString().slice(0, 7); const s = months.get(k) ?? new Set<string>(); s.add(u.membershipId); months.set(k, s); }
    const anyUse = new Set(usage.map((u) => u.membershipId)).size;
    return {
      minGroup: min,
      activated: groupSize,
      shown: groupSize >= min,
      peopleUsingBenefits: groupSize >= min ? suppressSmall(anyUse, anyUse) : null,
      categories: [...cats.entries()].map(([category, c]) => ({ category, uses: c.people.size >= min ? c.uses : null, people: c.people.size >= min ? c.people.size : null })).sort((a, b) => (b.uses ?? -1) - (a.uses ?? -1)),
      monthly: [...months.entries()].sort().slice(-12).map(([month, s]) => ({ month, people: s.size >= min ? s.size : null })),
    };
  }

  /** HR roster report: enrolment and activation status only, never health information. */
  async hrReport(user: AuthUser, orgId: string) {
    await this.corp(user, orgId, 'VIEWER', true);
    await this.expireDue({ orgId });
    const emps = await this.prisma.corporateEmployee.findMany({ where: { orgId }, orderBy: { name: 'asc' }, include: { vouchers: { orderBy: { updatedAt: 'desc' }, take: 1, include: { plan: { select: { name: true } }, membership: { select: { endsAt: true, status: true } } } } } });
    const depts = new Map<string, { employees: number; activated: number }>();
    for (const e of emps.filter((x) => x.status === 'ACTIVE')) {
      const d = depts.get(e.department ?? 'Unassigned') ?? { employees: 0, activated: 0 };
      d.employees++; if (e.vouchers[0]?.status === 'REDEEMED') d.activated++;
      depts.set(e.department ?? 'Unassigned', d);
    }
    await this.audit.log({ actorUserId: user.id, action: 'corporate.report.viewed', entityType: 'Organization', entityId: orgId, orgId });
    return {
      rows: emps.map((e) => {
        const v = e.vouchers[0];
        return { employeeCode: e.employeeCode, name: e.name, department: e.department, employment: e.status, voucher: v?.reference ?? null, plan: v?.plan.name ?? null, cardStatus: v ? v.status : 'NOT_ASSIGNED', activatedAt: v?.redeemedAt ?? null, validUntil: v?.membership?.endsAt ?? null };
      }),
      departments: [...depts.entries()].map(([department, d]) => ({ department, ...d })).sort((a, b) => b.employees - a.employees),
    };
  }

  /* ------------------------------------------------------------------ member: gifts and redemption */

  async memberGiftOrder(user: AuthUser, input: { tier: MembershipTier; quantity: number; idempotencyKey: string }) {
    const me = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { phoneVerifiedAt: true } });
    if (!me.phoneVerifiedAt) throw new ForbiddenException('Verify your mobile number before buying gift memberships');
    return this.createOrder({ userId: user.id }, input);
  }

  memberGiftPay(user: AuthUser, orderId: string, simulateFailure?: boolean) {
    return this.payOrder(user, orderId, { userId: user.id }, simulateFailure);
  }

  async memberGifts(user: AuthUser) {
    await this.expireDue({ purchaserUserId: user.id });
    const [vouchers, orders] = await Promise.all([
      this.prisma.membershipVoucher.findMany({ where: { purchaserUserId: user.id, orgId: null }, orderBy: [{ createdAt: 'desc' }, { reference: 'asc' }], include: { plan: { select: { tier: true, name: true } }, employee: { select: { id: true, name: true, employeeCode: true, department: true } } } }),
      this.prisma.voucherOrder.findMany({ where: { buyerUserId: user.id, buyerOrgId: null }, orderBy: { createdAt: 'desc' }, select: orderSelect, take: 20 }),
    ]);
    return { vouchers: vouchers.map((v) => this.presentVoucher(v)), orders };
  }

  async memberGiftSend(user: AuthUser, voucherId: string, input: VoucherGiftInput) {
    return this.prisma.$transaction(async (tx) => {
      const v = await this.lockVoucher(tx, voucherId, { userId: user.id });
      if (v.status !== 'AVAILABLE') throw new ConflictException('This gift has already been sent');
      await tx.membershipVoucher.update({ where: { id: v.id }, data: { status: 'ASSIGNED', recipientName: input.recipientName, recipientPhoneCipher: encryptJson(input.recipientPhone), recipientMasked: maskPhone(input.recipientPhone), message: input.message } });
      const code = await this.issueCode(tx, v.id);
      await this.audit.log({ actorUserId: user.id, action: 'voucher.gifted', entityType: 'MembershipVoucher', entityId: v.id }, tx);
      return { code, reference: v.reference, recipientName: input.recipientName, plan: v.plan.name, expiresAt: v.expiresAt };
    });
  }

  private async byCode(db: Tx | PrismaService, code: string) {
    return db.membershipVoucher.findUnique({ where: { codeHash: sha256(code) }, include: { plan: true, org: { select: { displayName: true } }, purchaser: { select: { name: true } } } });
  }

  private sponsorLabel(v: { purpose: string; org: { displayName: string } | null; purchaser: { name: string } | null }) {
    if (v.purpose === 'KIOSK') return 'an HNW kiosk';
    if (v.org) return v.purpose === 'EMPLOYEE' ? `${v.org.displayName} (your employer)` : `A gift from ${v.org.displayName}`;
    return `A gift from ${v.purchaser ? shortName(v.purchaser.name) : 'an HNW member'}`;
  }

  /** What a code is for, before redeeming. Same answer for unknown and used codes, so codes can't be probed. */
  async check(user: AuthUser, code: string) {
    const v = await this.byCode(this.prisma, code);
    if (!v || !voucherRedeemable(v)) throw new NotFoundException('This code isn’t valid. It may have been used, replaced or expired; ask the sender for a new one.');
    const current = await this.prisma.membership.findFirst({ where: { userId: user.id, status: { in: ['ACTIVE', 'PAID'] } }, include: { plan: { select: { name: true } } } });
    return {
      plan: { tier: v.plan.tier, name: v.plan.name, durationMonths: v.plan.durationMonths, familySeats: v.plan.familySeats },
      purpose: v.purpose, from: this.sponsorLabel(v), message: v.message, expiresAt: v.expiresAt, needsSponsorAcknowledgement: v.purpose === 'EMPLOYEE',
      blockedBy: current ? `You already have an active ${current.plan.name} membership. A sponsored or gifted membership can be activated after it ends.` : null,
    };
  }

  async redeem(user: AuthUser, input: VoucherRedeemInput) {
    const res = await this.prisma.$transaction(async (tx) => {
      const found = await this.byCode(tx, input.code);
      if (!found) throw new NotFoundException('This code isn’t valid. It may have been used, replaced or expired; ask the sender for a new one.');
      await tx.$queryRaw`SELECT "id" FROM "MembershipVoucher" WHERE "id" = ${found.id} FOR UPDATE`;
      const v = (await this.byCode(tx, input.code))!;
      if (!v || !voucherRedeemable(v)) throw new NotFoundException('This code isn’t valid. It may have been used, replaced or expired; ask the sender for a new one.');
      if (v.purpose === 'EMPLOYEE' && !input.sponsorAcknowledged) throw new BadRequestException('Please confirm you understand what your employer can see');
      const current = await tx.membership.findFirst({ where: { userId: user.id, status: { in: ['ACTIVE', 'PAID'] } } });
      if (current) throw new ConflictException('You already have an active membership. A sponsored or gifted membership can be activated after it ends.');
      const now = new Date();
      await tx.membership.updateMany({ where: { userId: user.id, status: 'PENDING_PAYMENT' }, data: { status: 'CANCELLED' } });
      const sponsorName = v.purpose === 'KIOSK' ? null : v.org ? v.org.displayName : `Gift from ${v.purchaser ? shortName(v.purchaser.name) : 'an HNW member'}`;
      const m = await tx.membership.create({ data: {
        cardNumber: newCardNumber(), verifyToken: randomBytes(24).toString('base64url'), userId: user.id, planId: v.planId, status: 'ACTIVE',
        holderName: input.holderName, city: input.city, activatedAt: now, startsAt: now, endsAt: addMonths(now, v.plan.durationMonths), sponsorName, isDemo: v.isDemo,
      } });
      await tx.membershipVoucher.update({ where: { id: v.id }, data: { status: 'REDEEMED', redeemedById: user.id, redeemedAt: now, membershipId: m.id, codeHash: null, sponsorAcknowledgedAt: v.purpose === 'EMPLOYEE' ? now : null } });
      await this.ledger.post(tx, { kind: 'VOUCHER_REDEEMED', memo: `${v.reference} activated as ${m.cardNumber}`, entries: [
        { account: VOUCHER_ACCOUNTS.UNREDEEMED, debitPaise: v.basePaise },
        { account: VOUCHER_ACCOUNTS.MEMBERSHIP_REVENUE, creditPaise: v.basePaise },
      ] });
      await this.audit.log({ actorUserId: user.id, action: 'voucher.redeemed', entityType: 'MembershipVoucher', entityId: v.id, orgId: v.orgId, metadata: { purpose: v.purpose, membershipId: m.id } }, tx);
      return { membership: m, voucher: v };
    });
    const { voucher: v, membership: m } = res;
    if (v.orgId) await this.notify.notifyOrg(v.orgId, 'Membership activated', `${v.recipientName ?? 'A recipient'} activated ${v.reference} (${v.plan.name}).`, v.purpose === 'KIOSK' ? '/portal/kiosk/membership-sale' : '/portal/corporate/card-allocation');
    else if (v.purchaserUserId) await this.notify.notifyUsers([v.purchaserUserId], 'Your gift was activated', `${v.recipientName ?? 'Your recipient'} activated the ${v.plan.name} membership you gave.`, '/membership/gift-membership');
    await this.notify.notifyUsers([user.id], `${v.plan.name} membership active`, `Your membership from ${this.sponsorLabel(v)} is active until ${m.endsAt!.toISOString().slice(0, 10)}.`, '/membership/digital-card');
    return { id: m.id, cardNumber: m.cardNumber, plan: v.plan.name, endsAt: m.endsAt, sponsorName: m.sponsorName };
  }

  /* ------------------------------------------------------------------ HNW admin */

  async adminList() {
    await this.expireDue();
    const orgs = await this.prisma.organization.findMany({ where: { type: 'CORPORATE' }, orderBy: { createdAt: 'desc' }, select: { id: true, displayName: true, legalName: true, city: true, state: true, gstin: true, verificationStatus: true, isDemo: true, createdAt: true, _count: { select: { corporateEmployees: true } } } });
    const vouchers = await this.prisma.membershipVoucher.groupBy({ by: ['orgId', 'status'], where: { orgId: { not: null } }, _count: { _all: true } });
    const spend = await this.prisma.voucherOrder.groupBy({ by: ['buyerOrgId'], where: { status: 'SUCCEEDED', buyerOrgId: { not: null } }, _sum: { totalPaise: true } });
    const gifts = await this.prisma.voucherOrder.aggregate({ where: { status: 'SUCCEEDED', buyerOrgId: null }, _sum: { totalPaise: true, quantity: true }, _count: { _all: true } });
    const giftVouchers = await this.prisma.membershipVoucher.groupBy({ by: ['status'], where: { orgId: null }, _count: { _all: true } });
    return {
      companies: orgs.map((o) => {
        const v = (s: string) => vouchers.find((x) => x.orgId === o.id && x.status === s)?._count._all ?? 0;
        return { ...o, employees: o._count.corporateEmployees, seats: { available: v('AVAILABLE'), assigned: v('ASSIGNED'), redeemed: v('REDEEMED'), expired: v('EXPIRED'), revoked: v('REVOKED') }, spendPaise: spend.find((s) => s.buyerOrgId === o.id)?._sum.totalPaise ?? 0 };
      }),
      memberGifts: { orders: gifts._count._all, vouchers: gifts._sum.quantity ?? 0, totalPaise: gifts._sum.totalPaise ?? 0, byStatus: Object.fromEntries(giftVouchers.map((g) => [g.status, g._count._all])) },
    };
  }

  async adminOrders() {
    return this.prisma.voucherOrder.findMany({ orderBy: { createdAt: 'desc' }, take: 100, select: { ...orderSelect, buyerOrg: { select: { id: true, displayName: true } }, buyerUser: { select: { name: true } } } });
  }

  /** Withdraws an unused voucher, e.g. when a code has leaked. Its value moves to expired-voucher revenue; refunds go through support. */
  async adminRevoke(user: AuthUser, voucherId: string, reason: string) {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ status: string }>>`SELECT "status" FROM "MembershipVoucher" WHERE "id" = ${voucherId} FOR UPDATE`;
      if (!rows.length) throw new NotFoundException('Voucher not found');
      if (rows[0].status !== 'AVAILABLE' && rows[0].status !== 'ASSIGNED') throw new BadRequestException('Only an unused voucher can be withdrawn');
      const v = await tx.membershipVoucher.update({ where: { id: voucherId }, data: { status: 'REVOKED', revokedAt: new Date(), revokeReason: reason, codeHash: null } });
      await this.ledger.post(tx, { kind: 'VOUCHER_REVOKED', memo: `${v.reference} withdrawn: ${reason}`, entries: [
        { account: VOUCHER_ACCOUNTS.UNREDEEMED, debitPaise: v.basePaise },
        { account: VOUCHER_ACCOUNTS.BREAKAGE, creditPaise: v.basePaise },
      ] });
      await this.audit.log({ actorUserId: user.id, action: 'voucher.revoked', entityType: 'MembershipVoucher', entityId: v.id, orgId: v.orgId, metadata: { reason } }, tx);
      return { ok: true };
    });
  }

  async adminVouchers(orgId: string) {
    const rows = await this.prisma.membershipVoucher.findMany({ where: { orgId }, orderBy: { reference: 'asc' }, take: 1000, include: { plan: { select: { tier: true, name: true } }, employee: { select: { id: true, name: true, employeeCode: true, department: true } } } });
    return rows.map((v) => this.presentVoucher(v));
  }
}
