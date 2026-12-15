import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { OrgRole } from '@prisma/client';
import {
  PATIENT_ACCESS_ACTIONS,
  TEST_ORDER_PREFIX,
  TEST_ORDER_VALID_DAYS,
  canManageRole,
  canOrderFromVisit,
  lastMonths,
  monthKey,
  type DoctorProfileInput,
  type OrgProfileInput,
  type StaffAddInput,
  type TestOrderInput,
} from '@hnw/validation';
import { PrismaService } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { NotificationsService } from '../common/notifications.service';
import { decryptJson, encryptJson } from '../common/crypto';
import { nextSequence } from '../common/counters';
import { requireOrgRole } from '../common/access';
import type { AuthUser } from '../common/auth.decorators';
import { ComplianceService } from '../providers/compliance.service';
import { ACCOUNTS } from '../finance/ledger.service';

interface TestOrderBody { patientName: string; items: Array<{ name: string; category: string; modality?: string | null }>; clinicalReason?: string; instructions?: string }

const COLLECT_KINDS = ['COLLECTION', 'LAB_FEE_COLLECTED', 'TELE_FEE_COLLECTED', 'PHARMACY_COLLECTED', 'MART_COLLECTED'];
const REFUND_KINDS = ['REFUND', 'TELE_FEE_REFUNDED', 'PHARMACY_REFUNDED', 'MART_REFUNDED', 'MART_RETURN_REFUNDED'];
const SETTLE_KINDS = ['SETTLEMENT', 'LAB_SETTLED', 'TELE_SETTLED', 'PHARMACY_SETTLED', 'MART_SETTLED'];
const SERVICE_OF: Record<string, 'marketplace' | 'labs' | 'telemedicine' | 'pharmacy' | 'hnwmart'> = {
  PHARMACY_COLLECTED: 'pharmacy', PHARMACY_REFUNDED: 'pharmacy', PHARMACY_SETTLED: 'pharmacy', PHARMACY_RETURN_REFUNDED: 'pharmacy',
  MART_COLLECTED: 'hnwmart', MART_REFUNDED: 'hnwmart', MART_SETTLED: 'hnwmart', MART_RETURN_REFUNDED: 'hnwmart',
  COLLECTION: 'marketplace', REFUND: 'marketplace', SETTLEMENT: 'marketplace', PAYOUT: 'marketplace',
  LAB_FEE_COLLECTED: 'labs', LAB_SETTLED: 'labs', TELE_FEE_COLLECTED: 'telemedicine', TELE_FEE_REFUNDED: 'telemedicine', TELE_SETTLED: 'telemedicine',
};

