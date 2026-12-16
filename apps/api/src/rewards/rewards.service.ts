import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Prisma, RewardCampaign, RewardEntry } from '@prisma/client';
import { randomInt } from 'node:crypto';
import {
  REWARD_ENTRY_KIND_LABEL,
  REWARD_LIMITS,
  bpsOf,
  campaignHeadline,
  campaignLaunchProblems,
  campaignOpen,
  cashbackBase,
  grantableReward,
  referralDecision,
  shortName,
  unlockProgress,
  type RewardCampaignInput,
  type RewardEntryKind,
  type RewardWithdrawInput,
} from '@hnw/validation';
import { PrismaService, Tx } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { NotificationsService } from '../common/notifications.service';
import { nextSequence } from '../common/counters';
import { decryptJson, encryptJson, sha256 } from '../common/crypto';
import type { AuthUser } from '../common/auth.decorators';
import { ACCOUNTS, LedgerService } from '../finance/ledger.service';
import { PAYMENT_GATEWAY, type PaymentGateway } from '../finance/payment-gateway';

const DAY = 86_400_000;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const OPEN_PAYOUT = ['REQUESTED'];

type OrderForCashback = Prisma.MartOrderGetPayload<{ include: { items: true; returns: { select: { status: true } } } }>;

/**
 * Referral & cashback (Module 11).
 * Single-level referrals, funded campaign budgets, rewards held until refunds and returns are no
 * longer possible, and withdrawal-only balances (not a stored-value wallet).
 */
