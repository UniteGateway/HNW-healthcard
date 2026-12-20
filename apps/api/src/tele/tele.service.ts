import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, TeleConsultStatus, TeleStatus } from '@prisma/client';
import {
  AVG_CONSULT_MIN,
  FOLLOW_UP_GRACE_DAYS,
  MAX_QUEUE,
  TELE_UNSERVED,
  benefitAvailability,
  canTeleTransition,
  checkPrescription,
  effectiveStatus,
  expiresAt,
  isDue,
  professionalRequiredCredentials,
  redFlagMatch,
  remainingUses,
  specialtyLabel,
  teleSplit,
  usageWindowStart,
  type BenefitPeriod,
  type PrescriptionInput,
  type TeleDoctorSearchInput,
  type TeleNotesInput,
  type TeleRequestInput,
} from '@hnw/validation';
import { PrismaService, Tx } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { NotificationsService } from '../common/notifications.service';
import { nextSequence } from '../common/counters';
import { decryptJson, encryptJson } from '../common/crypto';
import { isSupport } from '../common/access';
import type { AuthUser } from '../common/auth.decorators';
import { ComplianceService } from '../providers/compliance.service';
import { ACCOUNTS, LedgerService } from '../finance/ledger.service';
import { PAYMENT_GATEWAY, type PaymentGateway } from '../finance/payment-gateway';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { VIDEO_PROVIDER, type VideoProvider } from './video-provider';
import { StorageService } from '../storage/storage.service';

const DAY = 86_400_000;
const ACTIVE: TeleConsultStatus[] = ['WAITING', 'IN_CALL', 'NOTES_PENDING'];

export interface TelePatient { patientName: string; patientAge: number; patientSex: string; guardianName?: string; complaint: string }
export interface TeleNotes extends TeleNotesInput { doctorName: string; recordedAt: string }
export interface RxBody extends PrescriptionInput {
  code: string;
  doctor: { name: string; qualifications: string | null; council: string | null; registration: string | null; org: string; address: string | null; phone: string | null };
  patient: { name: string; age: number; sex: string; guardian?: string };
  mode: string;
  consultCode: string;
  issuedAt: string;
  validUntil: string;
}

const providerInclude = {
  professional: { select: { id: true, fullName: true, role: true, qualifications: true, yearsExperience: true, languages: true, bio: true, registrationCouncil: true, userId: true, isDemo: true } },
  org: { select: { id: true, displayName: true, city: true, isDemo: true } },
} satisfies Prisma.TeleProviderInclude;
type ProviderRow = Prisma.TeleProviderGetPayload<{ include: typeof providerInclude }>;

const consultInclude = {
  provider: { include: providerInclude },
  prescription: true,
  feedback: true,
  followUpOf: { select: { id: true, code: true } },
  shares: { orderBy: { createdAt: 'asc' as const } },
} satisfies Prisma.TeleConsultInclude;
type ConsultRow = Prisma.TeleConsultGetPayload<{ include: typeof consultInclude }>;


