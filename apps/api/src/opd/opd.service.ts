import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import type { AppointmentStatus, Prisma, StaffRole } from '@prisma/client';
import {
  OPD_BOOKING_HORIZON_DAYS,
  OPD_MAX_RESCHEDULES,
  benefitAvailability,
  buildSlots,
  canAppointmentTransition,
  canMarkNoShow,
  canMemberChange,
  checkInWindow,
  maskName,
  remainingUses,
  specialtyLabel,
  usageWindowStart,
  type AppointmentCreateInput,
  type BenefitPeriod,
  type ConsultationSummaryInput,
  type HospitalSearchInput,
  type OpdSessionCreateInput,
} from '@hnw/validation';
import { PrismaService, Tx } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { NotificationsService } from '../common/notifications.service';
import { nextSequence } from '../common/counters';
import { decryptJson, encryptJson } from '../common/crypto';
import { isSupport, orgRole, requireOrgRole } from '../common/access';
import type { AuthUser } from '../common/auth.decorators';
import { ComplianceService } from '../providers/compliance.service';

/** Clinician roles that may run an OPD. Physiotherapists only in a physiotherapy department. */
const OPD_ROLES: StaffRole[] = ['PHYSICIAN', 'SURGEON', 'PHYSIOTHERAPIST'];
const ACTIVE: AppointmentStatus[] = ['BOOKED', 'CHECKED_IN', 'IN_CONSULTATION'];
const DAY = 86_400_000;

interface PatientInfo { patientName: string; reason: string }
export interface SummaryBody extends ConsultationSummaryInput { doctorName: string; hospitalName: string; recordedAt: string }

const doctorPublic = { id: true, fullName: true, role: true, specialty: true, qualifications: true, yearsExperience: true, languages: true, bio: true, registrationCouncil: true, isDemo: true } as const;
const orgPublic = { id: true, displayName: true, slug: true, city: true, state: true, addressLine: true, pincode: true, contactPhone: true, latitude: true, longitude: true, description: true, ratingAvg: true, ratingCount: true, isDemo: true } as const;
const apptInclude = {
  slot: { include: { session: { include: { professional: { select: { id: true, fullName: true, specialty: true, qualifications: true, userId: true } } } } } },
  org: { select: { id: true, displayName: true, city: true, addressLine: true, contactPhone: true, isDemo: true } },
  department: { select: { id: true, name: true, specialty: true, location: true } },
} satisfies Prisma.AppointmentInclude;
type ApptRow = Prisma.AppointmentGetPayload<{ include: typeof apptInclude }>;

