import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Booking, BookingStatus } from '@prisma/client';
import {
  BED_VERIFICATION_VALIDITY_HOURS,
  CANCELLABLE_STATUSES,
  EMERGENCY_NOTICE,
  STAGE_EXPIRY_HOURS,
  SYSTEM_CHECKS,
  computeCancellationRefund,
  describePolicy,
  isBedVerificationFresh,
  nextStatus,
  InvalidTransitionError,
  UNIT_LABELS,
  formatINR,
  type BookingAction,
  type BookingRequestInput,
  type CancellationPolicy,
  type Quote,
} from '@hnw/validation';
import type { z } from 'zod';
import type { attestationSchema, disputeSchema, ratingSchema } from '@hnw/validation';
import { PrismaService, Tx } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/auth.decorators';
import { isSupport, orgRole } from '../common/access';
import { decryptJson, encryptJson, sha256 } from '../common/crypto';
import { nextSequence } from '../common/counters';
import { NotificationsService } from '../common/notifications.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { MarketplaceService } from '../marketplace/marketplace.service';
import { AvailabilityService } from '../resources/availability.service';
import { ComplianceService } from '../providers/compliance.service';
import { FinanceService } from '../finance/finance.service';
import { HospitalStayService } from '../hospital-stay/hospital-stay.service';

type Party = 'REQUESTER' | 'PROVIDER';
const RANK = { VIEWER: 1, STAFF: 2, ADMIN: 3, OWNER: 4 } as const;

const detailInclude = {
  resource: { include: { org: { select: { id: true, displayName: true, city: true, state: true } } } },
  providerOrg: { select: { id: true, displayName: true, legalName: true, city: true, state: true, type: true } },
  requesterOrg: { select: { id: true, displayName: true, legalName: true, city: true, state: true, type: true } },
  requesterUser: { select: { id: true, name: true } },
  pricingPlan: true,
  checklist: { orderBy: { party: 'asc' } },
  events: { orderBy: { createdAt: 'asc' } },
  contract: true,
  payments: { orderBy: { createdAt: 'asc' } },
  refunds: true,
  invoices: { select: { id: true, number: true, kind: true, totalPaise: true, issuedAt: true } },
  settlement: true,
  rating: true,
  disputes: { orderBy: { createdAt: 'desc' } },
  patientInfo: true,
} satisfies Prisma.BookingInclude;

