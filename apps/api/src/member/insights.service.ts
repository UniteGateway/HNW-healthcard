import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { recommendations, type RecommendationFacts } from '@hnw/validation';
import { PrismaService } from '../common/prisma.service';
import { AuthUser } from '../common/auth.decorators';
import { MembershipService } from '../membership/membership.service';
import { MemberAccountService } from './member-account.service';

export interface CalendarEvent { id: string; kind: 'OPD' | 'TELE' | 'LAB' | 'BOOKING' | 'FOLLOW_UP' | 'MEMBERSHIP' | 'CARD'; title: string; detail: string; start: string; end: string | null; status: string; href: string }
interface TimelineItem { at: string; kind: string; title: string; detail: string; href: string | null }

const DAY = 86_400_000;
const icsEscape = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
const icsDate = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

@Injectable()
export class InsightsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly membership: MembershipService,
    private readonly account: MemberAccountService,
  ) {}

  /* ------------------------------ health summary (no interpretation) ------------------------------ */
  async health(user: AuthUser) {
    const now = new Date();
    const [appointments, consults, labs, reports, records, prescriptions, followOpd, shares] = await Promise.all([
      this.prisma.appointment.findMany({ where: { userId: user.id, status: { in: ['BOOKED', 'CHECKED_IN'] }, slot: { endsAt: { gt: now } } }, include: { slot: true, org: { select: { displayName: true } }, department: { select: { name: true } } }, orderBy: { slot: { startsAt: 'asc' } }, take: 5 }),
      this.prisma.teleConsult.findMany({ where: { userId: user.id }, include: { provider: { include: { professional: { select: { fullName: true, specialty: true } } } } }, orderBy: { createdAt: 'desc' }, take: 20 }),
      this.prisma.labBooking.findMany({ where: { userId: user.id, status: { in: ['BOOKED', 'COLLECTED', 'PROCESSING'] } }, include: { slot: true, org: { select: { displayName: true } } }, orderBy: { slot: { startsAt: 'asc' } }, take: 5 }),
      this.prisma.labReport.findMany({ where: { booking: { userId: user.id } }, include: { booking: { select: { id: true, code: true, org: { select: { displayName: true } }, items: { select: { name: true } } } } }, orderBy: { releasedAt: 'desc' }, take: 5 }),
      this.prisma.medicalRecord.groupBy({ by: ['kind'], where: { userId: user.id, deletedAt: null }, _count: true }),
      this.prisma.prescription.findMany({ where: { consult: { userId: user.id }, validUntil: { gt: now } }, include: { consult: { include: { provider: { include: { professional: { select: { fullName: true } } } } } } }, orderBy: { issuedAt: 'desc' } }),
      this.prisma.consultationSummary.findMany({ where: { appointment: { userId: user.id }, followUpOn: { not: null, gt: new Date(now.getTime() - 30 * DAY) } }, include: { appointment: { include: { org: { select: { displayName: true } } } } }, orderBy: { followUpOn: 'asc' } }),
      this.prisma.recordShare.count({ where: { userId: user.id, revokedAt: null, expiresAt: { gt: now } } }),
    ]);
    const followUps = [
      ...followOpd.map((s) => ({ kind: 'OPD' as const, due: s.followUpOn!, with: s.appointment.org.displayName, href: '/hospitals' })),
      ...consults.filter((c) => c.followUpBy && c.followUpBy > new Date(now.getTime() - 30 * DAY) && c.status === 'COMPLETED').map((c) => ({ kind: 'TELE' as const, due: c.followUpBy!, with: c.provider.professional.fullName, href: '/telemedicine/follow-up' })),
    ].sort((a, b) => a.due.getTime() - b.due.getTime());
    return {
      note: 'A summary of your HNW activity. It does not interpret results — talk to your doctor about what they mean.',
      upcoming: [
        ...appointments.map((a) => ({ kind: 'OPD', title: `${a.department.name} · ${a.org.displayName}`, at: a.slot.startsAt, href: `/hospitals/appointments/${a.id}` })),
        ...consults.filter((c) => ['WAITING', 'IN_CALL'].includes(c.status)).map((c) => ({ kind: 'TELE', title: `Teleconsultation · ${c.provider.professional.fullName}`, at: c.scheduledFor ?? c.queuedAt, href: `/telemedicine/consultations/${c.id}` })),
        ...labs.map((l) => ({ kind: 'LAB', title: `Lab tests · ${l.org.displayName}`, at: l.slot.startsAt, href: `/diagnostics/bookings/${l.id}` })),
      ].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime()),
      followUps,
      latestReports: reports.map((r) => ({ id: r.booking.id, code: r.booking.code, lab: r.booking.org.displayName, tests: r.booking.items.map((i) => i.name), releasedAt: r.releasedAt, href: `/diagnostics/bookings/${r.booking.id}` })),
      prescriptions: prescriptions.map((p) => ({ id: p.id, code: p.code, doctor: p.consult.provider.professional.fullName, issuedAt: p.issuedAt, validUntil: p.validUntil, items: p.itemCount, href: `/telemedicine/prescriptions` })),
      records: { total: records.reduce((a, r) => a + r._count, 0), byKind: Object.fromEntries(records.map((r) => [r.kind, r._count])) },
      activeShares: shares,
      consultations: { total: consults.length, completed: consults.filter((c) => c.status === 'COMPLETED').length },
    };
  }

  /* ------------------------------ wealth summary (money spent and saved with HNW) ------------------------------ */
  async wealth(user: AuthUser) {
    const since = new Date(Date.now() - 365 * DAY);
    const [orders, consults, labs, payments, refunds, usage] = await Promise.all([
      this.prisma.membershipOrder.findMany({ where: { userId: user.id, status: 'SUCCEEDED' }, select: { totalPaise: true, paidAt: true, kind: true, code: true } }),
      this.prisma.teleConsult.findMany({ where: { userId: user.id, paidAt: { not: null } }, select: { feePaise: true, refundedAt: true, paidAt: true } }),
      this.prisma.labBooking.findMany({ where: { userId: user.id, paidAt: { not: null } }, select: { totalPaise: true, refundedAt: true, paidAt: true } }),
      this.prisma.payment.findMany({ where: { booking: { requesterUserId: user.id }, status: 'SUCCEEDED' }, select: { amountPaise: true, createdAt: true } }),
      this.prisma.refund.findMany({ where: { booking: { requesterUserId: user.id } }, select: { amountPaise: true, createdAt: true } }),
      this.prisma.benefitUsage.findMany({ where: { membership: { userId: user.id }, usedAt: { gte: since } }, select: { quantity: true, benefit: { select: { title: true, category: true } } } }),
    ]);
    const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
    const byMonth = new Map<string, number>();
    const add = (d: Date | null, p: number) => { if (!d || d < since) return; const k = d.toISOString().slice(0, 7); byMonth.set(k, (byMonth.get(k) ?? 0) + p); };
    orders.forEach((o) => add(o.paidAt, o.totalPaise));
    consults.filter((c) => !c.refundedAt).forEach((c) => add(c.paidAt, c.feePaise));
    labs.filter((l) => !l.refundedAt).forEach((l) => add(l.paidAt, l.totalPaise));
    payments.forEach((p) => add(p.createdAt, p.amountPaise));
    const benefits = new Map<string, number>();
    for (const u of usage) benefits.set(u.benefit.title, (benefits.get(u.benefit.title) ?? 0) + u.quantity);
    return {
      note: 'Spending with HNW and its partners over the last 12 months. Loans, insurance and investments will appear here once licensed partners are live.',
      spent: {
        membership: sum(orders.map((o) => o.totalPaise)),
        teleconsultations: sum(consults.filter((c) => !c.refundedAt).map((c) => c.feePaise)),
        labTests: sum(labs.filter((l) => !l.refundedAt).map((l) => l.totalPaise)),
        marketplace: sum(payments.map((p) => p.amountPaise)),
      },
      refunded: sum(consults.filter((c) => c.refundedAt).map((c) => c.feePaise)) + sum(labs.filter((l) => l.refundedAt).map((l) => l.totalPaise)) + sum(refunds.map((r) => r.amountPaise)),
      monthly: Array.from({ length: 12 }, (_, i) => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 11 + i); const k = d.toISOString().slice(0, 7); return { month: k, paise: byMonth.get(k) ?? 0 }; }),
      benefitsUsed: Array.from(benefits, ([title, count]) => ({ title, count })).sort((a, b) => b.count - a.count),
      orders: orders.map((o) => ({ code: o.code, kind: o.kind, totalPaise: o.totalPaise, paidAt: o.paidAt })),
    };
  }

  /* ------------------------------ calendar ------------------------------ */
  async calendar(user: AuthUser, from: Date, to: Date): Promise<CalendarEvent[]> {
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to <= from || to.getTime() - from.getTime() > 400 * DAY) throw new BadRequestException('Choose a range of up to 400 days');
    const range = { gte: from, lt: to };
    const [appts, consults, labs, bookings, opdFollow, ms, cards] = await Promise.all([
      this.prisma.appointment.findMany({ where: { userId: user.id, slot: { startsAt: range } }, include: { slot: true, org: { select: { displayName: true } }, department: { select: { name: true } } } }),
      this.prisma.teleConsult.findMany({ where: { userId: user.id, OR: [{ scheduledFor: range }, { queuedAt: range }, { followUpBy: range }] }, include: { provider: { include: { professional: { select: { fullName: true } } } } } }),
      this.prisma.labBooking.findMany({ where: { userId: user.id, slot: { startsAt: range } }, include: { slot: true, org: { select: { displayName: true } } } }),
      this.prisma.booking.findMany({ where: { requesterUserId: user.id, requesterType: 'MEMBER', startsAt: range }, include: { resource: { select: { title: true } }, providerOrg: { select: { displayName: true } } } }),
      this.prisma.consultationSummary.findMany({ where: { appointment: { userId: user.id }, followUpOn: range }, include: { appointment: { include: { org: { select: { displayName: true } } } } } }),
      this.prisma.membership.findMany({ where: { userId: user.id, status: 'ACTIVE', endsAt: range }, include: { plan: { select: { name: true } } } }),
      this.prisma.cardDelivery.findMany({ where: { userId: user.id, createdAt: range } }),
    ]);
    const ev: CalendarEvent[] = [];
    for (const a of appts) ev.push({ id: `opd:${a.id}`, kind: 'OPD', title: `OPD · ${a.department.name}`, detail: a.org.displayName, start: a.slot.startsAt.toISOString(), end: a.slot.endsAt.toISOString(), status: a.status, href: `/hospitals/appointments/${a.id}` });
    for (const c of consults) {
      const start = c.scheduledFor ?? c.queuedAt;
      if (start >= from && start < to) ev.push({ id: `tele:${c.id}`, kind: 'TELE', title: 'Teleconsultation', detail: c.provider.professional.fullName, start: start.toISOString(), end: c.endedAt?.toISOString() ?? null, status: c.status, href: `/telemedicine/consultations/${c.id}` });
      if (c.followUpBy && c.followUpBy >= from && c.followUpBy < to && c.status === 'COMPLETED') ev.push({ id: `tfu:${c.id}`, kind: 'FOLLOW_UP', title: 'Follow-up due', detail: c.provider.professional.fullName, start: c.followUpBy.toISOString(), end: null, status: 'DUE', href: '/telemedicine/follow-up' });
    }
    for (const l of labs) ev.push({ id: `lab:${l.id}`, kind: 'LAB', title: l.slot.kind === 'HOME_COLLECTION' ? 'Home sample collection' : 'Lab visit', detail: l.org.displayName, start: l.slot.startsAt.toISOString(), end: l.slot.endsAt.toISOString(), status: l.status, href: `/diagnostics/bookings/${l.id}` });
    for (const b of bookings) ev.push({ id: `bk:${b.id}`, kind: 'BOOKING', title: b.resource.title, detail: b.providerOrg.displayName, start: b.startsAt.toISOString(), end: b.endsAt.toISOString(), status: b.status, href: `/marketplace/bookings/${b.id}` });
    for (const s of opdFollow) ev.push({ id: `ofu:${s.id}`, kind: 'FOLLOW_UP', title: 'Follow-up due', detail: s.appointment.org.displayName, start: s.followUpOn!.toISOString(), end: null, status: 'DUE', href: '/hospitals' });
    for (const m of ms) ev.push({ id: `ms:${m.id}`, kind: 'MEMBERSHIP', title: `${m.plan.name} membership ends`, detail: 'Renew to keep your benefits', start: m.endsAt!.toISOString(), end: null, status: 'DUE', href: '/membership/renewal' });
    for (const d of cards) ev.push({ id: `cd:${d.id}`, kind: 'CARD', title: 'Printed card requested', detail: d.code, start: d.createdAt.toISOString(), end: null, status: d.status, href: '/membership/physical-card-tracking' });
    return ev.sort((a, b) => a.start.localeCompare(b.start));
  }

  /** iCalendar file of upcoming events (next 180 days). Titles avoid clinical detail. */
  async ics(user: AuthUser) {
    const from = new Date(Date.now() - DAY);
    const events = (await this.calendar(user, from, new Date(from.getTime() + 181 * DAY))).filter((e) => !['CANCELLED', 'NO_SHOW', 'EXPIRED', 'DECLINED', 'REJECTED'].includes(e.status));
    const web = process.env.WEB_ORIGIN ?? 'http://localhost:3000';
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//HNW Health & Wealth//Member calendar//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:HNW'];
    for (const e of events) {
      const start = new Date(e.start);
      const end = e.end ? new Date(e.end) : new Date(start.getTime() + 30 * 60_000);
      lines.push('BEGIN:VEVENT', `UID:${e.id}@hnw.one`, `DTSTAMP:${icsDate(new Date())}`, `DTSTART:${icsDate(start)}`, `DTEND:${icsDate(end)}`, `SUMMARY:${icsEscape(`HNW · ${e.title}`)}`, `DESCRIPTION:${icsEscape(`${e.detail}\n${web}${e.href}`)}`, 'END:VEVENT');
    }
    lines.push('END:VCALENDAR');
    return lines.join('\r\n') + '\r\n';
  }

  /* ------------------------------ activity timeline ------------------------------ */
  async timeline(user: AuthUser, before?: string, limit = 30) {
    const until = before ? new Date(before) : new Date(Date.now() + 1000);
    if (Number.isNaN(until.getTime())) throw new BadRequestException('Invalid cursor');
    const w = { lt: until };
    const take = limit;
    const [orders, appts, consults, labs, records, shares, tickets, sessions, bookings, deliveries, family] = await Promise.all([
      this.prisma.membershipOrder.findMany({ where: { userId: user.id, createdAt: w }, orderBy: { createdAt: 'desc' }, take, include: { plan: { select: { name: true } } } }),
      this.prisma.appointment.findMany({ where: { userId: user.id, createdAt: w }, orderBy: { createdAt: 'desc' }, take, include: { org: { select: { displayName: true } } } }),
      this.prisma.teleConsult.findMany({ where: { userId: user.id, createdAt: w }, orderBy: { createdAt: 'desc' }, take, include: { provider: { include: { professional: { select: { fullName: true } } } } } }),
      this.prisma.labBooking.findMany({ where: { userId: user.id, createdAt: w }, orderBy: { createdAt: 'desc' }, take, include: { org: { select: { displayName: true } } } }),
      this.prisma.medicalRecord.findMany({ where: { userId: user.id, createdAt: w, deletedAt: null }, orderBy: { createdAt: 'desc' }, take }),
      this.prisma.recordShare.findMany({ where: { userId: user.id, createdAt: w }, orderBy: { createdAt: 'desc' }, take, include: { professional: { select: { fullName: true } } } }),
      this.prisma.supportTicket.findMany({ where: { userId: user.id, createdAt: w }, orderBy: { createdAt: 'desc' }, take, select: { id: true, code: true, kind: true, createdAt: true } }),
      this.prisma.session.findMany({ where: { userId: user.id, createdAt: w }, orderBy: { createdAt: 'desc' }, take, select: { createdAt: true, userAgent: true } }),
      this.prisma.booking.findMany({ where: { requesterUserId: user.id, createdAt: w }, orderBy: { createdAt: 'desc' }, take, include: { resource: { select: { title: true } } } }),
      this.prisma.cardDelivery.findMany({ where: { userId: user.id, createdAt: w }, orderBy: { createdAt: 'desc' }, take }),
      this.prisma.familyMember.findMany({ where: { userId: user.id, createdAt: w }, orderBy: { createdAt: 'desc' }, take }),
    ]);
    const items: TimelineItem[] = [
      ...orders.map((o) => ({ at: o.createdAt.toISOString(), kind: 'membership', title: `Membership ${o.kind.toLowerCase()} · ${o.plan.name}`, detail: `${o.code} · ${o.status.toLowerCase()}`, href: '/membership/transactions' })),
      ...appts.map((a) => ({ at: a.createdAt.toISOString(), kind: 'opd', title: 'Booked a hospital appointment', detail: `${a.org.displayName} · ${a.code}`, href: `/hospitals/appointments/${a.id}` })),
      ...consults.map((c) => ({ at: c.createdAt.toISOString(), kind: 'tele', title: 'Requested a teleconsultation', detail: `${c.provider.professional.fullName} · ${c.code}`, href: `/telemedicine/consultations/${c.id}` })),
      ...labs.map((l) => ({ at: l.createdAt.toISOString(), kind: 'lab', title: 'Booked lab tests', detail: `${l.org.displayName} · ${l.code}`, href: `/diagnostics/bookings/${l.id}` })),
      ...records.map((r) => ({ at: r.createdAt.toISOString(), kind: 'record', title: r.source === 'UPLOAD' ? 'Uploaded a record' : 'Record added to your vault', detail: r.title, href: `/diagnostics/records/${r.id}` })),
      ...shares.map((s) => ({ at: s.createdAt.toISOString(), kind: 'share', title: 'Shared records with a doctor', detail: s.professional.fullName, href: '/diagnostics/records/share' })),
      ...tickets.map((t) => ({ at: t.createdAt.toISOString(), kind: 'support', title: t.kind === 'GRIEVANCE' ? 'Filed a grievance' : t.kind === 'CHAT' ? 'Started a chat' : 'Raised a support request', detail: t.code, href: `/support/tickets/${t.id}` })),
      ...sessions.map((s) => ({ at: s.createdAt.toISOString(), kind: 'signin', title: 'Signed in', detail: (s.userAgent ?? 'Unknown device').replace(/\s*\(.*$/, '').slice(0, 60), href: '/support/device-sessions' })),
      ...bookings.map((b) => ({ at: b.createdAt.toISOString(), kind: 'booking', title: 'Requested a booking', detail: `${b.resource.title} · ${b.code}`, href: `/marketplace/bookings/${b.id}` })),
      ...deliveries.map((d) => ({ at: d.createdAt.toISOString(), kind: 'card', title: d.kind === 'FIRST' ? 'Requested a printed card' : 'Requested a replacement card', detail: d.code, href: '/membership/physical-card-tracking' })),
      ...family.map((f) => ({ at: f.createdAt.toISOString(), kind: 'family', title: 'Added a family member', detail: f.name, href: '/member/family-dashboard' })),
    ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
    return { items, nextCursor: items.length === limit ? items[items.length - 1].at : null };
  }

  /* ------------------------------ recommendations ------------------------------ */
  async recommendations(user: AuthUser) {
    const now = new Date();
    const [u, m, addresses, passkeys, familyCards, familyMembers, deliveries, health] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: user.id } }),
      this.membership.mine(user),
      this.prisma.address.count({ where: { userId: user.id } }),
      this.prisma.passkey.count({ where: { userId: user.id } }),
      this.prisma.familyCard.count({ where: { status: 'ACTIVE', familyMember: { userId: user.id, removedAt: null } } }),
      this.prisma.familyMember.count({ where: { userId: user.id, removedAt: null } }),
      this.prisma.cardDelivery.count({ where: { userId: user.id, status: { not: 'CANCELLED' } } }),
      this.health(user),
    ]);
    const facts: RecommendationFacts = {
      now,
      phoneVerified: !!u.phoneVerifiedAt,
      emailVerified: !!u.emailVerifiedAt,
      profileComplete: !!(u.dateOfBirth && u.city && u.sex),
      hasAddress: addresses > 0,
      twoFactor: !!u.totpEnabledAt,
      passkeys,
      membership: m ? { status: m.status, endsAt: m.endsAt ? new Date(m.endsAt) : null, familySeats: m.plan.familySeats, tier: m.plan.tier } : null,
      familyCards,
      familyMembers,
      physicalCardRequested: deliveries > 0,
      unusedBenefits: (m?.benefits ?? []).filter((b: { used: number; category: string }) => b.used === 0 && b.category !== 'DIGITAL').map((b: { code: string; title: string; remaining: number | null; category: string }) => ({ code: b.code, title: b.title, remaining: b.remaining, category: b.category })),
      followUpsDue: health.followUps.map((f) => ({ kind: f.kind, due: new Date(f.due), with: f.with })),
      reportsUnseen: health.latestReports.filter((r) => new Date(r.releasedAt).getTime() > now.getTime() - 7 * DAY).length,
      dismissed: this.account.prefsOf(u).dismissed ?? [],
    };
    return { items: recommendations(facts), basis: 'Suggestions come from your account, membership and doctors\u2019 follow-up dates. They are not medical advice and never come from advertisers.' };
  }

  /* ------------------------------ saved services ------------------------------ */
  saved(user: AuthUser) {
    return this.prisma.savedService.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' } });
  }

  async save(user: AuthUser, kind: string, refId: string) {
    let item: { title: string; subtitle: string | null; href: string } | null = null;
    if (kind === 'HOSPITAL' || kind === 'LAB') {
      const o = await this.prisma.organization.findUnique({ where: { id: refId } });
      if (o && o.verificationStatus === 'VERIFIED' && o.type === (kind === 'HOSPITAL' ? 'HOSPITAL' : 'DIAGNOSTIC_LAB')) item = { title: o.displayName, subtitle: o.city, href: kind === 'HOSPITAL' ? `/hospitals/${o.id}` : `/diagnostics/labs/${o.id}` };
    } else if (kind === 'DOCTOR') {
      const p = await this.prisma.teleProvider.findUnique({ where: { id: refId }, include: { professional: true } });
      if (p) item = { title: p.professional.fullName, subtitle: p.professional.specialty, href: `/telemedicine/doctors/${p.id}` };
    } else if (kind === 'RESOURCE') {
      const r = await this.prisma.resource.findUnique({ where: { id: refId }, include: { org: { select: { displayName: true } } } });
      if (r && r.status === 'ACTIVE') item = { title: r.title, subtitle: r.org.displayName, href: `/marketplace/resources/${r.id}` };
    }
    if (!item) throw new NotFoundException('Service not found');
    if ((await this.prisma.savedService.count({ where: { userId: user.id } })) >= 100) throw new BadRequestException('You can save up to 100 services');
    return this.prisma.savedService.upsert({ where: { userId_kind_refId: { userId: user.id, kind, refId } }, update: item, create: { userId: user.id, kind, refId, ...item } });
  }

  async unsave(user: AuthUser, kind: string, refId: string) {
    await this.prisma.savedService.deleteMany({ where: { userId: user.id, kind, refId } });
    return { ok: true };
  }

  /* ------------------------------ partner directory ------------------------------ */
  async directory(q: { type?: string; city?: string; q?: string }) {
    const types = ['HOSPITAL', 'DIAGNOSTIC_LAB', 'EQUIPMENT_OWNER', 'STAFFING_AGENCY', 'DOCTOR_PRACTICE', 'PHARMACY', 'SELLER', 'BLOOD_BANK'];
    const where = {
      verificationStatus: 'VERIFIED' as const,
      type: q.type && types.includes(q.type) ? (q.type as 'HOSPITAL') : { in: types as 'HOSPITAL'[] },
      ...(q.city ? { city: { equals: q.city, mode: 'insensitive' as const } } : {}),
      ...(q.q ? { displayName: { contains: q.q.slice(0, 60), mode: 'insensitive' as const } } : {}),
    };
    const [rows, cities, byType] = await Promise.all([
      this.prisma.organization.findMany({ where, select: { id: true, type: true, displayName: true, city: true, state: true, isDemo: true, _count: { select: { resources: { where: { status: 'ACTIVE' } } } } }, orderBy: [{ city: 'asc' }, { displayName: 'asc' }], take: 200 }),
      this.prisma.organization.groupBy({ by: ['city'], where: { verificationStatus: 'VERIFIED', type: { in: types as 'HOSPITAL'[] } }, _count: true, orderBy: { city: 'asc' } }),
      this.prisma.organization.groupBy({ by: ['type'], where: { verificationStatus: 'VERIFIED', type: { in: types as 'HOSPITAL'[] } }, _count: true }),
    ]);
    const href = (o: { id: string; type: string }) => (o.type === 'HOSPITAL' ? `/hospitals/${o.id}` : o.type === 'DIAGNOSTIC_LAB' ? `/diagnostics/labs/${o.id}` : `/marketplace/providers/${o.id}`);
    return {
      partners: rows.map((o) => ({ id: o.id, type: o.type, name: o.displayName, city: o.city, state: o.state, listings: o._count.resources, isDemo: o.isDemo, href: href(o) })),
      cities: cities.map((c) => ({ city: c.city, count: c._count })),
      byType: Object.fromEntries(byType.map((t) => [t.type, t._count])),
    };
  }
}