@Injectable()
export class PracticeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
    private readonly compliance: ComplianceService,
  ) {}

  /* ============================== organisation profile ============================== */

  async updateProfile(user: AuthUser, orgId: string, input: OrgProfileInput) {
    requireOrgRole(user, orgId, 'ADMIN');
    const before = await this.prisma.organization.findUnique({ where: { id: orgId } });
    if (!before) throw new NotFoundException('Organisation not found');
    const org = await this.prisma.organization.update({
      where: { id: orgId },
      data: { description: input.description || null, contactEmail: input.contactEmail, contactPhone: input.contactPhone, addressLine: input.addressLine },
    });
    const changed = (['description', 'contactEmail', 'contactPhone', 'addressLine'] as const).filter((k) => (before[k] ?? '') !== (org[k] ?? ''));
    await this.audit.log({ actorUserId: user.id, action: 'org.profile_updated', entityType: 'Organization', entityId: orgId, orgId, metadata: { changed } });
    return org;
  }

  /* ============================== staff and roles ============================== */

  async staff(user: AuthUser, orgId: string) {
    const myRole = requireOrgRole(user, orgId, 'ADMIN', { adminRead: true });
    const rows = await this.prisma.orgMembership.findMany({
      where: { orgId },
      include: { user: { select: { id: true, name: true, email: true, totpEnabledAt: true, disabledAt: true, professional: { select: { fullName: true, role: true } } } } },
      orderBy: { createdAt: 'asc' },
    });
    return {
      myRole,
      me: user.id,
      members: rows.map((m) => ({
        id: m.id, role: m.role, since: m.createdAt, self: m.userId === user.id,
        name: m.user.name, email: m.user.email, twoFactor: !!m.user.totpEnabledAt, disabled: !!m.user.disabledAt,
        clinician: m.user.professional ? { name: m.user.professional.fullName, role: m.user.professional.role } : null,
      })),
    };
  }

  async addStaff(user: AuthUser, orgId: string, input: StaffAddInput) {
    const actor = requireOrgRole(user, orgId, 'ADMIN');
    if (!canManageRole(actor, input.role)) throw new ForbiddenException('Only an owner can add owners or administrators');
    const target = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (!target || target.deletedAt || target.disabledAt) throw new BadRequestException('No active HNW account uses that email. Ask them to sign up first, then add them here.');
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
    const m = await this.prisma.$transaction(async (tx) => {
      const exists = await tx.orgMembership.findUnique({ where: { userId_orgId: { userId: target.id, orgId } } });
      if (exists) throw new ConflictException('This person is already on your team');
      const created = await tx.orgMembership.create({ data: { userId: target.id, orgId, role: input.role } });
      await this.audit.log({ actorUserId: user.id, action: 'org.staff_added', entityType: 'OrgMembership', entityId: created.id, orgId, metadata: { role: input.role, userId: target.id } }, tx);
      await this.notify.notifyUsers([target.id], `You were added to ${org.displayName}`, `Your role is ${input.role.toLowerCase()}. Open the partner portal to start.`, `/partner/${orgId}`, tx);
      return created;
    });
    return m;
  }

  /** Changing or removing a member. Owners can't be left without another owner; nobody changes their own role. */
  async changeStaff(user: AuthUser, orgId: string, membershipId: string, role: OrgRole | null) {
    const actor = requireOrgRole(user, orgId, 'ADMIN');
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'org-staff:' + orgId}))`;
      // Re-read the actor's role under the lock: it may have changed since this request was authenticated.
      const actorNow = (await tx.orgMembership.findUnique({ where: { userId_orgId: { userId: user.id, orgId } } }))?.role ?? null;
      if (actorNow !== actor) throw new ForbiddenException('Your role in this organisation has just changed. Reload and try again.');
      const m = await tx.orgMembership.findFirst({ where: { id: membershipId, orgId }, include: { org: { select: { displayName: true } } } });
      if (!m) throw new NotFoundException('Team member not found');
      if (m.userId === user.id) throw new BadRequestException('You can’t change your own role. Ask another owner.');
      if (!canManageRole(actor, m.role) || (role && !canManageRole(actor, role))) throw new ForbiddenException('Only an owner can change owners or administrators');
      if (role === m.role) return m;
      if (m.role === 'OWNER' && role !== 'OWNER') {
        const owners = await tx.orgMembership.count({ where: { orgId, role: 'OWNER' } });
        if (owners <= 1) throw new BadRequestException('Every organisation needs at least one owner');
      }
      if (role) {
        const updated = await tx.orgMembership.update({ where: { id: m.id }, data: { role } });
        await this.audit.log({ actorUserId: user.id, action: 'org.staff_role_changed', entityType: 'OrgMembership', entityId: m.id, orgId, metadata: { from: m.role, to: role, userId: m.userId } }, tx);
        await this.notify.notifyUsers([m.userId], `Your role at ${m.org.displayName} changed`, `You are now ${role.toLowerCase()}.`, `/partner/${orgId}`, tx);
        return updated;
      }
      await tx.orgMembership.delete({ where: { id: m.id } });
      await this.audit.log({ actorUserId: user.id, action: 'org.staff_removed', entityType: 'OrgMembership', entityId: m.id, orgId, metadata: { role: m.role, userId: m.userId } }, tx);
      await this.notify.notifyUsers([m.userId], `You were removed from ${m.org.displayName}`, 'You no longer have access to this partner portal.', '/', tx);
      return { removed: true };
    });
  }

  /* ============================== patient-access log ============================== */

  async patientAccess(user: AuthUser, orgId: string, days = 30, staffUserId?: string) {
    requireOrgRole(user, orgId, 'ADMIN', { adminRead: true });
    const since = new Date(Date.now() - Math.min(Math.max(days, 1), 90) * 86_400_000);
    const where = { orgId, action: { in: Object.keys(PATIENT_ACCESS_ACTIONS) }, createdAt: { gte: since }, ...(staffUserId ? { actorUserId: staffUserId } : {}) };
    const [rows, byActor] = await Promise.all([
      this.prisma.auditEvent.findMany({ where, orderBy: { createdAt: 'desc' }, take: 200 }),
      this.prisma.auditEvent.groupBy({ by: ['actorUserId'], where: { ...where, actorUserId: undefined }, _count: { _all: true } }),
    ]);
    const actorIds = Array.from(new Set([...rows.map((r) => r.actorUserId), ...byActor.map((b) => b.actorUserId)].filter((x): x is string => !!x)));
    const [users, members] = await Promise.all([
      this.prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true, platformRole: true } }),
      this.prisma.orgMembership.findMany({ where: { orgId, userId: { in: actorIds } }, select: { userId: true, role: true } }),
    ]);
    // Only people who work (or worked) here, and HNW staff, belong in this log. Anyone else (for example a
    // patient reading their own booking in an older entry) is left out so their identity is never shown.
    const formerIds = new Set(
      (await this.prisma.auditEvent.findMany({ where: { orgId, action: 'org.staff_removed' }, select: { metadata: true } }))
        .map((e) => (e.metadata as { userId?: string } | null)?.userId)
        .filter((x): x is string => !!x),
    );
    const allowed = (id: string | null) => !!id && (members.some((m) => m.userId === id) || formerIds.has(id) || users.some((u) => u.id === id && u.platformRole !== 'MEMBER'));
    rows.splice(0, rows.length, ...rows.filter((r) => allowed(r.actorUserId)));
    const codes = await this.codesFor(rows.map((r) => ({ type: r.entityType, id: r.entityId })));
    const who = (id: string | null) => {
      const u = users.find((x) => x.id === id);
      const m = members.find((x) => x.userId === id);
      return { id, name: u?.name ?? 'Unknown', role: m?.role ?? (u && u.platformRole !== 'MEMBER' ? 'HNW_STAFF' : 'FORMER_STAFF') };
    };
    return {
      days: Math.round((Date.now() - since.getTime()) / 86_400_000),
      // Never patient names: the log shows who looked at which booking reference, and when.
      events: rows.map((r) => ({ id: r.id, at: r.createdAt, action: r.action, label: PATIENT_ACCESS_ACTIONS[r.action] ?? r.action, ref: codes.get(`${r.entityType}:${r.entityId}`) ?? null, entityType: r.entityType, by: who(r.actorUserId) })),
      people: byActor.filter((b) => allowed(b.actorUserId)).map((b) => ({ ...who(b.actorUserId), count: b._count._all })).sort((a, b) => b.count - a.count),
    };
  }

  private async codesFor(items: Array<{ type: string; id: string | null }>) {
    const ids = (t: string) => items.filter((i) => i.type === t && i.id).map((i) => i.id as string);
    const [a, t, l, b] = await Promise.all([
      this.prisma.appointment.findMany({ where: { id: { in: ids('Appointment') } }, select: { id: true, code: true } }),
      this.prisma.teleConsult.findMany({ where: { id: { in: ids('TeleConsult') } }, select: { id: true, code: true } }),
      this.prisma.labBooking.findMany({ where: { id: { in: ids('LabBooking') } }, select: { id: true, code: true } }),
      this.prisma.booking.findMany({ where: { id: { in: ids('Booking') } }, select: { id: true, code: true } }),
    ]);
    const map = new Map<string, string>();
    for (const [type, rows] of [['Appointment', a], ['TeleConsult', t], ['LabBooking', l], ['Booking', b]] as const) for (const r of rows) map.set(`${type}:${r.id}`, r.code);
    const o = await this.prisma.testOrder.findMany({ where: { id: { in: ids('TestOrder') } }, select: { id: true, code: true } });
    for (const r of o) map.set(`TestOrder:${r.id}`, r.code);
    const po = await this.prisma.pharmacyOrder.findMany({ where: { id: { in: ids('PharmacyOrder') } }, select: { id: true, code: true } });
    for (const r of po) map.set(`PharmacyOrder:${r.id}`, r.code);
    return map;
  }

  /* ============================== billing statement ============================== */

  async billing(user: AuthUser, orgId: string, months = 6) {
    requireOrgRole(user, orgId, 'ADMIN', { adminRead: true });
    const keys = lastMonths(Math.min(Math.max(months, 1), 12));
    const from = new Date(`${keys[0]}-01T00:00:00Z`);
    const entries = await this.prisma.ledgerEntry.findMany({
      where: { orgId, account: { in: [ACCOUNTS.CUSTOMER_FUNDS_HELD, ACCOUNTS.PROVIDER_PAYABLE] } },
      include: { transaction: { select: { id: true, kind: true, memo: true, createdAt: true } } },
      orderBy: { transaction: { createdAt: 'desc' } },
    });
    const blank = () => ({ collected: 0, refunded: 0, settledGross: 0, earned: 0, commission: 0, paidOut: 0 });
    const byMonth = new Map(keys.map((k) => [k, blank()]));
    const byService = { marketplace: blank(), labs: blank(), telemedicine: blank(), pharmacy: blank(), hnwmart: blank() };
    let payable = 0;
    let held = 0;
    for (const e of entries) {
      const k = e.transaction.kind;
      const cfh = e.account === ACCOUNTS.CUSTOMER_FUNDS_HELD;
      if (cfh) held += e.creditPaise - e.debitPaise; else payable += e.creditPaise - e.debitPaise;
      const add = (f: (b: ReturnType<typeof blank>) => void) => {
        const m = byMonth.get(monthKey(e.transaction.createdAt));
        if (m) f(m);
        const s = SERVICE_OF[k];
        if (s && e.transaction.createdAt >= from) f(byService[s]);
      };
      if (cfh && COLLECT_KINDS.includes(k)) add((b) => (b.collected += e.creditPaise));
      else if (cfh && REFUND_KINDS.includes(k)) add((b) => (b.refunded += e.debitPaise));
      else if (cfh && SETTLE_KINDS.includes(k)) add((b) => (b.settledGross += e.debitPaise));
      else if (!cfh && SETTLE_KINDS.includes(k)) add((b) => (b.earned += e.creditPaise));
      else if (!cfh && k === 'PHARMACY_RETURN_REFUNDED' && e.account === ACCOUNTS.PROVIDER_PAYABLE) add((b) => (b.refunded += e.debitPaise, b.earned -= e.debitPaise));
      else if (!cfh && k === 'PAYOUT') add((b) => (b.paidOut += e.debitPaise));
    }
    for (const b of [...byMonth.values(), ...Object.values(byService)]) b.commission = Math.max(0, b.settledGross - b.earned);

    // OPD fees are paid at the hospital desk; HNW never collects them. Shown for reconciliation only.
    const opd = await this.prisma.appointment.findMany({
      where: { orgId, status: 'COMPLETED', completedAt: { gte: from } },
      select: { completedAt: true, feePaise: true, benefitUsageId: true },
    });
    const opdByMonth = new Map(keys.map((k) => [k, { visits: 0, paidAtDesk: 0, benefitVisits: 0 }]));
    for (const a of opd) {
      const m = a.completedAt && opdByMonth.get(monthKey(a.completedAt));
      if (!m) continue;
      m.visits++;
      if (a.benefitUsageId) m.benefitVisits++; else m.paidAtDesk += a.feePaise;
    }
    const seen = new Set<string>();
    const recent = [];
    for (const e of entries) {
      if (seen.has(e.transaction.id) || recent.length >= 40) continue;
      seen.add(e.transaction.id);
      const amt = entries.filter((x) => x.transaction.id === e.transaction.id).reduce((s, x) => s + x.creditPaise - x.debitPaise, 0);
      recent.push({ id: e.transaction.id, at: e.transaction.createdAt, kind: e.transaction.kind, memo: e.transaction.memo, service: SERVICE_OF[e.transaction.kind] ?? 'other', amountPaise: amt });
    }
    return {
      months: keys.map((k) => ({ month: k, ...byMonth.get(k)!, opd: opdByMonth.get(k)! })),
      byService,
      balances: { heldForServicePaise: held, payablePaise: payable },
      recent,
      testMode: true,
    };
  }

  /* ============================== doctor: self ============================== */

  private async me(user: AuthUser) {
    const p = await this.prisma.professional.findUnique({ where: { userId: user.id }, include: { org: { select: { id: true, displayName: true, type: true, city: true, verificationStatus: true } } } });
    if (!p) throw new NotFoundException('No doctor profile is linked to this account. Ask your hospital or practice to link it.');
    return p;
  }

  async doctorMe(user: AuthUser) {
    const p = await this.me(user);
    const now = new Date();
    const [check, creds, tele, depts] = await Promise.all([
      this.compliance.professionalCheck(p, now),
      this.prisma.credential.findMany({ where: { professionalId: p.id }, orderBy: { createdAt: 'desc' }, select: { id: true, type: true, number: true, issuingAuthority: true, issuedAt: true, expiresAt: true, status: true, reviewNote: true } }),
      this.prisma.teleProvider.findUnique({ where: { professionalId: p.id }, select: { id: true, status: true, active: true, trainingDeclaredAt: true, feePaise: true, specialty: true, ratingAvg: true, ratingCount: true } }),
      this.prisma.departmentDoctor.findMany({ where: { professionalId: p.id }, include: { department: { select: { id: true, name: true } } } }),
    ]);
    const soon = 30 * 86_400_000;
    return {
      professional: {
        id: p.id, fullName: p.fullName, role: p.role, specialty: p.specialty, qualifications: p.qualifications, registrationCouncil: p.registrationCouncil,
        registrationNumber: p.registrationNumber, yearsExperience: p.yearsExperience, languages: p.languages, bio: p.bio, verificationStatus: p.verificationStatus, isDemo: p.isDemo,
      },
      org: p.org,
      check: { ok: check.ok, problems: check.problems, expiringSoon: check.evaluation.expiringSoon },
      credentials: creds.map((c) => ({ ...c, expiringSoon: !!c.expiresAt && c.expiresAt.getTime() > now.getTime() && c.expiresAt.getTime() - now.getTime() < soon, expired: !!c.expiresAt && c.expiresAt < now })),
      tele,
      departments: depts.map((d) => d.department),
    };
  }

  async updateDoctorProfile(user: AuthUser, input: DoctorProfileInput) {
    const p = await this.me(user);
    const languages = Array.from(new Set(input.languages.map((l) => l.trim()).filter(Boolean)));
    const updated = await this.prisma.professional.update({
      where: { id: p.id },
      data: { bio: input.bio || null, qualifications: input.qualifications || null, languages, yearsExperience: input.yearsExperience },
    });
    await this.audit.log({ actorUserId: user.id, action: 'doctor.profile_updated', entityType: 'Professional', entityId: p.id, orgId: p.orgId });
    return updated;
  }

  async doctorCalendar(user: AuthUser, fromIso?: string, days = 7) {
    const p = await this.me(user);
    const from = fromIso && !Number.isNaN(Date.parse(fromIso)) ? new Date(fromIso) : new Date(new Date().setUTCHours(0, 0, 0, 0));
    const to = new Date(from.getTime() + Math.min(Math.max(days, 1), 31) * 86_400_000);
    const tele = await this.prisma.teleProvider.findUnique({ where: { professionalId: p.id }, select: { id: true } });
    const [sessions, scheduled, followUps] = await Promise.all([
      this.prisma.opdSession.findMany({
        where: { professionalId: p.id, startsAt: { lt: to }, endsAt: { gt: from } },
        include: { department: { select: { name: true } }, org: { select: { displayName: true } }, slots: { select: { capacity: true, booked: true } } },
        orderBy: { startsAt: 'asc' },
      }),
      tele ? this.prisma.teleConsult.findMany({ where: { providerId: tele.id, scheduledFor: { gte: from, lt: to }, status: { in: ['WAITING', 'IN_CALL'] } }, select: { id: true, code: true, scheduledFor: true, mode: true, kind: true, status: true }, orderBy: { scheduledFor: 'asc' } }) : [],
      tele ? this.prisma.teleConsult.findMany({ where: { providerId: tele.id, followUpBy: { gte: from, lt: to }, status: 'COMPLETED', followUps: { none: {} } }, select: { id: true, code: true, followUpBy: true }, orderBy: { followUpBy: 'asc' } }) : [],
    ]);
    const events = [
      ...sessions.map((s) => ({
        id: s.id, type: 'OPD' as const, startsAt: s.startsAt, endsAt: s.endsAt, title: `${s.department.name} OPD`, place: s.org.displayName, status: s.status,
        booked: s.slots.reduce((n, x) => n + x.booked, 0), capacity: s.slots.reduce((n, x) => n + x.capacity, 0),
      })),
      ...scheduled.map((c) => ({ id: c.id, type: 'TELE' as const, startsAt: c.scheduledFor!, endsAt: new Date(c.scheduledFor!.getTime() + 15 * 60_000), title: `Teleconsultation ${c.code}`, place: c.mode, status: c.status, booked: null, capacity: null })),
      ...followUps.map((c) => ({ id: c.id, type: 'FOLLOW_UP' as const, startsAt: c.followUpBy!, endsAt: c.followUpBy!, title: `Follow-up due for ${c.code}`, place: 'Telemedicine', status: 'DUE', booked: null, capacity: null })),
    ].sort((a, b) => +new Date(a.startsAt) - +new Date(b.startsAt));
    return { from, to, events };
  }

  /** Workload and quality only. Deliberately no counts of prescriptions, referrals or test orders. */
  async doctorAnalytics(user: AuthUser) {
    const p = await this.me(user);
    const keys = lastMonths(6);
    const from = new Date(`${keys[0]}-01T00:00:00Z`);
    const tele = await this.prisma.teleProvider.findUnique({ where: { professionalId: p.id }, select: { id: true, ratingAvg: true, ratingCount: true } });
    const [appts, consults] = await Promise.all([
      this.prisma.appointment.findMany({ where: { professionalId: p.id, slot: { startsAt: { gte: from } } }, select: { status: true, userId: true, slot: { select: { startsAt: true } } } }),
      tele ? this.prisma.teleConsult.findMany({ where: { providerId: tele.id, createdAt: { gte: from } }, select: { status: true, userId: true, createdAt: true, startedAt: true, endedAt: true, kind: true, feedback: { select: { rating: true } } } }) : [],
    ]);
    const months = keys.map((k) => ({ month: k, opdSeen: 0, opdNoShow: 0, teleCompleted: 0, teleMissed: 0 }));
    const at = (d: Date) => months.find((m) => m.month === monthKey(d));
    for (const a of appts) {
      const m = at(a.slot.startsAt);
      if (!m) continue;
      if (a.status === 'COMPLETED') m.opdSeen++;
      if (a.status === 'NO_SHOW') m.opdNoShow++;
    }
    const durations: number[] = [];
    const ratings: number[] = [];
    for (const c of consults) {
      const m = at(c.createdAt);
      if (!m) continue;
      if (c.status === 'COMPLETED') m.teleCompleted++;
      if (c.status === 'EXPIRED' || c.status === 'DECLINED') m.teleMissed++;
      if (c.startedAt && c.endedAt) durations.push((c.endedAt.getTime() - c.startedAt.getTime()) / 60_000);
      if (c.feedback) ratings.push(c.feedback.rating);
    }
    const opdTotal = appts.filter((a) => a.status === 'COMPLETED' || a.status === 'NO_SHOW').length;
    const teleClosed = consults.filter((c) => ['COMPLETED', 'EXPIRED', 'DECLINED'].includes(c.status)).length;
    return {
      months,
      totals: {
        opdSeen: months.reduce((s, m) => s + m.opdSeen, 0),
        teleCompleted: months.reduce((s, m) => s + m.teleCompleted, 0),
        patients: new Set([...appts.filter((a) => a.status === 'COMPLETED').map((a) => a.userId), ...consults.filter((c) => c.status === 'COMPLETED').map((c) => c.userId)]).size,
        noShowRate: opdTotal ? months.reduce((s, m) => s + m.opdNoShow, 0) / opdTotal : null,
        teleAnswerRate: teleClosed ? consults.filter((c) => c.status === 'COMPLETED').length / teleClosed : null,
        avgCallMinutes: durations.length ? Math.round((durations.reduce((s, x) => s + x, 0) / durations.length) * 10) / 10 : null,
        rating: tele?.ratingCount ? { avg: tele.ratingAvg, count: tele.ratingCount } : null,
        recentRating: ratings.length ? Math.round((ratings.reduce((s, x) => s + x, 0) / ratings.length) * 10) / 10 : null,
      },
    };
  }

  /* ============================== doctor-ordered tests ============================== */

  async issueTestOrder(user: AuthUser, source: 'TELE' | 'OPD', visitId: string, input: TestOrderInput) {
    const p = await this.me(user);
    const now = new Date();
    const check = await this.compliance.professionalCheck(p, now);
    if (!check.ok) throw new ForbiddenException({ message: 'Your registration or credentials need attention before you can order tests', problems: check.problems });
    let patientUserId: string;
    let orgId: string;
    let patientName: string;
    let link: { teleConsultId?: string; appointmentId?: string };
    if (source === 'TELE') {
      const c = await this.prisma.teleConsult.findUnique({ where: { id: visitId }, include: { provider: { select: { professionalId: true } } } });
      if (!c || c.provider.professionalId !== p.id) throw new NotFoundException('Consultation not found');
      if (!['IN_CALL', 'NOTES_PENDING', 'COMPLETED'].includes(c.status)) throw new BadRequestException('Tests can be ordered once the consultation has started');
      if (!canOrderFromVisit(c.endedAt, now)) throw new BadRequestException('Tests can be ordered up to 7 days after the consultation. Ask the patient to book a follow-up.');
      patientUserId = c.userId; orgId = c.orgId; link = { teleConsultId: c.id };
      patientName = decryptJson<{ patientName: string }>(c.patientCipher).patientName;
    } else {
      const a = await this.prisma.appointment.findUnique({ where: { id: visitId } });
      if (!a || a.professionalId !== p.id) throw new NotFoundException('Appointment not found');
      if (!['IN_CONSULTATION', 'COMPLETED'].includes(a.status)) throw new BadRequestException('Tests can be ordered once the patient has been seen');
      if (!canOrderFromVisit(a.completedAt, now)) throw new BadRequestException('Tests can be ordered up to 7 days after the visit. Ask the patient to book a follow-up.');
      patientUserId = a.userId; orgId = a.orgId; link = { appointmentId: a.id };
      patientName = decryptJson<{ patientName: string }>(a.patientCipher).patientName;
    }
    const imaging = input.items.some((i) => i.category === 'IMAGING' || !!i.modality);
    const order = await this.prisma.$transaction(async (tx) => {
      const n = await nextSequence(tx, 'test_order');
      const o = await tx.testOrder.create({
        data: {
          code: `${TEST_ORDER_PREFIX}${String(n).padStart(6, '0')}`, userId: patientUserId, professionalId: p.id, orgId, ...link,
          cipher: encryptJson({ patientName, items: input.items.map((i) => ({ name: i.name, category: i.category, modality: i.modality ?? null })), clinicalReason: input.clinicalReason || undefined, instructions: input.instructions || undefined } satisfies TestOrderBody),
          itemCount: input.items.length, imaging, urgency: input.urgency, validUntil: new Date(now.getTime() + TEST_ORDER_VALID_DAYS * 86_400_000), isDemo: p.isDemo,
        },
      });
      await this.audit.log({ actorUserId: user.id, action: 'testorder.issued', entityType: 'TestOrder', entityId: o.id, orgId, metadata: { items: o.itemCount, imaging } }, tx);
      await this.notify.notifyUsers([patientUserId], 'Your doctor ordered tests', `${p.fullName} ordered ${o.itemCount} test${o.itemCount > 1 ? 's' : ''}. Book them at any HNW lab with reference ${o.code}.`, `/diagnostics/test-orders/${o.id}`, tx);
      return o;
    });
    return this.present(order, 'doctor');
  }

  private async present(o: { id: string; code: string; status: string; issuedAt: Date; validUntil: Date; itemCount: number; imaging: boolean; urgency: string; cipher: string; professionalId: string; orgId: string; teleConsultId: string | null; appointmentId: string | null; cancelReason: string | null; isDemo: boolean }, as: 'doctor' | 'member') {
    const body = decryptJson<TestOrderBody>(o.cipher);
    const [pro, org] = await Promise.all([
      this.prisma.professional.findUnique({ where: { id: o.professionalId }, select: { fullName: true, specialty: true, registrationNumber: true } }),
      this.prisma.organization.findUnique({ where: { id: o.orgId }, select: { displayName: true, city: true } }),
    ]);
    const expired = o.validUntil < new Date();
    return {
      id: o.id, code: o.code, status: o.status === 'ISSUED' && expired ? 'EXPIRED' : o.status, issuedAt: o.issuedAt, validUntil: o.validUntil, urgency: o.urgency, imaging: o.imaging,
      items: body.items, clinicalReason: body.clinicalReason ?? null, instructions: body.instructions ?? null, patientName: body.patientName, cancelReason: o.cancelReason,
      doctor: pro ? { name: pro.fullName, specialty: pro.specialty, registrationNumber: pro.registrationNumber } : null, org,
      source: o.teleConsultId ? 'TELE' : 'OPD', visitId: o.teleConsultId ?? o.appointmentId, isDemo: o.isDemo, viewer: as,
    };
  }

  async doctorTestOrders(user: AuthUser) {
    const p = await this.me(user);
    const rows = await this.prisma.testOrder.findMany({ where: { professionalId: p.id }, orderBy: { issuedAt: 'desc' }, take: 100 });
    return Promise.all(rows.map((r) => this.present(r, 'doctor')));
  }

  async cancelTestOrder(user: AuthUser, id: string, reason: string) {
    const p = await this.me(user);
    const o = await this.prisma.testOrder.findFirst({ where: { id, professionalId: p.id } });
    if (!o) throw new NotFoundException('Test order not found');
    if (o.status !== 'ISSUED') throw new BadRequestException('This order is already cancelled');
    const updated = await this.prisma.$transaction(async (tx) => {
      const u = await tx.testOrder.update({ where: { id }, data: { status: 'CANCELLED', cancelReason: reason } });
      await this.audit.log({ actorUserId: user.id, action: 'testorder.cancelled', entityType: 'TestOrder', entityId: id, orgId: o.orgId }, tx);
      await this.notify.notifyUsers([o.userId], 'A test order was cancelled', `${p.fullName} cancelled ${o.code}. Reason: ${reason}`, `/diagnostics/test-orders/${o.id}`, tx);
      return u;
    });
    return this.present(updated, 'doctor');
  }

  async memberTestOrders(user: AuthUser) {
    const rows = await this.prisma.testOrder.findMany({ where: { userId: user.id }, orderBy: { issuedAt: 'desc' }, take: 100 });
    return Promise.all(rows.map((r) => this.present(r, 'member')));
  }

  async memberTestOrder(user: AuthUser, id: string) {
    const o = await this.prisma.testOrder.findFirst({ where: { id, userId: user.id } });
    if (!o) throw new NotFoundException('Test order not found');
    return this.present(o, 'member');
  }

  /** Test orders written for a visit, for the doctor's consultation screen. */
  async visitTestOrders(user: AuthUser, source: 'TELE' | 'OPD', visitId: string) {
    const p = await this.me(user);
    const rows = await this.prisma.testOrder.findMany({ where: { professionalId: p.id, ...(source === 'TELE' ? { teleConsultId: visitId } : { appointmentId: visitId }) }, orderBy: { issuedAt: 'desc' } });
    return Promise.all(rows.map((r) => this.present(r, 'doctor')));
  }
}