/** A doctor can be seen and booked only while they, and the organisation that is paid, are verified (suspension hides them at once). */
const BOOKABLE = { active: true, professional: { verificationStatus: 'VERIFIED' as const }, org: { verificationStatus: 'VERIFIED' as const } };
@Injectable()
export class TeleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
    private readonly compliance: ComplianceService,
    private readonly ledger: LedgerService,
    private readonly realtime: RealtimeGateway,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
    @Inject(VIDEO_PROVIDER) private readonly video: VideoProvider,
    private readonly storage: StorageService,
  ) {}

  /* ============================== discovery ============================== */

  private presence(p: ProviderRow, now = new Date()) {
    return effectiveStatus({ status: p.status, lastSeenAt: p.lastSeenAt, isDemo: p.isDemo }, now);
  }

  private async queueLengths(providerIds: string[], now = new Date()) {
    const rows = await this.prisma.teleConsult.findMany({ where: { providerId: { in: providerIds }, status: 'WAITING' }, select: { providerId: true, kind: true, queuedAt: true, scheduledFor: true } });
    const out = new Map<string, number>();
    for (const r of rows) if (r.kind !== 'SECOND_OPINION' && isDue(r, now) && expiresAt(r) > now) out.set(r.providerId, (out.get(r.providerId) ?? 0) + 1);
    return out;
  }

  private publicProvider(p: ProviderRow, queue: number, now = new Date()) {
    const status = this.presence(p, now);
    return {
      id: p.id,
      name: p.professional.fullName,
      qualifications: p.professional.qualifications,
      yearsExperience: p.professional.yearsExperience,
      languages: p.professional.languages,
      bio: p.professional.bio,
      council: p.professional.registrationCouncil,
      specialty: p.specialty,
      specialtyLabel: specialtyLabel(p.specialty),
      feePaise: p.feePaise,
      modes: p.modes,
      acceptsSecondOpinion: p.acceptsSecondOpinion,
      status,
      nextOnlineAt: status === 'SCHEDULED' ? p.nextOnlineAt : null,
      queue,
      waitMinutes: status === 'ONLINE' || status === 'BUSY' ? (queue + (status === 'BUSY' ? 1 : 0)) * AVG_CONSULT_MIN : null,
      ratingAvg: p.ratingAvg,
      ratingCount: p.ratingCount,
      org: p.org,
      isDemo: p.isDemo || p.professional.isDemo,
    };
  }

  async doctors(q: TeleDoctorSearchInput) {
    const now = new Date();
    const rows = await this.prisma.teleProvider.findMany({
      where: {
        ...BOOKABLE,
        trainingDeclaredAt: { not: null },
        professional: { verificationStatus: 'VERIFIED', ...(q.q ? { fullName: { contains: q.q, mode: 'insensitive' } } : {}), ...(q.language ? { languages: { has: q.language } } : {}) },
        ...(q.specialty ? { specialty: q.specialty } : {}),
      },
      include: providerInclude,
    });
    const queues = await this.queueLengths(rows.map((r) => r.id), now);
    const order: Record<TeleStatus, number> = { ONLINE: 0, BUSY: 1, SCHEDULED: 2, OFFLINE: 3 };
    return rows
      .map((r) => this.publicProvider(r, queues.get(r.id) ?? 0, now))
      .filter((d) => !q.status || d.status === q.status)
      .sort((a, b) => order[a.status] - order[b.status] || (a.waitMinutes ?? 0) - (b.waitMinutes ?? 0) || b.ratingAvg - a.ratingAvg);
  }

  async specialties() {
    const docs = await this.doctors({});
    const map = new Map<string, { slug: string; label: string; doctors: number; online: number }>();
    for (const d of docs) {
      const e = map.get(d.specialty) ?? { slug: d.specialty, label: d.specialtyLabel, doctors: 0, online: 0 };
      e.doctors += 1;
      if (d.status === 'ONLINE') e.online += 1;
      map.set(d.specialty, e);
    }
    return Array.from(map.values()).sort((a, b) => b.online - a.online || b.doctors - a.doctors);
  }

  async doctor(id: string) {
    const p = await this.prisma.teleProvider.findFirst({ where: { id, ...BOOKABLE }, include: providerInclude });
    if (!p) throw new NotFoundException('Doctor not found');
    const queues = await this.queueLengths([p.id]);
    const reviews = await this.prisma.teleFeedback.findMany({ where: { consult: { providerId: p.id } }, orderBy: { createdAt: 'desc' }, take: 10, select: { rating: true, comment: true, createdAt: true } });
    const completed = await this.prisma.teleConsult.count({ where: { providerId: p.id, status: 'COMPLETED' } });
    return { ...this.publicProvider(p, queues.get(p.id) ?? 0), reviews, completed };
  }

  /* ============================== member benefit ============================== */

  private async teleBenefitFor(db: Tx | PrismaService, userId: string, orgId: string, now = new Date()) {
    const m = await db.membership.findFirst({
      where: { userId, status: 'ACTIVE', endsAt: { gt: now } },
      include: { plan: { include: { benefits: { where: { category: 'TELEMEDICINE' }, include: { agreement: true } } } } },
    });
    if (!m || !m.startsAt) return null;
    const b = m.plan.benefits.find((x) => x.agreement?.orgId === orgId && benefitAvailability(x, m.city, now).live);
    if (!b) return null;
    const since = usageWindowStart(b.period as BenefitPeriod, m.startsAt, now);
    const used = (await db.benefitUsage.aggregate({ where: { membershipId: m.id, benefitId: b.id, usedAt: { gte: since } }, _sum: { quantity: true } }))._sum.quantity ?? 0;
    return { membership: m, benefit: b, used, remaining: remainingUses(b.limitCount, used) };
  }

  /** The member's live teleconsultation benefit, if any: which doctors' organisations it covers and how many are left. */
  async benefit(user: AuthUser) {
    const now = new Date();
    const m = await this.prisma.membership.findFirst({
      where: { userId: user.id, status: 'ACTIVE', endsAt: { gt: now } },
      include: { plan: { include: { benefits: { where: { category: 'TELEMEDICINE' }, include: { agreement: true } } } } },
    });
    if (!m) return { eligible: false as const, orgIds: [] as string[] };
    const live = m.plan.benefits.filter((b) => benefitAvailability(b, m.city, now).live && b.agreement?.orgId);
    if (!live.length) return { eligible: false as const, orgIds: [] as string[] };
    const r = await this.teleBenefitFor(this.prisma, user.id, live[0].agreement!.orgId!, now);
    return { eligible: (r?.remaining ?? 1) > 0, orgIds: live.map((b) => b.agreement!.orgId!), title: live[0].title, remaining: r?.remaining ?? null, limit: live[0].limitCount, tier: m.plan.name, partner: live[0].agreement!.partnerName };
  }

  /* ============================== member: request & manage ============================== */

  async request(user: AuthUser, input: TeleRequestInput) {
    const existing = await this.prisma.teleConsult.findUnique({ where: { userId_idempotencyKey: { userId: user.id, idempotencyKey: input.idempotencyKey } } });
    if (existing) return existing;
    const now = new Date();
    const p = await this.prisma.teleProvider.findFirst({ where: { id: input.providerId, ...BOOKABLE }, include: { ...providerInclude, professional: true, org: true } });
    if (!p) throw new NotFoundException('Doctor not found');
    if (!p.trainingDeclaredAt) throw new BadRequestException('This doctor is not accepting teleconsultations');
    if (!p.modes.includes(input.mode)) throw new BadRequestException(`This doctor does not offer ${input.mode.toLowerCase()} consultations`);
    const flag = redFlagMatch(input.complaint);
    if (flag && !input.notEmergency) throw new BadRequestException({ message: `"${flag}" can be a sign of an emergency. Call 112 or an ambulance on 108 now. Teleconsultation is not for emergencies.`, code: 'URGENT_SYMPTOMS' });

    const status = effectiveStatus({ status: p.status, lastSeenAt: p.lastSeenAt, isDemo: p.isDemo }, now);
    let scheduledFor: Date | null = input.scheduledFor ?? null;
    let followUpOfId: string | null = null;
    let free = false;
    if (input.kind === 'SECOND_OPINION') {
      if (!p.acceptsSecondOpinion) throw new BadRequestException('This doctor does not take second-opinion cases');
      scheduledFor = null;
    } else if (input.kind === 'INSTANT') {
      if (status !== 'ONLINE' && status !== 'BUSY') throw new BadRequestException('This doctor is not online now. Book a scheduled consultation instead.');
      scheduledFor = null;
    } else if (input.kind === 'SCHEDULED' || (input.kind === 'FOLLOW_UP' && scheduledFor)) {
      if (!scheduledFor || scheduledFor.getTime() < now.getTime() + 30 * 60_000) throw new BadRequestException('Choose a time at least 30 minutes from now');
      if (scheduledFor.getTime() > now.getTime() + 7 * DAY) throw new BadRequestException('Scheduled consultations can be booked up to 7 days ahead');
    }
    if (input.kind === 'FOLLOW_UP') {
      const prev = await this.prisma.teleConsult.findFirst({ where: { id: input.followUpOfId, userId: user.id, providerId: p.id, status: 'COMPLETED' } });
      if (!prev || !prev.followUpBy) throw new BadRequestException('There is no follow-up due with this doctor');
      if (now.getTime() > prev.followUpBy.getTime() + FOLLOW_UP_GRACE_DAYS * DAY) throw new BadRequestException('The free follow-up window for this consultation has closed');
      if (await this.prisma.teleConsult.count({ where: { followUpOfId: prev.id, status: { in: [...ACTIVE, 'COMPLETED'] } } })) throw new ConflictException('You have already booked the follow-up for this consultation');
      if (!scheduledFor && status !== 'ONLINE' && status !== 'BUSY') throw new BadRequestException('The doctor is not online now. Choose a time for your follow-up.');
      followUpOfId = prev.id;
      free = true;
    }
    // Clinical governance: the doctor's registration and their organisation must be valid now.
    const [orgOk, docOk] = await Promise.all([this.compliance.orgCheck(p.org, now), this.compliance.professionalCheck(p.professional, now)]);
    if (!orgOk.ok || !docOk.ok) throw new BadRequestException('This doctor is not currently accepting HNW consultations');

    const benefit = !free && input.useBenefit ? await this.teleBenefitFor(this.prisma, user.id, p.orgId, now) : null;
    if (!free && input.useBenefit && !benefit) throw new BadRequestException('Your membership does not cover consultations with this doctor');
    if (benefit && benefit.remaining === 0) throw new ConflictException('Your teleconsultation benefit is fully used for this period');
    const feePaise = free || benefit ? 0 : p.feePaise;

    // Payment is collected by the payment provider before the request joins the queue; refunded if not served.
    let charge: { gatewayRef: string } | null = null;
    if (feePaise > 0) {
      const c = await this.gateway.charge({ amountPaise: feePaise, currency: 'INR', idempotencyKey: `tele_${user.id}_${input.idempotencyKey}`, description: `Teleconsultation with ${p.professional.fullName}` });
      if (c.status === 'FAILED') throw new BadRequestException(c.failureReason ?? 'Payment failed');
      charge = c;
    }
    const room = input.mode === 'CHAT' ? null : await this.video.createRoom(input.idempotencyKey);

    try {
      const consult = await this.prisma.$transaction(async (tx) => {
        // Serialise requests for this doctor so the queue limit holds under concurrency.
        await tx.$queryRaw`SELECT "id" FROM "TeleProvider" WHERE "id" = ${p.id} FOR UPDATE`;
        const mine = await tx.teleConsult.count({ where: { userId: user.id, status: { in: ACTIVE }, kind: input.kind === 'SECOND_OPINION' ? 'SECOND_OPINION' : { not: 'SECOND_OPINION' } } });
        if (mine) throw new ConflictException(input.kind === 'SECOND_OPINION' ? 'You already have an open second-opinion case' : 'You already have an active teleconsultation. Finish or cancel it first.');
        if (input.kind !== 'SECOND_OPINION' && !scheduledFor) {
          const waiting = await tx.teleConsult.findMany({ where: { providerId: p.id, status: 'WAITING', kind: { not: 'SECOND_OPINION' } }, select: { kind: true, queuedAt: true, scheduledFor: true } });
          if (waiting.filter((w) => isDue(w, now) && expiresAt(w) > now).length >= MAX_QUEUE) throw new ConflictException('This doctor’s queue is full. Please choose another doctor or a scheduled time.');
        }
        let benefitUsageId: string | undefined;
        if (benefit) {
          await tx.$queryRaw`SELECT "id" FROM "Membership" WHERE "id" = ${benefit.membership.id} FOR UPDATE`;
          const again = await this.teleBenefitFor(tx, user.id, p.orgId, now);
          if (!again || again.remaining === 0) throw new ConflictException('Your teleconsultation benefit is fully used for this period');
          benefitUsageId = (await tx.benefitUsage.create({ data: { membershipId: again.membership.id, benefitId: again.benefit.id, providerOrgId: p.orgId, recordedByUserId: user.id, note: 'Teleconsultation' } })).id;
        }
        const seq = await nextSequence(tx, 'tele-consult');
        const c = await tx.teleConsult.create({
          data: {
            code: `HNW-TC-${String(seq).padStart(6, '0')}`,
            userId: user.id,
            providerId: p.id,
            orgId: p.orgId,
            kind: input.kind,
            mode: input.mode,
            patientCipher: encryptJson({ patientName: input.patientName, patientAge: input.patientAge, patientSex: input.patientSex, guardianName: input.guardianName || undefined, complaint: input.complaint } satisfies TelePatient),
            scheduledFor,
            followUpOfId,
            feePaise,
            gateway: charge ? this.gateway.name : null,
            gatewayRef: charge?.gatewayRef,
            paidAt: charge ? now : null,
            benefitUsageId,
            videoRoomId: room?.roomId,
            consentAt: now,
            idempotencyKey: input.idempotencyKey,
            isDemo: p.isDemo,
          },
        });
        if (charge) {
          await this.ledger.post(tx, {
            kind: 'TELE_FEE_COLLECTED',
            memo: `${c.code} teleconsultation fee`,
            entries: [
              { account: ACCOUNTS.GATEWAY_CLEARING, debitPaise: feePaise },
              { account: ACCOUNTS.CUSTOMER_FUNDS_HELD, orgId: p.orgId, creditPaise: feePaise },
            ],
          });
        }
        await this.audit.log({ actorUserId: user.id, action: 'tele.requested', entityType: 'TeleConsult', entityId: c.id, orgId: p.orgId, metadata: { code: c.code, kind: c.kind, mode: c.mode, benefit: !!benefitUsageId, feePaise } }, tx);
        const what = input.kind === 'SECOND_OPINION' ? 'New second-opinion case' : scheduledFor ? 'New scheduled teleconsultation' : 'Patient waiting in your queue';
        if (p.professional.userId) await this.notify.notifyUsers([p.professional.userId], what, `${c.code} · ${input.mode.toLowerCase()}`, `/portal/doctor/consultation-queue`, tx);
        return c;
      });
      this.ping(consult.userId, p.professional.userId, consult.id);
      return consult;
    } catch (e) {
      if (charge) await this.gateway.refund(charge.gatewayRef, feePaise, `tele_refund_${input.idempotencyKey}`);
      if ((e as { code?: string }).code === 'P2002') {
        const again = await this.prisma.teleConsult.findUnique({ where: { userId_idempotencyKey: { userId: user.id, idempotencyKey: input.idempotencyKey } } });
        if (again) return again;
      }
      throw e;
    }
  }

  private ping(patientId: string, doctorUserId: string | null | undefined, consultId: string) {
    this.realtime.emit([`user:${patientId}`, ...(doctorUserId ? [`user:${doctorUserId}`] : [])], 'tele.updated', { consultId });
  }

  /** Closes a consultation that was never served: refunds the fee, returns the benefit, notifies both sides. */
  private async closeUnserved(tx: Tx, c: { id: string; code: string; userId: string; status: TeleConsultStatus; feePaise: number; gatewayRef: string | null; paidAt: Date | null; benefitUsageId: string | null; orgId: string }, to: TeleConsultStatus, reason: string) {
    if (!canTeleTransition(c.status, to) || !TELE_UNSERVED.includes(to)) throw new ConflictException(`Cannot move a ${c.status.toLowerCase()} consultation to ${to.toLowerCase()}`);
    const n = await tx.teleConsult.updateMany({ where: { id: c.id, status: c.status }, data: { status: to, closedAt: new Date(), closedReason: reason, benefitUsageId: null } });
    if (n.count !== 1) throw new ConflictException('This consultation has just changed. Refresh and try again.');
    if (c.benefitUsageId) await tx.benefitUsage.delete({ where: { id: c.benefitUsageId } });
    if (c.feePaise > 0 && c.paidAt && c.gatewayRef) {
      const r = await this.gateway.refund(c.gatewayRef, c.feePaise, `tele_refund_${c.id}`);
      await tx.teleConsult.update({ where: { id: c.id }, data: { refundRef: r.gatewayRef, refundedAt: new Date() } });
      await this.ledger.post(tx, {
        kind: 'TELE_FEE_REFUNDED',
        memo: `${c.code} refund (${to.toLowerCase()})`,
        entries: [
          { account: ACCOUNTS.CUSTOMER_FUNDS_HELD, orgId: c.orgId, debitPaise: c.feePaise },
          { account: ACCOUNTS.GATEWAY_CLEARING, creditPaise: c.feePaise },
        ],
      });
    }
    const msg = to === 'EXPIRED' ? 'The doctor could not take your consultation in time.' : to === 'DECLINED' ? `The doctor could not take your consultation: ${reason}` : 'Your consultation was cancelled.';
    await this.notify.notifyUsers([c.userId], `${c.code} closed`, `${msg}${c.feePaise > 0 ? ' Your payment has been refunded in full.' : ''}`, `/telemedicine/consultation-history`, tx);
  }

  /** Lazily expires waiting consultations whose time has passed (also run before every queue read). */
  async expireStale(where: Prisma.TeleConsultWhereInput = {}) {
    const now = new Date();
    const waiting = await this.prisma.teleConsult.findMany({ where: { ...where, status: 'WAITING' } });
    let n = 0;
    for (const c of waiting) {
      if (expiresAt(c) > now) continue;
      try {
        await this.prisma.$transaction((tx) => this.closeUnserved(tx, c, 'EXPIRED', 'Not taken in time'));
        await this.audit.log({ action: 'tele.expired', entityType: 'TeleConsult', entityId: c.id, orgId: c.orgId });
        n++;
      } catch {
        // Already changed by someone else.
      }
    }
    return n;
  }

  async cancel(user: AuthUser, id: string, reason: string) {
    const c = await this.prisma.teleConsult.findUnique({ where: { id }, include: { provider: { include: { professional: true } } } });
    if (!c || c.userId !== user.id) throw new NotFoundException('Consultation not found');
    if (c.status !== 'WAITING') throw new ConflictException('Only a consultation that has not started can be cancelled');
    await this.prisma.$transaction(async (tx) => {
      await this.closeUnserved(tx, c, 'CANCELLED', reason);
      await this.audit.log({ actorUserId: user.id, action: 'tele.cancelled', entityType: 'TeleConsult', entityId: c.id, orgId: c.orgId, metadata: { reason } }, tx);
    });
    this.ping(c.userId, c.provider.professional.userId, c.id);
    return { ok: true };
  }

  async mine(user: AuthUser) {
    await this.expireStale({ userId: user.id });
    const rows = await this.prisma.teleConsult.findMany({ where: { userId: user.id }, include: consultInclude, orderBy: { createdAt: 'desc' }, take: 100 });
    return Promise.all(rows.map((c) => this.view(c, 'patient', user)));
  }

  /* ============================== access & views ============================== */

  private async load(id: string) {
    const c = await this.prisma.teleConsult.findUnique({ where: { id }, include: consultInclude });
    if (!c) throw new NotFoundException('Consultation not found');
    return c;
  }

  private roleOf(c: ConsultRow, user: AuthUser): 'patient' | 'doctor' | 'support' | null {
    if (c.userId === user.id) return 'patient';
    if (c.provider.professional.userId === user.id) return 'doctor';
    if (isSupport(user)) return 'support';
    return null;
  }

  private async queuePosition(c: { id: string; providerId: string; status: TeleConsultStatus; kind: string; queuedAt: Date; scheduledFor: Date | null }) {
    if (c.status !== 'WAITING' || c.kind === 'SECOND_OPINION' || c.scheduledFor) return null;
    const now = new Date();
    const ahead = await this.prisma.teleConsult.findMany({ where: { providerId: c.providerId, status: 'WAITING', kind: { not: 'SECOND_OPINION' }, id: { not: c.id } }, select: { kind: true, queuedAt: true, scheduledFor: true } });
    const pos = ahead.filter((a) => isDue(a, now) && expiresAt(a) > now && (a.scheduledFor ?? a.queuedAt) < c.queuedAt).length + 1;
    const inCall = await this.prisma.teleConsult.count({ where: { providerId: c.providerId, status: 'IN_CALL' } });
    return { position: pos, waitMinutes: (pos - 1 + inCall) * AVG_CONSULT_MIN };
  }

  private async view(c: ConsultRow, role: 'patient' | 'doctor' | 'support', user: AuthUser) {
    const party = role !== 'support';
    const now = new Date();
    const rx = c.prescription && party ? decryptJson<RxBody>(c.prescription.cipher) : null;
    const followUp = c.status === 'COMPLETED' && c.followUpBy
      ? { by: c.followUpBy, open: now.getTime() <= c.followUpBy.getTime() + FOLLOW_UP_GRACE_DAYS * DAY, booked: (await this.prisma.teleConsult.count({ where: { followUpOfId: c.id, status: { in: [...ACTIVE, 'COMPLETED'] } } })) > 0 }
      : null;
    return {
      id: c.id,
      code: c.code,
      kind: c.kind,
      mode: c.mode,
      status: c.status,
      queuedAt: c.queuedAt,
      scheduledFor: c.scheduledFor,
      startedAt: c.startedAt,
      endedAt: c.endedAt,
      completedAt: c.completedAt,
      closedAt: c.closedAt,
      closedReason: c.closedReason,
      expiresAt: c.status === 'WAITING' ? expiresAt(c) : null,
      feePaise: c.feePaise,
      covered: !!c.benefitUsageId || (c.kind === 'FOLLOW_UP' && c.feePaise === 0),
      refunded: !!c.refundedAt,
      followUpOf: c.followUpOf,
      followUp,
      queue: await this.queuePosition(c),
      doctor: this.publicProvider(c.provider, 0, now),
      patient: party ? decryptJson<TelePatient>(c.patientCipher) : null,
      notes: party && c.notesCipher ? decryptJson<TeleNotes>(c.notesCipher) : null,
      hasNotes: !!c.notesCipher,
      prescription: c.prescription ? (rx ? { id: c.prescription.id, code: c.prescription.code, issuedAt: c.prescription.issuedAt, validUntil: c.prescription.validUntil, body: rx } : { restricted: true as const, code: c.prescription.code }) : null,
      shares: c.shares
        .filter((s) => role === 'patient' || (!s.revokedAt && role === 'doctor'))
        .map((s) => ({ id: s.id, title: s.title, createdAt: s.createdAt, revokedAt: s.revokedAt, recordId: s.recordId, hasFile: !!s.recordId, content: party && !s.revokedAt ? decryptJson<{ content: string }>(s.contentCipher).content || null : null })),
      feedback: c.feedback ? { rating: c.feedback.rating, comment: role === 'support' ? null : c.feedback.comment } : null,
      viewer: role,
      restricted: !party,
      isDemo: c.isDemo,
    };
  }

  async detail(user: AuthUser, id: string) {
    let c = await this.load(id);
    const role = this.roleOf(c, user);
    if (!role) throw new NotFoundException('Consultation not found');
    if (c.status === 'WAITING' && expiresAt(c) <= new Date()) {
      await this.expireStale({ id: c.id });
      c = await this.load(id);
    }
    if (role !== 'patient') await this.audit.log({ actorUserId: user.id, action: 'tele.consult_viewed', entityType: 'TeleConsult', entityId: c.id, orgId: c.orgId, metadata: { role } });
    return this.view(c, role, user);
  }

  async callToken(user: AuthUser, id: string) {
    const c = await this.load(id);
    const role = this.roleOf(c, user);
    if (role !== 'patient' && role !== 'doctor') throw new NotFoundException('Consultation not found');
    if (c.status !== 'IN_CALL') throw new ConflictException('The call is not in progress');
    if (c.mode === 'CHAT' || !c.videoRoomId) return { provider: this.video.name, live: this.video.live, mode: c.mode, token: null };
    const t = await this.video.joinToken(c.videoRoomId, user.id, role);
    return { provider: this.video.name, live: this.video.live, mode: c.mode, roomId: c.videoRoomId, ...t };
  }

  /* ============================== chat & shared reports ============================== */

  async messages(user: AuthUser, id: string) {
    const c = await this.load(id);
    const role = this.roleOf(c, user);
    if (!role) throw new NotFoundException('Consultation not found');
    if (role === 'support') return { restricted: true, items: [] };
    const rows = await this.prisma.teleMessage.findMany({ where: { consultId: id }, orderBy: { createdAt: 'asc' }, take: 500 });
    return { restricted: false, items: rows.map((m) => ({ id: m.id, fromDoctor: m.fromDoctor, mine: m.senderUserId === user.id, body: decryptJson<{ body: string }>(m.bodyCipher).body, createdAt: m.createdAt })) };
  }

  async sendMessage(user: AuthUser, id: string, body: string) {
    const c = await this.load(id);
    const role = this.roleOf(c, user);
    if (role !== 'patient' && role !== 'doctor') throw new NotFoundException('Consultation not found');
    const open = c.status === 'IN_CALL' || c.status === 'NOTES_PENDING' || (c.status === 'WAITING' && role === 'patient');
    if (!open) throw new ConflictException(c.status === 'WAITING' ? 'You can message once the consultation starts' : 'This consultation is closed');
    const m = await this.prisma.teleMessage.create({ data: { consultId: id, senderUserId: user.id, fromDoctor: role === 'doctor', bodyCipher: encryptJson({ body }) } });
    this.ping(c.userId, c.provider.professional.userId, c.id);
    return { id: m.id, createdAt: m.createdAt };
  }

  async share(user: AuthUser, id: string, input: { title?: string; content?: string; recordId?: string }) {
    const c = await this.load(id);
    if (c.userId !== user.id) throw new NotFoundException('Consultation not found');
    if (!ACTIVE.includes(c.status)) throw new ConflictException('Reports can be shared while the consultation is open');
    let title = input.title ?? '';
    let recordId: string | null = null;
    if (input.recordId) {
      const r = await this.prisma.medicalRecord.findFirst({ where: { id: input.recordId, userId: user.id, deletedAt: null }, select: { id: true, title: true, fileId: true, labBookingId: true } });
      if (!r) throw new BadRequestException('That record isn’t in your vault');
      if (await this.prisma.teleShare.count({ where: { consultId: id, recordId: r.id, revokedAt: null } })) throw new ConflictException('This record is already shared in this consultation');
      recordId = r.id;
      title = input.title || r.title;
    }
    const s = await this.prisma.teleShare.create({ data: { consultId: id, title, recordId, contentCipher: encryptJson({ content: input.content ?? '' }) } });
    await this.audit.log({ actorUserId: user.id, action: 'tele.report_shared', entityType: 'TeleConsult', entityId: id, orgId: c.orgId, metadata: { shareId: s.id } });
    this.ping(c.userId, c.provider.professional.userId, c.id);
    return { id: s.id };
  }

  /** The doctor opens a shared vault record's file. Allowed while the consultation is open and for 7 days after it ends. */
  async sharedRecordFile(user: AuthUser, id: string, shareId: string) {
    const c = await this.load(id);
    if (this.roleOf(c, user) !== 'doctor') throw new NotFoundException('Consultation not found');
    const s = c.shares.find((x) => x.id === shareId && !x.revokedAt && x.recordId);
    if (!s) throw new NotFoundException('Shared report not found');
    const ended = c.completedAt ?? c.endedAt;
    if (!ACTIVE.includes(c.status) && (!ended || ended.getTime() < Date.now() - 7 * 86_400_000)) throw new ForbiddenException('Access to this report has ended');
    const r = await this.prisma.medicalRecord.findFirst({ where: { id: s.recordId!, userId: c.userId, deletedAt: null } });
    if (!r) throw new NotFoundException('The patient has removed this record');
    let fileId = r.fileId;
    if (!fileId && r.labBookingId) fileId = (await this.prisma.labReport.findUnique({ where: { bookingId: r.labBookingId } }))?.fileId ?? null;
    if (!fileId) throw new NotFoundException('This record has no file');
    await this.prisma.recordAccess.create({ data: { recordId: r.id, viewerUserId: user.id, viewerName: c.provider.professional.fullName, action: 'Opened file in a teleconsultation' } });
    await this.audit.log({ actorUserId: user.id, action: 'tele.shared_record_opened', entityType: 'TeleConsult', entityId: id, orgId: c.orgId, metadata: { shareId, recordId: r.id } });
    return this.storage.read(fileId);
  }

  async revokeShare(user: AuthUser, id: string, shareId: string) {
    const c = await this.load(id);
    if (c.userId !== user.id) throw new NotFoundException('Consultation not found');
    const n = await this.prisma.teleShare.updateMany({ where: { id: shareId, consultId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    if (!n.count) throw new NotFoundException('Shared report not found');
    await this.audit.log({ actorUserId: user.id, action: 'tele.report_revoked', entityType: 'TeleConsult', entityId: id, orgId: c.orgId, metadata: { shareId } });
    return { ok: true };
  }

  async feedback(user: AuthUser, id: string, input: { rating: number; comment?: string }) {
    const c = await this.load(id);
    if (c.userId !== user.id) throw new NotFoundException('Consultation not found');
    if (c.status !== 'COMPLETED') throw new ConflictException('Feedback can be given after a completed consultation');
    if (c.feedback) throw new ConflictException('You have already rated this consultation');
    await this.prisma.$transaction(async (tx) => {
      await tx.teleFeedback.create({ data: { consultId: id, rating: input.rating, comment: input.comment || null } });
      const agg = await tx.teleFeedback.aggregate({ where: { consult: { providerId: c.providerId } }, _avg: { rating: true }, _count: true });
      await tx.teleProvider.update({ where: { id: c.providerId }, data: { ratingAvg: Math.round((agg._avg.rating ?? 0) * 10) / 10, ratingCount: agg._count } });
    });
    return { ok: true };
  }

  async prescriptions(user: AuthUser) {
    const rows = await this.prisma.prescription.findMany({ where: { consult: { userId: user.id } }, orderBy: { issuedAt: 'desc' }, include: { consult: { select: { id: true, code: true } } } });
    return rows.map((r) => ({ id: r.id, code: r.code, issuedAt: r.issuedAt, validUntil: r.validUntil, consult: r.consult, body: decryptJson<RxBody>(r.cipher) }));
  }

  /* ============================== doctor console ============================== */

  private async myProvider(user: AuthUser) {
    const p = await this.prisma.teleProvider.findFirst({ where: { professional: { userId: user.id } }, include: { ...providerInclude, professional: true, org: true } });
    if (!p) throw new ForbiddenException('Your account is not set up for teleconsultations');
    return p;
  }

  private async readiness(p: { professional: Parameters<ComplianceService['professionalCheck']>[0]; org: Parameters<ComplianceService['orgCheck']>[0]; trainingDeclaredAt: Date | null; active: boolean }) {
    const [orgOk, docOk] = await Promise.all([this.compliance.orgCheck(p.org), this.compliance.professionalCheck(p.professional)]);
    const problems = [...docOk.problems, ...orgOk.problems.map((x) => `${p.org.displayName}: ${x}`)];
    if (!professionalRequiredCredentials(p.professional.role).includes('MEDICAL_REGISTRATION')) problems.push('Only registered medical practitioners can give teleconsultations');
    if (!p.trainingDeclaredAt) problems.push('Declare that you have completed the mandatory telemedicine training');
    if (!p.active) problems.push('Your teleconsultation profile is paused');
    return problems;
  }

  async console(user: AuthUser) {
    const p = await this.myProvider(user);
    await this.expireStale({ providerId: p.id });
    const now = new Date();
    const dayStart = new Date(now);
    dayStart.setUTCHours(-5, -30, 0, 0); // midnight IST
    if (dayStart > now) dayStart.setTime(dayStart.getTime() - DAY);
    const [today, problems] = await Promise.all([
      this.prisma.teleConsult.groupBy({ by: ['status'], where: { providerId: p.id, OR: [{ queuedAt: { gte: dayStart } }, { completedAt: { gte: dayStart } }] }, _count: true }),
      this.readiness(p),
    ]);
    const count = (s: TeleConsultStatus) => today.find((t) => t.status === s)?._count ?? 0;
    return {
      provider: { ...this.publicProvider(p, 0, now), setStatus: p.status, lastSeenAt: p.lastSeenAt, trainingDeclaredAt: p.trainingDeclaredAt, registration: p.professional.registrationNumber },
      problems,
      today: { completed: count('COMPLETED'), waiting: count('WAITING'), inCall: count('IN_CALL') + count('NOTES_PENDING'), missed: count('EXPIRED') + count('DECLINED') },
    };
  }

  async setPresence(user: AuthUser, input: { status: 'ONLINE' | 'SCHEDULED' | 'OFFLINE'; nextOnlineAt?: Date }) {
    const p = await this.myProvider(user);
    const now = new Date();
    if (input.status === 'ONLINE') {
      const problems = await this.readiness(p);
      if (problems.length) throw new BadRequestException(`You cannot go online yet: ${problems.join('; ')}`);
    }
    if (input.status === 'SCHEDULED' && (!input.nextOnlineAt || input.nextOnlineAt <= now || input.nextOnlineAt.getTime() > now.getTime() + 7 * DAY)) throw new BadRequestException('Choose a time within the next 7 days');
    const inCall = await this.prisma.teleConsult.count({ where: { providerId: p.id, status: 'IN_CALL' } });
    if (input.status !== 'ONLINE' && inCall) throw new ConflictException('Finish your current call first');
    const status: TeleStatus = input.status === 'ONLINE' && inCall ? 'BUSY' : input.status;
    await this.prisma.teleProvider.update({ where: { id: p.id }, data: { status, nextOnlineAt: input.status === 'SCHEDULED' ? input.nextOnlineAt : null, lastSeenAt: now } });
    let declined = 0;
    if (input.status !== 'ONLINE') {
      // Patients waiting for an instant consultation are released (and refunded) when the doctor leaves.
      const waiting = await this.prisma.teleConsult.findMany({ where: { providerId: p.id, status: 'WAITING', kind: { in: ['INSTANT', 'FOLLOW_UP'] }, scheduledFor: null } });
      for (const c of waiting) {
        await this.prisma.$transaction((tx) => this.closeUnserved(tx, c, 'DECLINED', 'The doctor went offline'));
        this.ping(c.userId, user.id, c.id);
        declined++;
      }
    }
    await this.audit.log({ actorUserId: user.id, action: 'tele.presence', entityType: 'TeleProvider', entityId: p.id, orgId: p.orgId, metadata: { status, declined } });
    return { status, declined };
  }

  async heartbeat(user: AuthUser) {
    const p = await this.myProvider(user);
    await this.prisma.teleProvider.update({ where: { id: p.id }, data: { lastSeenAt: new Date() } });
    return { ok: true };
  }

  async declareTraining(user: AuthUser) {
    const p = await this.myProvider(user);
    if (p.trainingDeclaredAt) return { trainingDeclaredAt: p.trainingDeclaredAt };
    const at = new Date();
    await this.prisma.teleProvider.update({ where: { id: p.id }, data: { trainingDeclaredAt: at } });
    await this.audit.log({ actorUserId: user.id, action: 'tele.training_declared', entityType: 'TeleProvider', entityId: p.id, orgId: p.orgId });
    return { trainingDeclaredAt: at };
  }

  async queue(user: AuthUser) {
    const p = await this.myProvider(user);
    await this.expireStale({ providerId: p.id });
    const now = new Date();
    const rows = await this.prisma.teleConsult.findMany({ where: { providerId: p.id, status: { in: ACTIVE } }, orderBy: [{ queuedAt: 'asc' }] });
    const items = rows
      .map((c) => {
        const info = decryptJson<TelePatient>(c.patientCipher);
        return { id: c.id, code: c.code, kind: c.kind, mode: c.mode, status: c.status, queuedAt: c.queuedAt, scheduledFor: c.scheduledFor, due: isDue(c, now), expiresAt: c.status === 'WAITING' ? expiresAt(c) : null, startedAt: c.startedAt, patient: { name: info.patientName, age: info.patientAge, sex: info.patientSex, guardian: info.guardianName }, complaint: info.complaint, covered: !!c.benefitUsageId };
      })
      .sort((a, b) => Number(b.status !== 'WAITING') - Number(a.status !== 'WAITING') || Number(b.due) - Number(a.due) || +(a.scheduledFor ?? a.queuedAt) - +(b.scheduledFor ?? b.queuedAt));
    return { status: this.presence(p, now), items };
  }

  private async doctorConsult(user: AuthUser, id: string) {
    const p = await this.myProvider(user);
    const c = await this.prisma.teleConsult.findUnique({ where: { id } });
    if (!c || c.providerId !== p.id) throw new NotFoundException('Consultation not found');
    return { p, c };
  }

  async start(user: AuthUser, id: string) {
    const { p, c } = await this.doctorConsult(user, id);
    const now = new Date();
    if (c.status !== 'WAITING') throw new ConflictException('This consultation is not waiting');
    if (expiresAt(c) <= now) {
      await this.expireStale({ id: c.id });
      throw new ConflictException('This request has expired');
    }
    if (!isDue(c, now)) throw new BadRequestException('This scheduled consultation has not started yet');
    const problems = await this.readiness(p);
    if (problems.length) throw new BadRequestException(problems.join('; '));
    const updated = await this.prisma.$transaction(async (tx) => {
      // One live call per doctor: lock the doctor's row, then check.
      await tx.$queryRaw`SELECT "id" FROM "TeleProvider" WHERE "id" = ${p.id} FOR UPDATE`;
      if (c.kind !== 'SECOND_OPINION' && (await tx.teleConsult.count({ where: { providerId: p.id, status: 'IN_CALL', kind: { not: 'SECOND_OPINION' } } }))) throw new ConflictException('Finish your current call first');
      const n = await tx.teleConsult.updateMany({ where: { id: c.id, status: 'WAITING' }, data: { status: 'IN_CALL', startedAt: now } });
      if (n.count !== 1) throw new ConflictException('This consultation has just changed');
      if (c.kind !== 'SECOND_OPINION') await tx.teleProvider.update({ where: { id: p.id }, data: { status: 'BUSY', lastSeenAt: now } });
      await this.audit.log({ actorUserId: user.id, action: 'tele.started', entityType: 'TeleConsult', entityId: c.id, orgId: c.orgId }, tx);
      await this.notify.notifyUsers([c.userId], c.kind === 'SECOND_OPINION' ? 'Your case is being reviewed' : 'Your doctor is ready', `${c.code}: ${p.professional.fullName} ${c.kind === 'SECOND_OPINION' ? 'has opened your case.' : 'has started your consultation. Join now.'}`, `/telemedicine/consultations/${c.id}`, tx);
      return tx.teleConsult.findUniqueOrThrow({ where: { id: c.id } });
    });
    this.ping(c.userId, user.id, c.id);
    return updated;
  }

  async decline(user: AuthUser, id: string, reason: string) {
    const { c } = await this.doctorConsult(user, id);
    await this.prisma.$transaction(async (tx) => {
      await this.closeUnserved(tx, c, 'DECLINED', reason);
      await this.audit.log({ actorUserId: user.id, action: 'tele.declined', entityType: 'TeleConsult', entityId: c.id, orgId: c.orgId, metadata: { reason } }, tx);
    });
    this.ping(c.userId, user.id, c.id);
    return { ok: true };
  }

  private async freeDoctor(tx: Tx, providerId: string) {
    const still = await tx.teleConsult.count({ where: { providerId, status: 'IN_CALL', kind: { not: 'SECOND_OPINION' } } });
    if (!still) await tx.teleProvider.updateMany({ where: { id: providerId, status: 'BUSY' }, data: { status: 'ONLINE', lastSeenAt: new Date() } });
  }

  async endCall(user: AuthUser, id: string) {
    const { c } = await this.doctorConsult(user, id);
    if (c.status !== 'IN_CALL') throw new ConflictException('The call is not in progress');
    await this.prisma.$transaction(async (tx) => {
      await tx.teleConsult.update({ where: { id: c.id }, data: { status: 'NOTES_PENDING', endedAt: new Date() } });
      await this.freeDoctor(tx, c.providerId);
      await this.audit.log({ actorUserId: user.id, action: 'tele.call_ended', entityType: 'TeleConsult', entityId: c.id, orgId: c.orgId }, tx);
    });
    this.ping(c.userId, user.id, c.id);
    return { ok: true };
  }

  /** Notes complete the consultation and release the fee to the doctor's organisation (less the platform fee). */
  async writeNotes(user: AuthUser, id: string, input: TeleNotesInput) {
    const { p, c } = await this.doctorConsult(user, id);
    if (c.status !== 'IN_CALL' && c.status !== 'NOTES_PENDING') throw new ConflictException('Notes can be written during or right after the consultation');
    const now = new Date();
    const notes: TeleNotes = { ...input, doctorName: p.professional.fullName, recordedAt: now.toISOString() };
    await this.prisma.$transaction(async (tx) => {
      const n = await tx.teleConsult.updateMany({
        where: { id: c.id, status: c.status },
        data: { status: 'COMPLETED', endedAt: c.endedAt ?? now, completedAt: now, notesCipher: encryptJson(notes), notesAt: now, followUpBy: input.followUpInDays ? new Date(now.getTime() + input.followUpInDays * DAY) : null },
      });
      if (n.count !== 1) throw new ConflictException('This consultation has just changed');
      await this.freeDoctor(tx, c.providerId);
      if (c.feePaise > 0 && c.paidAt) {
        const s = teleSplit(c.feePaise);
        await this.ledger.post(tx, {
          kind: 'TELE_SETTLED',
          memo: `${c.code} completed`,
          entries: [
            { account: ACCOUNTS.CUSTOMER_FUNDS_HELD, orgId: c.orgId, debitPaise: s.feePaise },
            { account: ACCOUNTS.PROVIDER_PAYABLE, orgId: c.orgId, creditPaise: s.providerNet },
            { account: ACCOUNTS.COMMISSION_REVENUE, creditPaise: s.platformFee },
            { account: ACCOUNTS.GST_OUTPUT, creditPaise: s.gst },
          ],
        });
      }
      await this.audit.log({ actorUserId: user.id, action: 'tele.completed', entityType: 'TeleConsult', entityId: c.id, orgId: c.orgId }, tx);
      await this.notify.notifyUsers([c.userId], 'Consultation notes ready', `${c.code}: ${p.professional.fullName} has added your consultation notes.`, `/telemedicine/consultations/${c.id}`, tx);
    });
    this.ping(c.userId, user.id, c.id);
    return { ok: true };
  }

  async prescribe(user: AuthUser, id: string, input: PrescriptionInput) {
    const { p, c } = await this.doctorConsult(user, id);
    const now = new Date();
    const open = c.status === 'IN_CALL' || c.status === 'NOTES_PENDING' || (c.status === 'COMPLETED' && c.completedAt && now.getTime() - c.completedAt.getTime() < DAY);
    if (!open) throw new ConflictException('A prescription can be issued during the consultation or within 24 hours of completing it');
    if (await this.prisma.prescription.count({ where: { consultId: c.id } })) throw new ConflictException('A prescription has already been issued for this consultation');
    const check = checkPrescription(input.items, { mode: c.mode, followUp: c.kind === 'FOLLOW_UP', inPersonSeen: input.inPersonSeen, kind: c.kind });
    if (!check.ok) throw new BadRequestException(check.problems.join('; '));
    const docOk = await this.compliance.professionalCheck(p.professional, now);
    if (!docOk.ok) throw new BadRequestException(`Your registration must be valid to prescribe: ${docOk.problems.join('; ')}`);
    const info = decryptJson<TelePatient>(c.patientCipher);
    const reg = await this.prisma.credential.findFirst({ where: { professionalId: p.professionalId, type: 'MEDICAL_REGISTRATION', status: 'VERIFIED' }, orderBy: { createdAt: 'desc' } });
    const validUntil = new Date(now.getTime() + 30 * DAY);
    const rx = await this.prisma.$transaction(async (tx) => {
      const seq = await nextSequence(tx, 'prescription');
      const code = `HNW-RX-${String(seq).padStart(6, '0')}`;
      const body: RxBody = {
        ...input,
        code,
        doctor: { name: p.professional.fullName, qualifications: p.professional.qualifications, council: p.professional.registrationCouncil, registration: reg?.number ?? p.professional.registrationNumber, org: p.org.displayName, address: p.org.addressLine, phone: p.org.contactPhone },
        patient: { name: info.patientName, age: info.patientAge, sex: info.patientSex, guardian: info.guardianName },
        mode: c.mode,
        consultCode: c.code,
        issuedAt: now.toISOString(),
        validUntil: validUntil.toISOString(),
      };
      const r = await tx.prescription.create({ data: { code, consultId: c.id, cipher: encryptJson(body), itemCount: input.items.length, issuedAt: now, validUntil, isDemo: c.isDemo } });
      await this.audit.log({ actorUserId: user.id, action: 'tele.prescription_issued', entityType: 'Prescription', entityId: r.id, orgId: c.orgId, metadata: { code, items: input.items.length, lists: input.items.map((i) => i.list) } }, tx);
      await this.notify.notifyUsers([c.userId], 'E-prescription issued', `${code} from ${p.professional.fullName}.`, `/telemedicine/e-prescription`, tx);
      return r;
    });
    this.ping(c.userId, user.id, c.id);
    return { id: rx.id, code: rx.code };
  }

  async followUps(user: AuthUser) {
    const p = await this.myProvider(user);
    const now = new Date();
    const rows = await this.prisma.teleConsult.findMany({
      where: { providerId: p.id, status: 'COMPLETED', followUpBy: { gte: new Date(now.getTime() - FOLLOW_UP_GRACE_DAYS * DAY) } },
      include: { followUps: { select: { id: true, status: true, scheduledFor: true } } },
      orderBy: { followUpBy: 'asc' },
    });
    return rows.map((c) => {
      const info = decryptJson<TelePatient>(c.patientCipher);
      const next = c.followUps.find((f) => f.status !== 'CANCELLED' && f.status !== 'EXPIRED' && f.status !== 'DECLINED');
      return { id: c.id, code: c.code, patient: { name: info.patientName, age: info.patientAge, sex: info.patientSex }, completedAt: c.completedAt, followUpBy: c.followUpBy, overdue: !!c.followUpBy && c.followUpBy < now && !next, booked: next ?? null };
    });
  }

  async history(user: AuthUser) {
    const p = await this.myProvider(user);
    const rows = await this.prisma.teleConsult.findMany({ where: { providerId: p.id, status: { notIn: ACTIVE } }, orderBy: { queuedAt: 'desc' }, take: 50, include: { prescription: { select: { code: true } }, feedback: { select: { rating: true } } } });
    return rows.map((c) => {
      const info = decryptJson<TelePatient>(c.patientCipher);
      return { id: c.id, code: c.code, kind: c.kind, mode: c.mode, status: c.status, queuedAt: c.queuedAt, completedAt: c.completedAt, patient: { name: info.patientName, age: info.patientAge, sex: info.patientSex }, prescription: c.prescription?.code ?? null, rating: c.feedback?.rating ?? null };
    });
  }

  /** Earnings depend only on completed, paid consultations — never on prescriptions, tests or referrals. */
  async earnings(user: AuthUser) {
    const p = await this.myProvider(user);
    const rows = await this.prisma.teleConsult.findMany({ where: { providerId: p.id, status: 'COMPLETED' }, select: { feePaise: true, completedAt: true, benefitUsageId: true, kind: true } });
    const months = new Map<string, { month: string; consults: number; paid: number; covered: number; grossPaise: number; platformFeePaise: number; gstPaise: number; netPaise: number }>();
    const total = { consults: 0, paid: 0, covered: 0, grossPaise: 0, platformFeePaise: 0, gstPaise: 0, netPaise: 0 };
    for (const r of rows) {
      const key = (r.completedAt ?? new Date()).toISOString().slice(0, 7);
      const m = months.get(key) ?? { month: key, consults: 0, paid: 0, covered: 0, grossPaise: 0, platformFeePaise: 0, gstPaise: 0, netPaise: 0 };
      const s = teleSplit(r.feePaise);
      for (const t of [m, total]) {
        t.consults += 1;
        if (r.feePaise > 0) t.paid += 1;
        else if (r.benefitUsageId) t.covered += 1;
        t.grossPaise += s.feePaise;
        t.platformFeePaise += s.platformFee;
        t.gstPaise += s.gst;
        t.netPaise += s.providerNet;
      }
      months.set(key, m);
    }
    return { feePaise: p.feePaise, payee: p.org.displayName, total, months: Array.from(months.values()).sort((a, b) => b.month.localeCompare(a.month)) };
  }
}
