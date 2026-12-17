import { BadRequestException, Injectable } from '@nestjs/common';
import { FRAUD_RULES, type FraudRuleCode } from '@hnw/validation';
import { PrismaService } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { AuthUser } from '../common/auth.decorators';
import { sha256 } from '../common/crypto';

const HOUR = 3_600_000;

export interface FraudSignal {
  fingerprint: string;
  rule: FraudRuleCode;
  title: string;
  severity: 'low' | 'medium' | 'high';
  subject: { type: 'USER' | 'ORG' | 'PHONE' | 'NETWORK'; id: string | null; label: string; href: string | null };
  count: number;
  threshold: number;
  windowHours: number;
  lastAt: string;
  evidence: string;
  state: 'OPEN' | 'REVIEWED';
  review: { outcome: string; note: string; reviewer: string; at: string } | null;
}

/**
 * Rule-based fraud signals computed from recent activity. They are prompts for a person to look at,
 * never automatic penalties: no account is blocked by a signal.
 */
@Injectable()
export class FraudService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  private since(rule: FraudRuleCode) {
    return new Date(Date.now() - FRAUD_RULES[rule].windowHours * HOUR);
  }

  async signals(): Promise<FraudSignal[]> {
    const raw: Array<Omit<FraudSignal, 'fingerprint' | 'title' | 'severity' | 'threshold' | 'windowHours' | 'state' | 'review'> & { key: string }> = [];
    const R = FRAUD_RULES;

    // 1. Repeated failed sign-ins on one account.
    const failed = await this.prisma.auditEvent.groupBy({ by: ['entityId'], where: { action: 'auth.login_failed', entityId: { not: null }, createdAt: { gte: this.since('FAILED_LOGINS') } }, _count: { _all: true }, _max: { createdAt: true } });
    for (const f of failed.filter((x) => x._count._all >= R.FAILED_LOGINS.threshold)) raw.push({ key: `user:${f.entityId}`, rule: 'FAILED_LOGINS', subject: { type: 'USER', id: f.entityId, label: '', href: `/admin/members/${f.entityId}` }, count: f._count._all, lastAt: f._max.createdAt!.toISOString(), evidence: `${f._count._all} failed sign-ins in 24 hours` });

    // 2. Many sign-in codes for one mobile number (SMS pumping or account takeover attempts).
    const otp = await this.prisma.otpChallenge.groupBy({ by: ['phone'], where: { createdAt: { gte: this.since('OTP_FLOOD') } }, _count: { _all: true }, _max: { createdAt: true } });
    for (const o of otp.filter((x) => x._count._all >= R.OTP_FLOOD.threshold)) raw.push({ key: `phone:${sha256(o.phone).slice(0, 16)}`, rule: 'OTP_FLOOD', subject: { type: 'PHONE', id: null, label: `••••••${o.phone.slice(-4)}`, href: null }, count: o._count._all, lastAt: o._max.createdAt!.toISOString(), evidence: `${o._count._all} codes requested in 24 hours` });

    // 3. A partner desk scanning card codes HNW doesn't recognise (guessing QR codes).
    const unknown = await this.prisma.auditEvent.groupBy({ by: ['orgId'], where: { action: 'membership.card_verified', orgId: { not: null }, metadata: { path: ['found'], equals: false }, createdAt: { gte: this.since('UNKNOWN_CARDS') } }, _count: { _all: true }, _max: { createdAt: true } });
    for (const u of unknown.filter((x) => x._count._all >= R.UNKNOWN_CARDS.threshold)) raw.push({ key: `org:${u.orgId}`, rule: 'UNKNOWN_CARDS', subject: { type: 'ORG', id: u.orgId, label: '', href: null }, count: u._count._all, lastAt: u._max.createdAt!.toISOString(), evidence: `${u._count._all} unrecognised card codes scanned in 24 hours` });

    // 4. Many benefits used on one membership in a day.
    const usage = await this.prisma.benefitUsage.groupBy({ by: ['membershipId'], where: { usedAt: { gte: this.since('BENEFIT_VELOCITY') } }, _sum: { quantity: true }, _max: { usedAt: true } });
    const heavy = usage.filter((x) => (x._sum.quantity ?? 0) >= R.BENEFIT_VELOCITY.threshold);
    const owners = new Map((await this.prisma.membership.findMany({ where: { id: { in: heavy.map((h) => h.membershipId) } }, select: { id: true, userId: true } })).map((m) => [m.id, m.userId]));
    for (const h of heavy) { const uid = owners.get(h.membershipId) ?? null; raw.push({ key: `membership:${h.membershipId}`, rule: 'BENEFIT_VELOCITY', subject: { type: 'USER', id: uid, label: '', href: uid ? `/admin/members/${uid}` : null }, count: h._sum.quantity ?? 0, lastAt: h._max.usedAt!.toISOString(), evidence: `${h._sum.quantity} benefit uses in 24 hours, including family cards` }); }

    // 5. Frequent refunds on one account.
    const since30 = this.since('REFUND_PATTERN');
    const [tr, lr, mr] = await Promise.all([
      this.prisma.teleConsult.findMany({ where: { refundedAt: { gte: since30 } }, select: { userId: true, refundedAt: true } }),
      this.prisma.labBooking.findMany({ where: { refundedAt: { gte: since30 } }, select: { userId: true, refundedAt: true } }),
      this.prisma.refund.findMany({ where: { createdAt: { gte: since30 } }, select: { createdAt: true, booking: { select: { requesterUserId: true } } } }),
    ]);
    const refunds = new Map<string, { n: number; last: Date }>();
    for (const [uid, at] of [...tr.map((x) => [x.userId, x.refundedAt!] as const), ...lr.map((x) => [x.userId, x.refundedAt!] as const), ...mr.map((x) => [x.booking.requesterUserId, x.createdAt] as const)]) {
      const r = refunds.get(uid) ?? { n: 0, last: at }; r.n++; if (at > r.last) r.last = at; refunds.set(uid, r);
    }
    for (const [uid, r] of refunds) if (r.n >= R.REFUND_PATTERN.threshold) raw.push({ key: `user:${uid}`, rule: 'REFUND_PATTERN', subject: { type: 'USER', id: uid, label: '', href: `/admin/members/${uid}` }, count: r.n, lastAt: r.last.toISOString(), evidence: `${r.n} refunds in 30 days` });

    // 6. Several member accounts signing in from one network.
    const sess = await this.prisma.session.findMany({ where: { createdAt: { gte: this.since('SHARED_DEVICE') }, ipHash: { not: null }, user: { platformRole: 'MEMBER' } }, select: { ipHash: true, userId: true, createdAt: true } });
    const nets = new Map<string, { users: Set<string>; last: Date }>();
    for (const s of sess) { const n = nets.get(s.ipHash!) ?? { users: new Set(), last: s.createdAt }; n.users.add(s.userId); if (s.createdAt > n.last) n.last = s.createdAt; nets.set(s.ipHash!, n); }
    for (const [ip, n] of nets) if (n.users.size >= R.SHARED_DEVICE.threshold) raw.push({ key: `net:${ip.slice(0, 16)}`, rule: 'SHARED_DEVICE', subject: { type: 'NETWORK', id: null, label: `Network ${ip.slice(0, 8)}`, href: null }, count: n.users.size, lastAt: n.last.toISOString(), evidence: `${n.users.size} member accounts signed in from one network in 7 days (can be a family, office or clinic)` });

    // 7. Many sign-ups on one referral code (fake accounts farming referral rewards).
    const burst = await this.prisma.rewardReferral.groupBy({ by: ['referrerId'], where: { createdAt: { gte: this.since('REFERRAL_BURST') } }, _count: { _all: true }, _max: { createdAt: true } });
    for (const b of burst.filter((x) => x._count._all >= R.REFERRAL_BURST.threshold)) raw.push({ key: `user:${b.referrerId}`, rule: 'REFERRAL_BURST', subject: { type: 'USER', id: b.referrerId, label: '', href: `/admin/members/${b.referrerId}` }, count: b._count._all, lastAt: b._max.createdAt!.toISOString(), evidence: `${b._count._all} sign-ups on this member’s referral code in 24 hours; new ones are held in Rewards` });

    // 8. One bank account or UPI ID receiving rewards for several members.
    const dest = await this.prisma.rewardPayout.findMany({ where: { createdAt: { gte: this.since('SHARED_PAYOUT') } }, select: { accountHash: true, userId: true, createdAt: true } });
    const accts = new Map<string, { users: Set<string>; last: Date }>();
    for (const d of dest) { const a = accts.get(d.accountHash) ?? { users: new Set(), last: d.createdAt }; a.users.add(d.userId); if (d.createdAt > a.last) a.last = d.createdAt; accts.set(d.accountHash, a); }
    for (const [h, a] of accts) if (a.users.size >= R.SHARED_PAYOUT.threshold) raw.push({ key: `payout:${h.slice(0, 16)}`, rule: 'SHARED_PAYOUT', subject: { type: 'NETWORK', id: null, label: `Payout account ${h.slice(0, 8)}`, href: '/admin/rewards' }, count: a.users.size, lastAt: a.last.toISOString(), evidence: `${a.users.size} members asked for reward withdrawals to the same account in 90 days` });

    // Labels and review state.
    const userIds = raw.filter((r) => r.subject.type === 'USER' && r.subject.id).map((r) => r.subject.id!);
    const orgIds = raw.filter((r) => r.subject.type === 'ORG' && r.subject.id).map((r) => r.subject.id!);
    const [users, orgs] = await Promise.all([
      this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } }),
      this.prisma.organization.findMany({ where: { id: { in: orgIds } }, select: { id: true, displayName: true } }),
    ]);
    const label = new Map<string, string>([...users.map((u) => [u.id, u.name] as const), ...orgs.map((o) => [o.id, o.displayName] as const)]);
    const fps = raw.map((r) => `${FRAUD_RULES[r.rule].key}:${r.key}`);
    const reviews = await this.prisma.fraudReview.findMany({ where: { fingerprint: { in: fps } }, orderBy: { createdAt: 'desc' } });
    const reviewers = new Map((await this.prisma.user.findMany({ where: { id: { in: [...new Set(reviews.map((r) => r.reviewerId))] } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
    const sev = { high: 0, medium: 1, low: 2 };
    return raw.map((r) => {
      const fingerprint = `${FRAUD_RULES[r.rule].key}:${r.key}`;
      const rev = reviews.find((x) => x.fingerprint === fingerprint);
      // A review covers the evidence seen so far; new activity after it reopens the signal.
      const reviewed = !!rev && rev.createdAt.toISOString() >= r.lastAt;
      const { key: _k, ...rest } = r;
      return {
        ...rest, fingerprint, title: FRAUD_RULES[r.rule].title, severity: FRAUD_RULES[r.rule].severity, threshold: FRAUD_RULES[r.rule].threshold, windowHours: FRAUD_RULES[r.rule].windowHours,
        subject: { ...r.subject, label: r.subject.label || (r.subject.id ? label.get(r.subject.id) ?? 'Unknown' : 'Unknown') },
        state: reviewed ? 'REVIEWED' : 'OPEN',
        review: rev ? { outcome: rev.outcome, note: rev.note, reviewer: reviewers.get(rev.reviewerId) ?? 'Staff', at: rev.createdAt.toISOString() } : null,
      } as FraudSignal;
    }).sort((a, b) => (a.state === b.state ? sev[a.severity] - sev[b.severity] || b.lastAt.localeCompare(a.lastAt) : a.state === 'OPEN' ? -1 : 1));
  }

  async review(actor: AuthUser, fingerprint: string, outcome: string, note: string) {
    const s = (await this.signals()).find((x) => x.fingerprint === fingerprint);
    if (!s) throw new BadRequestException('That signal is no longer active');
    const row = await this.prisma.fraudReview.create({ data: { fingerprint, rule: s.rule, subject: `${s.subject.type}:${s.subject.id ?? s.subject.label}`, outcome, note, reviewerId: actor.id } });
    await this.audit.log({ actorUserId: actor.id, action: 'admin.fraud.reviewed', entityType: 'FraudReview', entityId: row.id, metadata: { rule: s.rule, outcome } });
    return row;
  }
}
