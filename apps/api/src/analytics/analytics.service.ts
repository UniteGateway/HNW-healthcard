import { Injectable } from '@nestjs/common';
import type { BookingStatus, Prisma } from '@prisma/client';
import { CAPACITY_HOLDING_STATUSES, ORG_REQUIRED_CREDENTIALS } from '@hnw/validation';
import { PrismaService } from '../common/prisma.service';
import type { AuthUser } from '../common/auth.decorators';
import { requireOrgRole } from '../common/access';

const USED: BookingStatus[] = [...(CAPACITY_HOLDING_STATUSES as BookingStatus[]), 'COMPLETED', 'SETTLED'];
const REVENUE: BookingStatus[] = ['COMPLETED', 'SETTLED'];
const H = 3_600_000;

const overlapH = (s: Date, e: Date, from: Date, to: Date) =>
  Math.max(0, (Math.min(e.getTime(), to.getTime()) - Math.max(s.getTime(), from.getTime())) / H);

/** Analytics computed from operational tables. Never reads BookingPatientInfo. */
@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async dashboard(user: AuthUser, orgId: string) {
    requireOrgRole(user, orgId, 'VIEWER', { adminRead: true });
    const now = new Date();
    const in7 = new Date(now.getTime() + 7 * 86_400_000);
    const in30 = new Date(now.getTime() + 30 * 86_400_000);
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
    const [pending, emergency, awaitingAdmission, upcoming, listings, recent, expiring, monthRevenue, outgoingOpen, beds, professionals, openDisputes] =
      await Promise.all([
        this.prisma.booking.count({ where: { providerOrgId: orgId, status: 'REQUESTED' } }),
        this.prisma.booking.count({ where: { providerOrgId: orgId, status: 'REQUESTED', urgency: 'EMERGENCY' } }),
        this.prisma.booking.count({ where: { providerOrgId: orgId, status: 'AWAITING_ADMISSION_CONFIRMATION' } }),
        this.prisma.booking.findMany({
          where: { providerOrgId: orgId, status: { in: ['CONFIRMED', 'IN_PROGRESS'] }, startsAt: { lt: in7 } },
          select: { id: true, code: true, startsAt: true, endsAt: true, status: true, resource: { select: { title: true } }, requesterOrg: { select: { displayName: true } } },
          orderBy: { startsAt: 'asc' },
          take: 10,
        }),
        this.prisma.resource.groupBy({ by: ['status'], where: { orgId }, _count: { _all: true } }),
        this.prisma.booking.findMany({
          where: { providerOrgId: orgId },
          select: { id: true, code: true, status: true, urgency: true, createdAt: true, resource: { select: { title: true, kind: true } }, requesterOrg: { select: { displayName: true } }, requesterType: true },
          orderBy: { createdAt: 'desc' },
          take: 8,
        }),
        this.prisma.credential.findMany({
          where: { orgId, status: 'VERIFIED', expiresAt: { gt: now, lt: in30 } },
          select: { id: true, type: true, expiresAt: true, professional: { select: { fullName: true } }, resource: { select: { title: true } } },
        }),
        this.prisma.booking.aggregate({ where: { providerOrgId: orgId, status: { in: REVENUE }, endsAt: { gte: monthStart } }, _sum: { totalPaise: true } }),
        this.prisma.booking.count({ where: { requesterOrgId: orgId, status: { notIn: ['SETTLED', 'REJECTED', 'CANCELLED', 'EXPIRED'] } } }),
        org.type === 'HOSPITAL'
          ? this.prisma.resource.findMany({ where: { orgId, kind: 'BED_POOL' }, select: { id: true, title: true, capacity: true, censusAvailable: true, censusUpdatedAt: true, attributes: true, status: true } })
          : Promise.resolve([]),
        ['STAFFING_AGENCY', 'DOCTOR_PRACTICE', 'HOSPITAL'].includes(org.type)
          ? this.prisma.professional.groupBy({ by: ['verificationStatus'], where: { orgId }, _count: { _all: true } })
          : Promise.resolve([]),
        this.prisma.dispute.count({ where: { booking: { OR: [{ providerOrgId: orgId }, { requesterOrgId: orgId }] }, status: { not: 'RESOLVED' } } }),
      ]);
    const pendingCreds = await this.prisma.credential.count({ where: { orgId, status: 'PENDING' } });
    return {
      org: { id: org.id, type: org.type, displayName: org.displayName, verificationStatus: org.verificationStatus, ratingAvg: org.ratingAvg, ratingCount: org.ratingCount, requiredCredentials: ORG_REQUIRED_CREDENTIALS[org.type] },
      kpis: {
        pendingRequests: pending,
        emergencyRequests: emergency,
        awaitingAdmission,
        upcomingCount: upcoming.length,
        monthRevenuePaise: monthRevenue._sum.totalPaise ?? 0,
        outgoingOpen,
        openDisputes,
        pendingCredentials: pendingCreds,
      },
      listingsByStatus: Object.fromEntries(listings.map((l) => [l.status, l._count._all])),
      upcoming,
      recent,
      expiringCredentials: expiring,
      beds,
      professionals: Object.fromEntries((professionals as Array<{ verificationStatus: string; _count: { _all: number } }>).map((p) => [p.verificationStatus, p._count._all])),
      care: org.type === 'HOSPITAL' ? await this.careToday(orgId) : null,
    };
  }

  /** Today's OPD and inpatient picture for a hospital. Counts only — no patient data. */
  private async careToday(orgId: string) {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start.getTime() + 86_400_000);
    const [opd, stays, nextAdmissions] = await Promise.all([
      this.prisma.appointment.groupBy({ by: ['status'], where: { orgId, slot: { startsAt: { gte: start, lt: end } } }, _count: { _all: true } }),
      this.prisma.admission.groupBy({ by: ['status'], where: { hospitalOrgId: orgId, status: { in: ['REQUESTED', 'PRE_ADMISSION', 'ADMITTED', 'DISCHARGED'] } }, _count: { _all: true } }),
      this.prisma.admission.count({ where: { hospitalOrgId: orgId, status: 'PRE_ADMISSION', plannedFor: { gte: start, lt: new Date(start.getTime() + 2 * 86_400_000) } } }),
    ]);
    const o = Object.fromEntries(opd.map((r) => [r.status, r._count._all])) as Record<string, number>;
    const a = Object.fromEntries(stays.map((r) => [r.status, r._count._all])) as Record<string, number>;
    return {
      opdToday: { booked: Object.values(o).reduce((x, y) => x + y, 0) - (o.CANCELLED ?? 0), waiting: o.CHECKED_IN ?? 0, inConsultation: o.IN_CONSULTATION ?? 0, completed: o.COMPLETED ?? 0, noShow: o.NO_SHOW ?? 0 },
      stays: { requested: a.REQUESTED ?? 0, planned: a.PRE_ADMISSION ?? 0, inHospital: a.ADMITTED ?? 0, billOpen: a.DISCHARGED ?? 0, admittingSoon: nextAdmissions },
    };
  }

  /** Six months of OPD and inpatient activity for a hospital. */
  private async careTrends(orgId: string) {
    const since = new Date();
    since.setMonth(since.getMonth() - 5, 1);
    since.setHours(0, 0, 0, 0);
    const [appts, admissions, payments] = await Promise.all([
      this.prisma.appointment.findMany({ where: { orgId, status: { in: ['COMPLETED', 'NO_SHOW'] }, slot: { startsAt: { gte: since } } }, select: { status: true, slot: { select: { startsAt: true } } } }),
      this.prisma.admission.findMany({ where: { hospitalOrgId: orgId, admittedAt: { gte: since } }, select: { admittedAt: true, dischargedAt: true } }),
      this.prisma.admissionPayment.findMany({ where: { admission: { hospitalOrgId: orgId }, createdAt: { gte: since } }, select: { createdAt: true, amountPaise: true, source: true } }),
    ]);
    const months: string[] = [];
    for (let d = new Date(since); months.length < 6; d.setMonth(d.getMonth() + 1)) months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const rows = new Map(months.map((m) => [m, { month: m, opdCompleted: 0, opdNoShow: 0, admissions: 0, discharges: 0, collectedPaise: 0 }]));
    for (const x of appts) { const r = rows.get(key(x.slot.startsAt)); if (r) x.status === 'COMPLETED' ? r.opdCompleted++ : r.opdNoShow++; }
    for (const x of admissions) {
      const r = rows.get(key(x.admittedAt!)); if (r) r.admissions++;
      if (x.dischargedAt) { const d = rows.get(key(x.dischargedAt)); if (d) d.discharges++; }
    }
    for (const x of payments) { const r = rows.get(key(x.createdAt)); if (r) r.collectedPaise += x.amountPaise; }
    const done = admissions.filter((x) => x.dischargedAt);
    const alos = done.length ? Math.round((done.reduce((t, x) => t + (x.dischargedAt!.getTime() - x.admittedAt!.getTime()), 0) / done.length / 86_400_000) * 10) / 10 : null;
    const seen = appts.length;
    return {
      byMonth: [...rows.values()],
      averageStayDays: alos,
      noShowPct: seen ? Math.round((appts.filter((x) => x.status === 'NO_SHOW').length / seen) * 100) : null,
      insurerSharePct: payments.length ? Math.round((payments.filter((p) => p.source === 'INSURER').reduce((t, p) => t + p.amountPaise, 0) / Math.max(1, payments.reduce((t, p) => t + p.amountPaise, 0))) * 100) : null,
    };
  }

  async performance(user: AuthUser, orgId: string) {
    requireOrgRole(user, orgId, 'VIEWER', { adminRead: true });
    const [ratings, bookings, decisionEvents] = await Promise.all([
      this.prisma.rating.findMany({ where: { providerOrgId: orgId }, orderBy: { createdAt: 'desc' }, include: { booking: { select: { code: true, requesterType: true } } } }),
      this.prisma.booking.findMany({ where: { providerOrgId: orgId }, select: { id: true, status: true, cancelledBy: true, createdAt: true } }),
      this.prisma.bookingEvent.findMany({ where: { booking: { providerOrgId: orgId }, action: { in: ['APPROVE', 'REJECT'] } }, select: { bookingId: true, createdAt: true, action: true } }),
    ]);
    const created = new Map(bookings.map((b) => [b.id, b.createdAt]));
    const responseH = decisionEvents.map((e) => (e.createdAt.getTime() - (created.get(e.bookingId)?.getTime() ?? e.createdAt.getTime())) / H).sort((a, b) => a - b);
    const median = responseH.length ? responseH[Math.floor(responseH.length / 2)] : null;
    const approved = decisionEvents.filter((e) => e.action === 'APPROVE').length;
    const rejected = decisionEvents.filter((e) => e.action === 'REJECT').length;
    const expiredUnanswered = bookings.filter((b) => b.status === 'EXPIRED').length;
    const confirmedEver = bookings.filter((b) => ['CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'SETTLED'].includes(b.status) || (b.status === 'CANCELLED' && b.cancelledBy)).length;
    const providerCancels = bookings.filter((b) => b.status === 'CANCELLED' && b.cancelledBy === 'PROVIDER').length;
    const completed = bookings.filter((b) => ['COMPLETED', 'SETTLED'].includes(b.status)).length;
    const avg = (k: 'overall' | 'quality' | 'punctuality' | 'compliance' | 'communication') =>
      ratings.length ? Math.round((ratings.reduce((s, r) => s + r[k], 0) / ratings.length) * 100) / 100 : null;
    const pct = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : null);
    return {
      ratings: { count: ratings.length, overall: avg('overall'), quality: avg('quality'), punctuality: avg('punctuality'), compliance: avg('compliance'), communication: avg('communication') },
      distribution: [1, 2, 3, 4, 5].map((s) => ({ stars: s, count: ratings.filter((r) => r.overall === s).length })),
      acceptanceRate: pct(approved, approved + rejected + expiredUnanswered),
      medianResponseHours: median === null ? null : Math.round(median * 10) / 10,
      providerCancellationRate: pct(providerCancels, confirmedEver),
      completed,
      recentReviews: ratings.slice(0, 20).map((r) => ({ id: r.id, bookingId: r.bookingId, code: r.booking.code, overall: r.overall, comment: r.comment, providerResponse: r.providerResponse, createdAt: r.createdAt, reviewer: r.booking.requesterType })),
    };
  }

  private async utilization(where: Prisma.ResourceWhereInput, from: Date, to: Date) {
    const resources = await this.prisma.resource.findMany({
      where,
      select: {
        id: true,
        title: true,
        kind: true,
        vertical: true,
        capacity: true,
        windows: { where: { kind: 'OPEN', startsAt: { lt: to }, endsAt: { gt: from } }, select: { startsAt: true, endsAt: true, capacity: true } },
        bookings: { where: { status: { in: USED }, startsAt: { lt: to }, endsAt: { gt: from } }, select: { startsAt: true, endsAt: true, quantity: true } },
      },
    });
    return resources.map((r) => {
      const openUnitH = r.windows.reduce((s, w) => s + overlapH(w.startsAt, w.endsAt, from, to) * (w.capacity ?? r.capacity), 0);
      const bookedUnitH = r.bookings.reduce((s, b) => s + overlapH(b.startsAt, b.endsAt, from, to) * b.quantity, 0);
      return {
        resourceId: r.id,
        title: r.title,
        kind: r.kind,
        vertical: r.vertical,
        openUnitHours: Math.round(openUnitH),
        bookedUnitHours: Math.round(bookedUnitH),
        utilizationPct: openUnitH ? Math.min(100, Math.round((bookedUnitH / openUnitH) * 1000) / 10) : 0,
      };
    });
  }

  private monthly(rows: Array<{ endsAt: Date; totalPaise: number }>) {
    const m = new Map<string, number>();
    for (const r of rows) {
      const k = r.endsAt.toISOString().slice(0, 7);
      m.set(k, (m.get(k) ?? 0) + r.totalPaise);
    }
    return Array.from(m.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([month, revenuePaise]) => ({ month, revenuePaise }));
  }

  async orgAnalytics(user: AuthUser, orgId: string, days = 90) {
    requireOrgRole(user, orgId, 'VIEWER', { adminRead: true });
    const to = new Date(Date.now() + 30 * 86_400_000);
    const from = new Date(Date.now() - days * 86_400_000);
    const [utilization, revenueRows, byStatus, byType, settlements] = await Promise.all([
      this.utilization({ orgId }, from, to),
      this.prisma.booking.findMany({ where: { providerOrgId: orgId, status: { in: REVENUE }, endsAt: { gte: new Date(Date.now() - 365 * 86_400_000) } }, select: { endsAt: true, totalPaise: true } }),
      this.prisma.booking.groupBy({ by: ['status'], where: { providerOrgId: orgId }, _count: { _all: true } }),
      this.prisma.booking.groupBy({ by: ['requesterType'], where: { providerOrgId: orgId, status: { in: USED } }, _count: { _all: true }, _sum: { totalPaise: true } }),
      this.prisma.settlement.aggregate({ where: { providerOrgId: orgId }, _sum: { grossPaise: true, commissionPaise: true, netPaise: true } }),
    ]);
    return {
      range: { from, to },
      utilization,
      revenueByMonth: this.monthly(revenueRows),
      bookingsByStatus: Object.fromEntries(byStatus.map((s) => [s.status, s._count._all])),
      channelMix: byType.map((t) => ({ channel: t.requesterType === 'ORGANIZATION' ? 'B2B' : 'B2C', bookings: t._count._all, valuePaise: t._sum.totalPaise ?? 0 })),
      settlements: { grossPaise: settlements._sum.grossPaise ?? 0, commissionPaise: settlements._sum.commissionPaise ?? 0, netPaise: settlements._sum.netPaise ?? 0 },
      care: (await this.prisma.organization.findUnique({ where: { id: orgId }, select: { type: true } }))?.type === 'HOSPITAL' ? await this.careTrends(orgId) : null,
    };
  }

  async platformAnalytics(days = 90) {
    const to = new Date(Date.now() + 30 * 86_400_000);
    const from = new Date(Date.now() - days * 86_400_000);
    const [utilization, revenueRows, byVertical, topProviders, commission] = await Promise.all([
      this.utilization({ status: 'ACTIVE' }, from, to),
      this.prisma.booking.findMany({ where: { status: { in: REVENUE }, endsAt: { gte: new Date(Date.now() - 365 * 86_400_000) } }, select: { endsAt: true, totalPaise: true } }),
      this.prisma.booking.findMany({ where: { status: { in: USED } }, select: { totalPaise: true, requesterType: true, resource: { select: { vertical: true } } } }),
      this.prisma.booking.groupBy({ by: ['providerOrgId'], where: { status: { in: REVENUE } }, _sum: { totalPaise: true }, _count: { _all: true }, orderBy: { _sum: { totalPaise: 'desc' } }, take: 10 }),
      this.prisma.settlement.aggregate({ _sum: { commissionPaise: true, grossPaise: true } }),
    ]);
    const vertical = new Map<string, { bookings: number; valuePaise: number; b2b: number; b2c: number }>();
    for (const b of byVertical) {
      const v = vertical.get(b.resource.vertical) ?? { bookings: 0, valuePaise: 0, b2b: 0, b2c: 0 };
      v.bookings++;
      v.valuePaise += b.totalPaise;
      if (b.requesterType === 'ORGANIZATION') v.b2b++;
      else v.b2c++;
      vertical.set(b.resource.vertical, v);
    }
    const orgs = await this.prisma.organization.findMany({ where: { id: { in: topProviders.map((t) => t.providerOrgId) } }, select: { id: true, displayName: true, type: true, ratingAvg: true } });
    const utilByVertical = new Map<string, { open: number; booked: number }>();
    for (const u of utilization) {
      const x = utilByVertical.get(u.vertical) ?? { open: 0, booked: 0 };
      x.open += u.openUnitHours;
      x.booked += u.bookedUnitHours;
      utilByVertical.set(u.vertical, x);
    }
    return {
      revenueByMonth: this.monthly(revenueRows),
      byVertical: Array.from(vertical.entries()).map(([v, x]) => ({ vertical: v, ...x, utilizationPct: utilByVertical.get(v)?.open ? Math.round(((utilByVertical.get(v)!.booked / utilByVertical.get(v)!.open) * 1000)) / 10 : 0 })),
      topProviders: topProviders.map((t) => ({ ...orgs.find((o) => o.id === t.providerOrgId), revenuePaise: t._sum.totalPaise ?? 0, bookings: t._count._all })),
      commissionPaise: commission._sum.commissionPaise ?? 0,
      settledGrossPaise: commission._sum.grossPaise ?? 0,
    };
  }
}
