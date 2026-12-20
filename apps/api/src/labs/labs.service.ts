import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { LabBookingStatus, LabSlotKind, Prisma } from '@prisma/client';
import {
  LAB_ACTIVE,
  LAB_BOOKING_HORIZON_DAYS,
  benefitAvailability,
  canLabTransition,
  canMarkLabNoShow,
  canMemberCancelLab,
  labSplit,
  maskName,
  needsPrescription,
  remainingUses,
  resultFlag,
  slotKindFor,
  usageWindowStart,
  type BenefitPeriod,
  type LabBookingInput,
  type LabParameter,
  type LabReportInput,
  type LabSearchInput,
  type LabSlotsCreateInput,
  type LabTestInput,
  isTestOrderCode,
} from '@hnw/validation';
import { PrismaService, Tx } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { NotificationsService } from '../common/notifications.service';
import { nextSequence } from '../common/counters';
import { decryptJson, encryptJson } from '../common/crypto';
import { isSupport, orgRole, requireOrgRole } from '../common/access';
import type { AuthUser } from '../common/auth.decorators';
import { ComplianceService } from '../providers/compliance.service';
import { ACCOUNTS, LedgerService } from '../finance/ledger.service';
import { PAYMENT_GATEWAY, type PaymentGateway } from '../finance/payment-gateway';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { StorageService } from '../storage/storage.service';

const DAY = 86_400_000;
const IST_MS = 330 * 60_000;

export interface LabPatient { patientName: string; patientAge: number; patientSex: string; guardianName?: string; phone: string; address?: string; pincode?: string }
export interface LabRx { rxCode?: string; rxRecordId?: string; referringDoctor?: string; clinicalReason?: string; hnwRx?: { doctor: string; issuedAt: string; validUntil: string } }
export interface LabResults { results: { testId: string; name: string; values: Record<string, string>; remarks?: string; parameters: LabParameter[] }[]; impression?: string; verifiedBy: string; labName: string; releasedAt: string }

const orgPublic = { id: true, displayName: true, slug: true, city: true, state: true, addressLine: true, pincode: true, contactPhone: true, description: true, ratingAvg: true, ratingCount: true, isDemo: true, latitude: true, longitude: true } as const;
const testPublic = { id: true, code: true, name: true, category: true, modality: true, sampleType: true, requiresPrescription: true, homeCollection: true, fastingHours: true, preparation: true, turnaroundHours: true, pricePaise: true, benefitCode: true, parameters: true, active: true, isDemo: true } as const;
const bookingInclude = {
  items: true,
  slot: true,
  events: { orderBy: { at: 'asc' } },
  org: { select: { id: true, displayName: true, city: true, addressLine: true, contactPhone: true, isDemo: true } },
  report: { select: { id: true, releasedAt: true, fileId: true, resultsCipher: true } },
  record: { select: { id: true } },
} satisfies Prisma.LabBookingInclude;
type BookingRow = Prisma.LabBookingGetPayload<{ include: typeof bookingInclude }>;

/** Parses "YYYY-MM-DD" + "HH:MM" as India time. */
const istDate = (date: string, time: string) => new Date(new Date(`${date}T${time}:00Z`).getTime() - IST_MS);

