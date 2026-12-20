import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes, randomInt } from 'crypto';
import type { MembershipTier, Prisma } from '@prisma/client';
import {
  addMonths,
  benefitAvailability,
  canRenew,
  maskName,
  membershipPrice,
  remainingUses,
  TIER_ORDER,
  upgradeCredit,
  usageWindowStart,
  type BenefitPeriod,
  type BenefitRedeemInput,
  type MembershipCheckoutInput,
} from '@hnw/validation';
import { PrismaService, Tx } from '../common/prisma.service';
import { AgentsService } from '../agents/agents.service';
import { RewardsService } from '../rewards/rewards.service';
import { AuditService } from '../common/audit.service';
import { NotificationsService } from '../common/notifications.service';
import { nextSequence } from '../common/counters';
import { isSupport, requireOrgRole } from '../common/access';
import type { AuthUser } from '../common/auth.decorators';
import { LedgerService } from '../finance/ledger.service';
import { PAYMENT_GATEWAY, type PaymentGateway } from '../finance/payment-gateway';

export const MEMBERSHIP_ACCOUNTS = {
  GATEWAY_CLEARING: 'ASSET:GATEWAY_CLEARING',
  MEMBERSHIP_REVENUE: 'REVENUE:MEMBERSHIP_FEES',
  GST_OUTPUT: 'LIABILITY:GST_OUTPUT_ON_MEMBERSHIP',
} as const;

const benefitInclude = { agreement: { select: { id: true, reference: true, partnerName: true, orgId: true, status: true, startsAt: true, endsAt: true, cities: true, isDemo: true } } } as const;
type BenefitRow = Prisma.PlanBenefitGetPayload<{ include: typeof benefitInclude }>;

const membershipInclude = { plan: { include: { benefits: { include: benefitInclude, orderBy: { sortOrder: 'asc' as const } } } } } as const;
type MembershipRow = Prisma.MembershipGetPayload<{ include: typeof membershipInclude }>;

/** A Luhn-valid 16-digit card number in the HNW range (sample prefix 6075). */
export function newCardNumber(): string {
  const body = '6075' + Array.from({ length: 11 }, () => randomInt(10)).join('');
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    let d = Number(body[body.length - 1 - i]);
    if (i % 2 === 0) d = d * 2 > 9 ? d * 2 - 9 : d * 2;
    sum += d;
  }
  return body + ((10 - (sum % 10)) % 10);
}