@Injectable()
export class BookingsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Bookings');
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
    private readonly realtime: RealtimeGateway,
    private readonly marketplace: MarketplaceService,
    private readonly availability: AvailabilityService,
    private readonly compliance: ComplianceService,
    private readonly finance: FinanceService,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => this.expireStale().catch((e) => this.logger.error(e)), 5 * 60_000);
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /* ------------------------------------------------------------------ access */

  /** Which side of the booking the user acts for, and with which strength. */
  partyOf(user: AuthUser, b: Pick<Booking, 'requesterType' | 'requesterUserId' | 'requesterOrgId' | 'providerOrgId'>) {
    const provRole = orgRole(user, b.providerOrgId);
    if (provRole) return { party: 'PROVIDER' as Party, rank: RANK[provRole] };
    if (b.requesterType === 'MEMBER' && b.requesterUserId === user.id) return { party: 'REQUESTER' as Party, rank: RANK.OWNER };
    if (b.requesterOrgId) {
      const r = orgRole(user, b.requesterOrgId);
      if (r) return { party: 'REQUESTER' as Party, rank: RANK[r] };
    }
    return null;
  }

  private requireParty(user: AuthUser, b: Booking, party: Party, min: keyof typeof RANK = 'STAFF') {
    const p = this.partyOf(user, b);
    if (!p) throw new NotFoundException('Booking not found');
    if (p.party !== party) throw new ForbiddenException(`Only the ${party.toLowerCase()} can do this`);
    if (p.rank < RANK[min]) throw new ForbiddenException(`Requires ${min} role`);
    return p;
  }

  private transition(b: Booking, action: BookingAction): BookingStatus {
    try {
      return nextStatus(b.status, action, (b as Booking & { resource?: { kind: string } }).resource?.kind as never) as BookingStatus;
    } catch (e) {
      if (e instanceof InvalidTransitionError) throw new ConflictException(e.message);
      throw e;
    }
  }

  private async applyTransition(
    tx: Tx,
    b: Booking,
    action: BookingAction,
    to: BookingStatus,
    actorUserId: string | null,
    data: Prisma.BookingUpdateInput = {},
    note?: string,
  ) {
    const updated = await tx.booking.update({ where: { id: b.id }, data: { ...data, status: to, statusChangedAt: new Date() } });
    await tx.bookingEvent.create({ data: { bookingId: b.id, action, fromStatus: b.status, toStatus: to, actorUserId, note } });
    await this.audit.log({ actorUserId, action: `booking.${action.toLowerCase()}`, entityType: 'Booking', entityId: b.id, orgId: b.providerOrgId, metadata: { from: b.status, to } }, tx);
    return updated;
  }

  private broadcast(b: Pick<Booking, 'id' | 'status' | 'requesterUserId' | 'providerOrgId' | 'requesterOrgId' | 'resourceId'>) {
    const rooms = [`user:${b.requesterUserId}`, `org:${b.providerOrgId}`, `resource:${b.resourceId}`];
    if (b.requesterOrgId) rooms.push(`org:${b.requesterOrgId}`);
    this.realtime.emit(rooms, 'booking.updated', { bookingId: b.id, status: b.status });
    this.realtime.emit([`resource:${b.resourceId}`], 'availability.changed', { resourceId: b.resourceId });
  }

  private async notifyRequester(tx: Tx, b: Booking, title: string, body: string) {
    if (b.requesterOrgId) await this.notify.notifyOrg(b.requesterOrgId, title, body, `/partner/${b.requesterOrgId}/bookings/${b.id}`, tx);
    else await this.notify.notifyUsers([b.requesterUserId], title, body, `/marketplace/bookings/${b.id}`, tx);
  }

  /* ------------------------------------------------------------------ request */

  async create(user: AuthUser, input: BookingRequestInput) {
    if (input.startsAt.getTime() < Date.now() - 5 * 60_000) throw new BadRequestException('Start time is in the past');
    if (input.endsAt.getTime() - input.startsAt.getTime() > 366 * 86_400_000) throw new BadRequestException('Bookings are limited to one year');

    if (input.requesterType === 'ORGANIZATION') {
      const role = orgRole(user, input.requesterOrgId!);
      if (!role || RANK[role] < RANK.STAFF) throw new ForbiddenException('You must be staff of the requesting organisation');
      const ro = await this.prisma.organization.findUniqueOrThrow({ where: { id: input.requesterOrgId } });
      if (ro.verificationStatus !== 'VERIFIED') throw new ForbiddenException('Your organisation must be HNW-verified to place B2B requests');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const q = await this.marketplace.quote(
        {
          resourceId: input.resourceId,
          pricingPlanId: input.pricingPlanId,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          quantity: input.quantity,
          procedureCount: input.procedureCount,
          requesterType: input.requesterType,
          requesterOrgId: input.requesterOrgId,
          urgency: input.urgency,
        },
        { tx },
      );
      const r = q.resource;
      if (input.requesterOrgId && input.requesterOrgId === r.orgId) throw new BadRequestException('You cannot book your own listing');
      if (user.memberships.some((m) => m.orgId === r.orgId) && input.requesterType === 'MEMBER') {
        throw new BadRequestException('Provider staff cannot book their own listing as a member');
      }
      if (!q.eligibility.eligible) throw new ForbiddenException({ message: 'Not eligible for this listing', reasons: q.eligibility.reasons });
      const needsPatient = input.requesterType === 'MEMBER' || r.kind === 'BED_POOL';
      if (needsPatient && !input.patient) throw new BadRequestException('Patient details are required for this request');
      if (!q.capacity.covered || q.capacity.blocked) throw new ConflictException('The provider has not opened availability for the selected time');
      if (q.capacity.free < input.quantity) throw new ConflictException('Not enough capacity for the selected time');

      const seq = await nextSequence(tx, 'booking');
      const code = `HNW-BK-${String(seq).padStart(6, '0')}`;
      const booking = await tx.booking.create({
        data: {
          code,
          resourceId: r.id,
          providerOrgId: r.orgId,
          requesterType: input.requesterType,
          requesterUserId: user.id,
          requesterOrgId: input.requesterType === 'ORGANIZATION' ? input.requesterOrgId : null,
          pricingPlanId: q.plan.id,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          quantity: input.quantity,
          procedureCount: q.plan.unit === 'PROCEDURE' ? (input.procedureCount ?? 1) : null,
          urgency: input.urgency,
          purpose: input.purpose,
          quote: q.quote as unknown as Prisma.InputJsonValue,
          totalPaise: q.quote.totalPaise,
          advancePaise: q.quote.advancePaise,
          cancellationPolicy: r.cancellationPolicy as Prisma.InputJsonValue,
          checklist: {
            create: q.checklist.map((c) => ({
              code: c.code,
              category: c.category,
              party: c.party,
              label: c.label,
              description: c.description,
              required: c.required,
              requiresReference: c.requiresReference,
            })),
          },
          events: { create: { action: 'REQUEST', toStatus: 'REQUESTED', actorUserId: user.id, note: input.urgency !== 'ROUTINE' ? `Marked ${input.urgency}` : undefined } },
        },
      });
      if (input.patient) {
        await tx.bookingPatientInfo.create({ data: { bookingId: booking.id, ciphertext: encryptJson(input.patient) } });
      }
      await this.evaluateSystemChecks(tx, booking.id);
      await this.audit.log({ actorUserId: user.id, action: 'booking.request', entityType: 'Booking', entityId: booking.id, orgId: r.orgId, metadata: { kind: r.kind, requesterType: input.requesterType, urgency: input.urgency } }, tx);
      await this.notify.notifyOrg(
        r.orgId,
        input.urgency === 'EMERGENCY' ? 'EMERGENCY booking request' : 'New booking request',
        `${code} · ${r.title}`,
        `/partner/${r.orgId}/bookings/${booking.id}`,
        tx,
      );
      return booking;
    });
    this.broadcast(result);
    return { ...result, notices: input.urgency === 'EMERGENCY' ? [EMERGENCY_NOTICE] : [] };
  }

  /** Re-evaluates server-side checks (licences, credentials, bed verification). Never self-attested. */
  async evaluateSystemChecks(tx: Tx, bookingId: string) {
    const b = await tx.booking.findUniqueOrThrow({
      where: { id: bookingId },
      include: { resource: { include: { org: true, professional: true } }, requesterOrg: true, checklist: true },
    });
    const now = new Date();
    const results: Record<string, { ok: boolean; note: string }> = {};
    for (const item of b.checklist.filter((i) => i.party === 'SYSTEM')) {
      let ok = false;
      let note = '';
      switch (item.code) {
        case SYSTEM_CHECKS.PROVIDER_FACILITY_LICENSED: {
          const c = await this.compliance.orgCheck(b.resource.org, now, tx);
          ok = c.ok;
          note = c.problems.join('; ');
          break;
        }
        case SYSTEM_CHECKS.REQUESTER_ORG_VERIFIED: {
          if (!b.requesterOrg) {
            ok = false;
            note = 'No requesting organisation';
          } else {
            const c = await this.compliance.orgCheck(b.requesterOrg, now, tx);
            ok = c.ok;
            note = c.problems.join('; ');
          }
          break;
        }
        case SYSTEM_CHECKS.RESOURCE_DOCUMENTS_VALID: {
          const c = await this.compliance.resourceCheck(b.resource, now, tx);
          ok = c.ok;
          note = c.problems.join('; ');
          break;
        }
        case SYSTEM_CHECKS.PROFESSIONAL_CREDENTIALS_VERIFIED: {
          if (!b.resource.professional) {
            note = 'No professional linked';
          } else {
            const c = await this.compliance.professionalCheck(b.resource.professional, now, tx);
            ok = c.ok;
            note = c.problems.join('; ');
          }
          break;
        }
        case SYSTEM_CHECKS.BED_VERIFIED_BY_HOSPITAL:
          ok = isBedVerificationFresh(b.bedVerifiedAt, now);
          note = ok ? `Verified at ${b.bedVerifiedAt!.toISOString()}` : b.bedVerifiedAt ? 'Verification expired — hospital must re-verify' : 'Awaiting hospital verification';
          break;
      }
      results[item.code] = { ok, note };
      if (item.satisfied !== ok || item.note !== (note || null)) {
        await tx.bookingChecklistItem.update({ where: { id: item.id }, data: { satisfied: ok, note: note || null, attestedAt: now } });
      }
    }
    const fresh = await tx.bookingChecklistItem.findMany({ where: { bookingId } });
    return fresh.filter((i) => i.required && !i.satisfied);
  }

  async attest(user: AuthUser, bookingId: string, items: Array<z.infer<typeof attestationSchema>>) {
    const b = await this.prisma.booking.findUnique({ where: { id: bookingId }, include: { checklist: true } });
    if (!b) throw new NotFoundException('Booking not found');
    const p = this.requireParty(user, b, this.partyOf(user, b)?.party ?? 'REQUESTER');
    if (['COMPLETED', 'SETTLED', 'REJECTED', 'CANCELLED', 'EXPIRED', 'IN_PROGRESS'].includes(b.status)) {
      throw new ConflictException(`Checklist is locked once a booking is ${b.status}`);
    }
    await this.prisma.$transaction(async (tx) => {
      for (const a of items) {
        const item = b.checklist.find((i) => i.code === a.code);
        if (!item) throw new BadRequestException(`Unknown checklist item ${a.code}`);
        if (item.party === 'SYSTEM') throw new ForbiddenException(`${item.label} is verified by HNW and cannot be self-attested`);
        if (item.party !== p.party) throw new ForbiddenException(`${item.label} must be confirmed by the ${item.party.toLowerCase()}`);
        if (a.satisfied && item.requiresReference && !a.reference?.trim()) throw new BadRequestException(`${item.label} needs a reference (e.g. registration number or named clinician)`);
        await tx.bookingChecklistItem.update({
          where: { id: item.id },
          data: { satisfied: a.satisfied, reference: a.reference ?? null, note: a.note ?? null, attestedById: user.id, attestedAt: new Date() },
        });
      }
      await tx.bookingEvent.create({ data: { bookingId, action: 'ATTEST', actorUserId: user.id, note: `${p.party.toLowerCase()} updated ${items.length} checklist item(s)` } });
      await this.audit.log({ actorUserId: user.id, action: 'booking.attest', entityType: 'Booking', entityId: bookingId, orgId: b.providerOrgId, metadata: { codes: items.map((i) => i.code) } }, tx);
    });
    this.broadcast(b);
    return this.get(user, bookingId);
  }

  /** Hospital physically verifies bed availability. Required before approval and again before admission confirmation. */
  async verifyBed(user: AuthUser, bookingId: string) {
    const b = await this.prisma.booking.findUnique({ where: { id: bookingId }, include: { resource: true } });
    if (!b) throw new NotFoundException('Booking not found');
    this.requireParty(user, b, 'PROVIDER', 'STAFF');
    if (b.resource.kind !== 'BED_POOL') throw new BadRequestException('Only bed bookings need bed verification');
    if (!['REQUESTED', 'CONTRACT_PENDING', 'PAYMENT_PENDING', 'AWAITING_ADMISSION_CONFIRMATION'].includes(b.status)) {
      throw new ConflictException(`Cannot verify a bed for a booking that is ${b.status}`);
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.booking.update({ where: { id: bookingId }, data: { bedVerifiedAt: new Date(), bedVerifiedById: user.id } });
      await tx.bookingEvent.create({ data: { bookingId, action: 'VERIFY_BED', actorUserId: user.id, note: `Bed availability verified (valid ${BED_VERIFICATION_VALIDITY_HOURS}h)` } });
      await this.evaluateSystemChecks(tx, bookingId);
      await this.audit.log({ actorUserId: user.id, action: 'booking.verify_bed', entityType: 'Booking', entityId: bookingId, orgId: b.providerOrgId }, tx);
    });
    this.broadcast(b);
    return this.get(user, bookingId);
  }

  /* ------------------------------------------------------------------ decisions */

  async approve(user: AuthUser, bookingId: string) {
    const pre = await this.prisma.booking.findUnique({ where: { id: bookingId } });
    if (!pre) throw new NotFoundException('Booking not found');
    this.requireParty(user, pre, 'PROVIDER', 'ADMIN');
    const updated = await this.prisma.$transaction(async (tx) => {
      // Serialise all capacity decisions for this resource.
      await this.availability.lockResource(tx, pre.resourceId);
      const b = await tx.booking.findUniqueOrThrow({ where: { id: bookingId }, include: { resource: true, providerOrg: true, requesterOrg: true, requesterUser: true, pricingPlan: true } });
      const to = this.transition(b, 'APPROVE');
      if (b.resource.status !== 'ACTIVE') throw new ConflictException('Listing is not active');
      const gaps = await this.evaluateSystemChecks(tx, bookingId);
      if (gaps.length) {
        throw new UnprocessableEntityException({
          message: 'Compliance checklist incomplete — approval blocked',
          gaps: gaps.map((g) => ({ code: g.code, label: g.label, party: g.party, note: g.note })),
        });
      }
      const cap = await this.availability.capacityFor(b.resource, b.startsAt, b.endsAt, { tx, excludeBookingId: b.id });
      if (!cap.covered || cap.blocked || cap.free < b.quantity) {
        throw new ConflictException(`Insufficient capacity: ${cap.free} free, ${b.quantity} requested`);
      }
      const contract = this.buildContract(b);
      const seq = await nextSequence(tx, 'contract');
      await tx.contract.create({
        data: {
          bookingId,
          number: `HNW-SA-${String(seq).padStart(6, '0')}`,
          title: contract.title,
          body: contract as unknown as Prisma.InputJsonValue,
          bodyHash: sha256(JSON.stringify(contract)),
        },
      });
      const u = await this.applyTransition(tx, b, 'APPROVE', to, user.id);
      await this.notifyRequester(tx, b, 'Request approved', `${b.code} approved. Review and accept the service agreement.`);
      return u;
    });
    this.broadcast(updated);
    return this.get(user, bookingId);
  }

  async reject(user: AuthUser, bookingId: string, reason: string) {
    const b = await this.prisma.booking.findUnique({ where: { id: bookingId } });
    if (!b) throw new NotFoundException('Booking not found');
    this.requireParty(user, b, 'PROVIDER', 'ADMIN');
    const to = this.transition(b, 'REJECT');
    const updated = await this.prisma.$transaction(async (tx) => {
      const u = await this.applyTransition(tx, b, 'REJECT', to, user.id, { decisionReason: reason }, reason);
      await this.notifyRequester(tx, b, 'Request declined', `${b.code}: ${reason}`);
      return u;
    });
    this.broadcast(updated);
    return this.get(user, bookingId);
  }

  buildContract(b: Booking & { resource: { title: string; kind: string }; providerOrg: { legalName: string; city: string; state: string }; requesterOrg: { legalName: string } | null; requesterUser: { name: string }; pricingPlan: { unit: string } }) {
    const q = b.quote as unknown as Quote;
    const policy = b.cancellationPolicy as unknown as CancellationPolicy;
    return {
      title: `Service Agreement — ${b.resource.title}`,
      bookingCode: b.code,
      parties: {
        provider: b.providerOrg.legalName,
        requester: b.requesterOrg?.legalName ?? `${b.requesterUser.name} (HNW member)`,
        facilitator: 'HNW — Health & Wealth (marketplace facilitator, not a healthcare provider)',
      },
      sections: [
        { heading: '1. Service', body: `${b.resource.title} (${b.resource.kind.replace(/_/g, ' ').toLowerCase()}), quantity ${b.quantity}, from ${b.startsAt.toISOString()} to ${b.endsAt.toISOString()}.` },
        { heading: '2. Charges', body: `${q.billableUnits} unit(s) ${UNIT_LABELS[q.unit]} at ${formatINR(q.ratePaise)} × ${q.quantity}. Subtotal ${formatINR(q.subtotalPaise)}, taxes ${formatINR(q.taxPaise)}, total ${formatINR(q.totalPaise)}. Advance ${formatINR(q.advancePaise)} due on acceptance; balance ${formatINR(q.balancePaise)} due on completion.` },
        { heading: '3. Cancellation & refunds', body: describePolicy(policy).join(' ') + ' Cancellation by the provider or HNW is refunded in full.' },
        { heading: '4. Clinical responsibility', body: 'All clinical decisions remain with the treating and admitting clinicians. Each party is responsible for the professional credentials, privileging, staffing and regulatory approvals it attested in the booking compliance checklist, which forms part of this agreement.' },
        { heading: '5. Facility, equipment & infection control', body: 'The provider maintains facility licensing, equipment readiness and infection control as attested. Either party may suspend the engagement if patient safety is at risk.' },
        { heading: '6. No guarantee of emergency availability', body: 'Availability on HNW is indicative. Nothing in this agreement guarantees emergency bed or operation theatre availability. Emergency patients must be directed to emergency services (112 / 108).' },
        { heading: '7. Data protection', body: 'Patient information is shared only for this engagement, on the basis of consent, and processed in accordance with the Digital Personal Data Protection Act, 2023 and applicable health-record rules.' },
        { heading: '8. Disputes', body: 'Disputes are first raised through HNW dispute resolution. Settlement to the provider is withheld while a dispute is open. Governing law: India.' },
      ],
      generatedAt: new Date().toISOString(),
    };
  }

  async acceptContract(user: AuthUser, bookingId: string) {
    const pre = await this.prisma.booking.findUnique({ where: { id: bookingId } });
    if (!pre) throw new NotFoundException('Booking not found');
    const p = this.partyOf(user, pre);
    if (!p) throw new NotFoundException('Booking not found');
    if (p.rank < RANK.ADMIN && !(p.party === 'REQUESTER' && pre.requesterType === 'MEMBER')) throw new ForbiddenException('Requires ADMIN role to sign agreements');
    const updated = await this.prisma.$transaction(async (tx) => {
      const b = await this.finance.lockBooking(tx, bookingId);
      if (b.status !== 'CONTRACT_PENDING') throw new ConflictException(`Agreement cannot be accepted while booking is ${b.status}`);
      const c = await tx.contract.findUniqueOrThrow({ where: { bookingId } });
      const now = new Date();
      const data: Prisma.ContractUpdateInput =
        p.party === 'PROVIDER' ? { providerAcceptedAt: now, providerAcceptedBy: user.id } : { requesterAcceptedAt: now, requesterAcceptedBy: user.id };
      const signed = await tx.contract.update({ where: { id: c.id }, data });
      await tx.bookingEvent.create({ data: { bookingId, action: 'ACCEPT_CONTRACT', actorUserId: user.id, note: `${p.party.toLowerCase()} accepted agreement ${c.number}` } });
      if (signed.providerAcceptedAt && signed.requesterAcceptedAt) {
        await tx.contract.update({ where: { id: c.id }, data: { status: 'SIGNED' } });
        let u = await this.applyTransition(tx, b, 'SIGN_CONTRACT', this.transition(b, 'SIGN_CONTRACT'), user.id);
        if (b.advancePaise === 0) {
          const withKind = { ...u, resource: b.resource };
          u = await this.applyTransition(tx, u, 'PAY_ADVANCE', this.transition(withKind, 'PAY_ADVANCE'), null, {}, 'No advance required');
        }
        await this.notifyRequester(tx, b, 'Agreement signed', `${b.code}: agreement signed by both parties.`);
        return u;
      }
      return b;
    });
    this.broadcast(updated);
    return this.get(user, bookingId);
  }

  /* ------------------------------------------------------------------ payments */

  async pay(user: AuthUser, bookingId: string, purpose: 'ADVANCE' | 'BALANCE', idempotencyKey: string, simulateFailure = false) {
    const pre = await this.prisma.booking.findUnique({ where: { id: bookingId } });
    if (!pre) throw new NotFoundException('Booking not found');
    this.requireParty(user, pre, 'REQUESTER', pre.requesterType === 'MEMBER' ? 'OWNER' : 'ADMIN');
    const existing = await this.prisma.payment.findUnique({ where: { idempotencyKey } });
    if (existing) {
      if (existing.bookingId !== bookingId) throw new ConflictException('Idempotency key reused for another booking');
      return { payment: existing, booking: await this.get(user, bookingId) };
    }
    const amount = purpose === 'ADVANCE' ? pre.advancePaise : pre.totalPaise - pre.paidPaise;
    if (purpose === 'ADVANCE' && pre.status !== 'PAYMENT_PENDING') throw new ConflictException(`Advance cannot be paid while booking is ${pre.status}`);
    if (purpose === 'BALANCE' && pre.status !== 'COMPLETED') throw new ConflictException('Balance is payable after the provider marks the service completed');
    if (amount <= 0) throw new ConflictException('Nothing to pay');

    const payment = await this.prisma.payment.create({
      data: { bookingId, purpose, amountPaise: amount, gateway: this.finance.gateway.name, idempotencyKey, payerUserId: user.id },
    });
    const charge = await this.finance.gateway.charge({ amountPaise: amount, currency: 'INR', idempotencyKey, description: `${pre.code} ${purpose}`, simulateFailure });
    if (charge.status !== 'SUCCEEDED') {
      const failed = await this.prisma.payment.update({ where: { id: payment.id }, data: { status: 'FAILED', gatewayRef: charge.gatewayRef, failureReason: charge.failureReason } });
      await this.audit.log({ actorUserId: user.id, action: 'payment.failed', entityType: 'Payment', entityId: payment.id, orgId: pre.providerOrgId });
      return { payment: failed, booking: await this.get(user, bookingId) };
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const b = await this.finance.lockBooking(tx, bookingId);
      // Re-check state under lock (a concurrent cancel could have happened).
      if ((purpose === 'ADVANCE' && b.status !== 'PAYMENT_PENDING') || (purpose === 'BALANCE' && b.status !== 'COMPLETED')) {
        await tx.payment.update({ where: { id: payment.id }, data: { status: 'FAILED', failureReason: 'Booking state changed; charge will be reversed' } });
        await this.finance.gateway.refund(charge.gatewayRef, amount, `reverse:${payment.id}`);
        throw new ConflictException('Booking changed during payment; the charge has been reversed');
      }
      await tx.payment.update({ where: { id: payment.id }, data: { status: 'SUCCEEDED', gatewayRef: charge.gatewayRef } });
      await tx.booking.update({ where: { id: bookingId }, data: { paidPaise: { increment: amount } } });
      await this.finance.recordCollection(tx, bookingId, amount, purpose === 'ADVANCE' ? 'Advance payment' : 'Balance payment');
      await this.audit.log({ actorUserId: user.id, action: 'payment.succeeded', entityType: 'Payment', entityId: payment.id, orgId: b.providerOrgId, metadata: { purpose, amount } }, tx);
      if (purpose === 'ADVANCE') {
        const to = this.transition(b, 'PAY_ADVANCE');
        const u = await this.applyTransition(tx, b, 'PAY_ADVANCE', to, user.id);
        await this.notify.notifyOrg(
          b.providerOrgId,
          to === 'AWAITING_ADMISSION_CONFIRMATION' ? 'Advance received — confirm admission' : 'Booking confirmed',
          to === 'AWAITING_ADMISSION_CONFIRMATION' ? `${b.code}: re-verify the bed and confirm admission.` : `${b.code}: advance received.`,
          `/partner/${b.providerOrgId}/bookings/${b.id}`,
          tx,
        );
        return u;
      }
      await tx.bookingEvent.create({ data: { bookingId, action: 'PAY_BALANCE', actorUserId: user.id } });
      return b;
    });
    this.broadcast(updated);
    const final = await this.prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
    return { payment: final, booking: await this.get(user, bookingId) };
  }

  /* ------------------------------------------------------------------ fulfilment */

  async confirmAdmission(user: AuthUser, bookingId: string) {
    const pre = await this.prisma.booking.findUnique({ where: { id: bookingId } });
    if (!pre) throw new NotFoundException('Booking not found');
    this.requireParty(user, pre, 'PROVIDER', 'STAFF');
    const updated = await this.prisma.$transaction(async (tx) => {
      const b = await tx.booking.findUniqueOrThrow({ where: { id: bookingId }, include: { resource: true } });
      const to = this.transition(b, 'CONFIRM_ADMISSION');
      if (!isBedVerificationFresh(b.bedVerifiedAt)) {
        throw new UnprocessableEntityException(`Re-verify bed availability before confirming admission (verification is valid for ${BED_VERIFICATION_VALIDITY_HOURS}h)`);
      }
      const gaps = await this.evaluateSystemChecks(tx, bookingId);
      if (gaps.length) throw new UnprocessableEntityException({ message: 'Compliance checklist incomplete', gaps: gaps.map((g) => ({ code: g.code, label: g.label, party: g.party })) });
      const u = await this.applyTransition(tx, b, 'CONFIRM_ADMISSION', to, user.id, {}, 'Bed verified and admission confirmed by hospital');
      const info = await tx.bookingPatientInfo.findUnique({ where: { bookingId } });
      await HospitalStayService.openFromBooking(tx, b, info?.ciphertext ?? null);
      await this.notifyRequester(tx, b, 'Admission confirmed', `${b.code}: the hospital has confirmed the bed and admission.`);
      return u;
    });
    this.broadcast(updated);
    return this.get(user, bookingId);
  }

  async start(user: AuthUser, bookingId: string) {
    const b = await this.prisma.booking.findUnique({ where: { id: bookingId }, include: { resource: true } });
    if (!b) throw new NotFoundException('Booking not found');
    this.requireParty(user, b, 'PROVIDER', 'STAFF');
    const to = this.transition(b, 'START');
    if (b.startsAt.getTime() - Date.now() > 24 * 3_600_000) throw new ConflictException('Service can be started at most 24h before the scheduled start');
    const updated = await this.prisma.$transaction((tx) => this.applyTransition(tx, b, 'START', to, user.id));
    this.broadcast(updated);
    return this.get(user, bookingId);
  }

  async complete(user: AuthUser, bookingId: string, note?: string) {
    const pre = await this.prisma.booking.findUnique({ where: { id: bookingId } });
    if (!pre) throw new NotFoundException('Booking not found');
    this.requireParty(user, pre, 'PROVIDER', 'STAFF');
    const updated = await this.prisma.$transaction(async (tx) => {
      const b = await this.finance.lockBooking(tx, bookingId);
      const to = this.transition(b, 'COMPLETE');
      const u = await this.applyTransition(tx, b, 'COMPLETE', to, user.id, {}, note);
      await this.finance.invoices.taxInvoice(tx, b);
      const balance = b.totalPaise - b.paidPaise;
      await this.notifyRequester(tx, b, 'Service completed', balance > 0 ? `${b.code}: balance ${formatINR(balance)} is due. Please rate your experience.` : `${b.code}: please rate your experience.`);
      return u;
    });
    this.broadcast(updated);
    return this.get(user, bookingId);
  }

  async cancel(user: AuthUser, bookingId: string, reason: string) {
    const pre = await this.prisma.booking.findUnique({ where: { id: bookingId } });
    if (!pre) throw new NotFoundException('Booking not found');
    const party = isSupport(user) && !this.partyOf(user, pre) ? null : this.partyOf(user, pre);
    if (!party && !isSupport(user)) throw new NotFoundException('Booking not found');
    if (party && party.rank < RANK.STAFF) throw new ForbiddenException('Requires STAFF role');
    const cancelledBy = party ? party.party : 'PLATFORM';
    const updated = await this.prisma.$transaction(async (tx) => {
      const b = await this.finance.lockBooking(tx, bookingId);
      if (!CANCELLABLE_STATUSES.includes(b.status)) throw new ConflictException(`A booking that is ${b.status} cannot be cancelled`);
      const to = this.transition(b, 'CANCEL');
      const paid = b.paidPaise - b.refundedPaise;
      const calc = computeCancellationRefund({
        policy: b.cancellationPolicy as unknown as CancellationPolicy,
        paidPaise: paid,
        startsAt: b.startsAt,
        cancelledAt: new Date(),
        cancelledBy,
      });
      if (calc.refundPaise > 0) await this.finance.refund(tx, bookingId, calc.refundPaise, `${calc.reason}. ${reason}`, 'CANCELLATION');
      const u = await this.applyTransition(tx, b, 'CANCEL', to, user.id, { cancelledBy, cancelledAt: new Date(), decisionReason: reason }, `${cancelledBy.toLowerCase()} cancelled: ${reason}. ${paid > 0 ? calc.reason : ''}`.trim());
      await HospitalStayService.cancelForBooking(tx, bookingId, cancelledBy);
      if (cancelledBy === 'REQUESTER') {
        await this.notify.notifyOrg(b.providerOrgId, 'Booking cancelled', `${b.code} was cancelled by the requester.`, `/partner/${b.providerOrgId}/bookings/${b.id}`, tx);
      } else {
        await this.notifyRequester(tx, b, 'Booking cancelled', `${b.code} was cancelled by the ${cancelledBy.toLowerCase()}. ${calc.refundPaise ? `Refund ${formatINR(calc.refundPaise)} initiated.` : ''}`);
      }
      return u;
    });
    this.broadcast(updated);
    return this.get(user, bookingId);
  }

  /* ------------------------------------------------------------------ trust */

  async rate(user: AuthUser, bookingId: string, input: z.infer<typeof ratingSchema>) {
    const b = await this.prisma.booking.findUnique({ where: { id: bookingId }, include: { rating: true } });
    if (!b) throw new NotFoundException('Booking not found');
    this.requireParty(user, b, 'REQUESTER', 'STAFF');
    if (!['COMPLETED', 'SETTLED'].includes(b.status)) throw new ConflictException('You can rate after the service is completed');
    if (b.rating) throw new ConflictException('Already rated');
    await this.prisma.$transaction(async (tx) => {
      await tx.rating.create({ data: { ...input, bookingId, providerOrgId: b.providerOrgId, resourceId: b.resourceId, raterUserId: user.id } });
      for (const [model, where] of [
        ['resource', { resourceId: b.resourceId }],
        ['organization', { providerOrgId: b.providerOrgId }],
      ] as const) {
        const agg = await tx.rating.aggregate({ where, _avg: { overall: true }, _count: { _all: true } });
        const data = { ratingAvg: Math.round((agg._avg.overall ?? 0) * 10) / 10, ratingCount: agg._count._all };
        if (model === 'resource') await tx.resource.update({ where: { id: b.resourceId }, data });
        else await tx.organization.update({ where: { id: b.providerOrgId }, data });
      }
      await this.audit.log({ actorUserId: user.id, action: 'rating.create', entityType: 'Booking', entityId: bookingId, orgId: b.providerOrgId, metadata: { overall: input.overall } }, tx);
    });
    return this.get(user, bookingId);
  }

  async respondToRating(user: AuthUser, bookingId: string, response: string) {
    const b = await this.prisma.booking.findUnique({ where: { id: bookingId }, include: { rating: true } });
    if (!b?.rating) throw new NotFoundException('Rating not found');
    this.requireParty(user, b, 'PROVIDER', 'ADMIN');
    await this.prisma.rating.update({ where: { id: b.rating.id }, data: { providerResponse: response } });
    return this.get(user, bookingId);
  }

  async openDispute(user: AuthUser, bookingId: string, input: z.infer<typeof disputeSchema>) {
    const b = await this.prisma.booking.findUnique({ where: { id: bookingId } });
    if (!b) throw new NotFoundException('Booking not found');
    const p = this.partyOf(user, b);
    if (!p) throw new NotFoundException('Booking not found');
    if (!['CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'SETTLED', 'CANCELLED', 'AWAITING_ADMISSION_CONFIRMATION'].includes(b.status)) {
      throw new ConflictException('Disputes can be raised once a booking is confirmed or cancelled');
    }
    const open = await this.prisma.dispute.count({ where: { bookingId, status: { not: 'RESOLVED' } } });
    if (open) throw new ConflictException('A dispute is already open for this booking');
    if (input.claimedPaise && input.claimedPaise > b.paidPaise) throw new BadRequestException('Claim exceeds the amount paid');
    const d = await this.prisma.$transaction(async (tx) => {
      const d = await tx.dispute.create({ data: { ...input, bookingId, raisedById: user.id, raisedByParty: p.party } });
      await tx.settlement.updateMany({ where: { bookingId, status: 'PENDING' }, data: { status: 'ON_HOLD' } });
      await tx.bookingEvent.create({ data: { bookingId, action: 'DISPUTE_OPENED', actorUserId: user.id, note: input.reason } });
      await this.audit.log({ actorUserId: user.id, action: 'dispute.open', entityType: 'Dispute', entityId: d.id, orgId: b.providerOrgId }, tx);
      const admins = await tx.user.findMany({ where: { platformRole: { in: ['PLATFORM_ADMIN', 'SUPER_ADMIN', 'SUPPORT_AGENT'] } }, select: { id: true } });
      await this.notify.notifyUsers(admins.map((a) => a.id), 'New dispute', `${b.code}: ${input.reason}`, '/admin/marketplace/disputes', tx);
      return d;
    });
    return d;
  }

  /* ------------------------------------------------------------------ reads */

  async get(user: AuthUser, bookingId: string) {
    const b = await this.prisma.booking.findUnique({ where: { id: bookingId }, include: detailInclude });
    if (!b) throw new NotFoundException('Booking not found');
    const p = this.partyOf(user, b);
    if (!p && !isSupport(user)) throw new NotFoundException('Booking not found');
    // Patient data: only the two parties to the engagement. Platform staff see that it exists, not its content.
    let patient: unknown = null;
    if (b.patientInfo) {
      patient = p ? decryptJson(b.patientInfo.ciphertext) : { restricted: true };
      // Logged against the reader's own side, so a provider's access log never lists the requester (or the patient).
      if (p) await this.audit.log({ actorUserId: user.id, action: 'patient_info.read', entityType: 'Booking', entityId: b.id, orgId: p.party === 'PROVIDER' ? b.providerOrgId : b.requesterOrgId });
    }
    const { patientInfo: _omit, ...rest } = b;
    void _omit;
    return {
      ...rest,
      invoices: b.invoices.filter((i) => i.kind !== 'COMMISSION_INVOICE' || p?.party === 'PROVIDER' || isSupport(user)),
      patient,
      viewer: { party: p?.party ?? 'PLATFORM', rank: p?.rank ?? 0 },
      actions: this.allowedActions(b, p),
      notices: [
        ...(b.resource.kind === 'BED_POOL' || b.resource.kind === 'OT_SUITE' || b.urgency === 'EMERGENCY' ? [EMERGENCY_NOTICE] : []),
      ],
    };
  }

  private allowedActions(b: Booking & { resource: { kind: string }; contract: { providerAcceptedAt: Date | null; requesterAcceptedAt: Date | null } | null; rating: unknown; disputes: Array<{ status: string }> }, p: { party: Party; rank: number } | null) {
    const a: string[] = [];
    if (!p) {
      if (CANCELLABLE_STATUSES.includes(b.status)) a.push('CANCEL');
      return a;
    }
    const prov = p.party === 'PROVIDER';
    const admin = p.rank >= RANK.ADMIN;
    const memberOwner = b.requesterType === 'MEMBER' && p.party === 'REQUESTER';
    if (!['COMPLETED', 'SETTLED', 'REJECTED', 'CANCELLED', 'EXPIRED', 'IN_PROGRESS'].includes(b.status) && p.rank >= RANK.STAFF) a.push('ATTEST');
    if (prov && b.status === 'REQUESTED' && admin) a.push('APPROVE', 'REJECT');
    if (prov && b.resource.kind === 'BED_POOL' && ['REQUESTED', 'CONTRACT_PENDING', 'PAYMENT_PENDING', 'AWAITING_ADMISSION_CONFIRMATION'].includes(b.status)) a.push('VERIFY_BED');
    if (b.status === 'CONTRACT_PENDING' && (admin || memberOwner)) {
      const accepted = prov ? b.contract?.providerAcceptedAt : b.contract?.requesterAcceptedAt;
      if (!accepted) a.push('ACCEPT_CONTRACT');
    }
    if (!prov && b.status === 'PAYMENT_PENDING' && (admin || memberOwner)) a.push('PAY_ADVANCE');
    if (!prov && b.status === 'COMPLETED' && b.paidPaise < b.totalPaise && (admin || memberOwner)) a.push('PAY_BALANCE');
    if (prov && b.status === 'AWAITING_ADMISSION_CONFIRMATION') a.push('CONFIRM_ADMISSION');
    if (prov && b.status === 'CONFIRMED') a.push('START');
    if (prov && b.status === 'IN_PROGRESS') a.push('COMPLETE');
    if (CANCELLABLE_STATUSES.includes(b.status) && p.rank >= RANK.STAFF) a.push('CANCEL');
    if (!prov && ['COMPLETED', 'SETTLED'].includes(b.status) && !b.rating) a.push('RATE');
    if (prov && b.rating && admin) a.push('RESPOND_RATING');
    if (['CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'SETTLED', 'CANCELLED', 'AWAITING_ADMISSION_CONFIRMATION'].includes(b.status) && !b.disputes.some((d) => d.status !== 'RESOLVED')) a.push('DISPUTE');
    return a;
  }

  private listSelect = {
    id: true,
    code: true,
    status: true,
    urgency: true,
    startsAt: true,
    endsAt: true,
    quantity: true,
    totalPaise: true,
    paidPaise: true,
    requesterType: true,
    createdAt: true,
    statusChangedAt: true,
    resource: { select: { id: true, title: true, kind: true, vertical: true } },
    providerOrg: { select: { id: true, displayName: true, city: true } },
    requesterOrg: { select: { id: true, displayName: true } },
    requesterUser: { select: { name: true } },
  } satisfies Prisma.BookingSelect;

  listMine(user: AuthUser) {
    return this.prisma.booking.findMany({ where: { requesterUserId: user.id, requesterType: 'MEMBER' }, select: this.listSelect, orderBy: { createdAt: 'desc' }, take: 200 });
  }

  incoming(user: AuthUser, orgId: string, status?: string) {
    if (!orgRole(user, orgId) && !isSupport(user)) throw new NotFoundException('Organisation not found');
    return this.prisma.booking.findMany({
      where: { providerOrgId: orgId, ...(status ? { status: { in: status.split(',') as BookingStatus[] } } : {}) },
      select: this.listSelect,
      orderBy: [{ urgency: 'desc' }, { createdAt: 'desc' }],
      take: 300,
    });
  }

  outgoing(user: AuthUser, orgId: string) {
    if (!orgRole(user, orgId) && !isSupport(user)) throw new NotFoundException('Organisation not found');
    return this.prisma.booking.findMany({ where: { requesterOrgId: orgId }, select: this.listSelect, orderBy: { createdAt: 'desc' }, take: 300 });
  }

  /** Expires stale requests / unsigned agreements / unpaid advances, releasing held capacity. */
  async expireStale(now = new Date()) {
    let expired = 0;
    for (const [status, hours] of Object.entries(STAGE_EXPIRY_HOURS) as Array<[BookingStatus, number]>) {
      const stale = await this.prisma.booking.findMany({
        where: {
          status,
          OR: [{ statusChangedAt: { lt: new Date(now.getTime() - hours * 3_600_000) } }, { startsAt: { lt: now } }],
        },
        take: 500,
      });
      for (const b of stale) {
        try {
          await this.prisma.$transaction(async (tx) => {
            const cur = await this.finance.lockBooking(tx, b.id);
            if (cur.status !== status) return;
            if (cur.paidPaise - cur.refundedPaise > 0) {
              await this.finance.refund(tx, cur.id, cur.paidPaise - cur.refundedPaise, 'Booking expired', 'CANCELLATION');
            }
            await this.applyTransition(tx, cur, 'EXPIRE', 'EXPIRED', null, {}, `No action within ${hours}h or start time passed`);
            await this.notifyRequester(tx, cur, 'Booking expired', `${cur.code} expired before it was confirmed.`);
          });
          expired++;
          this.broadcast({ ...b, status: 'EXPIRED' });
        } catch (e) {
          this.logger.warn(`expire ${b.id}: ${(e as Error).message}`);
        }
      }
    }
    return { expired };
  }
}