@Injectable()
export class LabsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
    private readonly compliance: ComplianceService,
    private readonly ledger: LedgerService,
    private readonly realtime: RealtimeGateway,
    private readonly storage: StorageService,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
  ) {}

  private ping(userId: string, orgId: string, bookingId: string) {
    this.realtime.emit([`user:${userId}`, `org:${orgId}`], 'lab.updated', { bookingId });
  }

  /* ============================== discovery ============================== */

  private async benefitOrgIds(now = new Date()) {
    const rows = await this.prisma.partnerAgreement.findMany({ where: { category: 'DIAGNOSTICS', status: 'ACTIVE', startsAt: { lte: now }, endsAt: { gte: now }, orgId: { not: null } }, select: { orgId: true } });
    return new Set(rows.map((r) => r.orgId!));
  }

  async searchLabs(q: LabSearchInput) {
    const now = new Date();
    const testWhere: Prisma.LabTestWhereInput = { active: true, ...(q.category ? { category: q.category } : {}), ...(q.modality ? { modality: q.modality } : {}), ...(q.home ? { homeCollection: true } : {}) };
    const orgs = await this.prisma.organization.findMany({
      where: {
        type: 'DIAGNOSTIC_LAB',
        verificationStatus: 'VERIFIED',
        ...(q.city ? { city: { equals: q.city, mode: 'insensitive' } } : {}),
        ...(q.q ? { OR: [{ displayName: { contains: q.q, mode: 'insensitive' } }, { labTests: { some: { active: true, name: { contains: q.q, mode: 'insensitive' } } } }] } : {}),
        labTests: { some: testWhere },
      },
      select: { ...orgPublic, labTests: { where: { active: true }, select: { category: true, modality: true, homeCollection: true, pricePaise: true } } },
      orderBy: [{ ratingAvg: 'desc' }, { displayName: 'asc' }],
    });
    const benefitOrgs = await this.benefitOrgIds(now);
    const next = await this.prisma.labSlot.groupBy({ by: ['orgId'], where: { orgId: { in: orgs.map((o) => o.id) }, startsAt: { gt: now, lt: new Date(now.getTime() + LAB_BOOKING_HORIZON_DAYS * DAY) }, cancelledAt: null }, _min: { startsAt: true } });
    const nextBy = new Map(next.map((n) => [n.orgId, n._min.startsAt]));
    return orgs.map(({ labTests, ...o }) => ({
      ...o,
      testCount: labTests.length,
      fromPaise: labTests.length ? Math.min(...labTests.map((t) => t.pricePaise)) : null,
      categories: Array.from(new Set(labTests.map((t) => t.category))),
      modalities: Array.from(new Set(labTests.map((t) => t.modality).filter(Boolean))),
      homeCollection: labTests.some((t) => t.homeCollection),
      memberBenefit: benefitOrgs.has(o.id),
      nextSlotAt: nextBy.get(o.id) ?? null,
    }));
  }

  async cities() {
    const rows = await this.prisma.organization.findMany({ where: { type: 'DIAGNOSTIC_LAB', verificationStatus: 'VERIFIED', labTests: { some: { active: true } } }, select: { city: true }, distinct: ['city'], orderBy: { city: 'asc' } });
    return rows.map((r) => r.city);
  }

  async lab(id: string) {
    const org = await this.prisma.organization.findFirst({ where: { id, type: 'DIAGNOSTIC_LAB', verificationStatus: 'VERIFIED' }, select: { ...orgPublic, labTests: { where: { active: true }, select: testPublic, orderBy: [{ category: 'asc' }, { name: 'asc' }] } } });
    if (!org) throw new NotFoundException('Lab not found');
    const { labTests, ...o } = org;
    return { ...o, tests: labTests.map((t) => ({ ...t, needsPrescription: needsPrescription(t) })), memberBenefit: (await this.benefitOrgIds()).has(id) };
  }

  async tests(q: LabSearchInput) {
    const tests = await this.prisma.labTest.findMany({
      where: {
        active: true,
        org: { verificationStatus: 'VERIFIED', ...(q.city ? { city: { equals: q.city, mode: 'insensitive' } } : {}) },
        ...(q.category ? { category: q.category } : {}),
        ...(q.modality ? { modality: q.modality } : {}),
        ...(q.home ? { homeCollection: true } : {}),
        ...(q.q ? { name: { contains: q.q, mode: 'insensitive' } } : {}),
      },
      select: { ...testPublic, org: { select: { id: true, displayName: true, city: true, isDemo: true } } },
      orderBy: [{ name: 'asc' }, { pricePaise: 'asc' }],
      take: 200,
    });
    return tests.map((t) => ({ ...t, needsPrescription: needsPrescription(t) }));
  }

  async slots(labId: string, kind: LabSlotKind) {
    const now = new Date();
    const rows = await this.prisma.labSlot.findMany({ where: { orgId: labId, kind, cancelledAt: null, startsAt: { gt: new Date(now.getTime() + 30 * 60_000), lt: new Date(now.getTime() + LAB_BOOKING_HORIZON_DAYS * DAY) } }, orderBy: { startsAt: 'asc' } });
    return rows.map((s) => ({ id: s.id, kind: s.kind, startsAt: s.startsAt, endsAt: s.endsAt, open: Math.max(0, s.capacity - s.memberFree - (s.booked - s.freeBooked)), memberOpen: Math.max(0, s.memberFree - s.freeBooked) }));
  }

  /* ============================== member benefits ============================== */

  private async labBenefitFor(db: Tx | PrismaService, userId: string, orgId: string, codes: string[], now = new Date()) {
    if (!codes.length) return null;
    const m = await db.membership.findFirst({ where: { userId, status: 'ACTIVE', endsAt: { gt: now } }, include: { plan: { include: { benefits: { where: { category: 'DIAGNOSTICS', code: { in: codes } }, include: { agreement: true } } } } } });
    if (!m || !m.startsAt) return null;
    const b = m.plan.benefits.find((x) => x.agreement?.orgId === orgId && benefitAvailability(x, m.city, now).live);
    if (!b) return null;
    const since = usageWindowStart(b.period as BenefitPeriod, m.startsAt, now);
    const used = (await db.benefitUsage.aggregate({ where: { membershipId: m.id, benefitId: b.id, usedAt: { gte: since } }, _sum: { quantity: true } }))._sum.quantity ?? 0;
    return { membership: m, benefit: b, used, remaining: remainingUses(b.limitCount, used) };
  }

  /** Every diagnostics entitlement on the member's plan, with whether it is live and how much is left. */
  async entitlements(user: AuthUser) {
    const now = new Date();
    const m = await this.prisma.membership.findFirst({ where: { userId: user.id, status: 'ACTIVE', endsAt: { gt: now } }, include: { plan: { include: { benefits: { where: { category: 'DIAGNOSTICS' }, include: { agreement: { include: { org: { select: { id: true, displayName: true, city: true } } } } }, orderBy: { sortOrder: 'asc' } } } } } });
    if (!m) return { member: false as const, items: [] };
    const items = [];
    for (const b of m.plan.benefits) {
      const a = benefitAvailability(b, m.city, now);
      let used = 0;
      if (a.live && m.startsAt) used = (await this.prisma.benefitUsage.aggregate({ where: { membershipId: m.id, benefitId: b.id, usedAt: { gte: usageWindowStart(b.period as BenefitPeriod, m.startsAt, now) } }, _sum: { quantity: true } }))._sum.quantity ?? 0;
      const tests = a.live && b.agreement?.orgId ? await this.prisma.labTest.findMany({ where: { orgId: b.agreement.orgId, benefitCode: b.code, active: true }, select: { id: true, name: true, pricePaise: true } }) : [];
      items.push({ id: b.id, code: b.code, title: b.title, description: b.description, restrictions: b.restrictions, live: a.live, reason: a.live ? null : a.reason, limit: b.limitCount, used, remaining: a.live ? remainingUses(b.limitCount, used) : null, period: b.period, lab: b.agreement?.org ?? null, partner: b.agreement?.partnerName ?? null, tests });
    }
    return { member: true as const, tier: m.plan.name, city: m.city, items };
  }

  /* ============================== member booking ============================== */

  private async verifyRxRef(user: AuthUser, input: LabBookingInput, now: Date): Promise<LabRx | null> {
    if (!input.rxCode && !input.rxRecordId) return null;
    const out: LabRx = { referringDoctor: input.referringDoctor || undefined, clinicalReason: input.clinicalReason || undefined };
    if (input.rxCode && isTestOrderCode(input.rxCode)) {
      // A test order written by an HNW doctor after a visit. It names no lab, so the member chooses freely.
      const o = await this.prisma.testOrder.findUnique({ where: { code: input.rxCode.trim().toUpperCase() }, include: { professional: { select: { fullName: true } } } });
      if (!o || o.userId !== user.id) throw new BadRequestException('That test order was not found in your account');
      if (o.status !== 'ISSUED') throw new BadRequestException('That test order was cancelled by the doctor');
      if (o.validUntil < now) throw new BadRequestException('That test order has expired. Ask your doctor for a new one.');
      const body = decryptJson<{ clinicalReason?: string }>(o.cipher);
      out.rxCode = o.code;
      out.hnwRx = { doctor: o.professional.fullName, issuedAt: o.issuedAt.toISOString(), validUntil: o.validUntil.toISOString() };
      out.referringDoctor ??= o.professional.fullName;
      out.clinicalReason ??= body.clinicalReason;
    } else if (input.rxCode) {
      const rx = await this.prisma.prescription.findUnique({ where: { code: input.rxCode.toUpperCase() }, include: { consult: { include: { provider: { include: { professional: { select: { fullName: true } } } } } } } });
      if (!rx || rx.consult.userId !== user.id) throw new BadRequestException('That e-prescription was not found in your account');
      if (rx.validUntil < now) throw new BadRequestException('That e-prescription has expired');
      out.rxCode = rx.code;
      out.hnwRx = { doctor: rx.consult.provider.professional.fullName, issuedAt: rx.issuedAt.toISOString(), validUntil: rx.validUntil.toISOString() };
      out.referringDoctor ??= rx.consult.provider.professional.fullName;
    }
    if (input.rxRecordId) {
      const rec = await this.prisma.medicalRecord.findFirst({ where: { id: input.rxRecordId, userId: user.id, deletedAt: null, kind: { in: ['PRESCRIPTION', 'CONSULTATION'] } } });
      if (!rec) throw new BadRequestException('Choose a prescription from your medical records');
      out.rxRecordId = rec.id;
    }
    return out;
  }

  async book(user: AuthUser, input: LabBookingInput) {
    const existing = await this.prisma.labBooking.findUnique({ where: { userId_idempotencyKey: { userId: user.id, idempotencyKey: input.idempotencyKey } } });
    if (existing) return existing;
    const now = new Date();
    const lab = await this.prisma.organization.findFirst({ where: { id: input.labId, type: 'DIAGNOSTIC_LAB', verificationStatus: 'VERIFIED' } });
    if (!lab) throw new NotFoundException('Lab not found');
    const orgOk = await this.compliance.orgCheck(lab, now);
    if (!orgOk.ok) throw new BadRequestException('This lab is not taking HNW bookings right now');
    const ids = Array.from(new Set(input.testIds));
    const tests = await this.prisma.labTest.findMany({ where: { id: { in: ids }, orgId: lab.id, active: true } });
    if (tests.length !== ids.length) throw new BadRequestException('One or more tests are not offered by this lab');
    const kind = slotKindFor(tests, input.home);
    if ('error' in kind) throw new BadRequestException(kind.error);
    const slot = await this.prisma.labSlot.findFirst({ where: { id: input.slotId, orgId: lab.id, cancelledAt: null } });
    if (!slot || slot.kind !== kind.kind) throw new BadRequestException('Choose a time for this kind of visit');
    if (slot.startsAt.getTime() < now.getTime() + 30 * 60_000) throw new BadRequestException('That time has passed. Choose another.');

    // Clinical appropriateness: scans and other flagged tests need a doctor's order, checked by the lab before the test.
    const rxNeeded = tests.some(needsPrescription);
    const rx = await this.verifyRxRef(user, input, now);
    if (rxNeeded && !rx) throw new BadRequestException({ message: 'This test needs a doctor’s prescription or referral. Add an HNW e-prescription or a prescription from your medical records.', code: 'RX_REQUIRED' });

    const codes = Array.from(new Set(tests.map((t) => t.benefitCode).filter((c): c is string => !!c)));
    const benefit = input.useBenefit ? await this.labBenefitFor(this.prisma, user.id, lab.id, codes, now) : null;
    if (input.useBenefit && !benefit) throw new BadRequestException('Your membership does not cover these tests at this lab');
    if (benefit && benefit.remaining === 0) throw new ConflictException('Your diagnostics benefit is fully used for this period');
    const covered = new Set(benefit ? tests.filter((t) => t.benefitCode === benefit.benefit.code).map((t) => t.id) : []);
    const totalPaise = tests.reduce((s, t) => s + t.pricePaise, 0);
    const feePaise = tests.reduce((s, t) => s + (covered.has(t.id) ? 0 : t.pricePaise), 0);

    let charge: { gatewayRef: string } | null = null;
    if (feePaise > 0) {
      const c = await this.gateway.charge({ amountPaise: feePaise, currency: 'INR', idempotencyKey: `lab_${user.id}_${input.idempotencyKey}`, description: `Lab booking at ${lab.displayName}` });
      if (c.status === 'FAILED') throw new BadRequestException(c.failureReason ?? 'Payment failed');
      charge = c;
    }
    try {
      const b = await this.prisma.$transaction(async (tx) => {
        const mine = await tx.labBooking.count({ where: { userId: user.id, slotId: slot.id, status: { in: LAB_ACTIVE } } });
        if (mine) throw new ConflictException('You already have a booking at this time');
        // Take a place in one conditional update so the slot can never be over-booked.
        let freePlace = false;
        if (benefit) {
          freePlace = (await tx.$executeRaw`UPDATE "LabSlot" SET "booked" = "booked" + 1, "freeBooked" = "freeBooked" + 1 WHERE "id" = ${slot.id} AND "cancelledAt" IS NULL AND "freeBooked" < "memberFree" AND "booked" < "capacity"`) === 1;
        }
        if (!freePlace) {
          const n = await tx.$executeRaw`UPDATE "LabSlot" SET "booked" = "booked" + 1 WHERE "id" = ${slot.id} AND "cancelledAt" IS NULL AND ("booked" - "freeBooked") < ("capacity" - "memberFree")`;
          if (n !== 1) throw new ConflictException('That time has just filled up. Choose another.');
        }
        let benefitUsageId: string | undefined;
        if (benefit) {
          await tx.$queryRaw`SELECT "id" FROM "Membership" WHERE "id" = ${benefit.membership.id} FOR UPDATE`;
          const again = await this.labBenefitFor(tx, user.id, lab.id, codes, now);
          if (!again || again.remaining === 0) throw new ConflictException('Your diagnostics benefit is fully used for this period');
          benefitUsageId = (await tx.benefitUsage.create({ data: { membershipId: again.membership.id, benefitId: again.benefit.id, providerOrgId: lab.id, recordedByUserId: user.id, note: 'Lab booking' } })).id;
        }
        const seq = await nextSequence(tx, 'lab-booking');
        const patient: LabPatient = { patientName: input.patientName, patientAge: input.patientAge, patientSex: input.patientSex, guardianName: input.guardianName || undefined, phone: input.phone, address: input.home ? input.address : undefined, pincode: input.home ? input.pincode : undefined };
        const created = await tx.labBooking.create({
          data: {
            code: `HNW-LB-${String(seq).padStart(6, '0')}`,
            userId: user.id,
            orgId: lab.id,
            slotId: slot.id,
            kind: kind.kind,
            freePlace,
            rxStatus: rxNeeded ? 'PENDING' : 'NOT_REQUIRED',
            rxCipher: rx ? encryptJson(rx) : null,
            patientCipher: encryptJson(patient),
            totalPaise,
            feePaise,
            gateway: charge ? this.gateway.name : null,
            gatewayRef: charge?.gatewayRef,
            paidAt: charge ? now : null,
            benefitUsageId,
            idempotencyKey: input.idempotencyKey,
            consentAt: now,
            isDemo: lab.isDemo,
            items: { create: tests.map((t) => ({ testId: t.id, name: t.name, pricePaise: covered.has(t.id) ? 0 : t.pricePaise })) },
            events: { create: { label: 'Booked', note: rxNeeded ? 'The lab will check your prescription before the test.' : undefined, actorUserId: user.id } },
          },
        });
        if (charge) {
          await this.ledger.post(tx, { kind: 'LAB_FEE_COLLECTED', memo: `${created.code} lab booking`, entries: [{ account: ACCOUNTS.GATEWAY_CLEARING, debitPaise: feePaise }, { account: ACCOUNTS.CUSTOMER_FUNDS_HELD, orgId: lab.id, creditPaise: feePaise }] });
        }
        await this.audit.log({ actorUserId: user.id, action: 'lab.booked', entityType: 'LabBooking', entityId: created.id, orgId: lab.id, metadata: { code: created.code, tests: tests.length, feePaise, benefit: !!benefitUsageId, rxNeeded } }, tx);
        const staff = await tx.orgMembership.findMany({ where: { orgId: lab.id }, select: { userId: true } });
        await this.notify.notifyUsers(staff.map((s) => s.userId), rxNeeded ? 'New booking — prescription to check' : 'New lab booking', `${created.code} · ${tests.length} test${tests.length > 1 ? 's' : ''}`, `/partner/${lab.id}/lab`, tx);
        return created;
      });
      this.ping(user.id, lab.id, b.id);
      return b;
    } catch (e) {
      if (charge) await this.gateway.refund(charge.gatewayRef, feePaise, `lab_refund_${input.idempotencyKey}`);
      throw e;
    }
  }

  /** Cancels a booking that was not served: releases the place, refunds the fee and returns any benefit. */
  private async closeBooking(tx: Tx, b: BookingRow, reason: string, by: 'member' | 'lab') {
    const n = await tx.labBooking.updateMany({ where: { id: b.id, status: 'BOOKED' }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: reason, benefitUsageId: null } });
    if (n.count !== 1) throw new ConflictException('This booking has just changed. Refresh and try again.');
    if (b.freePlace) await tx.$executeRaw`UPDATE "LabSlot" SET "booked" = "booked" - 1, "freeBooked" = "freeBooked" - 1 WHERE "id" = ${b.slotId}`;
    else await tx.$executeRaw`UPDATE "LabSlot" SET "booked" = "booked" - 1 WHERE "id" = ${b.slotId}`;
    if (b.benefitUsageId) await tx.benefitUsage.delete({ where: { id: b.benefitUsageId } });
    if (b.feePaise > 0 && b.paidAt && b.gatewayRef) {
      const r = await this.gateway.refund(b.gatewayRef, b.feePaise, `lab_refund_${b.id}`);
      await tx.labBooking.update({ where: { id: b.id }, data: { refundRef: r.gatewayRef, refundedAt: new Date() } });
      await this.ledger.post(tx, { kind: 'LAB_FEE_REFUNDED', memo: `${b.code} refund`, entries: [{ account: ACCOUNTS.CUSTOMER_FUNDS_HELD, orgId: b.orgId, debitPaise: b.feePaise }, { account: ACCOUNTS.GATEWAY_CLEARING, creditPaise: b.feePaise }] });
    }
    await tx.labBookingEvent.create({ data: { bookingId: b.id, label: 'Cancelled', note: `${by === 'lab' ? 'By the lab: ' : ''}${reason}` } });
    await this.notify.notifyUsers([b.userId], `${b.code} cancelled`, `${by === 'lab' ? `The lab cancelled your booking: ${reason}.` : 'Your lab booking was cancelled.'}${b.feePaise > 0 ? ' Your payment has been refunded in full.' : ''}${b.benefitUsageId ? ' Your membership benefit has been returned.' : ''}`, `/diagnostics/bookings/${b.id}`, tx);
  }

  async cancel(user: AuthUser, id: string, reason: string) {
    const b = await this.load(id);
    if (b.userId !== user.id) throw new NotFoundException('Booking not found');
    if (b.status !== 'BOOKED') throw new ConflictException('Only bookings that have not started can be cancelled');
    if (!canMemberCancelLab(b.slot.startsAt)) throw new BadRequestException('Bookings can be cancelled up to 2 hours before the time. Please call the lab.');
    await this.prisma.$transaction(async (tx) => {
      await this.closeBooking(tx, b, reason, 'member');
      await this.audit.log({ actorUserId: user.id, action: 'lab.cancelled', entityType: 'LabBooking', entityId: b.id, orgId: b.orgId, metadata: { by: 'member' } }, tx);
    });
    this.ping(b.userId, b.orgId, b.id);
    return { ok: true };
  }

  private async load(id: string) {
    const b = await this.prisma.labBooking.findUnique({ where: { id }, include: bookingInclude });
    if (!b) throw new NotFoundException('Booking not found');
    return b;
  }

  private async testsFor(b: BookingRow) {
    return this.prisma.labTest.findMany({ where: { id: { in: b.items.map((i) => i.testId) } }, select: { id: true, name: true, category: true, modality: true, sampleType: true, fastingHours: true, preparation: true, turnaroundHours: true, homeCollection: true, requiresPrescription: true } });
  }

  /** The patient, the lab's staff, or support (restricted) may open a booking. Non-patient views are audit-logged. */
  async detail(user: AuthUser, id: string) {
    const b = await this.load(id);
    const role = b.userId === user.id ? 'patient' : orgRole(user, b.orgId) ? 'lab' : isSupport(user) ? 'support' : null;
    if (!role) throw new NotFoundException('Booking not found');
    if (role !== 'patient') await this.audit.log({ actorUserId: user.id, action: 'lab.booking_viewed', entityType: 'LabBooking', entityId: b.id, orgId: b.orgId, metadata: { role } });
    const party = role !== 'support';
    const patient = party ? decryptJson<LabPatient>(b.patientCipher) : null;
    const rx = party && b.rxCipher ? decryptJson<LabRx>(b.rxCipher) : null;
    let rxRecord: { id: string; title: string; recordDate: Date; hasFile: boolean; notes: string | null } | null = null;
    if (rx?.rxRecordId) {
      const rec = await this.prisma.medicalRecord.findUnique({ where: { id: rx.rxRecordId } });
      if (rec) {
        rxRecord = { id: rec.id, title: rec.title, recordDate: rec.recordDate, hasFile: !!rec.fileId, notes: rec.notesCipher ? decryptJson<{ notes: string }>(rec.notesCipher).notes : null };
        if (role === 'lab') await this.prisma.recordAccess.create({ data: { recordId: rec.id, viewerUserId: user.id, viewerName: `${b.org.displayName} (lab)`, action: `Checked prescription for ${b.code}` } });
      }
    }
    return {
      id: b.id,
      code: b.code,
      kind: b.kind,
      status: b.status,
      rxStatus: b.rxStatus,
      rxNote: b.rxNote,
      slot: { id: b.slot.id, startsAt: b.slot.startsAt, endsAt: b.slot.endsAt },
      lab: b.org,
      items: b.items,
      tests: await this.testsFor(b),
      totalPaise: b.totalPaise,
      feePaise: b.feePaise,
      covered: !!b.benefitUsageId,
      refunded: !!b.refundedAt,
      events: b.events.map((e) => ({ label: e.label, note: e.note, at: e.at })),
      collectedAt: b.collectedAt,
      reportAt: b.reportAt,
      cancelledAt: b.cancelledAt,
      cancelReason: b.cancelReason,
      canCancel: role === 'patient' && b.status === 'BOOKED' && canMemberCancelLab(b.slot.startsAt),
      canNoShow: role === 'lab' && b.status === 'BOOKED' && canMarkLabNoShow(b.slot.startsAt),
      hasReport: !!b.report,
      recordId: b.record?.id ?? null,
      patient,
      rx,
      rxRecord,
      viewer: role,
      restricted: !party,
      isDemo: b.isDemo,
      createdAt: b.createdAt,
    };
  }

  async mine(user: AuthUser) {
    const rows = await this.prisma.labBooking.findMany({ where: { userId: user.id }, include: { items: true, slot: true, org: { select: { id: true, displayName: true, city: true } }, report: { select: { id: true } } }, orderBy: { createdAt: 'desc' }, take: 100 });
    return rows.map((b) => ({ id: b.id, code: b.code, kind: b.kind, status: b.status, rxStatus: b.rxStatus, startsAt: b.slot.startsAt, lab: b.org, tests: b.items.map((i) => i.name), feePaise: b.feePaise, covered: !!b.benefitUsageId, hasReport: !!b.report, isDemo: b.isDemo }));
  }

  /** Structured results with range flags, for the report viewer. */
  async report(user: AuthUser, bookingId: string) {
    const b = await this.load(bookingId);
    const role = b.userId === user.id ? 'patient' : orgRole(user, b.orgId) ? 'lab' : null;
    if (!role) throw new NotFoundException('Report not found');
    if (!b.report) throw new NotFoundException('The report is not ready yet');
    if (role !== 'patient') await this.audit.log({ actorUserId: user.id, action: 'lab.report_viewed', entityType: 'LabBooking', entityId: b.id, orgId: b.orgId });
    const r = decryptJson<LabResults>(b.report.resultsCipher);
    const patient = decryptJson<LabPatient>(b.patientCipher);
    return {
      bookingId: b.id,
      code: b.code,
      lab: b.org,
      patient: { name: patient.patientName, age: patient.patientAge, sex: patient.patientSex },
      collectedAt: b.collectedAt,
      releasedAt: b.report.releasedAt,
      verifiedBy: r.verifiedBy,
      impression: r.impression ?? null,
      fileId: b.report.fileId,
      recordId: b.record?.id ?? null,
      tests: r.results.map((t) => ({
        testId: t.testId,
        name: t.name,
        remarks: t.remarks ?? null,
        rows: t.parameters.map((p) => ({ key: p.key, name: p.name, unit: p.unit ?? null, low: p.low ?? null, high: p.high ?? null, value: t.values[p.key] ?? null, flag: resultFlag(p, t.values[p.key]) })),
      })),
      isDemo: b.isDemo,
    };
  }

  async reportFile(user: AuthUser, bookingId: string) {
    const b = await this.load(bookingId);
    const role = b.userId === user.id ? 'patient' : orgRole(user, b.orgId) ? 'lab' : null;
    if (!role || !b.report?.fileId) throw new NotFoundException('File not found');
    if (role !== 'patient') await this.audit.log({ actorUserId: user.id, action: 'lab.report_file_viewed', entityType: 'LabBooking', entityId: b.id, orgId: b.orgId });
    return this.storage.read(b.report.fileId);
  }

  /** The lab opens the prescription the member attached, while the booking is open. Logged in the record's access history. */
  async rxFile(user: AuthUser, bookingId: string) {
    const b = await this.staffBooking(user, bookingId);
    const rx = b.rxCipher ? decryptJson<LabRx>(b.rxCipher) : null;
    if (!rx?.rxRecordId || b.status === 'CANCELLED') throw new NotFoundException('No prescription file for this booking');
    const rec = await this.prisma.medicalRecord.findFirst({ where: { id: rx.rxRecordId, userId: b.userId, deletedAt: null } });
    if (!rec?.fileId) throw new NotFoundException('No prescription file for this booking');
    await this.prisma.recordAccess.create({ data: { recordId: rec.id, viewerUserId: user.id, viewerName: `${b.org.displayName} (lab)`, action: `Opened prescription file for ${b.code}` } });
    await this.audit.log({ actorUserId: user.id, action: 'lab.rx_file_viewed', entityType: 'LabBooking', entityId: b.id, orgId: b.orgId });
    return this.storage.read(rec.fileId);
  }

  /** Every released numeric result for the member, oldest first, for history and trend charts. */
  async results(user: AuthUser) {
    const rows = await this.prisma.labBooking.findMany({ where: { userId: user.id, status: 'REPORT_READY' }, include: { report: true, org: { select: { displayName: true } } }, orderBy: { reportAt: 'asc' } });
    const out: { bookingId: string; code: string; lab: string; at: Date; test: string; key: string; name: string; unit: string | null; value: string; numeric: number | null; low: number | null; high: number | null; flag: string }[] = [];
    for (const b of rows) {
      if (!b.report) continue;
      const r = decryptJson<LabResults>(b.report.resultsCipher);
      const at = b.collectedAt ?? b.report.releasedAt;
      for (const t of r.results) for (const p of t.parameters) {
        const v = t.values[p.key];
        if (v === undefined || v === '') continue;
        const n = Number(String(v).replace(/,/g, ''));
        out.push({ bookingId: b.id, code: b.code, lab: b.org.displayName, at, test: t.name, key: p.key, name: p.name, unit: p.unit ?? null, value: v, numeric: Number.isFinite(n) ? n : null, low: p.low ?? null, high: p.high ?? null, flag: resultFlag(p, v) });
      }
    }
    return out;
  }

  /* ============================== lab: catalogue & slots ============================== */

  private async labOrg(user: AuthUser, orgId: string, min: 'STAFF' | 'ADMIN', adminRead = false) {
    requireOrgRole(user, orgId, min, { adminRead });
    const org = await this.prisma.organization.findUnique({ where: { id: orgId } });
    if (!org || org.type !== 'DIAGNOSTIC_LAB') throw new BadRequestException('This workspace is not a diagnostic lab');
    return org;
  }

  async labTests(user: AuthUser, orgId: string) {
    await this.labOrg(user, orgId, 'STAFF', true);
    const rows = await this.prisma.labTest.findMany({ where: { orgId }, select: { ...testPublic, _count: { select: { items: true } } }, orderBy: [{ category: 'asc' }, { name: 'asc' }] });
    return rows.map(({ _count, ...t }) => ({ ...t, bookings: _count.items, needsPrescription: needsPrescription(t) }));
  }

  async saveTest(user: AuthUser, orgId: string, input: LabTestInput, id?: string) {
    await this.labOrg(user, orgId, 'ADMIN');
    const data = { ...input, modality: input.modality ?? null, benefitCode: input.benefitCode || null, preparation: input.preparation || null, parameters: input.parameters as unknown as Prisma.InputJsonValue };
    // A scan's prescription requirement can't be switched off.
    if (data.modality && needsPrescription({ requiresPrescription: false, modality: data.modality })) data.requiresPrescription = true;
    try {
      const t = id
        ? await this.prisma.labTest.update({ where: { id, orgId }, data })
        : await this.prisma.labTest.create({ data: { ...data, orgId } });
      await this.audit.log({ actorUserId: user.id, action: id ? 'lab.test_updated' : 'lab.test_created', entityType: 'LabTest', entityId: t.id, orgId, metadata: { code: t.code, pricePaise: t.pricePaise, active: t.active } });
      return t;
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') throw new ConflictException('A test with this code already exists');
      if ((e as { code?: string }).code === 'P2025') throw new NotFoundException('Test not found');
      throw e;
    }
  }

  async createSlots(user: AuthUser, orgId: string, input: LabSlotsCreateInput) {
    await this.labOrg(user, orgId, 'ADMIN');
    const start = istDate(input.date, input.startTime);
    const end = istDate(input.date, input.endTime);
    if (start.getTime() < Date.now()) throw new BadRequestException('Choose a time in the future');
    if (start.getTime() > Date.now() + 60 * DAY) throw new BadRequestException('Slots can be opened up to 60 days ahead');
    const rows: Prisma.LabSlotCreateManyInput[] = [];
    for (let t = start.getTime(); t + input.slotMinutes * 60_000 <= end.getTime(); t += input.slotMinutes * 60_000) {
      rows.push({ orgId, kind: input.kind, startsAt: new Date(t), endsAt: new Date(t + input.slotMinutes * 60_000), capacity: input.capacity, memberFree: input.memberFree });
    }
    if (!rows.length) throw new BadRequestException('The time range is shorter than one slot');
    const r = await this.prisma.labSlot.createMany({ data: rows, skipDuplicates: true });
    await this.audit.log({ actorUserId: user.id, action: 'lab.slots_created', entityType: 'Organization', entityId: orgId, orgId, metadata: { kind: input.kind, date: input.date, created: r.count } });
    return { created: r.count, skipped: rows.length - r.count };
  }

  async calendar(user: AuthUser, orgId: string, from: Date, days: number) {
    await this.labOrg(user, orgId, 'STAFF', true);
    const to = new Date(from.getTime() + Math.min(days, 31) * DAY);
    const slots = await this.prisma.labSlot.findMany({ where: { orgId, startsAt: { gte: from, lt: to } }, orderBy: { startsAt: 'asc' } });
    return slots.map((s) => ({ id: s.id, kind: s.kind, startsAt: s.startsAt, endsAt: s.endsAt, capacity: s.capacity, booked: s.booked, memberFree: s.memberFree, freeBooked: s.freeBooked, cancelled: !!s.cancelledAt }));
  }

  /** Equipment and slot capacity: how full each kind of slot is, past four weeks and next two, plus equipment listed for B2B hire. */
  async capacity(user: AuthUser, orgId: string) {
    await this.labOrg(user, orgId, 'STAFF', true);
    const now = Date.now();
    const past = new Date(now - 28 * DAY);
    const ahead = new Date(now + 14 * DAY);
    const [slots, modalities, resources] = await Promise.all([
      this.prisma.labSlot.findMany({ where: { orgId, cancelledAt: null, startsAt: { gte: past, lt: ahead } }, select: { kind: true, startsAt: true, capacity: true, booked: true } }),
      this.prisma.labTest.groupBy({ by: ['modality'], where: { orgId, active: true, modality: { not: null } }, _count: { _all: true }, orderBy: { modality: 'asc' } }),
      this.prisma.resource.findMany({ where: { orgId, kind: { in: ['LAB_TEST_CAPACITY', 'EQUIPMENT_TIME', 'EQUIPMENT_RENTAL'] } }, select: { id: true, title: true, kind: true, status: true, capacity: true, bookings: { where: { status: { in: ['CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'SETTLED'] }, startsAt: { gte: past } }, select: { startsAt: true, endsAt: true } } } }),
    ]);
    const kinds = ['LAB_VISIT', 'HOME_COLLECTION', 'IMAGING'] as const;
    const pct = (b: number, c: number) => (c ? Math.round((b / c) * 100) : 0);
    const byKind = kinds.map((k) => {
      const mine = slots.filter((x) => x.kind === k);
      const done = mine.filter((x) => x.startsAt.getTime() < now);
      const next = mine.filter((x) => x.startsAt.getTime() >= now);
      const sum = (l: typeof mine, f: 'capacity' | 'booked') => l.reduce((t, x) => t + x[f], 0);
      return {
        kind: k,
        past: { slots: done.length, places: sum(done, 'capacity'), booked: sum(done, 'booked'), utilizationPct: pct(sum(done, 'booked'), sum(done, 'capacity')) },
        next: { slots: next.length, places: sum(next, 'capacity'), booked: sum(next, 'booked'), utilizationPct: pct(sum(next, 'booked'), sum(next, 'capacity')), fullSlots: next.filter((x) => x.booked >= x.capacity).length },
      };
    });
    const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => {
      const l = slots.filter((x) => x.startsAt.getTime() < now && new Date(x.startsAt.getTime() + 330 * 60_000).getUTCDay() === i);
      const c = l.reduce((t, x) => t + x.capacity, 0);
      return { day: d, utilizationPct: pct(l.reduce((t, x) => t + x.booked, 0), c), places: c };
    });
    return {
      byKind,
      weekdays,
      modalities: modalities.map((m) => ({ modality: m.modality, tests: (m._count as { _all: number })._all })),
      equipment: resources.map((r) => ({ id: r.id, title: r.title, kind: r.kind, status: r.status, units: r.capacity, bookedHours28d: Math.round(r.bookings.reduce((t, b) => t + (Math.min(b.endsAt.getTime(), now) - b.startsAt.getTime()) / 3_600_000, 0)) })),
    };
  }

  async cancelSlot(user: AuthUser, orgId: string, slotId: string, reason: string) {
    await this.labOrg(user, orgId, 'ADMIN');
    const slot = await this.prisma.labSlot.findFirst({ where: { id: slotId, orgId } });
    if (!slot) throw new NotFoundException('Slot not found');
    if (slot.cancelledAt) return { cancelled: 0 };
    const bookings = await this.prisma.labBooking.findMany({ where: { slotId, status: 'BOOKED' }, include: bookingInclude });
    await this.prisma.$transaction(async (tx) => {
      await tx.labSlot.update({ where: { id: slotId }, data: { cancelledAt: new Date() } });
      for (const b of bookings) await this.closeBooking(tx, b, reason, 'lab');
      await this.audit.log({ actorUserId: user.id, action: 'lab.slot_cancelled', entityType: 'LabSlot', entityId: slotId, orgId, metadata: { bookings: bookings.length, reason } }, tx);
    });
    for (const b of bookings) this.ping(b.userId, orgId, b.id);
    return { cancelled: bookings.length };
  }

  /* ============================== lab: operations ============================== */

  async labBookings(user: AuthUser, orgId: string, q: { date?: string; status?: string; rx?: string; kind?: string }) {
    await this.labOrg(user, orgId, 'STAFF', true);
    const where: Prisma.LabBookingWhereInput = { orgId };
    if (q.date && /^\d{4}-\d{2}-\d{2}$/.test(q.date)) {
      const from = istDate(q.date, '00:00');
      where.slot = { startsAt: { gte: from, lt: new Date(from.getTime() + DAY) } };
    }
    if (q.status) where.status = { in: q.status.split(',') as LabBookingStatus[] };
    if (q.rx === 'PENDING') where.rxStatus = 'PENDING';
    if (q.kind) where.kind = q.kind as LabSlotKind;
    const rows = await this.prisma.labBooking.findMany({ where, include: { items: true, slot: true }, orderBy: { slot: { startsAt: 'asc' } }, take: 300 });
    const staff = !!orgRole(user, orgId);
    return rows.map((b) => {
      const p = staff ? decryptJson<LabPatient>(b.patientCipher) : null;
      return { id: b.id, code: b.code, kind: b.kind, status: b.status, rxStatus: b.rxStatus, startsAt: b.slot.startsAt, tests: b.items.map((i) => i.name), feePaise: b.feePaise, covered: !!b.benefitUsageId, patient: p ? { name: p.patientName, age: p.patientAge, sex: p.patientSex, pincode: p.pincode ?? null, address: b.kind === 'HOME_COLLECTION' ? p.address ?? null : null, phone: p.phone } : null, canNoShow: b.status === 'BOOKED' && canMarkLabNoShow(b.slot.startsAt), isDemo: b.isDemo };
    });
  }

  /** Front-desk lookup by booking code: shows a masked name so the desk can confirm identity without exposing more. */
  async checkIn(user: AuthUser, orgId: string, code: string) {
    await this.labOrg(user, orgId, 'STAFF');
    const b = await this.prisma.labBooking.findFirst({ where: { orgId, code: code.trim().toUpperCase() }, include: { items: true, slot: true } });
    if (!b) throw new NotFoundException('No booking with that code at this lab');
    const p = decryptJson<LabPatient>(b.patientCipher);
    await this.audit.log({ actorUserId: user.id, action: 'lab.check_in_lookup', entityType: 'LabBooking', entityId: b.id, orgId });
    return { id: b.id, code: b.code, status: b.status, rxStatus: b.rxStatus, kind: b.kind, startsAt: b.slot.startsAt, tests: b.items.map((i) => i.name), maskedName: maskName(p.patientName), age: p.patientAge };
  }

  private async staffBooking(user: AuthUser, id: string) {
    const b = await this.load(id);
    requireOrgRole(user, b.orgId, 'STAFF');
    return b;
  }

  async rxDecision(user: AuthUser, id: string, decision: 'VERIFIED' | 'REJECTED', note?: string) {
    const b = await this.staffBooking(user, id);
    if (b.rxStatus !== 'PENDING' || b.status !== 'BOOKED') throw new ConflictException('There is no prescription waiting to be checked');
    await this.prisma.$transaction(async (tx) => {
      await tx.labBooking.update({ where: { id: b.id }, data: { rxStatus: decision, rxNote: note || null } });
      await tx.labBookingEvent.create({ data: { bookingId: b.id, label: decision === 'VERIFIED' ? 'Prescription verified' : 'Prescription not accepted', note: note || undefined, actorUserId: user.id } });
      if (decision === 'REJECTED') await this.closeBooking(tx, { ...b, status: 'BOOKED' }, `Prescription not accepted: ${note}`, 'lab');
      else await this.notify.notifyUsers([b.userId], `${b.code}: prescription verified`, 'The lab has checked your prescription. Your booking is confirmed.', `/diagnostics/bookings/${b.id}`, tx);
      await this.audit.log({ actorUserId: user.id, action: `lab.rx_${decision.toLowerCase()}`, entityType: 'LabBooking', entityId: b.id, orgId: b.orgId, metadata: { note } }, tx);
    });
    this.ping(b.userId, b.orgId, b.id);
    return { ok: true };
  }

  async setStatus(user: AuthUser, id: string, to: 'COLLECTED' | 'PROCESSING' | 'NO_SHOW', note?: string) {
    const b = await this.staffBooking(user, id);
    if (!canLabTransition(b.status, to)) throw new ConflictException(`A ${b.status.toLowerCase().replace('_', ' ')} booking cannot move to ${to.toLowerCase().replace('_', ' ')}`);
    if (to === 'COLLECTED' && b.rxStatus === 'PENDING') throw new BadRequestException('Check the prescription before doing the test');
    if (to === 'COLLECTED' && b.slot.startsAt.getTime() - Date.now() > 2 * 3_600_000) throw new BadRequestException('Too early: the booking is more than 2 hours away');
    if (to === 'NO_SHOW' && !canMarkLabNoShow(b.slot.startsAt)) throw new BadRequestException('A no-show can be marked 60 minutes after the booked time');
    const now = new Date();
    const label = to === 'COLLECTED' ? (b.kind === 'IMAGING' ? 'Scan done' : 'Sample collected') : to === 'PROCESSING' ? 'Processing at the lab' : 'Marked as missed';
    await this.prisma.$transaction(async (tx) => {
      const n = await tx.labBooking.updateMany({ where: { id: b.id, status: b.status }, data: { status: to, ...(to === 'COLLECTED' ? { collectedAt: now } : {}) } });
      if (n.count !== 1) throw new ConflictException('This booking has just changed. Refresh and try again.');
      await tx.labBookingEvent.create({ data: { bookingId: b.id, label, note: note || undefined, actorUserId: user.id } });
      await this.audit.log({ actorUserId: user.id, action: `lab.${to.toLowerCase()}`, entityType: 'LabBooking', entityId: b.id, orgId: b.orgId }, tx);
      await this.notify.notifyUsers([b.userId], `${b.code}: ${label.toLowerCase()}`, to === 'NO_SHOW' ? 'You were marked as missed. Book again when you are ready.' : 'Track your report in the app.', `/diagnostics/bookings/${b.id}`, tx);
    });
    this.ping(b.userId, b.orgId, b.id);
    return { ok: true };
  }

  /** Releases verified results: report + optional file, a record in the member's vault, and settlement to the lab. */
  async releaseReport(user: AuthUser, id: string, input: LabReportInput) {
    const b = await this.staffBooking(user, id);
    if (b.status !== 'COLLECTED' && b.status !== 'PROCESSING') throw new ConflictException('Results can be released only after the sample is collected');
    const tests = await this.prisma.labTest.findMany({ where: { id: { in: b.items.map((i) => i.testId) } } });
    const byId = new Map(tests.map((t) => [t.id, t]));
    for (const r of input.results) if (!byId.has(r.testId)) throw new BadRequestException('Results refer to a test that is not in this booking');
    const missing = tests.filter((t) => !input.results.some((r) => r.testId === t.id));
    if (missing.length) throw new BadRequestException(`Add results for: ${missing.map((t) => t.name).join(', ')}`);
    const now = new Date();
    const results: LabResults = {
      results: input.results.map((r) => {
        const t = byId.get(r.testId)!;
        const params = (t.parameters as unknown as LabParameter[]) ?? [];
        const values: Record<string, string> = {};
        for (const p of params) if (r.values[p.key] !== undefined && r.values[p.key] !== '') values[p.key] = String(r.values[p.key]);
        if (params.length && !Object.keys(values).length && !r.remarks) throw new BadRequestException(`Enter at least one value or remarks for ${t.name}`);
        if (!params.length && !r.remarks && !input.impression && !input.file) throw new BadRequestException(`Add findings for ${t.name}`);
        return { testId: t.id, name: t.name, values, remarks: r.remarks || undefined, parameters: params };
      }),
      impression: input.impression || undefined,
      verifiedBy: input.verifiedBy,
      labName: b.org.displayName,
      releasedAt: now.toISOString(),
    };
    const patient = decryptJson<LabPatient>(b.patientCipher);
    const file = input.file ? await this.storage.save(input.file, { userId: b.userId, orgId: b.orgId }) : null;
    try {
      await this.prisma.$transaction(async (tx) => {
        const n = await tx.labBooking.updateMany({ where: { id: b.id, status: b.status }, data: { status: 'REPORT_READY', reportAt: now, ...(b.feePaise > 0 && b.paidAt ? { settledAt: now } : {}) } });
        if (n.count !== 1) throw new ConflictException('This booking has just changed. Refresh and try again.');
        await tx.labReport.create({ data: { bookingId: b.id, resultsCipher: encryptJson(results), fileId: file?.id, releasedById: user.id } });
        const imaging = tests.some((t) => t.category === 'IMAGING' || t.modality);
        await tx.medicalRecord.create({
          data: { userId: b.userId, kind: imaging ? 'IMAGING' : 'LAB_REPORT', source: 'HNW_LAB', title: `${b.items.map((i) => i.name).join(', ').slice(0, 100)}`, recordDate: b.collectedAt ?? now, provider: b.org.displayName, labBookingId: b.id, notesCipher: encryptJson({ notes: `${patient.patientName} · ${b.code}${input.impression ? ` · ${input.impression}` : ''}` }), isDemo: b.isDemo },
        });
        await tx.labBookingEvent.create({ data: { bookingId: b.id, label: 'Report ready', note: `Verified by ${input.verifiedBy}`, actorUserId: user.id } });
        if (b.feePaise > 0 && b.paidAt) {
          const s = labSplit(b.feePaise);
          await this.ledger.post(tx, { kind: 'LAB_SETTLED', memo: `${b.code} report released`, entries: [{ account: ACCOUNTS.CUSTOMER_FUNDS_HELD, orgId: b.orgId, debitPaise: b.feePaise }, { account: ACCOUNTS.PROVIDER_PAYABLE, orgId: b.orgId, creditPaise: s.providerNet }, { account: ACCOUNTS.COMMISSION_REVENUE, creditPaise: s.platformFee }, { account: ACCOUNTS.GST_OUTPUT, creditPaise: s.gst }] });
        }
        await this.audit.log({ actorUserId: user.id, action: 'lab.report_released', entityType: 'LabBooking', entityId: b.id, orgId: b.orgId, metadata: { file: !!file } }, tx);
        await this.notify.notifyUsers([b.userId], 'Your lab report is ready', `${b.code} · saved to your medical records`, `/diagnostics/reports/${b.id}`, tx);
      });
    } catch (e) {
      if (file) await this.storage.remove(file.id);
      throw e;
    }
    this.ping(b.userId, b.orgId, b.id);
    return { ok: true };
  }

  /* ============================== lab: overview, settlements, analytics ============================== */

  async overview(user: AuthUser, orgId: string) {
    const org = await this.labOrg(user, orgId, 'STAFF', true);
    const now = new Date();
    const dayStart = istDate(new Date(now.getTime() + IST_MS).toISOString().slice(0, 10), '00:00');
    const dayEnd = new Date(dayStart.getTime() + DAY);
    const [today, rxPending, toCollect, inLab, ready30, slots, tests] = await Promise.all([
      this.prisma.labBooking.count({ where: { orgId, slot: { startsAt: { gte: dayStart, lt: dayEnd } }, status: { notIn: ['CANCELLED'] } } }),
      this.prisma.labBooking.count({ where: { orgId, rxStatus: 'PENDING', status: 'BOOKED' } }),
      this.prisma.labBooking.count({ where: { orgId, status: 'BOOKED', slot: { startsAt: { lt: dayEnd } } } }),
      this.prisma.labBooking.count({ where: { orgId, status: { in: ['COLLECTED', 'PROCESSING'] } } }),
      this.prisma.labBooking.count({ where: { orgId, status: 'REPORT_READY', reportAt: { gte: new Date(now.getTime() - 30 * DAY) } } }),
      this.prisma.labSlot.aggregate({ where: { orgId, cancelledAt: null, startsAt: { gte: now, lt: new Date(now.getTime() + 7 * DAY) } }, _sum: { capacity: true, booked: true } }),
      this.prisma.labTest.count({ where: { orgId, active: true } }),
    ]);
    return { org: { id: org.id, displayName: org.displayName, city: org.city, verificationStatus: org.verificationStatus, isDemo: org.isDemo }, today, rxPending, toCollect, inLab, ready30, tests, week: { capacity: slots._sum.capacity ?? 0, booked: slots._sum.booked ?? 0 } };
  }

  async settlements(user: AuthUser, orgId: string) {
    await this.labOrg(user, orgId, 'ADMIN', true);
    const rows = await this.prisma.labBooking.findMany({ where: { orgId, settledAt: { not: null } }, orderBy: { settledAt: 'desc' }, take: 200, select: { id: true, code: true, feePaise: true, settledAt: true, items: { select: { name: true } } } });
    const lines = rows.map((r) => ({ ...r, tests: r.items.map((i) => i.name), ...labSplit(r.feePaise) }));
    const held = await this.prisma.labBooking.aggregate({ where: { orgId, paidAt: { not: null }, settledAt: null, refundedAt: null }, _sum: { feePaise: true }, _count: true });
    const covered = await this.prisma.labBooking.count({ where: { orgId, benefitUsageId: { not: null }, status: 'REPORT_READY' } });
    return { lines, totals: { gross: lines.reduce((s, l) => s + l.feePaise, 0), net: lines.reduce((s, l) => s + l.providerNet, 0), fees: lines.reduce((s, l) => s + l.platformFee + l.gst, 0) }, heldPaise: held._sum.feePaise ?? 0, heldCount: held._count, benefitReports: covered };
  }

  async analytics(user: AuthUser, orgId: string) {
    await this.labOrg(user, orgId, 'STAFF', true);
    const since = new Date(Date.now() - 180 * DAY);
    const rows = await this.prisma.labBooking.findMany({ where: { orgId, createdAt: { gte: since } }, select: { status: true, kind: true, feePaise: true, createdAt: true, collectedAt: true, reportAt: true, items: { select: { name: true } } } });
    const months = new Map<string, { month: string; bookings: number; revenuePaise: number }>();
    const tests = new Map<string, number>();
    const tat: number[] = [];
    for (const r of rows) {
      const m = new Date(r.createdAt.getTime() + IST_MS).toISOString().slice(0, 7);
      const e = months.get(m) ?? { month: m, bookings: 0, revenuePaise: 0 };
      e.bookings++;
      if (r.status === 'REPORT_READY') e.revenuePaise += r.feePaise;
      months.set(m, e);
      for (const i of r.items) tests.set(i.name, (tests.get(i.name) ?? 0) + 1);
      if (r.collectedAt && r.reportAt) tat.push((r.reportAt.getTime() - r.collectedAt.getTime()) / 3_600_000);
    }
    const by = (k: string) => rows.filter((r) => r.status === k).length;
    return {
      months: Array.from(months.values()).sort((a, b) => a.month.localeCompare(b.month)),
      topTests: Array.from(tests.entries()).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 8),
      status: { booked: by('BOOKED'), inLab: by('COLLECTED') + by('PROCESSING'), ready: by('REPORT_READY'), cancelled: by('CANCELLED'), missed: by('NO_SHOW') },
      kinds: { home: rows.filter((r) => r.kind === 'HOME_COLLECTION').length, visit: rows.filter((r) => r.kind === 'LAB_VISIT').length, imaging: rows.filter((r) => r.kind === 'IMAGING').length },
      avgTurnaroundHours: tat.length ? Math.round((tat.reduce((a, b) => a + b, 0) / tat.length) * 10) / 10 : null,
    };
  }
}