@Injectable()
export class MembershipService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
    private readonly ledger: LedgerService,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
    private readonly rewards: RewardsService,
    private readonly agents: AgentsService,
  ) {}

  /* ------------------------------ public catalogue ------------------------------ */

  /** Plans with only their live benefits for the given city. Proposed benefits are counted, never listed. */
  async plans(city?: string) {
    const plans = await this.prisma.membershipPlan.findMany({
      where: { status: { in: ['ACTIVE', 'PROPOSED'] } },
      include: { benefits: { include: benefitInclude, orderBy: { sortOrder: 'asc' } } },
      orderBy: { sortOrder: 'asc' },
    });
    const now = new Date();
    return plans.map((p) => {
      const live = p.benefits.filter((b) => benefitAvailability(b, city ?? null, now).live);
      return {
        id: p.id,
        tier: p.tier,
        name: p.name,
        tagline: p.tagline,
        status: p.status,
        purchasable: p.status === 'ACTIVE',
        priceApproved: p.priceApproved,
        price: membershipPrice(p.pricePaise, p.gstRateBps),
        durationMonths: p.durationMonths,
        familySeats: p.familySeats,
        isDemo: p.isDemo,
        benefits: p.status === 'ACTIVE' ? live.map((b) => this.publicBenefit(b)) : [],
        pendingBenefits: p.benefits.length - live.length,
      };
    });
  }

  private publicBenefit(b: BenefitRow) {
    return {
      id: b.id,
      code: b.code,
      title: b.title,
      description: b.description,
      category: b.category,
      limitCount: b.limitCount,
      period: b.period,
      familyEligible: b.familyEligible,
      restrictions: b.restrictions,
      partner: b.selfProvided ? 'HNW' : (b.agreement?.partnerName ?? null),
      cities: b.cities.length ? b.cities : (b.agreement?.cities ?? []),
    };
  }

  /* ------------------------------ my membership ------------------------------ */

  private async refreshExpiry(m: { id: string; status: string; endsAt: Date | null }) {
    if (m.status === 'ACTIVE' && m.endsAt && m.endsAt < new Date()) {
      await this.prisma.membership.update({ where: { id: m.id }, data: { status: 'EXPIRED' } });
      return true;
    }
    return false;
  }

  /** The member's current card (most recent non-cancelled), with benefit balances. */
  async mine(user: AuthUser) {
    let m = await this.prisma.membership.findFirst({ where: { userId: user.id, status: { not: 'CANCELLED' } }, include: membershipInclude, orderBy: { createdAt: 'desc' } });
    if (m && (await this.refreshExpiry(m))) m = await this.prisma.membership.findUnique({ where: { id: m.id }, include: membershipInclude });
    if (!m) return null;
    return this.present(m, true);
  }

  private async balances(m: MembershipRow) {
    const now = new Date();
    const termStart = m.startsAt ?? now;
    const out = [];
    for (const b of m.plan.benefits) {
      const avail = benefitAvailability(b, m.city, now);
      if (!avail.live) continue;
      const since = usageWindowStart(b.period as BenefitPeriod, termStart, now);
      const used = await this.prisma.benefitUsage.aggregate({ where: { membershipId: m.id, benefitId: b.id, usedAt: { gte: since } }, _sum: { quantity: true } });
      const usedCount = used._sum.quantity ?? 0;
      out.push({ ...this.publicBenefit(b), used: usedCount, remaining: remainingUses(b.limitCount, usedCount), windowStart: since, providerOrgId: b.agreement?.orgId ?? null });
    }
    return out;
  }

  private async present(m: MembershipRow, includeToken: boolean) {
    const benefits = m.status === 'ACTIVE' ? await this.balances(m) : [];
    const pendingBenefits = m.plan.benefits.filter((b) => !benefitAvailability(b, m.city).live).length;
    return {
      id: m.id,
      cardNumber: m.cardNumber,
      verifyToken: includeToken ? m.verifyToken : undefined,
      status: m.status,
      holderName: m.holderName,
      city: m.city,
      activatedAt: m.activatedAt,
      startsAt: m.startsAt,
      endsAt: m.endsAt,
      sponsorName: m.sponsorName,
      isDemo: m.isDemo,
      canRenew: (m.status === 'ACTIVE' || m.status === 'EXPIRED') && canRenew(m.endsAt),
      plan: { id: m.plan.id, tier: m.plan.tier, name: m.plan.name, pricePaise: m.plan.pricePaise, gstRateBps: m.plan.gstRateBps, durationMonths: m.plan.durationMonths, familySeats: m.plan.familySeats, priceApproved: m.plan.priceApproved },
      benefits,
      pendingBenefits,
    };
  }

  async orders(user: AuthUser) {
    return this.prisma.membershipOrder.findMany({
      where: { userId: user.id },
      include: { plan: { select: { tier: true, name: true } }, membership: { select: { cardNumber: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async usage(user: AuthUser) {
    const m = await this.prisma.membership.findFirst({ where: { userId: user.id, status: { not: 'CANCELLED' } }, orderBy: { createdAt: 'desc' } });
    if (!m) return [];
    const rows = await this.prisma.benefitUsage.findMany({ where: { membershipId: m.id }, include: { benefit: { select: { title: true, category: true } } }, orderBy: { usedAt: 'desc' } });
    const orgs = await this.prisma.organization.findMany({ where: { id: { in: rows.map((r) => r.providerOrgId).filter((x): x is string => !!x) } }, select: { id: true, displayName: true } });
    return rows.map((r) => ({ id: r.id, usedAt: r.usedAt, quantity: r.quantity, note: r.note, benefit: r.benefit, provider: orgs.find((o) => o.id === r.providerOrgId)?.displayName ?? 'HNW' }));
  }

  /* ------------------------------ checkout, renewal, upgrade ------------------------------ */

  private async purchasablePlan(tier: MembershipTier) {
    const plan = await this.prisma.membershipPlan.findUnique({ where: { tier } });
    if (!plan) throw new NotFoundException('Plan not found');
    if (plan.status !== 'ACTIVE') throw new BadRequestException(`${plan.name} is ${plan.status === 'PROPOSED' ? 'a proposed tier and cannot be purchased yet' : 'no longer offered'}`);
    return plan;
  }

  private async orderCode(tx: Tx) {
    return `HNW-MO-${String(await nextSequence(tx, 'membership-order')).padStart(6, '0')}`;
  }

  async checkout(user: AuthUser, input: MembershipCheckoutInput) {
    const existingOrder = await this.prisma.membershipOrder.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (existingOrder) {
      if (existingOrder.userId !== user.id) throw new ConflictException('Idempotency key already used');
      return existingOrder;
    }
    const plan = await this.purchasablePlan(input.tier);
    const current = await this.prisma.membership.findFirst({ where: { userId: user.id, status: { in: ['ACTIVE', 'PAID'] } } });
    if (current) throw new ConflictException('You already have an active membership. Use upgrade or renewal instead.');
    const price = membershipPrice(plan.pricePaise, plan.gstRateBps);
    const agentId = await this.agents.attribute(user.id, input.agentCode);
    return this.prisma.$transaction(async (tx) => {
      // Re-use an abandoned unpaid card rather than piling up pending ones.
      await tx.membership.updateMany({ where: { userId: user.id, status: 'PENDING_PAYMENT' }, data: { status: 'CANCELLED' } });
      const membership = await tx.membership.create({
        data: { cardNumber: newCardNumber(), verifyToken: randomBytes(24).toString('base64url'), userId: user.id, planId: plan.id, holderName: input.holderName, city: input.city },
      });
      const order = await tx.membershipOrder.create({
        data: { code: await this.orderCode(tx), membershipId: membership.id, userId: user.id, planId: plan.id, kind: 'NEW', basePaise: price.basePaise, gstRateBps: plan.gstRateBps, gstPaise: price.gstPaise, totalPaise: price.totalPaise, idempotencyKey: input.idempotencyKey, agentId },
      });
      await this.audit.log({ actorUserId: user.id, action: 'membership.checkout', entityType: 'MembershipOrder', entityId: order.id, metadata: { tier: plan.tier } }, tx);
      return order;
    });
  }

  async renew(user: AuthUser, idempotencyKey: string, agentCode?: string) {
    const prior = await this.prisma.membershipOrder.findUnique({ where: { idempotencyKey } });
    if (prior) return prior;
    const m = await this.prisma.membership.findFirst({ where: { userId: user.id, status: { in: ['ACTIVE', 'EXPIRED'] } }, include: { plan: true }, orderBy: { createdAt: 'desc' } });
    if (!m) throw new NotFoundException('No membership to renew');
    if (!canRenew(m.endsAt)) throw new BadRequestException('Renewal opens 30 days before your membership expires');
    const plan = await this.purchasablePlan(m.plan.tier);
    const price = membershipPrice(plan.pricePaise, plan.gstRateBps);
    const agentId = await this.agents.attribute(user.id, agentCode);
    return this.prisma.$transaction(async (tx) =>
      tx.membershipOrder.create({
        data: { code: await this.orderCode(tx), membershipId: m.id, userId: user.id, planId: plan.id, kind: 'RENEWAL', basePaise: price.basePaise, gstRateBps: plan.gstRateBps, gstPaise: price.gstPaise, totalPaise: price.totalPaise, idempotencyKey, agentId },
      }),
    );
  }

  async upgradeQuote(user: AuthUser, tier: MembershipTier) {
    const m = await this.prisma.membership.findFirst({ where: { userId: user.id, status: 'ACTIVE' }, include: { plan: true } });
    if (!m || !m.startsAt || !m.endsAt) throw new NotFoundException('You need an active membership to upgrade');
    const plan = await this.purchasablePlan(tier);
    if (TIER_ORDER.indexOf(plan.tier) <= TIER_ORDER.indexOf(m.plan.tier)) throw new BadRequestException('Choose a higher tier to upgrade');
    const lastPaid = await this.prisma.membershipOrder.findFirst({ where: { membershipId: m.id, status: 'SUCCEEDED' }, orderBy: { paidAt: 'desc' } });
    const paidBase = lastPaid ? lastPaid.basePaise : m.plan.pricePaise;
    const credit = upgradeCredit(paidBase, m.startsAt, m.endsAt);
    return { membership: m, plan, price: membershipPrice(plan.pricePaise, plan.gstRateBps, credit) };
  }

  async upgrade(user: AuthUser, tier: MembershipTier, idempotencyKey: string, agentCode?: string) {
    const prior = await this.prisma.membershipOrder.findUnique({ where: { idempotencyKey } });
    if (prior) return prior;
    const { membership, plan, price } = await this.upgradeQuote(user, tier);
    const agentId = await this.agents.attribute(user.id, agentCode);
    return this.prisma.$transaction(async (tx) =>
      tx.membershipOrder.create({
        data: { code: await this.orderCode(tx), membershipId: membership.id, userId: user.id, planId: plan.id, kind: 'UPGRADE', basePaise: price.basePaise, creditPaise: price.creditPaise, gstRateBps: plan.gstRateBps, gstPaise: price.gstPaise, totalPaise: price.totalPaise, idempotencyKey, agentId },
      }),
    );
  }

  async order(user: AuthUser, id: string) {
    const o = await this.prisma.membershipOrder.findUnique({ where: { id }, include: { plan: { select: { tier: true, name: true, durationMonths: true } }, membership: { select: { cardNumber: true, holderName: true, city: true, status: true, endsAt: true } } } });
    if (!o || (o.userId !== user.id && !isSupport(user))) throw new NotFoundException('Order not found');
    return o;
  }

  /** Charges an order through the payment adapter and applies it. Idempotent: a paid order is returned unchanged. */
  async pay(user: AuthUser, orderId: string, simulateFailure?: boolean) {
    const order = await this.prisma.membershipOrder.findUnique({ where: { id: orderId }, include: { plan: true, membership: true } });
    if (!order || order.userId !== user.id) throw new NotFoundException('Order not found');
    if (order.status === 'SUCCEEDED') return order;
    const charge = await this.gateway.charge({ amountPaise: order.totalPaise, currency: 'INR', idempotencyKey: `mo_${order.id}_${order.status}_${Date.now()}`, description: `${order.plan.name} membership (${order.kind.toLowerCase()})`, simulateFailure });
    if (charge.status === 'FAILED') {
      await this.prisma.membershipOrder.update({ where: { id: order.id }, data: { status: 'FAILED', gateway: this.gateway.name, gatewayRef: charge.gatewayRef, failureReason: charge.failureReason } });
      throw new BadRequestException(charge.failureReason ?? 'Payment failed');
    }
    return this.prisma.$transaction(async (tx) => {
      // Lock the order row so a concurrent retry cannot apply it twice.
      const [locked] = await tx.$queryRaw<Array<{ status: string }>>`SELECT "status" FROM "MembershipOrder" WHERE "id" = ${order.id} FOR UPDATE`;
      if (locked.status === 'SUCCEEDED') return tx.membershipOrder.findUniqueOrThrow({ where: { id: order.id } });
      const now = new Date();
      const paid = await tx.membershipOrder.update({ where: { id: order.id }, data: { status: 'SUCCEEDED', gateway: this.gateway.name, gatewayRef: charge.gatewayRef, failureReason: null, paidAt: now } });
      const m = order.membership;
      if (order.kind === 'NEW') {
        await tx.membership.update({ where: { id: m.id }, data: { status: 'PAID' } });
      } else if (order.kind === 'RENEWAL') {
        const from = m.endsAt && m.endsAt > now ? m.endsAt : now;
        await tx.membership.update({ where: { id: m.id }, data: { status: 'ACTIVE', startsAt: m.endsAt && m.endsAt > now ? m.startsAt : now, endsAt: addMonths(from, order.plan.durationMonths) } });
      } else {
        await tx.membership.update({ where: { id: m.id }, data: { planId: order.planId, startsAt: now, endsAt: addMonths(now, order.plan.durationMonths) } });
      }
      await this.ledger.post(tx, {
        kind: 'MEMBERSHIP_FEE',
        memo: `${order.code} ${order.plan.name} (${order.kind.toLowerCase()})`,
        entries: [
          { account: MEMBERSHIP_ACCOUNTS.GATEWAY_CLEARING, debitPaise: order.totalPaise },
          { account: MEMBERSHIP_ACCOUNTS.MEMBERSHIP_REVENUE, creditPaise: order.totalPaise - order.gstPaise },
          { account: MEMBERSHIP_ACCOUNTS.GST_OUTPUT, creditPaise: order.gstPaise },
        ],
      });
      await this.audit.log({ actorUserId: user.id, action: 'membership.paid', entityType: 'MembershipOrder', entityId: order.id, metadata: { kind: order.kind, totalPaise: order.totalPaise } }, tx);
      const msg = order.kind === 'NEW' ? 'Payment received. Activate your digital card to start using your benefits.' : order.kind === 'RENEWAL' ? 'Your membership has been renewed.' : `You are now on ${order.plan.name}.`;
      await this.notify.notifyUsers([user.id], `${order.plan.name} membership`, msg, order.kind === 'NEW' ? '/auth/digital-card-activation' : '/membership', tx);
      return paid;
    }).then(async (paid) => {
      // A referred member's first paid membership qualifies their referral (idempotent).
      await this.rewards.onMembershipPaid(user.id, order.id);
      // A sales partner's code earns a held, single-level commission (idempotent).
      await this.agents.onOrderPaid(order.id);
      return paid;
    });
  }

  /** Activation starts the term. Requires the card to be paid; idempotent once active. */
  async activate(user: AuthUser) {
    const m = await this.prisma.membership.findFirst({ where: { userId: user.id, status: { in: ['PAID', 'ACTIVE'] } }, include: { plan: true }, orderBy: { createdAt: 'desc' } });
    if (!m) throw new NotFoundException('No paid membership is waiting for activation');
    if (m.status === 'ACTIVE') return m;
    const now = new Date();
    const updated = await this.prisma.membership.update({ where: { id: m.id }, data: { status: 'ACTIVE', activatedAt: now, startsAt: now, endsAt: addMonths(now, m.plan.durationMonths) } });
    await this.audit.log({ actorUserId: user.id, action: 'membership.activated', entityType: 'Membership', entityId: m.id });
    return updated;
  }

  /* ------------------------------ provider-side QR verification & redemption ------------------------------ */

  private async verifiedOrg(user: AuthUser, orgId: string) {
    requireOrgRole(user, orgId, 'STAFF');
    const org = await this.prisma.organization.findUnique({ where: { id: orgId }, select: { id: true, displayName: true, verificationStatus: true } });
    if (!org || org.verificationStatus !== 'VERIFIED') throw new ForbiddenException('Only HNW-verified partners can verify member cards');
    return org;
  }

  /**
   * A verified partner scans a card QR. Returns the minimum needed at the desk: masked name, tier, validity, and only
   * the benefits that partner can honour under its own agreement. No contact, health or payment data is revealed.
   */
  /** Finds the membership behind a card token: the member's own card or an active family card. */
  private async cardByToken(db: Tx | PrismaService, token: string) {
    // Cards of a deactivated, disabled or deleted account (its own and its family cards) don't work.
    const active = async (userId: string) => { const h = await db.user.findUnique({ where: { id: userId }, select: { deactivatedAt: true, disabledAt: true, deletedAt: true } }); return !!h && !h.deactivatedAt && !h.disabledAt && !h.deletedAt; };
    const own = await db.membership.findUnique({ where: { verifyToken: token }, include: membershipInclude });
    if (own) return (await active(own.userId)) ? { m: own, family: null as null | { cardId: string; name: string; relation: string; cardNumber: string } } : null;
    const fc = await db.familyCard.findUnique({ where: { verifyToken: token }, include: { familyMember: true, membership: { include: membershipInclude } } });
    if (!fc || fc.status !== 'ACTIVE' || fc.familyMember.removedAt || !(await active(fc.membership.userId))) return null;
    return { m: fc.membership, family: { cardId: fc.id, name: fc.familyMember.name, relation: fc.familyMember.relation, cardNumber: fc.cardNumber } };
  }

  /**
   * A verified partner scans a card QR. Returns the minimum needed at the desk: masked name, tier, validity, and only
   * the benefits that partner can honour under its own agreement. No contact, health or payment data is revealed.
   * A family card shows the dependant's masked name and only benefits the plan extends to family members.
   */
  async verifyCard(user: AuthUser, token: string, orgId: string) {
    const org = await this.verifiedOrg(user, orgId);
    const card = await this.cardByToken(this.prisma, token);
    await this.audit.log({ actorUserId: user.id, action: 'membership.card_verified', entityType: 'Membership', entityId: card?.m.id ?? null, orgId, metadata: { found: !!card, family: !!card?.family } });
    if (!card) throw new NotFoundException('Card not recognised');
    await this.refreshExpiry(card.m);
    const fresh = (await this.prisma.membership.findUnique({ where: { id: card.m.id }, include: membershipInclude }))!;
    const valid = fresh.status === 'ACTIVE';
    const all = valid ? await this.balances(fresh) : [];
    const familyOk = new Set(fresh.plan.benefits.filter((b) => b.familyEligible).map((b) => b.id));
    return {
      valid,
      status: fresh.status,
      holder: maskName(card.family ? card.family.name : fresh.holderName),
      familyCard: card.family ? { relation: card.family.relation, primaryHolder: maskName(fresh.holderName) } : null,
      cardLast4: (card.family?.cardNumber ?? fresh.cardNumber).slice(-4),
      tier: fresh.plan.tier,
      planName: fresh.plan.name,
      city: fresh.city,
      validUntil: fresh.endsAt,
      isDemo: fresh.isDemo,
      verifiedBy: org.displayName,
      benefits: all.filter((b) => b.providerOrgId === orgId && (!card.family || familyOk.has(b.id))).map(({ providerOrgId: _p, ...b }) => b),
    };
  }

  async redeem(user: AuthUser, input: BenefitRedeemInput) {
    await this.verifiedOrg(user, input.orgId);
    return this.prisma.$transaction(async (tx) => {
      const card = await this.cardByToken(tx, input.token);
      if (!card) throw new NotFoundException('Card not recognised');
      const m = card.m;
      // Serialise redemptions on one membership (all its cards) so two desks cannot exceed a limit at the same time.
      await tx.$queryRaw`SELECT "id" FROM "Membership" WHERE "id" = ${m.id} FOR UPDATE`;
      const now = new Date();
      if (m.status !== 'ACTIVE' || !m.startsAt || !m.endsAt || m.endsAt < now) throw new BadRequestException('This membership is not active');
      const b = m.plan.benefits.find((x) => x.id === input.benefitId);
      if (!b) throw new NotFoundException('Benefit not on this plan');
      if (card.family && !b.familyEligible) throw new ForbiddenException('This benefit is for the main card holder only');
      if (!benefitAvailability(b, m.city, now).live) throw new BadRequestException('This benefit is not available for this member');
      if (b.agreement?.orgId !== input.orgId) throw new ForbiddenException('Your organisation is not the partner for this benefit');
      const since = usageWindowStart(b.period as BenefitPeriod, m.startsAt, now);
      const used = (await tx.benefitUsage.aggregate({ where: { membershipId: m.id, benefitId: b.id, usedAt: { gte: since } }, _sum: { quantity: true } }))._sum.quantity ?? 0;
      if (b.limitCount != null && used >= b.limitCount) throw new ConflictException('This benefit has been fully used for the current period');
      const usage = await tx.benefitUsage.create({ data: { membershipId: m.id, benefitId: b.id, providerOrgId: input.orgId, recordedByUserId: user.id, note: input.note, familyCardId: card.family?.cardId ?? null } });
      await this.audit.log({ actorUserId: user.id, action: 'membership.benefit_redeemed', entityType: 'BenefitUsage', entityId: usage.id, orgId: input.orgId, metadata: { benefit: b.code, family: !!card.family } }, tx);
      await this.notify.notifyUsers([m.userId], 'Benefit used', `${b.title} was recorded at a partner today${card.family ? ` for ${card.family.name}` : ''}.`, '/membership/benefit-ledger', tx, 'MEMBERSHIP');
      return { ...usage, remaining: remainingUses(b.limitCount, used + 1) };
    });
  }

  /* ------------------------------ admin ------------------------------ */

  adminPlans() {
    return this.prisma.membershipPlan.findMany({
      include: { benefits: { include: benefitInclude, orderBy: { sortOrder: 'asc' } }, _count: { select: { memberships: { where: { status: 'ACTIVE' } } } } },
      orderBy: { sortOrder: 'asc' },
    });
  }

  async updatePlan(user: AuthUser, id: string, data: { pricePaise?: number; status?: 'ACTIVE' | 'PROPOSED' | 'RETIRED'; priceApproved?: boolean }) {
    const plan = await this.prisma.membershipPlan.findUnique({ where: { id } });
    if (!plan) throw new NotFoundException('Plan not found');
    // Launching a proposed tier (Elite) is a business decision reserved for the super administrator.
    if (data.status === 'ACTIVE' && plan.status === 'PROPOSED' && user.platformRole !== 'SUPER_ADMIN') throw new ForbiddenException('Only a super administrator can launch a proposed tier');
    const updated = await this.prisma.membershipPlan.update({ where: { id }, data });
    await this.audit.log({ actorUserId: user.id, action: 'membership.plan_updated', entityType: 'MembershipPlan', entityId: id, metadata: data });
    return updated;
  }

  adminAgreements() {
    return this.prisma.partnerAgreement.findMany({ include: { org: { select: { displayName: true, verificationStatus: true } }, _count: { select: { benefits: true } } }, orderBy: [{ status: 'asc' }, { partnerName: 'asc' }] });
  }

  async setAgreementStatus(user: AuthUser, id: string, status: 'DRAFT' | 'ACTIVE' | 'SUSPENDED' | 'EXPIRED') {
    const a = await this.prisma.partnerAgreement.findUnique({ where: { id }, include: { org: true } });
    if (!a) throw new NotFoundException('Agreement not found');
    // No linked partner = nothing has been signed (e.g. the proposed ₹1 crore insurance incentive): it can never go live from here.
    if (status === 'ACTIVE' && !a.org) throw new BadRequestException('Link a verified, signed partner organisation before activating this agreement');
    if (status === 'ACTIVE' && a.org && a.org.verificationStatus !== 'VERIFIED') throw new BadRequestException('The partner organisation must be verified before its agreement can be activated');
    const updated = await this.prisma.partnerAgreement.update({ where: { id }, data: { status } });
    await this.audit.log({ actorUserId: user.id, action: 'membership.agreement_status', entityType: 'PartnerAgreement', entityId: id, metadata: { from: a.status, to: status } });
    return updated;
  }

  async adminStats() {
    const [byStatus, byTier, revenue] = await Promise.all([
      this.prisma.membership.groupBy({ by: ['status'], _count: true }),
      this.prisma.membership.groupBy({ by: ['planId'], where: { status: 'ACTIVE' }, _count: true }),
      this.prisma.membershipOrder.aggregate({ where: { status: 'SUCCEEDED' }, _sum: { totalPaise: true, gstPaise: true } }),
    ]);
    return { byStatus, byTier, revenuePaise: revenue._sum.totalPaise ?? 0, gstPaise: revenue._sum.gstPaise ?? 0 };
  }
}