@Injectable()
export class RewardsService {
  private readonly log = new Logger('Rewards');
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
    private readonly ledger: LedgerService,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
  ) {}

  /* ============================== Codes ============================== */

  private async seq(tx: Tx, prefix: string) {
    return `${prefix}-${String(await nextSequence(tx, prefix)).padStart(6, '0')}`;
  }

  /** The member's referral code, created on first use. */
  async ensureCode(userId: string): Promise<string> {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { referralCode: true } });
    if (u.referralCode) return u.referralCode;
    for (let i = 0; i < 8; i++) {
      const code = 'HNW' + Array.from({ length: 5 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');
      const done = await this.prisma.user.updateMany({ where: { id: userId, referralCode: null }, data: { referralCode: code } }).catch(() => ({ count: 0 }));
      if (done.count) return code;
      const again = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { referralCode: true } });
      if (again.referralCode) return again.referralCode;
    }
    throw new ConflictException('Could not create a referral code. Try again.');
  }

  /** Public check used by the sign-up page: whose code is this? Shows a short name only. */
  async lookupCode(code: string) {
    const u = await this.prisma.user.findUnique({ where: { referralCode: code.trim().toUpperCase() }, select: { name: true, disabledAt: true, deletedAt: true } });
    if (!u || u.disabledAt || u.deletedAt) throw new NotFoundException('That referral code isn’t valid');
    const campaign = await this.activeCampaign('REFERRAL_BONUS');
    return { valid: true, referrer: shortName(u.name), welcomeBonusPaise: campaign?.refereeBonusPaise ?? 0, campaign: campaign ? { code: campaign.code, name: campaign.name } : null };
  }

  /* ============================== Hooks from sign-up and membership ============================== */

  /** Records a sign-up that used a referral code. Never blocks registration: a bad code is ignored. */
  async onRegistered(refereeId: string, rawCode: string | undefined | null) {
    if (!rawCode) return null;
    try {
      const code = rawCode.trim().toUpperCase();
      const [referrer, referee] = await Promise.all([
        this.prisma.user.findUnique({ where: { referralCode: code }, select: { id: true, phone: true, disabledAt: true, deletedAt: true, deactivatedAt: true } }),
        this.prisma.user.findUniqueOrThrow({ where: { id: refereeId }, select: { id: true, phone: true, isDemo: true } }),
      ]);
      if (!referrer) return null;
      const referralsToday = await this.prisma.rewardReferral.count({ where: { referrerId: referrer.id, createdAt: { gte: new Date(Date.now() - DAY) } } });
      const d = referralDecision({ referrerId: referrer.id, refereeId, referrerPhone: referrer.phone, refereePhone: referee.phone, referrerActive: !referrer.disabledAt && !referrer.deletedAt, referralsToday });
      const row = await this.prisma.rewardReferral.create({ data: { code, referrerId: referrer.id, refereeId, status: d.status, reason: d.reason, isDemo: referee.isDemo } });
      await this.audit.log({ actorUserId: refereeId, action: 'rewards.referral_joined', entityType: 'RewardReferral', entityId: row.id, metadata: { status: d.status } });
      if (d.status === 'JOINED') await this.notify.notifyUsers([referrer.id], 'A friend joined with your code', 'You’ll earn your referral reward when they buy a paid membership.', '/rewards/conversion-status');
      return row;
    } catch (e) {
      this.log.warn(`Referral not recorded: ${(e as Error).message}`);
      return null;
    }
  }

  /** Called after a membership payment succeeds. Qualifies the referral and grants the bonus. Idempotent. */
  async onMembershipPaid(userId: string, membershipOrderId: string) {
    try {
      const ref = await this.prisma.rewardReferral.findUnique({ where: { refereeId: userId } });
      if (!ref) return;
      if (ref.status === 'HELD') {
        if (!ref.membershipOrderId) await this.prisma.rewardReferral.update({ where: { id: ref.id }, data: { membershipOrderId } });
        return;
      }
      if (ref.status !== 'JOINED') return;
      await this.qualify(ref.id, membershipOrderId);
    } catch (e) {
      this.log.warn(`Referral qualification failed: ${(e as Error).message}`);
    }
  }

  private async qualify(referralId: string, membershipOrderId: string) {
    const ref = await this.prisma.rewardReferral.findUniqueOrThrow({ where: { id: referralId } });
    // Phone numbers can be added after sign-up, so check again before paying anything.
    const [a, b] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: ref.referrerId }, select: { phone: true, disabledAt: true, deletedAt: true } }),
      this.prisma.user.findUnique({ where: { id: ref.refereeId }, select: { phone: true, name: true } }),
    ]);
    const d = referralDecision({ referrerId: ref.referrerId, refereeId: ref.refereeId, referrerPhone: a?.phone, refereePhone: b?.phone, referrerActive: !!a && !a.disabledAt && !a.deletedAt, referralsToday: 0 });
    if (d.status === 'REJECTED') {
      await this.prisma.rewardReferral.update({ where: { id: ref.id }, data: { status: 'REJECTED', reason: d.reason, membershipOrderId } });
      return;
    }
    const now = new Date();
    const campaign = await this.activeCampaign('REFERRAL_BONUS');
    await this.prisma.$transaction(async (tx) => {
      const done = await tx.rewardReferral.updateMany({ where: { id: ref.id, status: { in: ['JOINED', 'HELD'] } }, data: { status: 'QUALIFIED', qualifiedAt: now, membershipOrderId, reason: null } });
      if (!done.count) return;
      if (campaign) {
        const releaseAt = new Date(now.getTime() + campaign.holdDays * DAY);
        const calc = { rule: campaignHeadline(campaign), membershipOrderId };
        await this.grant(tx, campaign, { userId: ref.referrerId, kind: 'REFERRAL_BONUS', formulaPaise: campaign.referrerBonusPaise ?? 0, sourceKey: `ref:${campaign.id}:${ref.id}:referrer`, description: `${b ? shortName(b.name) : 'A friend'} bought a membership`, releaseAt, referralId: ref.id, calculation: calc });
        if (campaign.refereeBonusPaise) await this.grant(tx, campaign, { userId: ref.refereeId, kind: 'WELCOME_BONUS', formulaPaise: campaign.refereeBonusPaise, sourceKey: `ref:${campaign.id}:${ref.id}:referee`, description: 'Welcome bonus for joining with a friend’s code', releaseAt, referralId: ref.id, calculation: calc });
      }
      await this.audit.log({ action: 'rewards.referral_qualified', entityType: 'RewardReferral', entityId: ref.id, metadata: { campaign: campaign?.code ?? null } }, tx);
      await this.notify.notifyUsers([ref.referrerId], 'Your referral qualified', campaign ? `${b ? shortName(b.name) : 'Your friend'} bought a membership. Your reward will be ready to withdraw after ${campaign.holdDays} days.` : `${b ? shortName(b.name) : 'Your friend'} bought a membership. There’s no referral campaign running right now, so no bonus was added.`, '/rewards/qualifying-referrals', tx);
    });
  }

  /* ============================== Granting ============================== */

  private async activeCampaign(kind: string) {
    const now = new Date();
    const list = await this.prisma.rewardCampaign.findMany({ where: { kind, status: 'ACTIVE', startsAt: { lte: now }, endsAt: { gte: now } }, orderBy: { startsAt: 'asc' } });
    return list.find((c) => campaignOpen(c, now).open) ?? null;
  }

  /**
   * Grants a reward inside the caller's transaction. The campaign row is locked so two grants can't
   * overspend the budget. Returns null when nothing can be granted (cap or budget reached).
   */
  private async grant(tx: Tx, campaign: RewardCampaign, g: { userId: string; kind: RewardEntryKind; formulaPaise: number; sourceKey: string; description: string; releaseAt: Date; referralId?: string; martOrderId?: string; calculation: Record<string, unknown> }) {
    const [c] = await tx.$queryRaw<Array<{ budgetPaise: number; committedPaise: number; status: string }>>`SELECT "budgetPaise", "committedPaise", "status" FROM "RewardCampaign" WHERE "id" = ${campaign.id} FOR UPDATE`;
    if (c.status !== 'ACTIVE') return null;
    if (await tx.rewardEntry.findUnique({ where: { sourceKey: g.sourceKey } })) return null;
    const used = await tx.rewardEntry.aggregate({ where: { campaignId: campaign.id, userId: g.userId, status: { not: 'REVERSED' } }, _sum: { amountPaise: true } });
    const r = grantableReward({ formulaPaise: g.formulaPaise, memberCapPaise: campaign.perMemberCapPaise, memberUsedPaise: used._sum.amountPaise ?? 0, budgetPaise: c.budgetPaise, committedPaise: c.committedPaise });
    if (r.amountPaise <= 0) return null;
    await tx.rewardCampaign.update({ where: { id: campaign.id }, data: { committedPaise: { increment: r.amountPaise } } });
    const user = await tx.user.findUnique({ where: { id: g.userId }, select: { isDemo: true } });
    return tx.rewardEntry.create({
      data: {
        code: await this.seq(tx, 'HNW-RW'), userId: g.userId, campaignId: campaign.id, kind: g.kind, status: 'PENDING', amountPaise: r.amountPaise, sourceKey: g.sourceKey,
        description: g.description, releaseAt: g.releaseAt, referralId: g.referralId, martOrderId: g.martOrderId, isDemo: !!user?.isDemo,
        calculation: { ...g.calculation, formulaPaise: g.formulaPaise, grantedPaise: r.amountPaise, limitedBy: r.limitedBy, memberCapPaise: campaign.perMemberCapPaise } as Prisma.InputJsonValue,
      },
    });
  }

  /** Cashback base for an order, limited to one category when the campaign says so. */
  private orderBase(o: OrderForCashback, category?: string | null) {
    if (!category) return cashbackBase(o);
    let sum = 0;
    for (const it of o.items) {
      if (it.category !== category || it.qty <= 0) continue;
      const net = it.lineTotalPaise - it.sellerCouponSharePaise - it.platformCouponSharePaise;
      sum += Math.floor((net * (it.qty - it.returnedQty)) / it.qty);
    }
    // Never more than what was actually kept after refunds on the whole order.
    return Math.max(0, Math.min(sum, cashbackBase(o)));
  }

  private orderRelease(o: { settleAfter: Date | null; deliveredAt: Date | null }) {
    return o.settleAfter ?? new Date((o.deliveredAt ?? new Date()).getTime() + 7 * DAY);
  }

  /* ============================== Reconciliation ============================== */

  /**
   * Brings one member's rewards up to date (or everyone's when userId is omitted):
   * creates cashback for delivered orders, updates referral-unlock progress, and releases or
   * reverses rewards whose hold period is over. Safe to run any number of times.
   */
  async reconcile(userId?: string) {
    const now = new Date();
    const stats = { created: 0, released: 0, reversed: 0, met: 0, expired: 0 };

    // 1. Cashback campaigns: delivered HNWmart orders placed while the campaign ran.
    const cashbackCampaigns = await this.prisma.rewardCampaign.findMany({ where: { kind: 'CASHBACK', status: 'ACTIVE' } });
    for (const c of cashbackCampaigns) {
      const orders = await this.prisma.martOrder.findMany({
        where: { status: 'DELIVERED', createdAt: { gte: c.startsAt, lte: c.endsAt }, ...(userId ? { userId } : {}), ...(c.category ? { items: { some: { category: c.category } } } : {}) },
        include: { items: true, returns: { select: { status: true } } }, take: 500,
      });
      const have = new Set((await this.prisma.rewardEntry.findMany({ where: { sourceKey: { in: orders.map((o) => `cashback:${c.id}:${o.id}`) } }, select: { sourceKey: true } })).map((e) => e.sourceKey));
      for (const o of orders) {
        const key = `cashback:${c.id}:${o.id}`;
        if (have.has(key)) continue;
        const base = this.orderBase(o, c.category);
        const formula = bpsOf(base, c.cashbackBps ?? 0);
        if (formula <= 0) continue;
        const e = await this.prisma.$transaction((tx) => this.grant(tx, c, { userId: o.userId, kind: 'CASHBACK', formulaPaise: formula, sourceKey: key, description: `Cashback on HNWmart order ${o.code}`, releaseAt: this.orderRelease(o), martOrderId: o.id, calculation: { rule: campaignHeadline(c), orderCode: o.code, basePaise: base, cashbackBps: c.cashbackBps, category: c.category } }));
        if (e) stats.created++;
      }
    }

    // 2. Referral-unlock enrolments: add cashback for orders in the window, then check the target.
    const enrollments = await this.prisma.rewardEnrollment.findMany({ where: { status: { in: ['ACTIVE', 'MET'] }, closedAt: null, ...(userId ? { userId } : {}) }, include: { campaign: true } });
    for (const en of enrollments) {
      const c = en.campaign;
      const orders = await this.prisma.martOrder.findMany({
        where: { userId: en.userId, status: 'DELIVERED', createdAt: { gte: en.createdAt, lte: en.deadline }, ...(c.category ? { items: { some: { category: c.category } } } : {}) },
        include: { items: true, returns: { select: { status: true } } },
      });
      for (const o of orders) {
        const key = `unlock:${en.id}:${o.id}`;
        const base = this.orderBase(o, c.category);
        const formula = bpsOf(base, c.cashbackBps ?? 0);
        if (formula <= 0) continue;
        const made = await this.prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT "id" FROM "RewardEnrollment" WHERE "id" = ${en.id} FOR UPDATE`;
          if (await tx.rewardEntry.findUnique({ where: { sourceKey: key } })) return false;
          const used = await tx.rewardEntry.aggregate({ where: { enrollmentId: en.id, status: { not: 'REVERSED' } }, _sum: { amountPaise: true } });
          const amount = Math.min(formula, en.reservedPaise - (used._sum.amountPaise ?? 0));
          if (amount <= 0) return false;
          await tx.rewardEntry.create({ data: { code: await this.seq(tx, 'HNW-RW'), userId: en.userId, campaignId: c.id, enrollmentId: en.id, kind: 'UNLOCK_CASHBACK', status: 'PENDING', amountPaise: amount, sourceKey: key, description: `Cashback on HNWmart order ${o.code} (unlocks with ${c.requiredReferrals} referrals)`, releaseAt: this.orderRelease(o), martOrderId: o.id, calculation: { rule: campaignHeadline(c), orderCode: o.code, basePaise: base, cashbackBps: c.cashbackBps, formulaPaise: formula, grantedPaise: amount, reservedPaise: en.reservedPaise, limitedBy: amount < formula ? 'MEMBER_CAP' : 'NONE' } as Prisma.InputJsonValue } });
          return true;
        });
        if (made) stats.created++;
      }
      if (en.status === 'ACTIVE') {
        const qualified = await this.prisma.rewardReferral.count({ where: { referrerId: en.userId, status: 'QUALIFIED', qualifiedAt: { gte: en.createdAt, lte: en.deadline } } });
        if (unlockProgress(qualified, c.requiredReferrals ?? 1).met) {
          await this.prisma.rewardEnrollment.update({ where: { id: en.id }, data: { status: 'MET', metAt: now } });
          await this.notify.notifyUsers([en.userId], 'Cashback unlocked', `You reached ${c.requiredReferrals} qualified referrals for “${c.name}”. Your cashback will be ready after each order’s return window.`, `/rewards/progress-meter?campaign=${c.code}`);
          stats.met++;
        } else if (now > en.deadline) {
          await this.prisma.$transaction(async (tx) => {
            const pend = await tx.rewardEntry.findMany({ where: { enrollmentId: en.id, status: 'PENDING' } });
            await tx.rewardEntry.updateMany({ where: { enrollmentId: en.id, status: 'PENDING' }, data: { status: 'REVERSED', reversedAt: now, reverseReason: `Fewer than ${c.requiredReferrals} qualified referrals by the deadline` } });
            await tx.rewardEnrollment.update({ where: { id: en.id }, data: { status: 'EXPIRED', closedAt: now } });
            await tx.rewardCampaign.update({ where: { id: c.id }, data: { committedPaise: { decrement: en.reservedPaise } } });
            stats.reversed += pend.length;
          });
          await this.notify.notifyUsers([en.userId], 'Referral target not reached', `“${c.name}” ended for you without reaching ${c.requiredReferrals} qualified referrals, so the cashback wasn’t unlocked.`, `/rewards/progress-meter?campaign=${c.code}`);
          stats.expired++;
        }
      }
    }

    // 3. Release or reverse rewards whose hold is over.
    const due = await this.prisma.rewardEntry.findMany({ where: { status: 'PENDING', releaseAt: { lte: now }, ...(userId ? { userId } : {}) }, include: { enrollment: true }, take: 1000 });
    for (const e of due) {
      const r = await this.releaseOne(e, now);
      if (r === 'released') stats.released++;
      if (r === 'reversed') stats.reversed++;
    }

    // 4. Close met enrolments whose window has passed and whose rewards are all settled; unused reservation goes back to the budget.
    const toClose = await this.prisma.rewardEnrollment.findMany({ where: { status: 'MET', closedAt: null, deadline: { lt: now }, ...(userId ? { userId } : {}), entries: { none: { status: 'PENDING' } } } });
    for (const en of toClose) {
      await this.prisma.$transaction(async (tx) => {
        const used = await tx.rewardEntry.aggregate({ where: { enrollmentId: en.id, status: 'AVAILABLE' }, _sum: { amountPaise: true } });
        const unused = en.reservedPaise - (used._sum.amountPaise ?? 0);
        await tx.rewardEnrollment.update({ where: { id: en.id }, data: { closedAt: now, reservedPaise: used._sum.amountPaise ?? 0 } });
        if (unused > 0) await tx.rewardCampaign.update({ where: { id: en.campaignId }, data: { committedPaise: { decrement: unused } } });
      });
    }
    return stats;
  }

  private async releaseOne(e: RewardEntry & { enrollment: { status: string } | null }, now: Date): Promise<'released' | 'reversed' | 'waiting'> {
    let amount = e.amountPaise;
    let reverse: string | null = null;
    if (e.enrollmentId && e.enrollment?.status !== 'MET') return 'waiting';
    if (e.martOrderId) {
      const o = await this.prisma.martOrder.findUnique({ where: { id: e.martOrderId }, include: { items: true, returns: { select: { status: true } } } });
      if (!o || o.status !== 'DELIVERED') reverse = 'The order was cancelled';
      else if (o.returns.some((r) => r.status === 'REQUESTED')) return 'waiting'; // a return is being decided
      else {
        const c = e.campaignId ? await this.prisma.rewardCampaign.findUnique({ where: { id: e.campaignId } }) : null;
        const base = this.orderBase(o, c?.category);
        amount = Math.min(e.amountPaise, bpsOf(base, c?.cashbackBps ?? 0));
        if (amount <= 0) reverse = 'The order was fully returned or refunded';
      }
    }
    if (e.referralId) {
      const ref = await this.prisma.rewardReferral.findUnique({ where: { id: e.referralId } });
      const order = ref?.membershipOrderId ? await this.prisma.membershipOrder.findUnique({ where: { id: ref.membershipOrderId }, select: { status: true } }) : null;
      if (!ref || ref.status !== 'QUALIFIED' || order?.status !== 'SUCCEEDED') reverse = 'The membership purchase was not completed';
    }
    return this.prisma.$transaction(async (tx) => {
      const [locked] = await tx.$queryRaw<Array<{ status: string }>>`SELECT "status" FROM "RewardEntry" WHERE "id" = ${e.id} FOR UPDATE`;
      if (locked.status !== 'PENDING') return 'waiting' as const;
      const giveBack = reverse ? e.amountPaise : e.amountPaise - amount;
      if (giveBack > 0 && e.campaignId && !e.enrollmentId) await tx.rewardCampaign.update({ where: { id: e.campaignId }, data: { committedPaise: { decrement: giveBack } } });
      if (reverse) {
        await tx.rewardEntry.update({ where: { id: e.id }, data: { status: 'REVERSED', reversedAt: now, reverseReason: reverse } });
        return 'reversed' as const;
      }
      const calc = { ...(e.calculation as Record<string, unknown>), ...(amount < e.amountPaise ? { reducedFromPaise: e.amountPaise, reducedReason: 'Part of the order was returned or refunded' } : {}) };
      await tx.rewardEntry.update({ where: { id: e.id }, data: { status: 'AVAILABLE', releasedAt: now, amountPaise: amount, calculation: calc as Prisma.InputJsonValue } });
      await this.ledger.post(tx, { kind: 'REWARD_RELEASED', memo: `${e.code} ${REWARD_ENTRY_KIND_LABEL[e.kind as RewardEntryKind] ?? e.kind}`, entries: [{ account: ACCOUNTS.REWARD_EXPENSE, debitPaise: amount }, { account: ACCOUNTS.REWARDS_PAYABLE, creditPaise: amount }] });
      return 'released' as const;
    });
  }

  /* ============================== Member views ============================== */

  private async balances(userId: string) {
    const [byStatus, payouts] = await Promise.all([
      this.prisma.rewardEntry.groupBy({ by: ['status'], where: { userId }, _sum: { amountPaise: true } }),
      this.prisma.rewardPayout.groupBy({ by: ['status'], where: { userId }, _sum: { amountPaise: true } }),
    ]);
    const s = (st: string) => byStatus.find((x) => x.status === st)?._sum.amountPaise ?? 0;
    const p = (st: string) => payouts.find((x) => x.status === st)?._sum.amountPaise ?? 0;
    const earned = s('AVAILABLE');
    return { pendingPaise: s('PENDING'), earnedPaise: earned, inProcessPaise: p('REQUESTED'), withdrawnPaise: p('PAID'), availablePaise: earned - p('REQUESTED') - p('PAID'), reversedPaise: s('REVERSED') };
  }

  private campaignView(c: RewardCampaign, now = new Date()) {
    const open = campaignOpen(c, now);
    return {
      id: c.id, code: c.code, name: c.name, kind: c.kind, status: c.status, summary: c.summary, headline: campaignHeadline(c), termsText: c.termsText,
      startsAt: c.startsAt, endsAt: c.endsAt, budgetPaise: c.budgetPaise, budgetLeftPaise: Math.max(0, c.budgetPaise - c.committedPaise),
      budgetUsedPct: c.budgetPaise ? Math.min(100, Math.round((c.committedPaise / c.budgetPaise) * 100)) : 0,
      perMemberCapPaise: c.perMemberCapPaise, referrerBonusPaise: c.referrerBonusPaise, refereeBonusPaise: c.refereeBonusPaise, cashbackBps: c.cashbackBps,
      requiredReferrals: c.requiredReferrals, windowDays: c.windowDays, holdDays: c.holdDays, category: c.category, isDemo: c.isDemo, open: open.open, closedReason: open.reason,
    };
  }

  async summary(user: AuthUser) {
    await this.reconcile(user.id);
    const code = await this.ensureCode(user.id);
    const now = new Date();
    const [bal, refs, campaigns, enrollments, recent, me] = await Promise.all([
      this.balances(user.id),
      this.prisma.rewardReferral.groupBy({ by: ['status'], where: { referrerId: user.id }, _count: { _all: true } }),
      this.prisma.rewardCampaign.findMany({ where: { status: 'ACTIVE', endsAt: { gte: now } }, orderBy: { startsAt: 'asc' } }),
      this.prisma.rewardEnrollment.findMany({ where: { userId: user.id }, include: { campaign: true }, orderBy: { createdAt: 'desc' } }),
      this.prisma.rewardEntry.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 6 }),
      this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { phoneVerifiedAt: true } }),
    ]);
    const count = (st: string) => refs.find((r) => r.status === st)?._count._all ?? 0;
    return {
      code, sharePath: `/register?ref=${code}`, balances: bal,
      referrals: { joined: count('JOINED'), qualified: count('QUALIFIED'), held: count('HELD'), rejected: count('REJECTED'), total: refs.reduce((n, r) => n + r._count._all, 0) },
      campaigns: campaigns.map((c) => this.campaignView(c, now)),
      enrollments: await Promise.all(enrollments.map((e) => this.enrollmentView(e))),
      recent: recent.map((e) => this.entryView(e)),
      phoneVerified: !!me.phoneVerifiedAt,
      limits: REWARD_LIMITS,
    };
  }

  private async enrollmentView(e: Prisma.RewardEnrollmentGetPayload<{ include: { campaign: true } }>) {
    const [qualified, used] = await Promise.all([
      this.prisma.rewardReferral.count({ where: { referrerId: e.userId, status: 'QUALIFIED', qualifiedAt: { gte: e.createdAt, lte: e.deadline } } }),
      this.prisma.rewardEntry.aggregate({ where: { enrollmentId: e.id, status: { not: 'REVERSED' } }, _sum: { amountPaise: true } }),
    ]);
    return { id: e.id, status: e.status, campaign: { code: e.campaign.code, name: e.campaign.name, headline: campaignHeadline(e.campaign), category: e.campaign.category }, joinedAt: e.createdAt, deadline: e.deadline, metAt: e.metAt, reservedPaise: e.reservedPaise, earnedPaise: used._sum.amountPaise ?? 0, progress: unlockProgress(qualified, e.campaign.requiredReferrals ?? 1) };
  }

  private entryView(e: RewardEntry) {
    return { id: e.id, code: e.code, kind: e.kind, kindLabel: REWARD_ENTRY_KIND_LABEL[e.kind as RewardEntryKind] ?? e.kind, status: e.status, amountPaise: e.amountPaise, description: e.description, releaseAt: e.releaseAt, releasedAt: e.releasedAt, reversedAt: e.reversedAt, reverseReason: e.reverseReason, createdAt: e.createdAt, campaignId: e.campaignId };
  }

  async campaigns() {
    const now = new Date();
    const rows = await this.prisma.rewardCampaign.findMany({ where: { status: { in: ['ACTIVE', 'PAUSED', 'ENDED'] } }, orderBy: [{ status: 'asc' }, { startsAt: 'desc' }] });
    return rows.map((c) => this.campaignView(c, now));
  }

  async campaign(user: AuthUser | undefined, code: string) {
    const c = await this.prisma.rewardCampaign.findUnique({ where: { code } });
    if (!c || c.status === 'DRAFT') throw new NotFoundException('Campaign not found');
    let mine: unknown = null;
    if (user) {
      const [used, enrollment] = await Promise.all([
        this.prisma.rewardEntry.aggregate({ where: { campaignId: c.id, userId: user.id, status: { not: 'REVERSED' } }, _sum: { amountPaise: true } }),
        this.prisma.rewardEnrollment.findUnique({ where: { campaignId_userId: { campaignId: c.id, userId: user.id } }, include: { campaign: true } }),
      ]);
      mine = { earnedPaise: used._sum.amountPaise ?? 0, capLeftPaise: Math.max(0, c.perMemberCapPaise - (used._sum.amountPaise ?? 0)), enrollment: enrollment ? await this.enrollmentView(enrollment) : null };
    }
    return { ...this.campaignView(c), mine };
  }

  /** Join a referral-unlock campaign. Reserves the member's maximum cashback from the budget so the promise can be kept. */
  async join(user: AuthUser, code: string) {
    const c = await this.prisma.rewardCampaign.findUnique({ where: { code } });
    if (!c || c.kind !== 'REFERRAL_UNLOCK') throw new NotFoundException('Campaign not found');
    const me = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { phoneVerifiedAt: true, isDemo: true } });
    if (!me.phoneVerifiedAt) throw new BadRequestException('Verify your mobile number first, so each person can join only once');
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const [locked] = await tx.$queryRaw<Array<{ budgetPaise: number; committedPaise: number; status: string }>>`SELECT "budgetPaise", "committedPaise", "status" FROM "RewardCampaign" WHERE "id" = ${c.id} FOR UPDATE`;
      const open = campaignOpen({ ...c, ...locked }, now);
      if (!open.open) throw new BadRequestException(open.reason ?? 'This campaign is closed');
      if (locked.budgetPaise - locked.committedPaise < c.perMemberCapPaise) throw new BadRequestException('Not enough budget is left to reserve your full cashback, so this campaign is closed to new members');
      if (await tx.rewardEnrollment.findUnique({ where: { campaignId_userId: { campaignId: c.id, userId: user.id } } })) throw new ConflictException('You’ve already joined this campaign');
      const deadline = new Date(Math.min(now.getTime() + (c.windowDays ?? 30) * DAY, c.endsAt.getTime()));
      const en = await tx.rewardEnrollment.create({ data: { campaignId: c.id, userId: user.id, reservedPaise: c.perMemberCapPaise, deadline } });
      await tx.rewardCampaign.update({ where: { id: c.id }, data: { committedPaise: { increment: c.perMemberCapPaise } } });
      await this.audit.log({ actorUserId: user.id, action: 'rewards.campaign_joined', entityType: 'RewardEnrollment', entityId: en.id, metadata: { campaign: c.code } }, tx);
      return { id: en.id, deadline, reservedPaise: en.reservedPaise };
    });
  }

  async referrals(user: AuthUser) {
    const rows = await this.prisma.rewardReferral.findMany({ where: { referrerId: user.id }, orderBy: { createdAt: 'desc' } });
    const [people, entries] = await Promise.all([
      this.prisma.user.findMany({ where: { id: { in: rows.map((r) => r.refereeId) } }, select: { id: true, name: true, deletedAt: true } }),
      this.prisma.rewardEntry.findMany({ where: { userId: user.id, referralId: { in: rows.map((r) => r.id) } } }),
    ]);
    const name = new Map(people.map((p) => [p.id, p.deletedAt ? 'Deleted account' : shortName(p.name)]));
    return rows.map((r) => {
      const e = entries.find((x) => x.referralId === r.id);
      return { id: r.id, name: name.get(r.refereeId) ?? 'Member', status: r.status, reason: r.status === 'HELD' ? 'Being checked by HNW' : r.reason, joinedAt: r.createdAt, qualifiedAt: r.qualifiedAt, reward: e ? { code: e.code, status: e.status, amountPaise: e.amountPaise, releaseAt: e.releaseAt } : null };
    });
  }

  async entries(user: AuthUser, status?: string) {
    await this.reconcile(user.id);
    const rows = await this.prisma.rewardEntry.findMany({ where: { userId: user.id, ...(status && status !== 'ALL' ? { status } : {}) }, orderBy: { createdAt: 'desc' }, take: 200 });
    return rows.map((e) => this.entryView(e));
  }

  async entry(user: AuthUser, code: string) {
    const e = await this.prisma.rewardEntry.findUnique({ where: { code }, include: { campaign: true } });
    if (!e || e.userId !== user.id) throw new NotFoundException('Reward not found');
    return { ...this.entryView(e), calculation: e.calculation, campaign: e.campaign ? { code: e.campaign.code, name: e.campaign.name, headline: campaignHeadline(e.campaign), holdDays: e.campaign.holdDays } : null };
  }

  /** HNWmart products that earn cashback in a running campaign, with the estimated cashback. */
  async cashbackProducts() {
    const now = new Date();
    const camps = (await this.prisma.rewardCampaign.findMany({ where: { kind: { in: ['CASHBACK', 'REFERRAL_UNLOCK'] }, status: 'ACTIVE', startsAt: { lte: now }, endsAt: { gte: now } } })).filter((c) => campaignOpen(c, now).open);
    const out: Array<{ campaign: ReturnType<RewardsService['campaignView']>; products: Array<{ id: string; slug: string; name: string; brand: string; category: string; store: string; unit: string; pricePaise: number; mrpPaise: number; estCashbackPaise: number; isDemo: boolean; seller: string; imageFileId: string | null }> }> = [];
    for (const c of camps) {
      const products = await this.prisma.martProduct.findMany({ where: { active: true, takenDownAt: null, stock: { gt: 0 }, org: { type: 'SELLER', verificationStatus: 'VERIFIED' }, ...(c.category ? { category: c.category } : {}) }, include: { org: { select: { displayName: true } } }, orderBy: [{ soldCount: 'desc' }, { ratingAvg: 'desc' }], take: 12 });
      out.push({ campaign: this.campaignView(c, now), products: products.map((p) => ({ id: p.id, slug: p.slug, name: p.name, brand: p.brand, category: p.category, store: p.store, unit: p.unit, pricePaise: p.pricePaise, mrpPaise: p.mrpPaise, estCashbackPaise: Math.min(bpsOf(p.pricePaise, c.cashbackBps ?? 0), c.perMemberCapPaise), isDemo: p.isDemo, seller: p.org.displayName, imageFileId: p.imageFileId })) });
    }
    return out;
  }

  /* ============================== Withdrawals ============================== */

  async payouts(user: AuthUser) {
    const rows = await this.prisma.rewardPayout.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' } });
    return { balances: await this.balances(user.id), payouts: rows.map((p) => ({ id: p.id, code: p.code, amountPaise: p.amountPaise, method: p.method, maskedTo: p.maskedTo, status: p.status, decisionNote: p.decisionNote, gatewayRef: p.gatewayRef, createdAt: p.createdAt, decidedAt: p.decidedAt })) };
  }

  async withdraw(user: AuthUser, input: RewardWithdrawInput) {
    const me = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { phoneVerifiedAt: true, isDemo: true } });
    if (!me.phoneVerifiedAt) throw new BadRequestException('Verify your mobile number before withdrawing');
    const dest = input.method === 'UPI' ? input.upiId : `${input.accountNumber}|${input.ifsc}`;
    const accountHash = sha256(`${input.method}:${dest}`);
    const maskedTo = input.method === 'UPI' ? `UPI ${input.upiId.replace(/^(.{2}).*(@.*)$/, '$1•••$2')}` : `Bank ••••${input.accountNumber.slice(-4)} · ${input.ifsc}`;
    return this.prisma.$transaction(async (tx) => {
      // One withdrawal at a time per member; the lock stops two requests spending the same balance.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'reward-payout:' + user.id}))`;
      if (await tx.rewardPayout.findFirst({ where: { userId: user.id, status: { in: OPEN_PAYOUT } } })) throw new ConflictException('You already have a withdrawal being processed');
      const [earned, out] = await Promise.all([
        tx.rewardEntry.aggregate({ where: { userId: user.id, status: 'AVAILABLE' }, _sum: { amountPaise: true } }),
        tx.rewardPayout.aggregate({ where: { userId: user.id, status: { in: ['REQUESTED', 'PAID'] } }, _sum: { amountPaise: true } }),
      ]);
      const available = (earned._sum.amountPaise ?? 0) - (out._sum.amountPaise ?? 0);
      if (input.amountPaise > available) throw new BadRequestException(`You can withdraw up to ₹${Math.max(0, available) / 100}`);
      const others = await tx.rewardPayout.findMany({ where: { accountHash, userId: { not: user.id } }, distinct: ['userId'], select: { userId: true } });
      const riskNote = others.length ? `This account was also used by ${others.length} other member${others.length > 1 ? 's' : ''}` : null;
      const p = await tx.rewardPayout.create({ data: { code: await this.seq(tx, 'HNW-WD'), userId: user.id, amountPaise: input.amountPaise, method: input.method, detailsCipher: encryptJson(input), maskedTo, accountHash, riskNote, isDemo: me.isDemo } });
      await this.audit.log({ actorUserId: user.id, action: 'rewards.withdrawal_requested', entityType: 'RewardPayout', entityId: p.id, metadata: { amountPaise: p.amountPaise, method: p.method, flagged: !!riskNote } }, tx);
      return { id: p.id, code: p.code, amountPaise: p.amountPaise, maskedTo, status: p.status };
    });
  }

  /* ============================== Disputes ============================== */

  async disputes(user: AuthUser) {
    return this.prisma.rewardDispute.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' } });
  }

  async raiseDispute(user: AuthUser, input: { topic: string; reference?: string; details: string }) {
    const open = await this.prisma.rewardDispute.count({ where: { userId: user.id, status: 'OPEN' } });
    if (open >= 3) throw new BadRequestException('You have 3 open disputes. We’ll answer those first.');
    const me = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { isDemo: true } });
    return this.prisma.$transaction(async (tx) => {
      const d = await tx.rewardDispute.create({ data: { code: await this.seq(tx, 'HNW-RD'), userId: user.id, topic: input.topic, reference: input.reference || null, details: input.details, isDemo: me.isDemo } });
      await this.audit.log({ actorUserId: user.id, action: 'rewards.dispute_raised', entityType: 'RewardDispute', entityId: d.id, metadata: { topic: d.topic } }, tx);
      return d;
    });
  }

  /* ============================== Admin ============================== */

  async adminOverview() {
    const [payable, entries, payouts, campaigns, held, disputes, openPayouts] = await Promise.all([
      this.prisma.ledgerEntry.aggregate({ where: { account: ACCOUNTS.REWARDS_PAYABLE }, _sum: { debitPaise: true, creditPaise: true } }),
      this.prisma.rewardEntry.groupBy({ by: ['status'], _sum: { amountPaise: true }, _count: { _all: true } }),
      this.prisma.rewardPayout.groupBy({ by: ['status'], _sum: { amountPaise: true }, _count: { _all: true } }),
      this.prisma.rewardCampaign.findMany({ where: { status: { in: ['ACTIVE', 'PAUSED'] } } }),
      this.prisma.rewardReferral.count({ where: { status: 'HELD' } }),
      this.prisma.rewardDispute.count({ where: { status: 'OPEN' } }),
      this.prisma.rewardPayout.count({ where: { status: 'REQUESTED' } }),
    ]);
    const e = (st: string) => entries.find((x) => x.status === st)?._sum.amountPaise ?? 0;
    const p = (st: string) => payouts.find((x) => x.status === st)?._sum.amountPaise ?? 0;
    return {
      owedToMembersPaise: (payable._sum.creditPaise ?? 0) - (payable._sum.debitPaise ?? 0),
      pendingPaise: e('PENDING'), releasedPaise: e('AVAILABLE'), reversedPaise: e('REVERSED'), paidOutPaise: p('PAID'), requestedPaise: p('REQUESTED'),
      budgetPaise: campaigns.reduce((n, c) => n + c.budgetPaise, 0), committedPaise: campaigns.reduce((n, c) => n + c.committedPaise, 0),
      queues: { heldReferrals: held, openDisputes: disputes, payoutRequests: openPayouts },
    };
  }

  private async names(ids: string[]) {
    const users = await this.prisma.user.findMany({ where: { id: { in: [...new Set(ids)] } }, select: { id: true, name: true, email: true } });
    return new Map(users.map((u) => [u.id, u]));
  }

  async adminPayouts(status?: string) {
    const rows = await this.prisma.rewardPayout.findMany({ where: status && status !== 'ALL' ? { status } : {}, orderBy: { createdAt: 'desc' }, take: 200 });
    const n = await this.names(rows.map((r) => r.userId));
    return rows.map((p) => ({ id: p.id, code: p.code, member: n.get(p.userId)?.name ?? 'Member', memberId: p.userId, amountPaise: p.amountPaise, method: p.method, maskedTo: p.maskedTo, status: p.status, riskNote: p.riskNote, decisionNote: p.decisionNote, gatewayRef: p.gatewayRef, createdAt: p.createdAt, decidedAt: p.decidedAt, isDemo: p.isDemo }));
  }

  async decidePayout(admin: AuthUser, id: string, input: { action: 'PAY' | 'REJECT'; note?: string }) {
    const p = await this.prisma.rewardPayout.findUnique({ where: { id } });
    if (!p) throw new NotFoundException('Withdrawal not found');
    if (p.status !== 'REQUESTED') throw new ConflictException('This withdrawal has already been decided');
    const now = new Date();
    if (input.action === 'REJECT') {
      const done = await this.prisma.rewardPayout.updateMany({ where: { id, status: 'REQUESTED' }, data: { status: 'REJECTED', decidedById: admin.id, decidedAt: now, decisionNote: input.note } });
      if (!done.count) throw new ConflictException('This withdrawal has already been decided');
      await this.audit.log({ actorUserId: admin.id, action: 'rewards.withdrawal_rejected', entityType: 'RewardPayout', entityId: id, metadata: { note: input.note } });
      await this.notify.notifyUsers([p.userId], 'Withdrawal not processed', `${p.code}: ${input.note}. The amount is back in your available rewards.`, '/rewards/payout-details');
      return { status: 'REJECTED' };
    }
    // Balance can fall below the request if a reward was adjusted after the request; check again.
    const bal = await this.balances(p.userId);
    if (bal.availablePaise < 0) throw new BadRequestException('The member’s available rewards are now less than this withdrawal. Reject it with a note.');
    const claim = await this.prisma.rewardPayout.updateMany({ where: { id, status: 'REQUESTED', decidedById: null }, data: { decidedById: admin.id } });
    if (!claim.count) throw new ConflictException('Another administrator is processing this withdrawal');
    let ref: string;
    try {
      ref = (await this.gateway.payout(`user:${p.userId}`, p.amountPaise, p.code)).gatewayRef;
    } catch (e) {
      await this.prisma.rewardPayout.update({ where: { id }, data: { decidedById: null } });
      throw new BadRequestException(`The payout couldn’t be sent: ${(e as Error).message}`);
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.rewardPayout.update({ where: { id }, data: { status: 'PAID', gateway: this.gateway.name, gatewayRef: ref, decidedAt: now, decisionNote: input.note || null } });
      await this.ledger.post(tx, { kind: 'REWARD_PAYOUT', memo: `${p.code} reward withdrawal`, entries: [{ account: ACCOUNTS.REWARDS_PAYABLE, debitPaise: p.amountPaise }, { account: ACCOUNTS.GATEWAY_CLEARING, creditPaise: p.amountPaise }] });
      await this.audit.log({ actorUserId: admin.id, action: 'rewards.withdrawal_paid', entityType: 'RewardPayout', entityId: id, metadata: { amountPaise: p.amountPaise, gatewayRef: ref } }, tx);
      await this.notify.notifyUsers([p.userId], 'Rewards sent', `₹${(p.amountPaise / 100).toLocaleString('en-IN')} is on its way to ${p.maskedTo} (${p.code}).`, '/rewards/payout-details', tx);
    });
    return { status: 'PAID', gatewayRef: ref };
  }

  async adminReferrals(status?: string) {
    const rows = await this.prisma.rewardReferral.findMany({ where: status && status !== 'ALL' ? { status } : {}, orderBy: { createdAt: 'desc' }, take: 200 });
    const n = await this.names(rows.flatMap((r) => [r.referrerId, r.refereeId]));
    return rows.map((r) => ({ id: r.id, code: r.code, status: r.status, reason: r.reason, referrer: n.get(r.referrerId)?.name ?? '—', referrerId: r.referrerId, referee: n.get(r.refereeId)?.name ?? '—', refereeId: r.refereeId, paid: !!r.membershipOrderId, createdAt: r.createdAt, qualifiedAt: r.qualifiedAt, reviewNote: r.reviewNote, isDemo: r.isDemo }));
  }

  async reviewReferral(admin: AuthUser, id: string, input: { action: 'APPROVE' | 'REJECT'; note: string }) {
    const r = await this.prisma.rewardReferral.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('Referral not found');
    if (r.status !== 'HELD') throw new ConflictException('Only referrals on hold can be reviewed');
    const now = new Date();
    if (input.action === 'REJECT') {
      await this.prisma.rewardReferral.update({ where: { id }, data: { status: 'REJECTED', reason: 'Not eligible after a check by HNW', reviewedById: admin.id, reviewNote: input.note, reviewedAt: now } });
    } else {
      await this.prisma.rewardReferral.update({ where: { id }, data: { status: 'JOINED', reason: null, reviewedById: admin.id, reviewNote: input.note, reviewedAt: now } });
      if (r.membershipOrderId) await this.qualify(id, r.membershipOrderId);
    }
    await this.audit.log({ actorUserId: admin.id, action: `rewards.referral_${input.action === 'APPROVE' ? 'approved' : 'rejected'}`, entityType: 'RewardReferral', entityId: id, metadata: { note: input.note } });
    return this.prisma.rewardReferral.findUniqueOrThrow({ where: { id } });
  }

  async adminDisputes(status?: string) {
    const rows = await this.prisma.rewardDispute.findMany({ where: status && status !== 'ALL' ? { status } : {}, orderBy: { createdAt: 'desc' }, take: 200 });
    const n = await this.names(rows.map((r) => r.userId));
    return rows.map((d) => ({ ...d, member: n.get(d.userId)?.name ?? 'Member' }));
  }

  async decideDispute(admin: AuthUser, id: string, input: { outcome: 'RESOLVED' | 'REJECTED'; note: string; adjustmentPaise?: number }) {
    const d = await this.prisma.rewardDispute.findUnique({ where: { id } });
    if (!d) throw new NotFoundException('Dispute not found');
    if (d.status !== 'OPEN') throw new ConflictException('This dispute has already been decided');
    const adj = input.outcome === 'RESOLVED' ? input.adjustmentPaise ?? 0 : 0;
    if (adj < 0) {
      const bal = await this.balances(d.userId);
      if (bal.availablePaise + adj < 0) throw new BadRequestException('A deduction can’t be more than the member’s available rewards');
    }
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const done = await tx.rewardDispute.updateMany({ where: { id, status: 'OPEN' }, data: { status: input.outcome, resolutionNote: input.note, decidedById: admin.id, decidedAt: now } });
      if (!done.count) throw new ConflictException('This dispute has already been decided');
      if (adj !== 0) {
        const e = await tx.rewardEntry.create({ data: { code: await this.seq(tx, 'HNW-RW'), userId: d.userId, kind: 'ADJUSTMENT', status: 'AVAILABLE', amountPaise: adj, description: `Adjustment for dispute ${d.code}`, releasedAt: now, createdById: admin.id, calculation: { dispute: d.code, note: input.note } as Prisma.InputJsonValue, isDemo: d.isDemo } });
        await tx.rewardDispute.update({ where: { id }, data: { adjustmentEntryId: e.id } });
        const amt = Math.abs(adj);
        await this.ledger.post(tx, { kind: 'REWARD_ADJUSTMENT', memo: `${e.code} for ${d.code}`, entries: adj > 0 ? [{ account: ACCOUNTS.REWARD_EXPENSE, debitPaise: amt }, { account: ACCOUNTS.REWARDS_PAYABLE, creditPaise: amt }] : [{ account: ACCOUNTS.REWARDS_PAYABLE, debitPaise: amt }, { account: ACCOUNTS.REWARD_EXPENSE, creditPaise: amt }] });
      }
      await this.audit.log({ actorUserId: admin.id, action: 'rewards.dispute_decided', entityType: 'RewardDispute', entityId: id, metadata: { outcome: input.outcome, adjustmentPaise: adj } }, tx);
      await this.notify.notifyUsers([d.userId], input.outcome === 'RESOLVED' ? 'Your rewards dispute was resolved' : 'Your rewards dispute was reviewed', `${d.code}: ${input.note}`, '/rewards/disputes', tx);
    });
    return this.prisma.rewardDispute.findUniqueOrThrow({ where: { id } });
  }

  /** Reverse a pending reward, e.g. after confirmed fraud. Available rewards are corrected through a dispute adjustment instead. */
  async reverseEntry(admin: AuthUser, id: string, reason: string) {
    const e = await this.prisma.rewardEntry.findUnique({ where: { id } });
    if (!e) throw new NotFoundException('Reward not found');
    if (e.status !== 'PENDING') throw new ConflictException('Only pending rewards can be reversed. Use a dispute adjustment for released rewards.');
    await this.prisma.$transaction(async (tx) => {
      const done = await tx.rewardEntry.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'REVERSED', reversedAt: new Date(), reverseReason: reason } });
      if (!done.count) throw new ConflictException('This reward has just changed. Refresh and try again.');
      if (e.campaignId && !e.enrollmentId) await tx.rewardCampaign.update({ where: { id: e.campaignId }, data: { committedPaise: { decrement: e.amountPaise } } });
      await this.audit.log({ actorUserId: admin.id, action: 'rewards.entry_reversed', entityType: 'RewardEntry', entityId: id, metadata: { reason, amountPaise: e.amountPaise } }, tx);
      await this.notify.notifyUsers([e.userId], 'A pending reward was cancelled', `${e.code}: ${reason}`, '/rewards/transaction-history', tx);
    });
    return { status: 'REVERSED' };
  }

  async adminEntries(status?: string) {
    const rows = await this.prisma.rewardEntry.findMany({ where: status && status !== 'ALL' ? { status } : {}, orderBy: { createdAt: 'desc' }, take: 200 });
    const n = await this.names(rows.map((r) => r.userId));
    return rows.map((e) => ({ ...this.entryView(e), member: n.get(e.userId)?.name ?? 'Member', memberId: e.userId }));
  }

  /* ---------- Campaigns ---------- */

  async adminCampaigns() {
    const rows = await this.prisma.rewardCampaign.findMany({ orderBy: [{ createdAt: 'desc' }] });
    const counts = await this.prisma.rewardEntry.groupBy({ by: ['campaignId'], where: { campaignId: { in: rows.map((r) => r.id) }, status: { not: 'REVERSED' } }, _count: { _all: true }, _sum: { amountPaise: true } });
    const enr = await this.prisma.rewardEnrollment.groupBy({ by: ['campaignId'], where: { campaignId: { in: rows.map((r) => r.id) } }, _count: { _all: true } });
    return rows.map((c) => ({ ...this.campaignView(c), committedPaise: c.committedPaise, launchedAt: c.launchedAt, endedAt: c.endedAt, rewards: counts.find((x) => x.campaignId === c.id)?._count._all ?? 0, rewardedPaise: counts.find((x) => x.campaignId === c.id)?._sum.amountPaise ?? 0, enrollments: enr.find((x) => x.campaignId === c.id)?._count._all ?? 0, launchProblems: campaignLaunchProblems(c) }));
  }

  private campaignData(input: RewardCampaignInput) {
    return {
      name: input.name, kind: input.kind, summary: input.summary, termsText: input.termsText, startsAt: input.startsAt, endsAt: input.endsAt, budgetPaise: input.budgetPaise, perMemberCapPaise: input.perMemberCapPaise,
      referrerBonusPaise: input.kind === 'REFERRAL_BONUS' ? input.referrerBonusPaise ?? null : null,
      refereeBonusPaise: input.kind === 'REFERRAL_BONUS' ? input.refereeBonusPaise ?? null : null,
      cashbackBps: input.kind !== 'REFERRAL_BONUS' ? input.cashbackBps ?? null : null,
      requiredReferrals: input.kind === 'REFERRAL_UNLOCK' ? input.requiredReferrals ?? null : null,
      windowDays: input.kind === 'REFERRAL_UNLOCK' ? input.windowDays ?? null : null,
      holdDays: input.holdDays, category: input.kind !== 'REFERRAL_BONUS' ? input.category || null : null,
    };
  }

  async createCampaign(admin: AuthUser, input: RewardCampaignInput) {
    return this.prisma.$transaction(async (tx) => {
      const c = await tx.rewardCampaign.create({ data: { ...this.campaignData(input), code: await this.seq(tx, 'HNW-RC'), createdById: admin.id } });
      await this.audit.log({ actorUserId: admin.id, action: 'rewards.campaign_created', entityType: 'RewardCampaign', entityId: c.id, metadata: { name: c.name, kind: c.kind, budgetPaise: c.budgetPaise } }, tx);
      return c;
    });
  }

  async updateCampaign(admin: AuthUser, id: string, input: RewardCampaignInput) {
    const c = await this.prisma.rewardCampaign.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Campaign not found');
    if (c.status === 'ENDED') throw new ConflictException('An ended campaign can’t be edited');
    if (c.status !== 'DRAFT') {
      // Live terms can't change under members' feet: only the budget and end date may grow.
      const next = this.campaignData(input);
      const changed = (['kind', 'perMemberCapPaise', 'cashbackBps', 'referrerBonusPaise', 'refereeBonusPaise', 'requiredReferrals', 'windowDays', 'termsText', 'category', 'holdDays'] as const).some((f) => (next[f] ?? null) !== (c[f] ?? null));
      if (changed)
        throw new ConflictException('A launched campaign’s terms can’t change. End it and start a new one; you can still raise the budget or extend the end date.');
      if (input.endsAt < c.endsAt) throw new ConflictException('A launched campaign’s end date can only be extended');
    }
    if (input.budgetPaise < c.committedPaise) throw new BadRequestException(`The budget can’t go below what is already committed (₹${c.committedPaise / 100})`);
    const updated = await this.prisma.rewardCampaign.update({ where: { id }, data: c.status === 'DRAFT' ? this.campaignData(input) : { name: input.name, summary: input.summary, budgetPaise: input.budgetPaise, endsAt: input.endsAt } });
    await this.audit.log({ actorUserId: admin.id, action: 'rewards.campaign_updated', entityType: 'RewardCampaign', entityId: id, metadata: { budgetPaise: updated.budgetPaise, endsAt: updated.endsAt } });
    return updated;
  }

  async setCampaignStatus(admin: AuthUser, id: string, status: 'ACTIVE' | 'PAUSED' | 'ENDED', reason?: string) {
    const c = await this.prisma.rewardCampaign.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Campaign not found');
    if (c.status === 'ENDED') throw new ConflictException('This campaign has ended');
    if (c.status === status) return c;
    if (status === 'ACTIVE') {
      const p = campaignLaunchProblems(c);
      if (p.length) throw new BadRequestException(p.join('. '));
      if (c.kind === 'REFERRAL_BONUS') {
        const other = await this.prisma.rewardCampaign.findFirst({ where: { kind: 'REFERRAL_BONUS', status: 'ACTIVE', id: { not: id }, startsAt: { lte: c.endsAt }, endsAt: { gte: c.startsAt } } });
        if (other) throw new ConflictException(`Only one referral bonus can run at a time. “${other.name}” overlaps these dates.`);
      }
    }
    const now = new Date();
    const updated = await this.prisma.rewardCampaign.update({ where: { id }, data: { status, ...(status === 'ACTIVE' && !c.launchedAt ? { launchedAt: now } : {}), ...(status === 'ENDED' ? { endedAt: now } : {}) } });
    await this.audit.log({ actorUserId: admin.id, action: 'rewards.campaign_status', entityType: 'RewardCampaign', entityId: id, metadata: { from: c.status, to: status, reason } });
    return updated;
  }

  /** Read the decrypted destination of a withdrawal, for finance staff paying it manually. Logged. */
  async payoutDestination(admin: AuthUser, id: string) {
    const p = await this.prisma.rewardPayout.findUnique({ where: { id } });
    if (!p) throw new NotFoundException('Withdrawal not found');
    if (p.status !== 'REQUESTED') throw new ForbiddenException('Destination details are only shown while a withdrawal is open');
    await this.audit.log({ actorUserId: admin.id, action: 'rewards.withdrawal_details_viewed', entityType: 'RewardPayout', entityId: id });
    const d = decryptJson<RewardWithdrawInput>(p.detailsCipher);
    return d.method === 'UPI' ? { method: 'UPI', holderName: d.holderName, upiId: d.upiId } : { method: 'BANK', holderName: d.holderName, accountNumber: d.accountNumber, ifsc: d.ifsc };
  }
}
