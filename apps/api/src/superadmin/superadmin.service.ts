import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { OrgType, PlatformRole, Prisma } from '@prisma/client';
import { DOCTOR_ROLES, ORG_REQUIRED_CREDENTIALS, accountState, disableProblem, evaluateCredentials, professionalRequiredCredentials, roleChangeProblem, ROLE_LABEL } from '@hnw/validation';
import { PrismaService } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { NotificationsService } from '../common/notifications.service';
import { AuthUser } from '../common/auth.decorators';
import { AdminService } from '../admin/admin.service';

const DAY = 86_400_000;
const monthKey = (d: Date) => d.toISOString().slice(0, 7);
const lastMonths = (n: number) => Array.from({ length: n }, (_, i) => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - n + 1 + i); return monthKey(d); });
const maskPhone = (p: string | null) => (p ? `••••••${p.slice(-4)}` : null);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const STATES = ['ACTIVE', 'DEACTIVATED', 'DISABLED', 'DELETED'] as const;

/** Money HNW took in, by stream. OPD fees are paid at the hospital and never pass through HNW. */
export type Stream = 'MEMBERSHIP' | 'TELE' | 'LAB' | 'MARKETPLACE';

@Injectable()
export class SuperAdminService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly notify: NotificationsService, private readonly admin: AdminService) {}

  /* ------------------------------ revenue helpers ------------------------------ */
  private async money(since: Date) {
    const [orders, tele, labs, pays, refunds, teleRef, labRef] = await Promise.all([
      this.prisma.membershipOrder.findMany({ where: { status: 'SUCCEEDED', paidAt: { gte: since } }, select: { totalPaise: true, gstPaise: true, paidAt: true } }),
      this.prisma.teleConsult.findMany({ where: { paidAt: { gte: since }, feePaise: { gt: 0 } }, select: { feePaise: true, paidAt: true } }),
      this.prisma.labBooking.findMany({ where: { paidAt: { gte: since }, totalPaise: { gt: 0 } }, select: { totalPaise: true, paidAt: true } }),
      this.prisma.payment.findMany({ where: { status: 'SUCCEEDED', createdAt: { gte: since } }, select: { amountPaise: true, createdAt: true } }),
      this.prisma.refund.findMany({ where: { createdAt: { gte: since } }, select: { amountPaise: true, createdAt: true } }),
      this.prisma.teleConsult.findMany({ where: { refundedAt: { gte: since } }, select: { feePaise: true, refundedAt: true } }),
      this.prisma.labBooking.findMany({ where: { refundedAt: { gte: since } }, select: { totalPaise: true, refundedAt: true } }),
    ]);
    const inflow: Array<{ stream: Stream; paise: number; at: Date }> = [
      ...orders.map((o) => ({ stream: 'MEMBERSHIP' as const, paise: o.totalPaise, at: o.paidAt! })),
      ...tele.map((t) => ({ stream: 'TELE' as const, paise: t.feePaise, at: t.paidAt! })),
      ...labs.map((l) => ({ stream: 'LAB' as const, paise: l.totalPaise, at: l.paidAt! })),
      ...pays.map((p) => ({ stream: 'MARKETPLACE' as const, paise: p.amountPaise, at: p.createdAt })),
    ];
    const outflow: Array<{ stream: Stream; paise: number; at: Date }> = [
      ...refunds.map((r) => ({ stream: 'MARKETPLACE' as const, paise: r.amountPaise, at: r.createdAt })),
      ...teleRef.map((t) => ({ stream: 'TELE' as const, paise: t.feePaise, at: t.refundedAt! })),
      ...labRef.map((l) => ({ stream: 'LAB' as const, paise: l.totalPaise, at: l.refundedAt! })),
    ];
    return { inflow, outflow, gstPaise: sum(orders.map((o) => o.gstPaise)) };
  }

  /* ------------------------------ executive dashboard ------------------------------ */
  async executive() {
    const now = new Date();
    const d30 = new Date(now.getTime() - 30 * DAY);
    const [members, newMembers, memberships, orgs, appts, tele, labs, bookings, pendingOrgs, pendingCreds, overdueGriev, dueDeletions, openDisputes, expiringCreds, m] = await Promise.all([
      this.prisma.user.count({ where: { platformRole: 'MEMBER', deletedAt: null } }),
      this.prisma.user.count({ where: { platformRole: 'MEMBER', deletedAt: null, createdAt: { gte: d30 } } }),
      this.prisma.membership.findMany({ where: { status: 'ACTIVE' }, select: { plan: { select: { tier: true } } } }),
      this.prisma.organization.groupBy({ by: ['type', 'verificationStatus'], where: { type: { not: 'HNW' } }, _count: { _all: true } }),
      this.prisma.appointment.count({ where: { createdAt: { gte: d30 } } }),
      this.prisma.teleConsult.count({ where: { createdAt: { gte: d30 } } }),
      this.prisma.labBooking.count({ where: { createdAt: { gte: d30 } } }),
      this.prisma.booking.count({ where: { createdAt: { gte: d30 } } }),
      this.prisma.organization.count({ where: { verificationStatus: 'PENDING' } }),
      this.prisma.credential.count({ where: { status: 'PENDING' } }),
      this.prisma.supportTicket.count({ where: { kind: 'GRIEVANCE', status: { notIn: ['RESOLVED', 'CLOSED'] }, resolveBy: { lt: now } } }),
      this.prisma.deletionRequest.count({ where: { status: 'REQUESTED', scheduledFor: { lte: now } } }),
      this.prisma.dispute.count({ where: { status: { not: 'RESOLVED' } } }),
      this.prisma.credential.count({ where: { status: 'VERIFIED', expiresAt: { lt: new Date(now.getTime() + 30 * DAY) } } }),
      this.money(d30),
    ]);
    const tiers: Record<string, number> = {};
    for (const x of memberships) tiers[x.plan.tier] = (tiers[x.plan.tier] ?? 0) + 1;
    const byStream = (rows: Array<{ stream: Stream; paise: number }>) => ({ MEMBERSHIP: 0, TELE: 0, LAB: 0, MARKETPLACE: 0, ...Object.fromEntries((['MEMBERSHIP', 'TELE', 'LAB', 'MARKETPLACE'] as Stream[]).map((s) => [s, sum(rows.filter((r) => r.stream === s).map((r) => r.paise))])) });
    const providers: Record<string, { verified: number; pending: number; suspended: number }> = {};
    for (const o of orgs) {
      const p = (providers[o.type] ??= { verified: 0, pending: 0, suspended: 0 });
      if (o.verificationStatus === 'VERIFIED') p.verified += o._count._all;
      else if (o.verificationStatus === 'PENDING') p.pending += o._count._all;
      else if (o.verificationStatus === 'SUSPENDED') p.suspended += o._count._all;
    }
    return {
      members: { total: members, new30: newMembers, activeMemberships: memberships.length, byTier: tiers },
      revenue30: { gross: byStream(m.inflow), refunds: byStream(m.outflow), grossPaise: sum(m.inflow.map((x) => x.paise)), refundPaise: sum(m.outflow.map((x) => x.paise)), membershipGstPaise: m.gstPaise },
      care30: { opdAppointments: appts, teleconsultations: tele, labBookings: labs, marketplaceBookings: bookings },
      providers,
      attention: { pendingProviders: pendingOrgs, pendingCredentials: pendingCreds, overdueGrievances: overdueGriev, dueDeletions, openDisputes, credentialsExpiringOrExpired: expiringCreds },
      note: 'OPD fees are paid at the hospital and are not HNW revenue. Gross amounts include GST on memberships.',
    };
  }

  /* ------------------------------ analytics ------------------------------ */
  async analytics() {
    const since = new Date(); since.setUTCDate(1); since.setUTCMonth(since.getUTCMonth() - 11); since.setUTCHours(0, 0, 0, 0);
    const months = lastMonths(12);
    const [users, m, appts, tele, labs, cities, funnel] = await Promise.all([
      this.prisma.user.findMany({ where: { platformRole: 'MEMBER', createdAt: { gte: since } }, select: { createdAt: true } }),
      this.money(since),
      this.prisma.appointment.findMany({ where: { createdAt: { gte: since } }, select: { createdAt: true, status: true } }),
      this.prisma.teleConsult.findMany({ where: { createdAt: { gte: since } }, select: { createdAt: true, status: true } }),
      this.prisma.labBooking.findMany({ where: { createdAt: { gte: since } }, select: { createdAt: true, status: true } }),
      this.prisma.membership.groupBy({ by: ['city'], where: { status: 'ACTIVE' }, _count: { _all: true }, orderBy: { _count: { city: 'desc' } }, take: 10 }),
      Promise.all([
        this.prisma.user.count({ where: { platformRole: 'MEMBER', deletedAt: null } }),
        this.prisma.user.count({ where: { platformRole: 'MEMBER', deletedAt: null, phoneVerifiedAt: { not: null } } }),
        this.prisma.user.count({ where: { platformRole: 'MEMBER', deletedAt: null, hnwMemberships: { some: { status: 'ACTIVE' } } } }),
        this.prisma.user.count({ where: { platformRole: 'MEMBER', deletedAt: null, OR: [{ appointments: { some: {} } }, { teleConsults: { some: {} } }, { labBookings: { some: {} } }] } }),
      ]),
    ]);
    const perMonth = <T>(rows: T[], at: (r: T) => Date, val: (r: T) => number = () => 1) => { const map = new Map(months.map((k) => [k, 0])); for (const r of rows) { const k = monthKey(at(r)); if (map.has(k)) map.set(k, map.get(k)! + val(r)); } return map; };
    const signups = perMonth(users, (u) => u.createdAt);
    const rev = (s: Stream) => perMonth(m.inflow.filter((x) => x.stream === s), (x) => x.at, (x) => x.paise);
    const [rm, rt, rl, rk] = [rev('MEMBERSHIP'), rev('TELE'), rev('LAB'), rev('MARKETPLACE')];
    const [ca, ct, cl] = [perMonth(appts, (a) => a.createdAt), perMonth(tele, (a) => a.createdAt), perMonth(labs, (a) => a.createdAt)];
    const rate = (rows: Array<{ status: string }>, bad: string[]) => (rows.length ? Math.round((rows.filter((r) => bad.includes(r.status)).length / rows.length) * 1000) / 10 : 0);
    return {
      months: months.map((k) => ({ month: k, signups: signups.get(k)!, membershipPaise: rm.get(k)!, telePaise: rt.get(k)!, labPaise: rl.get(k)!, marketplacePaise: rk.get(k)!, opd: ca.get(k)!, tele: ct.get(k)!, lab: cl.get(k)! })),
      funnel: [
        { step: 'Registered', count: funnel[0] },
        { step: 'Mobile verified', count: funnel[1] },
        { step: 'Active membership', count: funnel[2] },
        { step: 'Booked care', count: funnel[3] },
      ],
      topCities: cities.map((c) => ({ city: c.city, members: c._count._all })),
      rates: { opdCancelPct: rate(appts, ['CANCELLED']), opdNoShowPct: rate(appts, ['NO_SHOW']), teleExpiredPct: rate(tele, ['EXPIRED', 'DECLINED']), labCancelPct: rate(labs, ['CANCELLED']) },
    };
  }

  /* ------------------------------ members ------------------------------ */
  async members(q: { q?: string; role?: string; state?: string; tier?: string; page?: string }) {
    const page = Math.max(1, Number(q.page) || 1);
    const where: Prisma.UserWhereInput = {
      ...(q.q ? { OR: [
        { name: { contains: q.q.slice(0, 60), mode: 'insensitive' } }, { email: { contains: q.q.slice(0, 60).toLowerCase() } },
        // Phone match only when the search looks like a phone number (digits, spaces, +, -), with at least 4 digits.
        ...(/^[\d\s+()-]+$/.test(q.q) && q.q.replace(/\D/g, '').length >= 4 ? [{ phone: { endsWith: q.q.replace(/\D/g, '').slice(-10) } }] : []),
      ] } : {}),
      ...(q.role && ['MEMBER', 'SUPPORT_AGENT', 'PLATFORM_ADMIN', 'SUPER_ADMIN'].includes(q.role) ? { platformRole: q.role as PlatformRole } : {}),
      ...(q.state === 'ACTIVE' ? { disabledAt: null, deactivatedAt: null, deletedAt: null } : q.state === 'DISABLED' ? { disabledAt: { not: null }, deletedAt: null } : q.state === 'DEACTIVATED' ? { deactivatedAt: { not: null }, disabledAt: null, deletedAt: null } : q.state === 'DELETED' ? { deletedAt: { not: null } } : {}),
      ...(q.tier ? { hnwMemberships: { some: { status: 'ACTIVE', plan: { tier: q.tier as 'GOLD' } } } } : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * 25, take: 25, select: { id: true, name: true, email: true, phone: true, city: true, platformRole: true, isDemo: true, createdAt: true, disabledAt: true, deactivatedAt: true, deletedAt: true, totpEnabledAt: true, hnwMemberships: { where: { status: 'ACTIVE' }, select: { plan: { select: { tier: true } } }, take: 1 } } }),
    ]);
    return {
      total, page, pages: Math.max(1, Math.ceil(total / 25)),
      rows: rows.map((u) => ({ id: u.id, name: u.name, email: u.email, phone: maskPhone(u.phone), city: u.city, role: u.platformRole, state: accountState(u), tier: u.hnwMemberships[0]?.plan.tier ?? null, twoFactor: !!u.totpEnabledAt, isDemo: u.isDemo, createdAt: u.createdAt })),
    };
  }

  /** Account facts for support and administration. No health records, notes, results or patient details. */
  async member(actor: AuthUser, id: string) {
    const u = await this.prisma.user.findUnique({ where: { id }, include: { hnwMemberships: { include: { plan: { select: { name: true, tier: true } } }, orderBy: { createdAt: 'desc' }, take: 3 }, memberships: { include: { org: { select: { id: true, displayName: true, type: true } } } } } });
    if (!u) throw new NotFoundException('Account not found');
    const now = new Date();
    const [sessions, lastSession, counts, consents, events] = await Promise.all([
      this.prisma.session.count({ where: { userId: id, revokedAt: null, expiresAt: { gt: now } } }),
      this.prisma.session.findFirst({ where: { userId: id }, orderBy: { lastSeenAt: 'desc' }, select: { lastSeenAt: true } }),
      Promise.all([
        this.prisma.appointment.count({ where: { userId: id } }), this.prisma.teleConsult.count({ where: { userId: id } }), this.prisma.labBooking.count({ where: { userId: id } }),
        this.prisma.booking.count({ where: { requesterUserId: id } }), this.prisma.supportTicket.count({ where: { userId: id } }), this.prisma.familyMember.count({ where: { userId: id, removedAt: null } }),
      ]),
      this.prisma.consentRecord.findMany({ where: { userId: id }, orderBy: { createdAt: 'desc' } }),
      this.prisma.auditEvent.findMany({ where: { OR: [{ entityType: 'User', entityId: id }, { actorUserId: id, action: { startsWith: 'auth.' } }], action: { in: ['auth.login', 'auth.login_otp', 'auth.login_passkey', 'auth.login_2fa', 'auth.login_failed', 'auth.password_reset', 'account.reactivated', 'admin.member.disabled', 'admin.member.enabled', 'admin.member.sessions_revoked', 'admin.member.role_changed', 'privacy.deletion_requested', 'privacy.account_erased', 'security.2fa_enabled', 'security.2fa_disabled'] } }, orderBy: { createdAt: 'desc' }, take: 20 }),
    ]);
    const latest = new Map<string, { granted: boolean; at: Date }>();
    for (const c of consents) if (!latest.has(c.purpose)) latest.set(c.purpose, { granted: c.granted, at: c.createdAt });
    await this.audit.log({ actorUserId: actor.id, action: 'admin.member.viewed', entityType: 'User', entityId: id });
    const ms = u.hnwMemberships[0];
    return {
      id: u.id, name: u.name, email: u.email, emailVerified: !!u.emailVerifiedAt, phone: maskPhone(u.phone), phoneVerified: !!u.phoneVerifiedAt, city: u.city,
      role: u.platformRole, roleLabel: ROLE_LABEL[u.platformRole], state: accountState(u), disabledAt: u.disabledAt, deactivatedAt: u.deactivatedAt, deletedAt: u.deletedAt,
      twoFactor: !!u.totpEnabledAt, isDemo: u.isDemo, createdAt: u.createdAt, lastSeenAt: lastSession?.lastSeenAt ?? null, activeSessions: sessions,
      membership: ms ? { plan: ms.plan.name, tier: ms.plan.tier, status: ms.status, cardLast4: ms.cardNumber.slice(-4), endsAt: ms.endsAt, city: ms.city } : null,
      organizations: u.memberships.map((m) => ({ id: m.org.id, name: m.org.displayName, type: m.org.type, role: m.role })),
      counts: { opdAppointments: counts[0], teleconsultations: counts[1], labBookings: counts[2], marketplaceBookings: counts[3], supportRequests: counts[4], familyMembers: counts[5] },
      consents: [...latest].map(([purpose, v]) => ({ purpose, ...v })),
      events: events.map((e) => ({ action: e.action, at: e.createdAt, by: e.actorUserId === id ? 'member' : e.actorUserId ? 'staff' : 'system' })),
      privacyNote: 'Health records, clinical notes, results and patient details are never shown here.',
    };
  }

  private async target(id: string) {
    const t = await this.prisma.user.findUnique({ where: { id } });
    if (!t) throw new NotFoundException('Account not found');
    return t;
  }

  async disable(actor: AuthUser, id: string, reason: string) {
    const t = await this.target(id);
    const p = disableProblem({ actorId: actor.id, actorRole: actor.platformRole, targetId: id, targetRole: t.platformRole });
    if (p) throw new ForbiddenException(p);
    if (t.deletedAt) throw new ConflictException('This account has been deleted');
    if (t.disabledAt) throw new ConflictException('Already disabled');
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id }, data: { disabledAt: new Date() } }),
      this.prisma.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    await this.audit.log({ actorUserId: actor.id, action: 'admin.member.disabled', entityType: 'User', entityId: id, metadata: { reason } });
    return { ok: true };
  }

  async enable(actor: AuthUser, id: string, reason: string) {
    const t = await this.target(id);
    const p = disableProblem({ actorId: actor.id, actorRole: actor.platformRole, targetId: id, targetRole: t.platformRole });
    if (p) throw new ForbiddenException(p);
    if (t.deletedAt) throw new ConflictException('A deleted account can’t be re-enabled');
    if (!t.disabledAt) throw new ConflictException('This account is not disabled');
    await this.prisma.user.update({ where: { id }, data: { disabledAt: null } });
    await this.audit.log({ actorUserId: actor.id, action: 'admin.member.enabled', entityType: 'User', entityId: id, metadata: { reason } });
    await this.notify.notifyUsers([id], 'Your account is active again', 'An HNW administrator re-enabled your account. Contact support if you have questions.', '/support', undefined, 'SECURITY');
    return { ok: true };
  }

  async revokeSessions(actor: AuthUser, id: string, reason: string) {
    const t = await this.target(id);
    if (t.platformRole !== 'MEMBER' && actor.platformRole !== 'SUPER_ADMIN' && actor.id !== id) throw new ForbiddenException('Only a super administrator can sign out a staff account');
    const r = await this.prisma.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    await this.audit.log({ actorUserId: actor.id, action: 'admin.member.sessions_revoked', entityType: 'User', entityId: id, metadata: { reason, count: r.count } });
    await this.notify.notifyUsers([id], 'You were signed out', 'HNW signed your account out of all devices to protect it. Sign in again to continue.', '/support/device-sessions', undefined, 'SECURITY');
    return { revoked: r.count };
  }

  /* ------------------------------ permissions ------------------------------ */
  async staff() {
    const rows = await this.prisma.user.findMany({ where: { platformRole: { not: 'MEMBER' }, deletedAt: null }, orderBy: [{ platformRole: 'desc' }, { name: 'asc' }], select: { id: true, name: true, email: true, platformRole: true, totpEnabledAt: true, disabledAt: true, isDemo: true, createdAt: true } });
    const changes = await this.prisma.auditEvent.findMany({ where: { action: 'admin.member.role_changed' }, orderBy: { createdAt: 'desc' }, take: 30 });
    const names = new Map((await this.prisma.user.findMany({ where: { id: { in: [...new Set(changes.flatMap((c) => [c.actorUserId!, c.entityId!]).filter(Boolean))] } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
    return {
      staff: rows.map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.platformRole, twoFactor: !!u.totpEnabledAt, disabled: !!u.disabledAt, isDemo: u.isDemo, since: u.createdAt })),
      history: changes.map((c) => { const md = (c.metadata ?? {}) as { from?: string; to?: string; reason?: string }; return { at: c.createdAt, by: names.get(c.actorUserId ?? '') ?? 'Unknown', target: names.get(c.entityId ?? '') ?? 'Unknown', from: md.from, to: md.to, reason: md.reason }; }),
    };
  }

  async setRole(actor: AuthUser, id: string, role: PlatformRole, reason: string) {
    return this.prisma.$transaction(async (tx) => {
      // Serialise role changes so two super admins can't demote each other at the same moment.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(726026)`;
      const t = await tx.user.findUnique({ where: { id } });
      if (!t) throw new NotFoundException('Account not found');
      const activeSuperAdmins = await tx.user.count({ where: { platformRole: 'SUPER_ADMIN', disabledAt: null, deletedAt: null } });
      const p = roleChangeProblem({ actorId: actor.id, actorRole: actor.platformRole, targetId: id, targetRole: t.platformRole, newRole: role, targetHas2fa: !!t.totpEnabledAt, targetDeleted: !!t.deletedAt, activeSuperAdmins });
      if (p) throw new UnprocessableEntityException(p);
      await tx.user.update({ where: { id }, data: { platformRole: role } });
      // New rights take effect on the next sign-in; old sessions can't keep the old role.
      await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      await this.audit.log({ actorUserId: actor.id, action: 'admin.member.role_changed', entityType: 'User', entityId: id, metadata: { from: t.platformRole, to: role, reason } }, tx);
      await this.notify.notifyUsers([id], 'Your HNW role changed', `Your role is now: ${ROLE_LABEL[role]}. Sign in again to continue.`, '/member', tx, 'SECURITY');
      return { id, role };
    });
  }

  /* ------------------------------ providers ------------------------------ */
  async providers(type: OrgType, q: { q?: string; city?: string; status?: string }) {
    const now = new Date();
    const soon = new Date(now.getTime() + 30 * DAY);
    const d30 = new Date(now.getTime() - 30 * DAY);
    const rows = await this.prisma.organization.findMany({
      where: { type, ...(q.q ? { displayName: { contains: q.q.slice(0, 60), mode: 'insensitive' } } : {}), ...(q.city ? { city: { equals: q.city, mode: 'insensitive' } } : {}), ...(q.status ? { verificationStatus: q.status as 'VERIFIED' } : {}) },
      orderBy: [{ verificationStatus: 'asc' }, { displayName: 'asc' }], take: 200,
      include: {
        credentials: { where: { professionalId: null, resourceId: null }, select: { type: true, status: true, expiresAt: true } },
        _count: { select: { resources: true, departments: true, labTests: true, professionals: true, appointments: { where: { createdAt: { gte: d30 } } }, labBookings: { where: { createdAt: { gte: d30 } } }, teleConsults: { where: { createdAt: { gte: d30 } } } } },
      },
    });
    return rows.map((o) => {
      const ev = evaluateCredentials(ORG_REQUIRED_CREDENTIALS[o.type], o.credentials, now);
      return {
        id: o.id, name: o.displayName, legalName: o.legalName, city: o.city, state: o.state, status: o.verificationStatus, verifiedAt: o.verifiedAt, reviewNote: o.reviewNote,
        ratingAvg: o.ratingAvg, ratingCount: o.ratingCount, platformFeeBps: o.platformFeeBps, isDemo: o.isDemo,
        counts: { listings: o._count.resources, departments: o._count.departments, tests: o._count.labTests, professionals: o._count.professionals, appointments30: o._count.appointments, labBookings30: o._count.labBookings, teleconsults30: o._count.teleConsults },
        licences: { ok: ev.ok, missing: ev.missing, expired: ev.expired, expiringSoon: ev.expiringSoon, nextExpiry: o.credentials.filter((c) => c.status === 'VERIFIED' && c.expiresAt).map((c) => c.expiresAt!).sort((a, b) => a.getTime() - b.getTime()).find((d) => d < soon) ?? null },
      };
    });
  }

  async providerAction(actor: AuthUser, id: string, action: 'SUSPEND' | 'REINSTATE', reason: string) {
    const o = await this.prisma.organization.findUnique({ where: { id } });
    if (!o || o.type === 'HNW') throw new NotFoundException('Provider not found');
    if (action === 'SUSPEND' && o.verificationStatus !== 'VERIFIED') throw new ConflictException('Only a verified provider can be suspended');
    if (action === 'REINSTATE' && o.verificationStatus !== 'SUSPENDED') throw new ConflictException('Only a suspended provider can be reinstated');
    // Reinstating re-runs the licence check: a provider with an expired mandatory licence stays suspended.
    return this.admin.reviewOrg(actor, id, action === 'SUSPEND' ? 'SUSPEND' : 'APPROVE', reason);
  }

  async doctors(q: { q?: string; status?: string; specialty?: string }) {
    const now = new Date();
    const rows = await this.prisma.professional.findMany({
      where: { role: { in: [...DOCTOR_ROLES] }, ...(q.q ? { OR: [{ fullName: { contains: q.q.slice(0, 60), mode: 'insensitive' } }, { registrationNumber: { contains: q.q.slice(0, 30), mode: 'insensitive' } }] } : {}), ...(q.status ? { verificationStatus: q.status as 'VERIFIED' } : {}), ...(q.specialty ? { specialty: { contains: q.specialty, mode: 'insensitive' } } : {}) },
      orderBy: [{ verificationStatus: 'asc' }, { fullName: 'asc' }], take: 300,
      include: { org: { select: { id: true, displayName: true, type: true, city: true } }, credentials: { select: { type: true, status: true, expiresAt: true } }, teleProvider: { select: { status: true, active: true, trainingDeclaredAt: true, ratingAvg: true, ratingCount: true, _count: { select: { consults: true } } } } },
    });
    return rows.map((p) => {
      const ev = evaluateCredentials(professionalRequiredCredentials(p.role), p.credentials, now);
      const reg = p.credentials.find((c) => c.type === 'MEDICAL_REGISTRATION');
      return {
        id: p.id, name: p.fullName, role: p.role, specialty: p.specialty, org: p.org, status: p.verificationStatus, isDemo: p.isDemo,
        registration: { council: p.registrationCouncil, number: p.registrationNumber, expiresAt: reg?.expiresAt ?? null, status: reg?.status ?? 'MISSING' },
        credentials: { ok: ev.ok, missing: ev.missing, expired: ev.expired, expiringSoon: ev.expiringSoon },
        tele: p.teleProvider ? { status: p.teleProvider.status, active: p.teleProvider.active, trainingDeclared: !!p.teleProvider.trainingDeclaredAt, ratingAvg: p.teleProvider.ratingAvg, ratingCount: p.teleProvider.ratingCount, consults: p.teleProvider._count.consults } : null,
      };
    });
  }

  async doctorAction(actor: AuthUser, id: string, action: 'SUSPEND' | 'REINSTATE', reason: string) {
    const p = await this.prisma.professional.findUnique({ where: { id }, include: { credentials: true, teleProvider: true } });
    if (!p || !(DOCTOR_ROLES as readonly string[]).includes(p.role)) throw new NotFoundException('Doctor not found');
    if (action === 'SUSPEND' && p.verificationStatus !== 'VERIFIED') throw new ConflictException('Only a verified doctor can be suspended');
    if (action === 'REINSTATE') {
      if (p.verificationStatus !== 'SUSPENDED') throw new ConflictException('Only a suspended doctor can be reinstated');
      const ev = evaluateCredentials(professionalRequiredCredentials(p.role), p.credentials);
      if (!ev.ok) throw new UnprocessableEntityException({ message: 'Verify the doctor’s registration and required credentials before reinstating', evaluation: ev });
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.professional.update({ where: { id }, data: { verificationStatus: action === 'SUSPEND' ? 'SUSPENDED' : 'VERIFIED' } });
      // A suspended doctor goes offline at once so no one joins their queue.
      if (action === 'SUSPEND' && p.teleProvider) await tx.teleProvider.update({ where: { id: p.teleProvider.id }, data: { status: 'OFFLINE' } });
      await this.audit.log({ actorUserId: actor.id, action: `admin.doctor.${action.toLowerCase()}`, entityType: 'Professional', entityId: id, orgId: p.orgId, metadata: { reason } }, tx);
    });
    await this.notify.notifyOrg(p.orgId, `Doctor ${action === 'SUSPEND' ? 'suspended' : 'reinstated'}`, `${p.fullName}: ${reason}`, `/partner/${p.orgId}/verification`);
    return { id, status: action === 'SUSPEND' ? 'SUSPENDED' : 'VERIFIED' };
  }

  /* ------------------------------ activity ------------------------------ */
  /** Visits, consultations and lab bookings without clinical or patient details. */
  async activity(q: { kind?: string; status?: string; q?: string; from?: string; to?: string }) {
    const from = q.from ? new Date(q.from) : new Date(Date.now() - 30 * DAY);
    const to = q.to ? new Date(q.to) : new Date(Date.now() + 60 * DAY);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) throw new BadRequestException('Invalid date range');
    const code = q.q ? { code: { contains: q.q.toUpperCase().slice(0, 30) } } : {};
    const st = q.status ? { status: q.status as never } : {};
    const kinds = q.kind ? [q.kind] : ['OPD', 'TELE', 'LAB'];
    const take = 150;
    const [opd, tele, lab] = await Promise.all([
      kinds.includes('OPD') ? this.prisma.appointment.findMany({ where: { ...code, ...st, slot: { startsAt: { gte: from, lt: to } } }, include: { slot: { select: { startsAt: true } }, org: { select: { displayName: true } }, department: { select: { name: true } }, user: { select: { id: true, name: true } } }, orderBy: { slot: { startsAt: 'desc' } }, take }) : [],
      kinds.includes('TELE') ? this.prisma.teleConsult.findMany({ where: { ...code, ...st, queuedAt: { gte: from, lt: to } }, include: { org: { select: { displayName: true } }, provider: { select: { specialty: true } }, user: { select: { id: true, name: true } } }, orderBy: { queuedAt: 'desc' }, take }) : [],
      kinds.includes('LAB') ? this.prisma.labBooking.findMany({ where: { ...code, ...st, slot: { startsAt: { gte: from, lt: to } } }, include: { slot: { select: { startsAt: true } }, org: { select: { displayName: true } }, user: { select: { id: true, name: true } }, _count: { select: { items: true } } }, orderBy: { slot: { startsAt: 'desc' } }, take }) : [],
    ]);
    const rows = [
      ...opd.map((a) => ({ kind: 'OPD', id: a.id, code: a.code, provider: a.org.displayName, detail: a.department.name, status: a.status, at: a.slot.startsAt, amountPaise: a.feePaise, benefit: !!a.benefitUsageId, member: { id: a.user.id, name: a.user.name }, isDemo: a.isDemo })),
      ...tele.map((c) => ({ kind: 'TELE', id: c.id, code: c.code, provider: c.org.displayName, detail: `${c.kind.toLowerCase()} · ${c.mode.toLowerCase()}`, status: c.status, at: c.scheduledFor ?? c.queuedAt, amountPaise: c.feePaise, benefit: !!c.benefitUsageId, member: { id: c.user.id, name: c.user.name }, isDemo: c.isDemo })),
      ...lab.map((l) => ({ kind: 'LAB', id: l.id, code: l.code, provider: l.org.displayName, detail: `${l._count.items} test${l._count.items === 1 ? '' : 's'} · ${l.kind.toLowerCase().replace('_', ' ')}`, status: l.status, at: l.slot.startsAt, amountPaise: l.totalPaise, benefit: !!l.benefitUsageId, member: { id: l.user.id, name: l.user.name }, isDemo: l.isDemo })),
    ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
    const counts: Record<string, Record<string, number>> = {};
    for (const r of rows) { counts[r.kind] ??= {}; counts[r.kind][r.status] = (counts[r.kind][r.status] ?? 0) + 1; }
    return { rows, counts, note: 'Reasons for visit, notes, results and patient details are not shown to HNW staff.' };
  }

  /* ------------------------------ orders & payments ------------------------------ */
  async orders(q: { status?: string; q?: string }) {
    const rows = await this.prisma.membershipOrder.findMany({
      where: { ...(q.status ? { status: q.status as 'SUCCEEDED' } : {}), ...(q.q ? { code: { contains: q.q.toUpperCase().slice(0, 30) } } : {}) },
      include: { plan: { select: { name: true, tier: true } }, user: { select: { id: true, name: true } } }, orderBy: { createdAt: 'desc' }, take: 200,
    });
    return rows.map((o) => ({ id: o.id, code: o.code, kind: o.kind, plan: o.plan.name, tier: o.plan.tier, member: o.user, basePaise: o.basePaise, creditPaise: o.creditPaise, gstPaise: o.gstPaise, totalPaise: o.totalPaise, status: o.status, gateway: o.gateway, gatewayRef: o.gatewayRef, failureReason: o.failureReason, paidAt: o.paidAt, createdAt: o.createdAt }));
  }

  async payments(q: { stream?: string }) {
    const since = new Date(Date.now() - 365 * DAY);
    const s = q.stream;
    const [orders, tele, labs, pays, refunds] = await Promise.all([
      !s || s === 'MEMBERSHIP' ? this.prisma.membershipOrder.findMany({ where: { createdAt: { gte: since }, status: { not: 'CREATED' } }, include: { user: { select: { id: true, name: true } } }, orderBy: { createdAt: 'desc' }, take: 200 }) : [],
      !s || s === 'TELE' ? this.prisma.teleConsult.findMany({ where: { paidAt: { gte: since } }, include: { user: { select: { id: true, name: true } } }, orderBy: { paidAt: 'desc' }, take: 200 }) : [],
      !s || s === 'LAB' ? this.prisma.labBooking.findMany({ where: { paidAt: { gte: since } }, include: { user: { select: { id: true, name: true } } }, orderBy: { paidAt: 'desc' }, take: 200 }) : [],
      !s || s === 'MARKETPLACE' ? this.prisma.payment.findMany({ where: { createdAt: { gte: since } }, include: { booking: { select: { code: true, requesterUser: { select: { id: true, name: true } } } } }, orderBy: { createdAt: 'desc' }, take: 200 }) : [],
      !s || s === 'MARKETPLACE' ? this.prisma.refund.findMany({ where: { createdAt: { gte: since } }, include: { booking: { select: { code: true, requesterUser: { select: { id: true, name: true } } } } }, orderBy: { createdAt: 'desc' }, take: 200 }) : [],
    ]);
    type Row = { stream: Stream; ref: string; member: { id: string; name: string }; amountPaise: number; direction: 'IN' | 'OUT'; status: string; at: Date; gateway: string | null; gatewayRef: string | null };
    const rows: Row[] = [
      ...orders.map((o) => ({ stream: 'MEMBERSHIP' as const, ref: o.code, member: o.user, amountPaise: o.totalPaise, direction: 'IN' as const, status: o.status, at: o.paidAt ?? o.createdAt, gateway: o.gateway, gatewayRef: o.gatewayRef })),
      ...tele.flatMap((c) => [{ stream: 'TELE' as const, ref: c.code, member: c.user, amountPaise: c.feePaise, direction: 'IN' as const, status: 'SUCCEEDED', at: c.paidAt!, gateway: c.gateway, gatewayRef: c.gatewayRef }, ...(c.refundedAt ? [{ stream: 'TELE' as const, ref: c.code, member: c.user, amountPaise: c.feePaise, direction: 'OUT' as const, status: 'REFUNDED', at: c.refundedAt, gateway: c.gateway, gatewayRef: c.refundRef }] : [])]),
      ...labs.flatMap((l) => [{ stream: 'LAB' as const, ref: l.code, member: l.user, amountPaise: l.totalPaise, direction: 'IN' as const, status: 'SUCCEEDED', at: l.paidAt!, gateway: l.gateway, gatewayRef: l.gatewayRef }, ...(l.refundedAt ? [{ stream: 'LAB' as const, ref: l.code, member: l.user, amountPaise: l.totalPaise, direction: 'OUT' as const, status: 'REFUNDED', at: l.refundedAt, gateway: l.gateway, gatewayRef: l.refundRef }] : [])]),
      ...pays.map((p) => ({ stream: 'MARKETPLACE' as const, ref: p.booking.code, member: p.booking.requesterUser, amountPaise: p.amountPaise, direction: 'IN' as const, status: p.status, at: p.createdAt, gateway: p.gateway, gatewayRef: p.gatewayRef })),
      ...refunds.map((r) => ({ stream: 'MARKETPLACE' as const, ref: r.booking.code, member: r.booking.requesterUser, amountPaise: r.amountPaise, direction: 'OUT' as const, status: 'REFUNDED', at: r.createdAt, gateway: null, gatewayRef: r.gatewayRef })),
    ].sort((a, b) => b.at.getTime() - a.at.getTime());
    const totals: Record<string, { inPaise: number; outPaise: number; failed: number }> = {};
    for (const r of rows) {
      const t = (totals[r.stream] ??= { inPaise: 0, outPaise: 0, failed: 0 });
      if (r.status === 'FAILED') t.failed++;
      else if (r.direction === 'IN' && r.status === 'SUCCEEDED') t.inPaise += r.amountPaise;
      else if (r.direction === 'OUT') t.outPaise += r.amountPaise;
    }
    return { rows: rows.slice(0, 300), totals, testMode: (process.env.PAYMENT_GATEWAY ?? 'sandbox') === 'sandbox' };
  }

  /* ------------------------------ compliance ------------------------------ */
  async compliance() {
    const now = new Date();
    const soon = new Date(now.getTime() + 30 * DAY);
    const [creds, orgs, griev, deletions, identity, teleUntrained, access30, withdrawn30, drafts] = await Promise.all([
      this.prisma.credential.findMany({ where: { status: 'VERIFIED', expiresAt: { lt: soon } }, include: { org: { select: { id: true, displayName: true, type: true } }, professional: { select: { id: true, fullName: true } } }, orderBy: { expiresAt: 'asc' }, take: 200 }),
      this.prisma.organization.findMany({ where: { verificationStatus: 'VERIFIED', type: { not: 'HNW' } }, select: { id: true, displayName: true, type: true, credentials: { where: { professionalId: null, resourceId: null }, select: { type: true, status: true, expiresAt: true } } } }),
      this.prisma.supportTicket.findMany({ where: { kind: 'GRIEVANCE', status: { notIn: ['RESOLVED', 'CLOSED'] } }, select: { id: true, code: true, respondBy: true, resolveBy: true, firstResponseAt: true, createdAt: true }, orderBy: { resolveBy: 'asc' } }),
      this.prisma.deletionRequest.findMany({ where: { status: 'REQUESTED' }, select: { id: true, scheduledFor: true }, orderBy: { scheduledFor: 'asc' } }),
      this.prisma.identityCheck.count({ where: { status: 'SUBMITTED', createdAt: { lt: new Date(now.getTime() - 7 * DAY) } } }),
      this.prisma.teleProvider.findMany({ where: { active: true, trainingDeclaredAt: null, professional: { verificationStatus: 'VERIFIED' } }, select: { id: true, professional: { select: { id: true, fullName: true } }, org: { select: { displayName: true } } } }),
      this.prisma.recordAccess.count({ where: { at: { gte: new Date(now.getTime() - 30 * DAY) } } }),
      this.prisma.consentRecord.count({ where: { granted: false, createdAt: { gte: new Date(now.getTime() - 30 * DAY) } } }),
      this.prisma.partnerAgreement.count({ where: { status: { not: 'ACTIVE' } } }),
    ]);
    const unlicensed = orgs.map((o) => ({ ...o, ev: evaluateCredentials(ORG_REQUIRED_CREDENTIALS[o.type], o.credentials, now) })).filter((o) => !o.ev.ok).map((o) => ({ id: o.id, name: o.displayName, type: o.type, expired: o.ev.expired, missing: o.ev.missing }));
    const credentials = creds.map((c) => ({ id: c.id, type: c.type, holder: c.professional ? c.professional.fullName : c.org.displayName, holderKind: c.professional ? 'DOCTOR' : 'PROVIDER', org: c.org, expiresAt: c.expiresAt!, expired: c.expiresAt! < now }));
    return {
      summary: {
        expiredCredentials: credentials.filter((c) => c.expired).length, expiringCredentials: credentials.filter((c) => !c.expired).length,
        providersWithoutValidLicence: unlicensed.length, grievancesOverdue: griev.filter((g) => g.resolveBy < now).length, grievancesUnacknowledged: griev.filter((g) => !g.firstResponseAt && g.respondBy < now).length,
        deletionsDue: deletions.filter((d) => d.scheduledFor <= now).length, identityChecksWaiting: identity, doctorsWithoutTeleTraining: teleUntrained.length,
        recordAccesses30: access30, consentWithdrawals30: withdrawn30, benefitAgreementsNotActive: drafts,
      },
      credentials, unlicensed,
      grievances: griev.map((g) => ({ id: g.id, code: g.code, resolveBy: g.resolveBy, overdue: g.resolveBy < now, acknowledged: !!g.firstResponseAt })),
      teleUntrained: teleUntrained.map((t) => ({ id: t.professional.id, name: t.professional.fullName, org: t.org.displayName })),
      deletions: deletions.map((d) => ({ id: d.id, scheduledFor: d.scheduledFor, due: d.scheduledFor <= now })),
    };
  }
}
