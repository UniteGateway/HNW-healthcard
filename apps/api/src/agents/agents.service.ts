import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes, randomInt } from 'node:crypto';
import {
  AGENT_CODE_OF_CONDUCT, DEFAULT_AGENT_SETTINGS, agentCommission, agentPayoutSplit, agentSettingsSchema, effectiveRateBps, isAgentCode,
  maskInitials, normaliseAgentCode, releaseDate, type AgentApplyInput, type AgentPayoutDetails, type AgentSettings,
} from '@hnw/validation';
import { z } from 'zod';
import { PrismaService, Tx } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { NotificationsService } from '../common/notifications.service';
import { nextSequence } from '../common/counters';
import { decryptJson, encryptJson } from '../common/crypto';
import type { AuthUser } from '../common/auth.decorators';
import { ACCOUNTS, LedgerService } from '../finance/ledger.service';
import { PAYMENT_GATEWAY, type PaymentGateway } from '../finance/payment-gateway';

export const AGENT_ACCOUNTS = {
  EXPENSE: 'EXPENSE:SALES_PARTNER_COMMISSION',
  PAYABLE: 'LIABILITY:SALES_PARTNER_PAYABLE',
  TDS_194H: 'LIABILITY:TDS_194H_PAYABLE',
  CLEARING: ACCOUNTS.GATEWAY_CLEARING,
} as const;
const SETTINGS_KEY = 'agents.settings';
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const rupees = (p: number) => `₹${(p / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

@Injectable()
export class AgentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
    private readonly ledger: LedgerService,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
  ) {}

  async settings(db: Tx | PrismaService = this.prisma): Promise<AgentSettings> {
    const row = await db.platformSetting.findUnique({ where: { key: SETTINGS_KEY } });
    return row ? { ...DEFAULT_AGENT_SETTINGS, ...(row.value as object) } as AgentSettings : DEFAULT_AGENT_SETTINGS;
  }

  /** Public programme facts: rates per plan, hold period, TDS and the code of conduct. */
  async program() {
    const s = await this.settings();
    const plans = await this.prisma.membershipPlan.findMany({ where: { status: 'ACTIVE' }, orderBy: { pricePaise: 'asc' }, select: { tier: true, name: true, pricePaise: true } });
    return {
      plans: plans.map((p) => ({ ...p, rateBps: s.ratesBps[p.tier] ?? 0, commissionPaise: agentCommission(p.pricePaise, s.ratesBps[p.tier] ?? 0) })),
      holdDays: s.holdDays, tdsBps: s.tdsBps, minPayoutPaise: s.minPayoutPaise, attributionDays: s.attributionDays,
      codeOfConduct: AGENT_CODE_OF_CONDUCT,
    };
  }

  /** Checkout helper: is this code a live partner? Shows a first name only. */
  async validate(code: string) {
    const c = normaliseAgentCode(code);
    if (!isAgentCode(c)) return { valid: false };
    const a = await this.prisma.salesAgent.findUnique({ where: { code: c }, select: { status: true, displayName: true, businessName: true } });
    if (!a || a.status !== 'ACTIVE') return { valid: false };
    return { valid: true, code: c, name: a.businessName || a.displayName.split(/\s+/)[0] };
  }

  private async newCode(tx: Tx) {
    for (let i = 0; i < 10; i++) {
      const code = `HNWA-${Array.from({ length: 6 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('')}`;
      if (!(await tx.salesAgent.findUnique({ where: { code } }))) return code;
    }
    throw new ConflictException('Please try again');
  }

  async apply(user: AuthUser, input: AgentApplyInput) {
    const u = await this.prisma.user.findUnique({ where: { id: user.id }, select: { phoneVerifiedAt: true, isDemo: true } });
    if (!u?.phoneVerifiedAt) throw new BadRequestException('Verify your mobile number before applying');
    const existing = await this.prisma.salesAgent.findUnique({ where: { userId: user.id } });
    if (existing && existing.status !== 'REJECTED') throw new ConflictException('You have already applied');
    const data = {
      kind: input.kind, displayName: input.displayName, businessName: input.kind === 'BUSINESS' ? input.businessName : null,
      gstin: input.gstin || null, panLast4: input.pan.slice(-4), panCipher: encryptJson({ pan: input.pan }), city: input.city, channel: input.channel || null,
      status: 'PENDING', codeAcceptedAt: new Date(), reviewNote: null, reviewedAt: null,
    };
    const agent = await this.prisma.$transaction(async (tx) => existing
      ? tx.salesAgent.update({ where: { id: existing.id }, data })
      : tx.salesAgent.create({ data: { ...data, userId: user.id, code: await this.newCode(tx), isDemo: u.isDemo } }));
    await this.audit.log({ actorUserId: user.id, action: 'agent.apply', entityType: 'SalesAgent', entityId: agent.id, metadata: { kind: input.kind } });
    return this.view(agent);
  }

  private view(a: { id: string; code: string; kind: string; displayName: string; businessName: string | null; gstin: string | null; panLast4: string; city: string; channel: string | null; status: string; commissionBps: number | null; payoutHint: string | null; reviewNote: string | null; reviewedAt: Date | null; createdAt: Date; isDemo?: boolean }) {
    return { id: a.id, code: a.code, kind: a.kind, displayName: a.displayName, businessName: a.businessName, gstin: a.gstin, pan: `••••••${a.panLast4}`, city: a.city, channel: a.channel, status: a.status, commissionBps: a.commissionBps, payoutHint: a.payoutHint, reviewNote: a.reviewNote, reviewedAt: a.reviewedAt, createdAt: a.createdAt, isDemo: !!a.isDemo };
  }

  /** Moves held commissions past their cooling-off date to "ready to pay" and books the expense. */
  async releaseDue(agentId?: string) {
    const due = await this.prisma.agentCommission.findMany({ where: { status: 'HELD', releaseAt: { lte: new Date() }, ...(agentId ? { agentId } : {}) }, include: { agent: true } });
    let released = 0;
    for (const c of due) {
      await this.prisma.$transaction(async (tx) => {
        const n = await tx.agentCommission.updateMany({ where: { id: c.id, status: 'HELD' }, data: { status: 'APPROVED' } });
        if (!n.count) return;
        await this.ledger.post(tx, { kind: 'AGENT_COMMISSION', memo: `${c.orderCode} commission to ${c.agent.code}`, entries: [
          { account: AGENT_ACCOUNTS.EXPENSE, debitPaise: c.amountPaise },
          { account: AGENT_ACCOUNTS.PAYABLE, creditPaise: c.amountPaise },
        ] });
        released++;
      });
    }
    return released;
  }

  async me(user: AuthUser) {
    const a = await this.prisma.salesAgent.findUnique({ where: { userId: user.id } });
    if (!a) return { agent: null, program: await this.program() };
    if (a.status === 'ACTIVE') await this.releaseDue(a.id);
    const s = await this.settings();
    const sums = await this.prisma.agentCommission.groupBy({ by: ['status'], where: { agentId: a.id }, _sum: { amountPaise: true }, _count: true });
    const totals = Object.fromEntries(sums.map((r) => [r.status, { amountPaise: r._sum.amountPaise ?? 0, count: r._count }]));
    const month = new Date(); month.setDate(1); month.setHours(0, 0, 0, 0);
    const thisMonth = await this.prisma.agentCommission.count({ where: { agentId: a.id, createdAt: { gte: month }, status: { not: 'REVERSED' } } });
    return { agent: this.view(a), totals, salesThisMonth: thisMonth, program: await this.program(), tdsBps: s.tdsBps, minPayoutPaise: s.minPayoutPaise };
  }

  private async mine(user: AuthUser) {
    const a = await this.prisma.salesAgent.findUnique({ where: { userId: user.id } });
    if (!a) throw new NotFoundException('You are not a sales partner yet');
    return a;
  }

  async sales(user: AuthUser) {
    const a = await this.mine(user);
    return this.prisma.agentCommission.findMany({ where: { agentId: a.id }, orderBy: { createdAt: 'desc' }, take: 200, select: { id: true, orderCode: true, orderKind: true, tier: true, buyerInitials: true, basePaise: true, rateBps: true, amountPaise: true, status: true, releaseAt: true, reversedReason: true, createdAt: true } });
  }

  async payouts(user: AuthUser) {
    const a = await this.mine(user);
    return this.prisma.agentPayout.findMany({ where: { agentId: a.id }, orderBy: { createdAt: 'desc' }, select: { id: true, code: true, grossPaise: true, tdsPaise: true, netPaise: true, method: true, reference: true, createdAt: true } });
  }

  async setPayoutDetails(user: AuthUser, d: AgentPayoutDetails) {
    const a = await this.mine(user);
    const hint = d.method === 'UPI' ? `UPI ${d.upiId.replace(/^(.{2}).*(@.*)$/, '$1•••$2')}` : `Bank ••••${d.accountNumber.slice(-4)} · ${d.ifsc}`;
    await this.prisma.salesAgent.update({ where: { id: a.id }, data: { payoutCipher: encryptJson(d), payoutHint: hint } });
    await this.audit.log({ actorUserId: user.id, action: 'agent.payout_details', entityType: 'SalesAgent', entityId: a.id });
    await this.notify.notifyUsers([user.id], 'Payout details changed', `Commission will now be paid to ${hint}. If this wasn't you, contact support now.`, '/agents/dashboard', undefined, 'SECURITY');
    return { payoutHint: hint };
  }

  /**
   * Called when a membership order is paid. Creates one held commission if the order carries an active
   * partner who isn't the buyer. Idempotent per order.
   */
  async onOrderPaid(orderId: string) {
    const o = await this.prisma.membershipOrder.findUnique({ where: { id: orderId }, include: { plan: true, membership: { select: { holderName: true } } } });
    if (!o || o.status !== 'SUCCEEDED' || !o.agentId || !o.paidAt) return null;
    const a = await this.prisma.salesAgent.findUnique({ where: { id: o.agentId } });
    if (!a || a.status !== 'ACTIVE' || a.userId === o.userId) return null;
    const s = await this.settings();
    const rate = effectiveRateBps(s, o.plan.tier, a.commissionBps);
    const amount = agentCommission(o.basePaise, rate);
    if (amount <= 0) return null;
    try {
      const c = await this.prisma.agentCommission.create({ data: {
        agentId: a.id, orderId: o.id, orderCode: o.code, orderKind: o.kind, tier: o.plan.tier, buyerInitials: maskInitials(o.membership.holderName),
        basePaise: o.basePaise, rateBps: rate, amountPaise: amount, releaseAt: releaseDate(o.paidAt, s.holdDays), isDemo: a.isDemo,
      } });
      await this.notify.notifyUsers([a.userId], 'New card sale', `${o.plan.name} card sold (${o.code}). Commission ${rupees(amount)} is on hold for ${s.holdDays} days.`, '/agents/dashboard');
      return c;
    } catch { return null; } // unique orderId: already recorded
  }

  /** Resolves a code for checkout; refuses the buyer's own code. Returns the agent id or null. */
  async attribute(userId: string, code?: string | null) {
    if (!code) return null;
    const c = normaliseAgentCode(code);
    if (!isAgentCode(c)) throw new BadRequestException('That sales partner code isn’t valid');
    const a = await this.prisma.salesAgent.findUnique({ where: { code: c } });
    if (!a || a.status !== 'ACTIVE') throw new BadRequestException('That sales partner code isn’t active');
    if (a.userId === userId) throw new BadRequestException('You can’t use your own sales partner code');
    return a.id;
  }

  /* ---------------------------------------------------------------- admin */

  async adminList(status?: string) {
    await this.releaseDue();
    const agents = await this.prisma.salesAgent.findMany({ where: status ? { status } : {}, orderBy: { createdAt: 'desc' } });
    const sums = await this.prisma.agentCommission.groupBy({ by: ['agentId', 'status'], _sum: { amountPaise: true }, _count: true });
    const by = new Map<string, Record<string, { amountPaise: number; count: number }>>();
    for (const r of sums) { const m = by.get(r.agentId) ?? {}; m[r.status] = { amountPaise: r._sum.amountPaise ?? 0, count: r._count }; by.set(r.agentId, m); }
    const counts = await this.prisma.salesAgent.groupBy({ by: ['status'], _count: true });
    return {
      counts: Object.fromEntries(counts.map((c) => [c.status, c._count])),
      settings: await this.settings(),
      items: agents.map((a) => ({ ...this.view(a), totals: by.get(a.id) ?? {} })),
    };
  }

  async adminSales(agentId: string) {
    return this.prisma.agentCommission.findMany({ where: { agentId }, orderBy: { createdAt: 'desc' }, take: 200, select: { id: true, orderCode: true, orderKind: true, tier: true, buyerInitials: true, basePaise: true, rateBps: true, amountPaise: true, status: true, releaseAt: true, reversedReason: true, createdAt: true } });
  }

  async review(user: AuthUser, id: string, input: { decision: 'APPROVE' | 'REJECT' | 'SUSPEND' | 'REINSTATE'; note: string; commissionBps?: number | null }) {
    const a = await this.prisma.salesAgent.findUnique({ where: { id } });
    if (!a) throw new NotFoundException('Sales partner not found');
    if (a.userId === user.id) throw new ForbiddenException('You can’t review your own application');
    const allowed: Record<string, string[]> = { APPROVE: ['PENDING'], REJECT: ['PENDING'], SUSPEND: ['ACTIVE'], REINSTATE: ['SUSPENDED'] };
    if (!allowed[input.decision]!.includes(a.status)) throw new BadRequestException(`A ${a.status.toLowerCase()} partner can’t be ${input.decision.toLowerCase()}d`);
    const status = input.decision === 'REJECT' ? 'REJECTED' : input.decision === 'SUSPEND' ? 'SUSPENDED' : 'ACTIVE';
    const updated = await this.prisma.salesAgent.update({ where: { id }, data: { status, reviewNote: input.note, reviewedAt: new Date(), reviewedById: user.id, ...(input.commissionBps !== undefined ? { commissionBps: input.commissionBps } : {}) } });
    await this.audit.log({ actorUserId: user.id, action: `admin.agent_${input.decision.toLowerCase()}`, entityType: 'SalesAgent', entityId: id, metadata: { note: input.note, commissionBps: input.commissionBps } });
    const msg = { APPROVE: `You're approved. Your code is ${a.code}. Share your link to start earning.`, REJECT: `Your application wasn't approved: ${input.note}`, SUSPEND: `Your sales partner account is suspended: ${input.note}`, REINSTATE: 'Your sales partner account is active again.' }[input.decision];
    await this.notify.notifyUsers([a.userId], 'HNW sales partner', msg, '/agents/dashboard');
    return this.view(updated);
  }

  async updateSettings(user: AuthUser, input: z.infer<typeof agentSettingsSchema>) {
    const before = await this.settings();
    await this.prisma.platformSetting.upsert({ where: { key: SETTINGS_KEY }, create: { key: SETTINGS_KEY, value: input, updatedById: user.id }, update: { value: input, updatedById: user.id } });
    await this.audit.log({ actorUserId: user.id, action: 'admin.agent_settings', entityType: 'PlatformSetting', entityId: SETTINGS_KEY, metadata: { before, after: input } });
    return this.settings();
  }

  async reverse(user: AuthUser, commissionId: string, reason: string) {
    const c = await this.prisma.agentCommission.findUnique({ where: { id: commissionId }, include: { agent: true } });
    if (!c) throw new NotFoundException('Commission not found');
    if (c.status === 'PAID' || c.status === 'REVERSED') throw new BadRequestException(`A ${c.status.toLowerCase()} commission can’t be reversed`);
    await this.prisma.$transaction(async (tx) => {
      const n = await tx.agentCommission.updateMany({ where: { id: c.id, status: c.status }, data: { status: 'REVERSED', reversedReason: reason } });
      if (!n.count) throw new ConflictException('The commission changed; reload and try again');
      if (c.status === 'APPROVED') await this.ledger.post(tx, { kind: 'AGENT_COMMISSION_REVERSAL', memo: `${c.orderCode} commission reversed`, entries: [
        { account: AGENT_ACCOUNTS.PAYABLE, debitPaise: c.amountPaise },
        { account: AGENT_ACCOUNTS.EXPENSE, creditPaise: c.amountPaise },
      ] });
      await this.audit.log({ actorUserId: user.id, action: 'admin.agent_commission_reversed', entityType: 'AgentCommission', entityId: c.id, metadata: { reason } }, tx);
      await this.notify.notifyUsers([c.agent.userId], 'Commission reversed', `${c.orderCode}: ${reason}`, '/agents/dashboard', tx);
    });
    return { ok: true };
  }

  /** Pays everything ready for one partner, less TDS (s.194H), to their saved bank or UPI. */
  async payout(user: AuthUser, agentId: string, reference?: string) {
    await this.releaseDue(agentId);
    const s = await this.settings();
    const a = await this.prisma.salesAgent.findUnique({ where: { id: agentId } });
    if (!a) throw new NotFoundException('Sales partner not found');
    if (!a.payoutCipher) throw new BadRequestException('The partner hasn’t added bank or UPI details yet');
    const method = (decryptJson<AgentPayoutDetails>(a.payoutCipher)).method;
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "SalesAgent" WHERE "id" = ${agentId} FOR UPDATE`;
      const ready = await tx.agentCommission.findMany({ where: { agentId, status: 'APPROVED' } });
      const gross = ready.reduce((t, c) => t + c.amountPaise, 0);
      if (gross <= 0) throw new BadRequestException('Nothing is ready to pay');
      if (gross < s.minPayoutPaise) throw new BadRequestException(`The smallest payout is ${rupees(s.minPayoutPaise)}; ${rupees(gross)} is ready`);
      const split = agentPayoutSplit(gross, s.tdsBps);
      const code = `HNW-AP-${String(await nextSequence(tx, 'agent-payout')).padStart(5, '0')}`;
      const ref = reference || (await this.gateway.payout(agentId, split.netPaise, code).catch(() => ({ gatewayRef: `TEST-${randomBytes(4).toString('hex').toUpperCase()}` }))).gatewayRef;
      const p = await tx.agentPayout.create({ data: { code, agentId, ...split, method, reference: ref, createdById: user.id, isDemo: a.isDemo } });
      await tx.agentCommission.updateMany({ where: { id: { in: ready.map((c) => c.id) } }, data: { status: 'PAID', payoutId: p.id } });
      await this.ledger.post(tx, { kind: 'AGENT_PAYOUT', memo: `${code} payout to ${a.code}`, entries: [
        { account: AGENT_ACCOUNTS.PAYABLE, debitPaise: split.grossPaise },
        { account: AGENT_ACCOUNTS.TDS_194H, creditPaise: split.tdsPaise },
        { account: AGENT_ACCOUNTS.CLEARING, creditPaise: split.netPaise },
      ] });
      await this.audit.log({ actorUserId: user.id, action: 'admin.agent_payout', entityType: 'AgentPayout', entityId: p.id, metadata: { ...split, count: ready.length } }, tx);
      await this.notify.notifyUsers([a.userId], 'Commission paid', `${code}: ${rupees(split.netPaise)} after TDS of ${rupees(split.tdsPaise)}.`, '/agents/dashboard', tx);
      return p;
    });
  }
}