@Injectable()
export class OpdService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
    private readonly compliance: ComplianceService,
  ) {}

  /* ============================== public discovery ============================== */

  /** Hospitals with an ACTIVE, in-force OPD agreement → members can use OPD benefits there. */
  private async benefitOrgIds(now = new Date()) {
    const rows = await this.prisma.partnerAgreement.findMany({
      where: { category: 'OPD', status: 'ACTIVE', startsAt: { lte: now }, endsAt: { gte: now }, orgId: { not: null } },
      select: { orgId: true },
    });
    return new Set(rows.map((r) => r.orgId!));
  }

  async searchHospitals(q: HospitalSearchInput) {
    const now = new Date();
    const orgs = await this.prisma.organization.findMany({
      where: {
        type: 'HOSPITAL',
        verificationStatus: 'VERIFIED',
        ...(q.city ? { city: { equals: q.city, mode: 'insensitive' } } : {}),
        ...(q.q ? { OR: [{ displayName: { contains: q.q, mode: 'insensitive' } }, { addressLine: { contains: q.q, mode: 'insensitive' } }] } : {}),
        departments: { some: { isActive: true, ...(q.specialty ? { specialty: q.specialty } : {}) } },
      },
      select: { ...orgPublic, departments: { where: { isActive: true }, select: { specialty: true, name: true }, orderBy: { name: 'asc' } } },
      orderBy: [{ ratingAvg: 'desc' }, { displayName: 'asc' }],
      take: 50,
    });
    const benefit = await this.benefitOrgIds(now);
    const counts = await this.openSlotCounts(orgs.map((o) => o.id), now, q.specialty);
    return orgs.map((o) => ({ ...o, memberBenefit: benefit.has(o.id), openSlots7d: counts.get(o.id)?.all ?? 0, freeSlots7d: counts.get(o.id)?.free ?? 0 }));
  }

  private async openSlotCounts(orgIds: string[], now: Date, specialty?: string) {
    const out = new Map<string, { all: number; free: number }>();
    if (!orgIds.length) return out;
    const slots = await this.prisma.opdSlot.findMany({
      where: { startsAt: { gt: now, lt: new Date(now.getTime() + 7 * DAY) }, session: { status: 'OPEN', orgId: { in: orgIds }, ...(specialty ? { department: { specialty } } : {}) } },
      select: { capacity: true, booked: true, memberFree: true, session: { select: { orgId: true } } },
    });
    for (const s of slots) {
      const free = s.capacity - s.booked;
      if (free <= 0) continue;
      const c = out.get(s.session.orgId) ?? { all: 0, free: 0 };
      c.all += free;
      if (s.memberFree) c.free += free;
      out.set(s.session.orgId, c);
    }
    return out;
  }

  async specialties(city?: string) {
    const rows = await this.prisma.department.groupBy({
      by: ['specialty'],
      where: { isActive: true, org: { type: 'HOSPITAL', verificationStatus: 'VERIFIED', ...(city ? { city: { equals: city, mode: 'insensitive' } } : {}) } },
      _count: { _all: true },
    });
    return rows.map((r) => ({ specialty: r.specialty, label: specialtyLabel(r.specialty), hospitals: r._count._all })).sort((a, b) => b.hospitals - a.hospitals || a.label.localeCompare(b.label));
  }

  async hospital(idOrSlug: string) {
    const org = await this.prisma.organization.findFirst({
      where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }], type: 'HOSPITAL', verificationStatus: 'VERIFIED' },
      select: {
        ...orgPublic,
        departments: {
          where: { isActive: true },
          orderBy: { name: 'asc' },
          select: { id: true, name: true, specialty: true, description: true, location: true, doctors: { where: { professional: { verificationStatus: 'VERIFIED' } }, select: { professional: { select: doctorPublic } } } },
        },
      },
    });
    if (!org) throw new NotFoundException('Hospital not found');
    const benefit = await this.benefitOrgIds();
    return { ...org, departments: org.departments.map((d) => ({ ...d, doctors: d.doctors.map((x) => x.professional) })), memberBenefit: benefit.has(org.id) };
  }

  async doctor(professionalId: string) {
    const p = await this.prisma.professional.findFirst({
      where: { id: professionalId, verificationStatus: 'VERIFIED', role: { in: OPD_ROLES }, org: { type: 'HOSPITAL', verificationStatus: 'VERIFIED' } },
      select: { ...doctorPublic, org: { select: orgPublic }, departments: { select: { department: { select: { id: true, name: true, specialty: true } } } } },
    });
    if (!p) throw new NotFoundException('Doctor not found');
    return { ...p, departments: p.departments.map((d) => d.department) };
  }

  /** Bookable slots for a hospital (optionally one specialty or one doctor). */
  async slots(filter: { orgId?: string; professionalId?: string; specialty?: string; from?: Date; days: number }) {
    const now = new Date();
    const from = filter.from && filter.from > now ? filter.from : now;
    const to = new Date(Math.min(from.getTime() + filter.days * DAY, now.getTime() + OPD_BOOKING_HORIZON_DAYS * DAY));
    const slots = await this.prisma.opdSlot.findMany({
      where: {
        startsAt: { gt: from, lt: to },
        session: {
          status: 'OPEN',
          org: { type: 'HOSPITAL', verificationStatus: 'VERIFIED' },
          professional: { verificationStatus: 'VERIFIED' },
          ...(filter.orgId ? { orgId: filter.orgId } : {}),
          ...(filter.professionalId ? { professionalId: filter.professionalId } : {}),
          ...(filter.specialty ? { department: { specialty: filter.specialty } } : {}),
        },
      },
      orderBy: { startsAt: 'asc' },
      take: 600,
      select: {
        id: true, startsAt: true, endsAt: true, capacity: true, booked: true, memberFree: true,
        session: { select: { id: true, feePaise: true, orgId: true, department: { select: { id: true, name: true, specialty: true } }, professional: { select: { id: true, fullName: true, specialty: true } } } },
      },
    });
    return slots.map(({ capacity, booked, ...s }) => ({ ...s, available: Math.max(0, capacity - booked) }));
  }

  async slot(id: string) {
    const s = await this.prisma.opdSlot.findFirst({
      where: { id, session: { status: 'OPEN', org: { type: 'HOSPITAL', verificationStatus: 'VERIFIED' } } },
      select: {
        id: true, startsAt: true, endsAt: true, capacity: true, booked: true, memberFree: true,
        session: { select: { id: true, feePaise: true, orgId: true, org: { select: orgPublic }, department: { select: { id: true, name: true, specialty: true, location: true } }, professional: { select: doctorPublic } } },
      },
    });
    if (!s) throw new NotFoundException('Slot not available');
    const { capacity, booked, ...rest } = s;
    return { ...rest, available: Math.max(0, capacity - booked), past: s.startsAt <= new Date() };
  }

  /* ============================== member benefit ============================== */

  /** The member's live OPD benefit at a hospital, with remaining uses. Null when none applies. */
  private async opdBenefitFor(db: Tx | PrismaService, userId: string, orgId: string, now = new Date()) {
    const m = await db.membership.findFirst({
      where: { userId, status: 'ACTIVE', endsAt: { gt: now } },
      include: { plan: { include: { benefits: { where: { category: 'OPD' }, include: { agreement: true } } } } },
    });
    if (!m || !m.startsAt) return null;
    const b = m.plan.benefits.find((x) => x.agreement?.orgId === orgId && benefitAvailability(x, m.city, now).live);
    if (!b) return null;
    const since = usageWindowStart(b.period as BenefitPeriod, m.startsAt, now);
    const used = (await db.benefitUsage.aggregate({ where: { membershipId: m.id, benefitId: b.id, usedAt: { gte: since } }, _sum: { quantity: true } }))._sum.quantity ?? 0;
    return { membership: m, benefit: b, used, remaining: remainingUses(b.limitCount, used) };
  }

  async benefitAt(user: AuthUser, orgId: string) {
    const r = await this.opdBenefitFor(this.prisma, user.id, orgId);
    if (!r) return { eligible: false as const };
    return { eligible: (r.remaining ?? 1) > 0, title: r.benefit.title, remaining: r.remaining, limit: r.benefit.limitCount, tier: r.membership.plan.name, restrictions: r.benefit.restrictions };
  }

  /** Member-reserved slots at every hospital where the member's OPD benefit is live. */
  async freeSlots(user: AuthUser) {
    const now = new Date();
    const m = await this.prisma.membership.findFirst({
      where: { userId: user.id, status: 'ACTIVE', endsAt: { gt: now } },
      include: { plan: { include: { benefits: { where: { category: 'OPD' }, include: { agreement: true } } } } },
    });
    if (!m) return { membership: null, hospitals: [] };
    const orgIds = Array.from(new Set(m.plan.benefits.filter((b) => benefitAvailability(b, m.city, now).live && b.agreement?.orgId).map((b) => b.agreement!.orgId!)));
    const hospitals = await Promise.all(
      orgIds.map(async (orgId) => {
        const [org, slots, ben] = await Promise.all([
          this.prisma.organization.findUnique({ where: { id: orgId }, select: orgPublic }),
          this.slots({ orgId, days: 14 }),
          this.opdBenefitFor(this.prisma, user.id, orgId, now),
        ]);
        return { org, remaining: ben?.remaining ?? 0, benefitTitle: ben?.benefit.title, slots: slots.filter((s) => s.memberFree && s.available > 0).slice(0, 40) };
      }),
    );
    return { membership: { tier: m.plan.name, city: m.city }, hospitals };
  }

  /* ============================== member: appointments ============================== */

  async book(user: AuthUser, input: AppointmentCreateInput) {
    const existing = await this.prisma.appointment.findUnique({ where: { userId_idempotencyKey: { userId: user.id, idempotencyKey: input.idempotencyKey } } });
    if (existing) return existing;
    const now = new Date();
    const slot = await this.prisma.opdSlot.findUnique({ where: { id: input.slotId }, include: { session: { include: { org: true, professional: true, department: true } } } });
    if (!slot || slot.session.status !== 'OPEN') throw new NotFoundException('Slot not available');
    const s = slot.session;
    if (slot.startsAt <= now) throw new BadRequestException('This slot has already started');
    if (slot.startsAt.getTime() > now.getTime() + OPD_BOOKING_HORIZON_DAYS * DAY) throw new BadRequestException(`Appointments can be booked up to ${OPD_BOOKING_HORIZON_DAYS} days ahead`);
    if (slot.memberFree && !input.useBenefit) throw new BadRequestException('This slot is reserved for HNW members using an OPD benefit');
    // Clinical governance: the hospital and the doctor must hold valid, verified credentials today.
    const [orgOk, docOk] = await Promise.all([this.compliance.orgCheck(s.org, now), this.compliance.professionalCheck(s.professional, now)]);
    if (!orgOk.ok || !docOk.ok) throw new BadRequestException('This doctor is not currently accepting HNW bookings');

    try {
      return await this.prisma.$transaction(async (tx) => {
        const clash = await tx.appointment.findFirst({ where: { userId: user.id, status: { in: ACTIVE }, slot: { sessionId: s.id } } });
        if (clash) throw new ConflictException('You already have an appointment in this OPD session');
        // Capacity guard: a single conditional UPDATE, so concurrent bookings cannot overfill a slot.
        const took = await tx.$executeRaw`UPDATE "OpdSlot" SET "booked" = "booked" + 1 WHERE "id" = ${slot.id} AND "booked" < "capacity"`;
        if (took !== 1) throw new ConflictException('This slot has just been taken. Please pick another time.');

        let benefitUsageId: string | undefined;
        if (input.useBenefit) {
          const m0 = await tx.membership.findFirst({ where: { userId: user.id, status: 'ACTIVE' }, select: { id: true } });
          if (m0) await tx.$queryRaw`SELECT "id" FROM "Membership" WHERE "id" = ${m0.id} FOR UPDATE`;
          const ben = await this.opdBenefitFor(tx, user.id, s.orgId, now);
          if (!ben) throw new BadRequestException('You have no HNW OPD benefit at this hospital');
          if (ben.remaining === 0) throw new ConflictException('Your OPD benefit is fully used for this period');
          const usage = await tx.benefitUsage.create({ data: { membershipId: ben.membership.id, benefitId: ben.benefit.id, providerOrgId: s.orgId, recordedByUserId: user.id, note: 'OPD appointment booking' } });
          benefitUsageId = usage.id;
        }
        const seq = await nextSequence(tx, 'opd-appointment');
        const appt = await tx.appointment.create({
          data: {
            code: `HNW-OPD-${String(seq).padStart(6, '0')}`,
            userId: user.id,
            orgId: s.orgId,
            departmentId: s.departmentId,
            professionalId: s.professionalId,
            slotId: slot.id,
            patientCipher: encryptJson({ patientName: input.patientName, reason: input.reason } satisfies PatientInfo),
            feePaise: benefitUsageId ? 0 : s.feePaise,
            benefitUsageId,
            checkInToken: randomBytes(24).toString('base64url'),
            idempotencyKey: input.idempotencyKey,
            isDemo: s.org.isDemo,
          },
        });
        await this.audit.log({ actorUserId: user.id, action: 'opd.appointment_booked', entityType: 'Appointment', entityId: appt.id, orgId: s.orgId, metadata: { code: appt.code, benefit: !!benefitUsageId } }, tx);
        const when = slot.startsAt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
        await this.notify.notifyUsers([user.id], 'OPD appointment booked', `${appt.code}: ${s.professional.fullName}, ${s.org.displayName}, ${when}.`, `/hospitals/appointments/${appt.id}`, tx);
        await this.notify.notifyOrg(s.orgId, 'New OPD appointment', `${appt.code} · ${s.department.name} · ${when}`, `/partner/${s.orgId}/opd`, tx);
        return appt;
      });
    } catch (e) {
      // A concurrent request with the same idempotency key won the race: return its result.
      if ((e as { code?: string }).code === 'P2002') {
        const again = await this.prisma.appointment.findUnique({ where: { userId_idempotencyKey: { userId: user.id, idempotencyKey: input.idempotencyKey } } });
        if (again) return again;
      }
      throw e;
    }
  }

  private view(a: ApptRow, viewer: { patient: boolean; party: boolean }) {
    const { patientCipher, checkInToken, idempotencyKey, ...rest } = a;
    void idempotencyKey;
    const info = viewer.party ? decryptJson<PatientInfo>(patientCipher) : null;
    return {
      ...rest,
      patient: info ? { name: info.patientName, reason: info.reason } : null,
      checkInToken: viewer.patient && a.status === 'BOOKED' ? checkInToken : undefined,
      checkIn: checkInWindow(a.slot.startsAt),
      usesBenefit: !!a.benefitUsageId,
      canChange: viewer.patient && a.status === 'BOOKED' && canMemberChange(a.slot.startsAt) && a.rescheduleCount < OPD_MAX_RESCHEDULES,
      canCancel: viewer.patient && a.status === 'BOOKED' && a.slot.startsAt > new Date(),
      benefitRestoredOnCancel: canMemberChange(a.slot.startsAt),
    };
  }

  async mine(user: AuthUser) {
    const rows = await this.prisma.appointment.findMany({ where: { userId: user.id }, include: { ...apptInclude, summary: { select: { id: true } } }, orderBy: { slot: { startsAt: 'desc' } }, take: 100 });
    return rows.map((r) => ({ ...this.view(r, { patient: true, party: true }), hasSummary: !!r.summary }));
  }

  /** Access: the patient, members of the hospital, or support (metadata only — no clinical content). */
  private async load(user: AuthUser, id: string) {
    const a = await this.prisma.appointment.findUnique({ where: { id }, include: apptInclude });
    if (!a) throw new NotFoundException('Appointment not found');
    const patient = a.userId === user.id;
    const role = orgRole(user, a.orgId);
    if (!patient && !role && !isSupport(user)) throw new NotFoundException('Appointment not found');
    const treating = a.slot.session.professional.userId === user.id && !!role;
    return { a, patient, role, treating, party: patient || !!role };
  }

  async detail(user: AuthUser, id: string) {
    const { a, patient, role, treating, party } = await this.load(user, id);
    const [summary, referrals] = await Promise.all([
      this.prisma.consultationSummary.findUnique({ where: { appointmentId: id } }),
      this.prisma.referral.findMany({ where: { appointmentId: id }, orderBy: { createdAt: 'asc' } }),
    ]);
    // Clinical content: patient, treating doctor, or hospital clinical staff (STAFF+). Never support or admin.
    const clinical = patient || treating || (!!role && role !== 'VIEWER');
    if (summary && clinical && !patient) await this.audit.log({ actorUserId: user.id, action: 'opd.summary_viewed', entityType: 'Appointment', entityId: id, orgId: a.orgId });
    return {
      ...this.view(a, { patient, party }),
      viewer: { patient, treating, orgRole: role, clinical },
      summary: summary && clinical ? { ...decryptJson<SummaryBody>(summary.ciphertext), followUpOn: summary.followUpOn, createdAt: summary.createdAt } : summary ? { restricted: true } : null,
      referrals: referrals.map((r) => ({ id: r.id, toSpecialty: r.toSpecialty, label: specialtyLabel(r.toSpecialty), urgency: r.urgency, createdAt: r.createdAt, reason: clinical ? decryptJson<{ reason: string }>(r.reasonCipher).reason : undefined })),
    };
  }

  /** Release a booked slot, and restore the benefit when the rules allow. */
  private async release(tx: Tx, a: { id: string; slotId: string; benefitUsageId: string | null }, restoreBenefit: boolean) {
    await tx.$executeRaw`UPDATE "OpdSlot" SET "booked" = GREATEST("booked" - 1, 0) WHERE "id" = ${a.slotId}`;
    if (restoreBenefit && a.benefitUsageId) {
      await tx.appointment.update({ where: { id: a.id }, data: { benefitUsageId: null } });
      await tx.benefitUsage.delete({ where: { id: a.benefitUsageId } });
    }
  }

  async cancel(user: AuthUser, id: string, reason: string) {
    const { a, patient } = await this.load(user, id);
    const byHospital = !patient;
    if (byHospital) requireOrgRole(user, a.orgId, 'STAFF');
    if (a.status !== 'BOOKED') throw new BadRequestException('Only a booked appointment can be cancelled');
    if (patient && a.slot.startsAt <= new Date()) throw new BadRequestException('This appointment has already started. Please contact the hospital.');
    // Benefit returned if the hospital cancels, or the member cancels at least 2 hours ahead.
    const restore = byHospital || canMemberChange(a.slot.startsAt);
    return this.prisma.$transaction(async (tx) => {
      const upd = await tx.appointment.updateMany({ where: { id, status: 'BOOKED' }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancelledBy: byHospital ? 'HOSPITAL' : 'MEMBER', cancelReason: reason } });
      if (upd.count !== 1) throw new ConflictException('The appointment changed. Please refresh.');
      await this.release(tx, a, restore);
      await this.audit.log({ actorUserId: user.id, action: 'opd.appointment_cancelled', entityType: 'Appointment', entityId: id, orgId: a.orgId, metadata: { by: byHospital ? 'HOSPITAL' : 'MEMBER', benefitRestored: restore && !!a.benefitUsageId } }, tx);
      if (byHospital) await this.notify.notifyUsers([a.userId], 'Appointment cancelled by the hospital', `${a.code} was cancelled: ${reason}. Any benefit used has been returned.`, `/hospitals/appointments/${id}`, tx);
      else await this.notify.notifyOrg(a.orgId, 'OPD appointment cancelled', `${a.code} was cancelled by the patient.`, `/partner/${a.orgId}/opd`, tx);
      return { ok: true, benefitRestored: restore && !!a.benefitUsageId };
    });
  }

  async reschedule(user: AuthUser, id: string, slotId: string) {
    const { a, patient } = await this.load(user, id);
    if (!patient) throw new ForbiddenException('Only the patient can reschedule');
    if (a.status !== 'BOOKED') throw new BadRequestException('Only a booked appointment can be rescheduled');
    if (!canMemberChange(a.slot.startsAt)) throw new BadRequestException('Appointments can be changed up to 2 hours before the start time');
    if (a.rescheduleCount >= OPD_MAX_RESCHEDULES) throw new BadRequestException(`An appointment can be rescheduled at most ${OPD_MAX_RESCHEDULES} times`);
    const slot = await this.prisma.opdSlot.findUnique({ where: { id: slotId }, include: { session: { include: { professional: true } } } });
    if (!slot || slot.session.status !== 'OPEN' || slot.id === a.slotId) throw new NotFoundException('Slot not available');
    if (slot.session.orgId !== a.orgId || slot.session.departmentId !== a.departmentId) throw new BadRequestException('Choose a slot in the same hospital department');
    if (slot.startsAt <= new Date()) throw new BadRequestException('This slot has already started');
    if (slot.memberFree && !a.benefitUsageId) throw new BadRequestException('This slot is reserved for HNW members using an OPD benefit');
    if (!(await this.compliance.professionalCheck(slot.session.professional)).ok) throw new BadRequestException('This doctor is not currently accepting HNW bookings');
    return this.prisma.$transaction(async (tx) => {
      const took = await tx.$executeRaw`UPDATE "OpdSlot" SET "booked" = "booked" + 1 WHERE "id" = ${slot.id} AND "booked" < "capacity"`;
      if (took !== 1) throw new ConflictException('This slot has just been taken. Please pick another time.');
      const upd = await tx.appointment.updateMany({
        where: { id, status: 'BOOKED', slotId: a.slotId },
        data: { slotId: slot.id, professionalId: slot.session.professionalId, rescheduleCount: { increment: 1 }, feePaise: a.benefitUsageId ? 0 : slot.session.feePaise, checkInToken: randomBytes(24).toString('base64url') },
      });
      if (upd.count !== 1) throw new ConflictException('The appointment changed. Please refresh.');
      await this.release(tx, a, false);
      await this.audit.log({ actorUserId: user.id, action: 'opd.appointment_rescheduled', entityType: 'Appointment', entityId: id, orgId: a.orgId, metadata: { from: a.slot.startsAt, to: slot.startsAt } }, tx);
      await this.notify.notifyOrg(a.orgId, 'OPD appointment rescheduled', `${a.code} moved to ${slot.startsAt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })}.`, `/partner/${a.orgId}/opd`, tx);
      return tx.appointment.findUniqueOrThrow({ where: { id } });
    });
  }

  async referrals(user: AuthUser) {
    const rows = await this.prisma.referral.findMany({
      where: { appointment: { userId: user.id } },
      include: { appointment: { select: { id: true, code: true, slot: { select: { startsAt: true } } } }, fromOrg: { select: { displayName: true, city: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(({ reasonCipher, ...r }) => ({ ...r, label: specialtyLabel(r.toSpecialty), reason: decryptJson<{ reason: string }>(reasonCipher).reason }));
  }

  /* ============================== hospital: front desk & clinic ============================== */

  /** Check a patient in, by the QR token from their phone or by appointment id from the queue. */
  async checkIn(user: AuthUser, orgId: string, by: { token?: string; appointmentId?: string }) {
    requireOrgRole(user, orgId, 'STAFF');
    const a = await this.prisma.appointment.findFirst({ where: { orgId, ...(by.token ? { checkInToken: by.token } : { id: by.appointmentId }) }, include: apptInclude });
    if (!a) throw new NotFoundException('No appointment for this code at your hospital');
    if (a.status !== 'BOOKED') throw new BadRequestException(`This appointment is ${a.status.toLowerCase().replace('_', ' ')}`);
    const w = checkInWindow(a.slot.startsAt);
    if (w === 'EARLY') throw new BadRequestException('Check-in opens 60 minutes before the appointment');
    if (w === 'CLOSED') throw new BadRequestException('The check-in window has closed. Please rebook or ask the doctor to see the patient as a walk-in.');
    const upd = await this.prisma.appointment.updateMany({ where: { id: a.id, status: 'BOOKED' }, data: { status: 'CHECKED_IN', checkedInAt: new Date() } });
    if (upd.count !== 1) throw new ConflictException('Already checked in');
    await this.audit.log({ actorUserId: user.id, action: 'opd.checked_in', entityType: 'Appointment', entityId: a.id, orgId, metadata: { via: by.token ? 'QR' : 'DESK' } });
    await this.notify.notifyUsers([a.userId], 'Checked in', `You are checked in for ${a.code}. Please wait to be called.`, `/hospitals/appointments/${a.id}`);
    const info = decryptJson<PatientInfo>(a.patientCipher);
    return { id: a.id, code: a.code, patient: maskName(info.patientName), doctor: a.slot.session.professional.fullName, department: a.department.name, startsAt: a.slot.startsAt, usesBenefit: !!a.benefitUsageId, feePaise: a.feePaise };
  }

  async setStatus(user: AuthUser, id: string, status: 'IN_CONSULTATION' | 'NO_SHOW') {
    const { a, role } = await this.load(user, id);
    if (!role) throw new NotFoundException('Appointment not found');
    requireOrgRole(user, a.orgId, 'STAFF');
    if (!canAppointmentTransition(a.status, status)) throw new BadRequestException(`Cannot move from ${a.status} to ${status}`);
    if (status === 'NO_SHOW' && !canMarkNoShow(a.slot.startsAt)) throw new BadRequestException('A no-show can be recorded 30 minutes after the appointment time');
    const upd = await this.prisma.appointment.updateMany({ where: { id, status: a.status }, data: { status, ...(status === 'IN_CONSULTATION' ? { consultStartedAt: new Date() } : {}) } });
    if (upd.count !== 1) throw new ConflictException('The appointment changed. Please refresh.');
    await this.audit.log({ actorUserId: user.id, action: `opd.${status.toLowerCase()}`, entityType: 'Appointment', entityId: id, orgId: a.orgId });
    if (status === 'NO_SHOW') await this.notify.notifyUsers([a.userId], 'Missed appointment', `${a.code} was recorded as missed. Any membership benefit used for it remains used.`, `/hospitals/appointments/${id}`);
    return { ok: true };
  }

  /** Only the treating doctor writes the consultation summary. Completes the visit. */
  async writeSummary(user: AuthUser, id: string, input: ConsultationSummaryInput) {
    const { a, treating } = await this.load(user, id);
    if (!treating) throw new ForbiddenException('Only the treating doctor can record the consultation summary');
    if (a.status !== 'IN_CONSULTATION') throw new BadRequestException('Start the consultation before recording the summary');
    const followUpOn = input.followUpInDays ? new Date(Date.now() + input.followUpInDays * DAY) : null;
    const body: SummaryBody = { ...input, doctorName: a.slot.session.professional.fullName, hospitalName: a.org.displayName, recordedAt: new Date().toISOString() };
    return this.prisma.$transaction(async (tx) => {
      const upd = await tx.appointment.updateMany({ where: { id, status: 'IN_CONSULTATION' }, data: { status: 'COMPLETED', completedAt: new Date() } });
      if (upd.count !== 1) throw new ConflictException('The appointment changed. Please refresh.');
      await tx.consultationSummary.create({ data: { appointmentId: id, authoredByUserId: user.id, ciphertext: encryptJson(body), followUpOn } });
      await this.audit.log({ actorUserId: user.id, action: 'opd.summary_recorded', entityType: 'Appointment', entityId: id, orgId: a.orgId }, tx);
      await this.notify.notifyUsers([a.userId], 'Consultation summary ready', `Your summary for ${a.code} is available.`, `/hospitals/appointments/${id}/summary`, tx);
      return { ok: true };
    });
  }

  async refer(user: AuthUser, id: string, input: { toSpecialty: string; urgency: 'ROUTINE' | 'SOON' | 'URGENT'; reason: string }) {
    const { a, treating } = await this.load(user, id);
    if (!treating) throw new ForbiddenException('Only the treating doctor can refer');
    if (a.status !== 'IN_CONSULTATION' && a.status !== 'COMPLETED') throw new BadRequestException('Referrals are made during or after the consultation');
    const r = await this.prisma.referral.create({ data: { appointmentId: id, fromOrgId: a.orgId, toSpecialty: input.toSpecialty, urgency: input.urgency, reasonCipher: encryptJson({ reason: input.reason }), createdByUserId: user.id } });
    await this.audit.log({ actorUserId: user.id, action: 'opd.referral_created', entityType: 'Appointment', entityId: id, orgId: a.orgId, metadata: { toSpecialty: input.toSpecialty, urgency: input.urgency } });
    await this.notify.notifyUsers([a.userId], 'Specialist referral', `${a.slot.session.professional.fullName} referred you to ${specialtyLabel(input.toSpecialty)}.`, '/hospitals/specialist-referral');
    return { id: r.id };
  }

  /** Day queue for the hospital (or one doctor). Patient names shown to hospital members only. */
  async queue(user: AuthUser, orgId: string, opts: { date?: Date; departmentId?: string; mine?: boolean }) {
    requireOrgRole(user, orgId, 'VIEWER', { adminRead: true });
    const member = !!orgRole(user, orgId);
    const d = opts.date ?? new Date();
    // Day boundaries in India Standard Time.
    const ist = new Date(d.getTime() + 5.5 * 3_600_000);
    const start = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - 5.5 * 3_600_000);
    const end = new Date(start.getTime() + DAY);
    const rows = await this.prisma.appointment.findMany({
      where: {
        orgId,
        slot: { startsAt: { gte: start, lt: end } },
        ...(opts.departmentId ? { departmentId: opts.departmentId } : {}),
        ...(opts.mine ? { slot: { startsAt: { gte: start, lt: end }, session: { professional: { userId: user.id } } } } : {}),
      },
      include: { ...apptInclude, summary: { select: { id: true } } },
      orderBy: { slot: { startsAt: 'asc' } },
    });
    const items = rows.map((r) => ({ ...this.view(r, { patient: false, party: member }), hasSummary: !!r.summary, treatingMe: r.slot.session.professional.userId === user.id, noShowAllowed: r.status === 'BOOKED' && canMarkNoShow(r.slot.startsAt) }));
    const count = (s: AppointmentStatus) => items.filter((i) => i.status === s).length;
    return { date: start, items, totals: { total: items.length, booked: count('BOOKED'), waiting: count('CHECKED_IN'), inConsultation: count('IN_CONSULTATION'), completed: count('COMPLETED'), noShow: count('NO_SHOW'), cancelled: count('CANCELLED') } };
  }

  /* ============================== hospital: departments, roster, sessions ============================== */

  private async hospitalOrg(user: AuthUser, orgId: string, min: 'VIEWER' | 'STAFF' | 'ADMIN') {
    requireOrgRole(user, orgId, min, { adminRead: min === 'VIEWER' });
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
    if (org.type !== 'HOSPITAL') throw new BadRequestException('OPD is available to hospitals only');
    return org;
  }

  async departments(user: AuthUser, orgId: string) {
    await this.hospitalOrg(user, orgId, 'VIEWER');
    const [departments, clinicians] = await Promise.all([
      this.prisma.department.findMany({
        where: { orgId },
        orderBy: { name: 'asc' },
        include: { doctors: { include: { professional: { select: { id: true, fullName: true, role: true, specialty: true, verificationStatus: true } } } }, _count: { select: { sessions: { where: { status: 'OPEN', endsAt: { gt: new Date() } } } } } },
      }),
      this.prisma.professional.findMany({ where: { orgId, role: { in: OPD_ROLES } }, select: { id: true, fullName: true, role: true, specialty: true, verificationStatus: true }, orderBy: { fullName: 'asc' } }),
    ]);
    return { departments: departments.map((d) => ({ ...d, doctors: d.doctors.map((x) => x.professional), upcomingSessions: d._count.sessions })), clinicians };
  }

  async createDepartment(user: AuthUser, orgId: string, input: { specialty: string; name?: string; description?: string; location?: string }) {
    await this.hospitalOrg(user, orgId, 'ADMIN');
    const exists = await this.prisma.department.findUnique({ where: { orgId_specialty: { orgId, specialty: input.specialty } } });
    if (exists) throw new ConflictException('This department already exists');
    const d = await this.prisma.department.create({ data: { orgId, specialty: input.specialty, name: input.name ?? specialtyLabel(input.specialty), description: input.description, location: input.location } });
    await this.audit.log({ actorUserId: user.id, action: 'opd.department_created', entityType: 'Department', entityId: d.id, orgId });
    return d;
  }

  async updateDepartment(user: AuthUser, orgId: string, id: string, input: { description?: string; location?: string; isActive?: boolean; professionalIds?: string[] }) {
    await this.hospitalOrg(user, orgId, 'ADMIN');
    const d = await this.prisma.department.findFirst({ where: { id, orgId } });
    if (!d) throw new NotFoundException('Department not found');
    if (input.professionalIds) {
      const pros = await this.prisma.professional.findMany({ where: { id: { in: input.professionalIds }, orgId } });
      if (pros.length !== new Set(input.professionalIds).size) throw new BadRequestException('Every doctor must belong to your hospital');
      const bad = pros.find((p) => !OPD_ROLES.includes(p.role) || (p.role === 'PHYSIOTHERAPIST' && d.specialty !== 'physiotherapy'));
      if (bad) throw new BadRequestException(`${bad.fullName} cannot run an OPD in ${d.name}`);
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.department.update({ where: { id }, data: { description: input.description, location: input.location, isActive: input.isActive } });
      if (input.professionalIds) {
        await tx.departmentDoctor.deleteMany({ where: { departmentId: id, professionalId: { notIn: input.professionalIds } } });
        await tx.departmentDoctor.createMany({ data: input.professionalIds.map((professionalId) => ({ departmentId: id, professionalId })), skipDuplicates: true });
      }
      await this.audit.log({ actorUserId: user.id, action: 'opd.department_updated', entityType: 'Department', entityId: id, orgId, metadata: { ...input } }, tx);
    });
    return { ok: true };
  }

  async sessions(user: AuthUser, orgId: string) {
    await this.hospitalOrg(user, orgId, 'VIEWER');
    const rows = await this.prisma.opdSession.findMany({
      where: { orgId, endsAt: { gt: new Date(Date.now() - DAY) } },
      orderBy: { startsAt: 'asc' },
      take: 200,
      include: { department: { select: { name: true, specialty: true } }, professional: { select: { fullName: true } }, slots: { select: { capacity: true, booked: true, memberFree: true } } },
    });
    return rows.map(({ slots, ...s }) => ({
      ...s,
      slotCount: slots.length,
      capacity: slots.reduce((n, x) => n + x.capacity, 0),
      booked: slots.reduce((n, x) => n + x.booked, 0),
      memberFreeSlots: slots.filter((x) => x.memberFree).length,
    }));
  }

  async createSession(user: AuthUser, orgId: string, input: OpdSessionCreateInput) {
    const org = await this.hospitalOrg(user, orgId, 'ADMIN');
    const now = new Date();
    if (input.startsAt <= now) throw new BadRequestException('Sessions must start in the future');
    if (input.startsAt.getTime() > now.getTime() + 90 * DAY) throw new BadRequestException('Sessions can be planned up to 90 days ahead');
    const dept = await this.prisma.department.findFirst({ where: { id: input.departmentId, orgId, isActive: true }, include: { doctors: true } });
    if (!dept) throw new NotFoundException('Department not found');
    if (!dept.doctors.some((d) => d.professionalId === input.professionalId)) throw new BadRequestException('Assign this doctor to the department first');
    const pro = await this.prisma.professional.findUniqueOrThrow({ where: { id: input.professionalId } });
    const [orgOk, proOk] = await Promise.all([this.compliance.orgCheck(org, input.endsAt), this.compliance.professionalCheck(pro, input.endsAt)]);
    if (!orgOk.ok) throw new BadRequestException(`Hospital not ready for OPD bookings: ${orgOk.problems.join('; ')}`);
    if (!proOk.ok) throw new BadRequestException(`${pro.fullName} cannot take bookings: ${proOk.problems.join('; ')}`);
    const slots = buildSlots(input.startsAt, input.endsAt, input.slotMinutes, input.memberFreeSlots);
    if (input.memberFreeSlots > slots.length) throw new BadRequestException(`Only ${slots.length} slots in this session`);
    return this.prisma.$transaction(async (tx) => {
      // Serialise per doctor so two admins cannot create overlapping sessions at once.
      await tx.$queryRaw`SELECT "id" FROM "Professional" WHERE "id" = ${pro.id} FOR UPDATE`;
      const overlap = await tx.opdSession.findFirst({ where: { professionalId: pro.id, status: 'OPEN', startsAt: { lt: input.endsAt }, endsAt: { gt: input.startsAt } } });
      if (overlap) throw new ConflictException(`${pro.fullName} already has an OPD session at this time`);
      const s = await tx.opdSession.create({
        data: { orgId, departmentId: dept.id, professionalId: pro.id, startsAt: input.startsAt, endsAt: input.endsAt, slotMinutes: input.slotMinutes, capacityPerSlot: input.capacityPerSlot, feePaise: input.feePaise, createdByUserId: user.id },
      });
      await tx.opdSlot.createMany({ data: slots.map((x) => ({ sessionId: s.id, startsAt: x.startsAt, endsAt: x.endsAt, capacity: input.capacityPerSlot, memberFree: x.memberFree })) });
      await this.audit.log({ actorUserId: user.id, action: 'opd.session_created', entityType: 'OpdSession', entityId: s.id, orgId, metadata: { slots: slots.length, memberFree: input.memberFreeSlots } }, tx);
      return { ...s, slotCount: slots.length };
    });
  }

  /** Cancelling a session cancels its booked appointments and returns any benefit used. */
  async cancelSession(user: AuthUser, orgId: string, id: string, reason: string) {
    await this.hospitalOrg(user, orgId, 'ADMIN');
    const s = await this.prisma.opdSession.findFirst({ where: { id, orgId, status: 'OPEN' } });
    if (!s) throw new NotFoundException('Session not found');
    return this.prisma.$transaction(async (tx) => {
      await tx.opdSession.update({ where: { id }, data: { status: 'CANCELLED' } });
      const appts = await tx.appointment.findMany({ where: { slot: { sessionId: id }, status: 'BOOKED' } });
      for (const a of appts) {
        await tx.appointment.update({ where: { id: a.id }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancelledBy: 'HOSPITAL', cancelReason: reason } });
        await this.release(tx, a, true);
        await this.notify.notifyUsers([a.userId], 'Appointment cancelled by the hospital', `${a.code} was cancelled: ${reason}. Any benefit used has been returned. Please book another time.`, `/hospitals/appointments/${a.id}`, tx);
      }
      await this.audit.log({ actorUserId: user.id, action: 'opd.session_cancelled', entityType: 'OpdSession', entityId: id, orgId, metadata: { appointmentsCancelled: appts.length } }, tx);
      return { ok: true, appointmentsCancelled: appts.length };
    });
  }

  /** Upcoming visits for the member home. */
  upcomingFor(userId: string, take = 3) {
    return this.prisma.appointment.findMany({
      where: { userId, status: { in: ACTIVE }, slot: { endsAt: { gt: new Date() } } },
      orderBy: { slot: { startsAt: 'asc' } },
      take,
      select: { id: true, code: true, status: true, slot: { select: { startsAt: true } }, org: { select: { displayName: true } }, department: { select: { name: true } }, slotId: true },
    });
  }
}
