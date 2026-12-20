import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { MembershipTier, OrgRole, Prisma } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import {
  DEFAULT_KIOSK_FEES,
  MEASUREMENT_DEVICE,
  ORG_REQUIRED_CREDENTIALS,
  SCREENING_NOTE,
  bmiResult,
  calibrationDays,
  calibrationSchema,
  classifyReading,
  deviceCheckSchema,
  deviceCreateSchema,
  deviceProblems,
  evaluateCredentials,
  formatReading,
  istDayStart,
  kioskCreateSchema,
  kioskFeesSchema,
  kioskMeasurementSchema,
  kioskSaleSchema,
  kioskTicketCreateSchema,
  kioskTicketUpdateSchema,
  maskName,
  payoutSplit,
  referralSchema,
  saleCommission,
  sessionStartSchema,
  specialtyLabel,
  suggestReferral,
  voucherExpiry,
  voucherQuote,
  type DeviceStatus,
  type KioskFees,
  type MeasurementType,
  type MeasurementValues,
  type ReadingFlag,
} from '@hnw/validation';
import { PrismaService, Tx } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { NotificationsService } from '../common/notifications.service';
import { nextSequence } from '../common/counters';
import { decryptJson, encryptJson, sha256 } from '../common/crypto';
import { isSupport, requireOrgRole } from '../common/access';
import type { AuthUser } from '../common/auth.decorators';
import { ACCOUNTS, LedgerService } from '../finance/ledger.service';
import { PAYMENT_GATEWAY, type PaymentGateway } from '../finance/payment-gateway';
import { VOUCHER_ACCOUNTS, newVoucherCode } from '../corporate/corporate.service';

export const KIOSK_ACCOUNTS = {
  SCREENING_FEES: 'EXPENSE:KIOSK_SCREENING_FEES',
  SALE_COMMISSION: 'EXPENSE:KIOSK_SALE_COMMISSION',
  PAYABLE: ACCOUNTS.PROVIDER_PAYABLE,
  TDS_194H: 'LIABILITY:TDS_194H_PAYABLE',
  CLEARING: ACCOUNTS.GATEWAY_CLEARING,
} as const;

const FEES_KEY = 'kiosk.fees';
/** How long an operator can still see a visit's readings (to talk them through with the member). */
const OPERATOR_VIEW_MS = 12 * 3_600_000;
const maskPhone = (p: string) => `••••••${p.replace(/\D/g, '').slice(-4)}`;
const monthKey = (d: Date) => d.toISOString().slice(0, 7);

type DeviceWithCheck = Prisma.KioskDeviceGetPayload<{ include: { checks: true } }>;

@Injectable()
export class KioskService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
    private readonly ledger: LedgerService,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
  ) {}

  /* ================================================================ access */

  private async operator(user: AuthUser, orgId: string, min: OrgRole, adminRead = false) {
    requireOrgRole(user, orgId, min, { adminRead });
    const org = await this.prisma.organization.findUnique({ where: { id: orgId }, include: { credentials: { where: { professionalId: null, resourceId: null } } } });
    if (!org || org.type !== 'KIOSK_OPERATOR') throw new NotFoundException('Kiosk operator not found');
    return org;
  }

  /** A kiosk the caller works at, live and run by a verified operator. */
  private async liveKiosk(user: AuthUser, kioskId: string, min: OrgRole = 'STAFF') {
    const k = await this.prisma.kiosk.findUnique({ where: { id: kioskId }, include: { org: true } });
    if (!k) throw new NotFoundException('Kiosk not found');
    requireOrgRole(user, k.orgId, min);
    if (k.org.verificationStatus !== 'VERIFIED') throw new ForbiddenException('HNW must verify your business before the kiosk can be used.');
    if (k.status !== 'ACTIVE') throw new ForbiddenException(k.status === 'PENDING' ? 'This kiosk is waiting for HNW approval.' : 'This kiosk is not live.');
    return k;
  }

  private async kioskOf(user: AuthUser, kioskId: string, min: OrgRole, adminRead = false) {
    const k = await this.prisma.kiosk.findUnique({ where: { id: kioskId } });
    if (!k) throw new NotFoundException('Kiosk not found');
    requireOrgRole(user, k.orgId, min, { adminRead });
    return k;
  }

  async fees(db: Tx | PrismaService = this.prisma): Promise<KioskFees> {
    const row = await db.platformSetting.findUnique({ where: { key: FEES_KEY } });
    return { ...DEFAULT_KIOSK_FEES, ...((row?.value as Partial<KioskFees>) ?? {}) };
  }

  private presentDevice(d: DeviceWithCheck, now = new Date()) {
    const last = d.checks[0] ?? null;
    return {
      id: d.id, kioskId: d.kioskId, type: d.type, make: d.make, model: d.model, serialNumber: d.serialNumber, status: d.status,
      calibratedAt: d.calibratedAt, calibrationDueAt: d.calibrationDueAt, certificateRef: d.certificateRef, calibrationDays: calibrationDays(d.calibrationDueAt, now),
      lastCheck: last ? { result: last.result, note: last.note, checkedAt: last.checkedAt } : null,
      problems: deviceProblems({ status: d.status as DeviceStatus, calibrationDueAt: d.calibrationDueAt, lastCheck: last ? { result: last.result as 'PASS' | 'FAIL', checkedAt: last.checkedAt } : null }, now),
    };
  }

  private devicesOf(kioskIds: string[]) {
    return this.prisma.kioskDevice.findMany({ where: { kioskId: { in: kioskIds }, status: { not: 'RETIRED' } }, include: { checks: { orderBy: { checkedAt: 'desc' }, take: 1 } }, orderBy: [{ kioskId: 'asc' }, { type: 'asc' }] });
  }

  /* ================================================================ operator: profile, kiosks, overview */

  async profile(user: AuthUser, orgId: string) {
    const org = await this.operator(user, orgId, 'VIEWER', true);
    const creds = org.credentials.map((c) => ({ type: c.type, status: c.status, expiresAt: c.expiresAt }));
    const kiosks = await this.prisma.kiosk.findMany({ where: { orgId }, orderBy: { createdAt: 'asc' } });
    return {
      org: { id: org.id, displayName: org.displayName, legalName: org.legalName, city: org.city, state: org.state, verificationStatus: org.verificationStatus, reviewNote: org.reviewNote },
      licences: evaluateCredentials(ORG_REQUIRED_CREDENTIALS.KIOSK_OPERATOR, creds, new Date()),
      kiosks,
      fees: await this.fees(),
    };
  }

  async createKiosk(user: AuthUser, orgId: string, input: z.infer<typeof kioskCreateSchema>) {
    await this.operator(user, orgId, 'ADMIN');
    const k = await this.prisma.$transaction(async (tx) => {
      const code = `HNW-KS-${String(await nextSequence(tx, 'kiosk')).padStart(4, '0')}`;
      const k = await tx.kiosk.create({ data: { ...input, code, orgId } });
      await this.audit.log({ actorUserId: user.id, action: 'kiosk.created', entityType: 'Kiosk', entityId: k.id, orgId }, tx);
      return k;
    });
    return k;
  }

  async overview(user: AuthUser, orgId: string) {
    const org = await this.operator(user, orgId, 'VIEWER', true);
    const now = new Date();
    const today = istDayStart(now);
    const kiosks = await this.prisma.kiosk.findMany({ where: { orgId }, orderBy: { createdAt: 'asc' } });
    const ids = kiosks.map((k) => k.id);
    const [devices, sessionsToday, flags, open, salesToday, tickets, recent] = await Promise.all([
      this.devicesOf(ids),
      this.prisma.kioskSession.count({ where: { kioskId: { in: ids }, startedAt: { gte: today }, status: { not: 'CANCELLED' } } }),
      this.prisma.kioskMeasurement.groupBy({ by: ['flag'], where: { session: { kioskId: { in: ids } }, takenAt: { gte: today } }, _count: true }),
      this.prisma.kioskSession.findMany({ where: { kioskId: { in: ids }, status: 'OPEN' }, include: { _count: { select: { measurements: true } }, kiosk: { select: { name: true } } }, orderBy: { startedAt: 'desc' } }),
      this.prisma.kioskSale.count({ where: { orgId, createdAt: { gte: today } } }),
      this.prisma.kioskTicket.count({ where: { kioskId: { in: ids }, status: { not: 'RESOLVED' } } }),
      this.prisma.kioskSession.findMany({ where: { kioskId: { in: ids }, status: 'COMPLETED' }, include: { _count: { select: { measurements: true } }, referral: { select: { urgency: true } }, kiosk: { select: { name: true } } }, orderBy: { completedAt: 'desc' }, take: 8 }),
    ]);
    const devs = devices.map((d) => this.presentDevice(d, now));
    const earn = await this.earningsTotals(orgId);
    return {
      verificationStatus: org.verificationStatus,
      kiosks: kiosks.map((k) => ({ ...k, devicesReady: devs.filter((d) => d.kioskId === k.id && !d.problems.length).length, devices: devs.filter((d) => d.kioskId === k.id).length })),
      today: { sessions: sessionsToday, sales: salesToday, flags: Object.fromEntries(flags.map((f) => [f.flag, f._count])) },
      devicesNeedingAttention: devs.filter((d) => d.problems.length).map((d) => ({ id: d.id, kioskId: d.kioskId, type: d.type, serialNumber: d.serialNumber, problems: d.problems })),
      calibrationDueSoon: devs.filter((d) => d.calibrationDays >= 0 && d.calibrationDays <= 14).length,
      openSessions: open.map((s) => ({ id: s.id, code: s.code, holder: s.holderMasked, kiosk: s.kiosk.name, startedAt: s.startedAt, readings: s._count.measurements })),
      recent: recent.map((s) => ({ id: s.id, code: s.code, holder: s.holderMasked, kiosk: s.kiosk.name, completedAt: s.completedAt, readings: s._count.measurements, referral: s.referral?.urgency ?? null, feePaise: s.feePaise })),
      openTickets: tickets,
      earnings: earn,
    };
  }

  /* ================================================================ devices */

  async devices(user: AuthUser, orgId: string) {
    await this.operator(user, orgId, 'VIEWER', true);
    const kiosks = await this.prisma.kiosk.findMany({ where: { orgId }, select: { id: true, name: true, code: true, status: true } });
    const devs = await this.devicesOf(kiosks.map((k) => k.id));
    return { kiosks, devices: devs.map((d) => this.presentDevice(d)) };
  }

  async addDevice(user: AuthUser, kioskId: string, input: z.infer<typeof deviceCreateSchema>) {
    const k = await this.kioskOf(user, kioskId, 'ADMIN');
    if (input.calibrationDueAt <= new Date()) throw new BadRequestException('This calibration has already expired. Calibrate the device first.');
    try {
      const d = await this.prisma.kioskDevice.create({ data: { kioskId, ...input } });
      await this.audit.log({ actorUserId: user.id, action: 'kiosk.device_added', entityType: 'KioskDevice', entityId: d.id, orgId: k.orgId, metadata: { type: input.type, serial: input.serialNumber } });
      return d;
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') throw new ConflictException('A device with this serial number is already registered at this kiosk');
      throw e;
    }
  }

  private async deviceOf(user: AuthUser, deviceId: string, min: OrgRole) {
    const d = await this.prisma.kioskDevice.findUnique({ where: { id: deviceId }, include: { kiosk: true } });
    if (!d) throw new NotFoundException('Device not found');
    requireOrgRole(user, d.kiosk.orgId, min);
    return d;
  }

  async checkDevice(user: AuthUser, deviceId: string, input: z.infer<typeof deviceCheckSchema>) {
    const d = await this.deviceOf(user, deviceId, 'STAFF');
    if (d.status === 'RETIRED') throw new BadRequestException('This device is retired');
    const c = await this.prisma.kioskDeviceCheck.create({ data: { deviceId, checkedById: user.id, result: input.result, note: input.note } });
    await this.audit.log({ actorUserId: user.id, action: 'kiosk.device_checked', entityType: 'KioskDevice', entityId: deviceId, orgId: d.kiosk.orgId, metadata: { result: input.result } });
    if (input.result === 'FAIL') await this.notify.notifyOrg(d.kiosk.orgId, 'Device failed its check', `${d.make} ${d.model} (${d.serialNumber}) at ${d.kiosk.name} can't be used until it passes. Raise a maintenance ticket if it needs repair.`, '/portal/kiosk/maintenance');
    return c;
  }

  async calibrate(user: AuthUser, deviceId: string, input: z.infer<typeof calibrationSchema>) {
    const d = await this.deviceOf(user, deviceId, 'ADMIN');
    if (input.calibrationDueAt <= new Date()) throw new BadRequestException('The new due date must be in the future');
    const u = await this.prisma.kioskDevice.update({ where: { id: deviceId }, data: input });
    await this.audit.log({ actorUserId: user.id, action: 'kiosk.device_calibrated', entityType: 'KioskDevice', entityId: deviceId, orgId: d.kiosk.orgId, metadata: { certificateRef: input.certificateRef } });
    return u;
  }

  async setDeviceStatus(user: AuthUser, deviceId: string, status: DeviceStatus) {
    const d = await this.deviceOf(user, deviceId, 'ADMIN');
    const u = await this.prisma.kioskDevice.update({ where: { id: deviceId }, data: { status } });
    await this.audit.log({ actorUserId: user.id, action: 'kiosk.device_status', entityType: 'KioskDevice', entityId: deviceId, orgId: d.kiosk.orgId, metadata: { from: d.status, to: status } });
    return u;
  }

  /* ================================================================ sessions */

  /** Identifies a member from their own card's QR token, or card number. Family cards aren't used at kiosks. */
  private async memberByCard(card: string) {
    // A camera scan gives the full card link (…/membership/qr-verification?t=TOKEN); take the token from it.
    let c = card.trim();
    try { c = new URL(c).searchParams.get('t') ?? c; } catch { /* not a link */ }
    const m = await this.prisma.membership.findFirst({ where: { OR: [{ verifyToken: c }, { cardNumber: c.replace(/\s/g, '') }] }, include: { plan: { select: { name: true, tier: true } }, user: { select: { id: true, deactivatedAt: true, disabledAt: true, deletedAt: true } } } });
    if (m) return m;
    const fc = await this.prisma.familyCard.findFirst({ where: { OR: [{ verifyToken: c }, { cardNumber: c.replace(/\s/g, '') }] }, select: { id: true } });
    if (fc) throw new BadRequestException('Family cards can’t be used at kiosks yet. The family member needs their own HNW account and card.');
    return null;
  }

  async startSession(user: AuthUser, input: z.infer<typeof sessionStartSchema>) {
    const k = await this.liveKiosk(user, input.kioskId);
    const m = await this.memberByCard(input.card);
    await this.audit.log({ actorUserId: user.id, action: 'kiosk.card_scanned', entityType: 'Membership', entityId: m?.id ?? null, orgId: k.orgId, metadata: { found: !!m } });
    if (!m || m.user.deactivatedAt || m.user.disabledAt || m.user.deletedAt) throw new NotFoundException('Card not recognised');
    const now = new Date();
    if (m.status !== 'ACTIVE' || !m.endsAt || m.endsAt <= now) throw new BadRequestException('This membership is not active. You can sell a new membership instead.');
    if (m.userId === user.id) throw new ForbiddenException('You can’t screen yourself on your own operator account');
    const existing = await this.prisma.kioskSession.findFirst({ where: { kioskId: k.id, userId: m.userId, status: 'OPEN' } });
    if (existing) return this.session(user, existing.id);
    const s = await this.prisma.$transaction(async (tx) => {
      const code = `HNW-KV-${String(await nextSequence(tx, 'kiosk-visit')).padStart(6, '0')}`;
      const s = await tx.kioskSession.create({ data: { code, kioskId: k.id, userId: m.userId, membershipId: m.id, holderMasked: maskName(m.holderName), operatorUserId: user.id, consentAt: now, isDemo: k.isDemo } });
      await tx.consentRecord.create({ data: { userId: m.userId, purpose: 'KIOSK_SCREENING', granted: true, version: 'kiosk-v1', source: `kiosk:${k.code}` } });
      await this.audit.log({ actorUserId: user.id, action: 'kiosk.session_started', entityType: 'KioskSession', entityId: s.id, orgId: k.orgId }, tx);
      return s;
    });
    return this.session(user, s.id);
  }

  private async sessionFor(user: AuthUser, id: string, min: OrgRole = 'STAFF') {
    const s = await this.prisma.kioskSession.findUnique({ where: { id }, include: { kiosk: true, measurements: { orderBy: { takenAt: 'asc' }, include: { device: { select: { type: true, make: true, model: true, serialNumber: true } } } }, referral: true } });
    if (!s) throw new NotFoundException('Visit not found');
    requireOrgRole(user, s.kiosk.orgId, min);
    return s;
  }

  private readings(ms: Array<{ id: string; type: string; valuesCipher: string; flag: string; takenAt: Date; device?: { type: string; make: string; model: string; serialNumber: string } }>) {
    const out = ms.map((x) => {
      const v = decryptJson<MeasurementValues>(x.valuesCipher);
      const r = classifyReading(v);
      return { id: x.id, type: x.type as MeasurementType, values: v, display: formatReading(v), flag: x.flag as ReadingFlag, label: r.label, advice: r.advice, takenAt: x.takenAt, device: x.device ? `${x.device.make} ${x.device.model}` : undefined };
    });
    const lastOf = (t: MeasurementType) => [...out].reverse().find((r) => r.type === t)?.values;
    const w = lastOf('WEIGHT'); const h = lastOf('HEIGHT');
    const bmi = w && h && w.type === 'WEIGHT' && h.type === 'HEIGHT' ? bmiResult(w.kg, h.cm) : null;
    return { readings: out, bmi };
  }

  /** Operator view of a visit. Readings are shown only while the visit is open or for a few hours after, to go through with the member. */
  async session(user: AuthUser, id: string) {
    const s = await this.sessionFor(user, id);
    const visible = s.status === 'OPEN' || (s.completedAt && Date.now() - s.completedAt.getTime() < OPERATOR_VIEW_MS);
    if (visible) await this.audit.log({ actorUserId: user.id, action: 'kiosk.session_viewed', entityType: 'KioskSession', entityId: s.id, orgId: s.kiosk.orgId });
    const r = visible ? this.readings(s.measurements) : null;
    const devs = (await this.devicesOf([s.kioskId])).map((d) => this.presentDevice(d));
    const flags = r ? [...r.readings.map((x) => ({ type: x.type, flag: x.flag })), ...(r.bmi ? [{ type: 'WEIGHT' as MeasurementType, flag: r.bmi.flag }] : [])] : [];
    return {
      id: s.id, code: s.code, status: s.status, holder: s.holderMasked, kiosk: { id: s.kiosk.id, name: s.kiosk.name, code: s.kiosk.code }, startedAt: s.startedAt, completedAt: s.completedAt, consentAt: s.consentAt,
      visible: !!visible, readings: r?.readings ?? [], bmi: r?.bmi ?? null, readingCount: s.measurements.length,
      suggestion: visible ? suggestReferral(flags) : null,
      referral: s.referral ? { specialty: s.referral.specialty, specialtyLabel: specialtyLabel(s.referral.specialty), urgency: s.referral.urgency, reasons: s.referral.reasons, status: s.referral.status, createdAt: s.referral.createdAt } : null,
      devices: devs.map((d) => ({ id: d.id, type: d.type, make: d.make, model: d.model, serialNumber: d.serialNumber, problems: d.problems })),
      note: SCREENING_NOTE,
    };
  }

  async sessions(user: AuthUser, orgId: string, q: { status?: string }) {
    await this.operator(user, orgId, 'VIEWER', true);
    const rows = await this.prisma.kioskSession.findMany({
      where: { kiosk: { orgId }, ...(q.status ? { status: q.status } : {}) },
      include: { kiosk: { select: { name: true } }, referral: { select: { urgency: true, status: true } }, measurements: { select: { flag: true } } },
      orderBy: { startedAt: 'desc' }, take: 100,
    });
    return rows.map((s) => ({
      id: s.id, code: s.code, status: s.status, holder: s.holderMasked, kiosk: s.kiosk.name, startedAt: s.startedAt, completedAt: s.completedAt, feePaise: s.feePaise,
      readings: s.measurements.length, attention: s.measurements.filter((m) => m.flag !== 'NORMAL').length, referral: s.referral,
    }));
  }

  async measure(user: AuthUser, sessionId: string, input: z.infer<typeof kioskMeasurementSchema>) {
    const s = await this.sessionFor(user, sessionId);
    if (s.status !== 'OPEN') throw new BadRequestException('This visit is closed');
    await this.liveKiosk(user, s.kioskId);
    const d = await this.prisma.kioskDevice.findUnique({ where: { id: input.deviceId }, include: { checks: { orderBy: { checkedAt: 'desc' }, take: 1 } } });
    if (!d || d.kioskId !== s.kioskId) throw new NotFoundException('Device not found at this kiosk');
    if (MEASUREMENT_DEVICE[input.values.type] !== d.type) throw new BadRequestException('This device can’t take that reading');
    const problems = this.presentDevice(d).problems;
    if (problems.length) throw new BadRequestException(`This device can’t be used now: ${problems.join(', ').toLowerCase()}.`);
    if (s.measurements.length >= 20) throw new BadRequestException('Too many readings in one visit');
    const r = classifyReading(input.values);
    const now = new Date();
    const m = await this.prisma.$transaction(async (tx) => {
      const m = await tx.kioskMeasurement.create({ data: { sessionId, userId: s.userId, deviceId: d.id, type: input.values.type, valuesCipher: encryptJson(input.values), flag: r.flag, takenAt: now } });
      if (input.values.type === 'WEIGHT') await tx.bodyMeasurement.create({ data: { userId: s.userId, measuredOn: now, weightKg: input.values.kg, source: 'KIOSK' } });
      await this.audit.log({ actorUserId: user.id, action: 'kiosk.reading_taken', entityType: 'KioskSession', entityId: sessionId, orgId: s.kiosk.orgId, metadata: { type: input.values.type, flag: r.flag } }, tx);
      return m;
    });
    return { id: m.id, type: m.type, display: formatReading(input.values), ...r };
  }

  async deleteReading(user: AuthUser, sessionId: string, readingId: string) {
    const s = await this.sessionFor(user, sessionId);
    if (s.status !== 'OPEN') throw new BadRequestException('Readings can only be removed while the visit is open');
    const m = s.measurements.find((x) => x.id === readingId);
    if (!m) throw new NotFoundException('Reading not found');
    await this.prisma.kioskMeasurement.delete({ where: { id: readingId } });
    await this.audit.log({ actorUserId: user.id, action: 'kiosk.reading_removed', entityType: 'KioskSession', entityId: sessionId, orgId: s.kiosk.orgId, metadata: { type: m.type } });
    return { ok: true };
  }

  /** Suggests a doctor. The member chooses whether and where to book; the operator never books or diagnoses. */
  async refer(user: AuthUser, sessionId: string, input: z.infer<typeof referralSchema>) {
    const s = await this.sessionFor(user, sessionId);
    if (!s.measurements.length) throw new BadRequestException('Take at least one reading first');
    if (s.referral) throw new ConflictException('A doctor suggestion has already been made for this visit');
    if (s.status === 'CANCELLED') throw new BadRequestException('This visit was cancelled');
    const r = this.readings(s.measurements);
    const reasons = [...new Set(r.readings.filter((x) => x.flag !== 'NORMAL').map((x) => x.type))];
    if (r.bmi && r.bmi.flag !== 'NORMAL' && !reasons.includes('WEIGHT')) reasons.push('WEIGHT');
    if (!reasons.length && input.urgency !== 'ROUTINE') throw new BadRequestException('All readings are in the usual range; only a routine check-up can be suggested.');
    if (r.readings.some((x) => x.flag === 'URGENT') && input.urgency !== 'URGENT') throw new BadRequestException('A reading needs urgent attention: send the member to emergency care.');
    const ref = await this.prisma.kioskReferral.create({ data: { sessionId, userId: s.userId, specialty: input.specialty, urgency: input.urgency, reasons, noteCipher: input.note ? encryptJson(input.note) : null } });
    await this.audit.log({ actorUserId: user.id, action: 'kiosk.referral_suggested', entityType: 'KioskSession', entityId: sessionId, orgId: s.kiosk.orgId, metadata: { urgency: input.urgency, specialty: input.specialty } });
    const body = input.urgency === 'URGENT'
      ? `A reading at ${s.kiosk.name} needs urgent attention. Please seek emergency care now, or call 108.`
      : `After your kiosk check at ${s.kiosk.name}, the operator suggests seeing a ${specialtyLabel(input.specialty)} doctor ${input.urgency === 'SOON' ? 'within a few days' : 'at your next check-up'}. You choose where and when.`;
    await this.notify.notifyUsers([s.userId], input.urgency === 'URGENT' ? 'Kiosk reading needs urgent attention' : 'Doctor suggested after your kiosk check', body, '/kiosk-visits');
    return ref;
  }

  async complete(user: AuthUser, sessionId: string) {
    const s = await this.sessionFor(user, sessionId);
    if (s.status !== 'OPEN') throw new BadRequestException('This visit is already closed');
    if (!s.measurements.length) throw new BadRequestException('Take at least one reading, or cancel the visit');
    const r = this.readings(s.measurements);
    if (r.readings.some((x) => x.flag === 'URGENT') && !s.referral) throw new BadRequestException('A reading needs urgent attention. Record the emergency advice under Doctor referral before closing.');
    const fees = await this.fees();
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "KioskSession" WHERE "id" = ${s.id} FOR UPDATE`;
      // One paid visit per member per kiosk per day, so repeat visits can't be used to earn fees.
      const paid = await tx.kioskSession.count({ where: { kioskId: s.kioskId, userId: s.userId, feePaise: { gt: 0 }, completedAt: { gte: istDayStart(now) } } });
      const fee = paid ? 0 : fees.sessionFeePaise;
      const n = await tx.kioskSession.updateMany({ where: { id: s.id, status: 'OPEN' }, data: { status: 'COMPLETED', completedAt: now, feePaise: fee } });
      if (n.count !== 1) throw new ConflictException('This visit was closed by someone else');
      if (fee) await this.ledger.post(tx, { kind: 'KIOSK_SCREENING_FEE', memo: `${s.code} screening visit at ${s.kiosk.code}`, entries: [
        { account: KIOSK_ACCOUNTS.SCREENING_FEES, debitPaise: fee },
        { account: KIOSK_ACCOUNTS.PAYABLE, orgId: s.kiosk.orgId, creditPaise: fee },
      ] });
      await this.audit.log({ actorUserId: user.id, action: 'kiosk.session_completed', entityType: 'KioskSession', entityId: s.id, orgId: s.kiosk.orgId, metadata: { readings: s.measurements.length, feePaise: fee } }, tx);
    });
    const attention = r.readings.filter((x) => x.flag !== 'NORMAL').length + (r.bmi && r.bmi.flag !== 'NORMAL' ? 1 : 0);
    await this.notify.notifyUsers([s.userId], 'Your kiosk readings are saved', `${s.measurements.length} reading${s.measurements.length > 1 ? 's' : ''} from ${s.kiosk.name}${attention ? `, ${attention} outside the usual range` : ', all in the usual range'}. Only you can see them.`, '/kiosk-visits');
    return this.session(user, s.id);
  }

  async cancel(user: AuthUser, sessionId: string) {
    const s = await this.sessionFor(user, sessionId);
    if (s.status !== 'OPEN') throw new BadRequestException('This visit is already closed');
    await this.prisma.$transaction(async (tx) => {
      await tx.kioskMeasurement.deleteMany({ where: { sessionId } });
      await tx.kioskSession.update({ where: { id: sessionId }, data: { status: 'CANCELLED', completedAt: new Date() } });
      await this.audit.log({ actorUserId: user.id, action: 'kiosk.session_cancelled', entityType: 'KioskSession', entityId: sessionId, orgId: s.kiosk.orgId }, tx);
    });
    return { ok: true };
  }

  /* ================================================================ membership sale */

  async sell(user: AuthUser, input: z.infer<typeof kioskSaleSchema>) {
    const k = await this.liveKiosk(user, input.kioskId);
    const prior = await this.prisma.kioskSale.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (prior) throw new ConflictException('This sale was already completed. Start a new sale for another buyer.');
    const plan = await this.prisma.membershipPlan.findUnique({ where: { tier: input.tier as MembershipTier } });
    if (!plan || plan.status !== 'ACTIVE') throw new BadRequestException('This plan can’t be sold yet');
    const fees = await this.fees();
    const q = voucherQuote(plan.pricePaise, plan.gstRateBps, 1, 0);
    const charge = await this.gateway.charge({ amountPaise: q.totalPaise, currency: 'INR', idempotencyKey: `ks_${input.idempotencyKey}`, description: `${plan.name} membership at ${k.code}`, simulateFailure: input.simulateFailure });
    if (charge.status === 'FAILED') throw new BadRequestException(charge.failureReason ?? 'Payment failed. No money was taken; try again.');
    const code = newVoucherCode();
    const commission = saleCommission(q.basePaise, fees);
    const sale = await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const seq = await nextSequence(tx, 'voucher-order');
      const oc = `HNW-VO-${String(seq).padStart(6, '0')}`;
      const fy = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
      const invoiceNumber = `HNW/VO/${fy}-${String((fy + 1) % 100).padStart(2, '0')}/${String(await nextSequence(tx, `voucher-invoice-${fy}`)).padStart(6, '0')}`;
      const o = await tx.voucherOrder.create({ data: {
        code: oc, buyerOrgId: k.orgId, buyerUserId: user.id, planId: plan.id, quantity: 1, unitPaise: q.unitPaise, discountBps: 0, discountPaise: 0, basePaise: q.basePaise,
        gstRateBps: q.gstRateBps, gstPaise: q.gstPaise, totalPaise: q.totalPaise, idempotencyKey: `kiosk_${input.idempotencyKey}`, status: 'SUCCEEDED', gateway: this.gateway.name,
        gatewayRef: charge.gatewayRef, paidAt: now, invoiceNumber, isDemo: k.isDemo,
      } });
      const v = await tx.membershipVoucher.create({ data: {
        reference: oc.replace('HNW-VO-', 'HNW-GV-') + '-0001', orderId: o.id, orgId: k.orgId, planId: plan.id, purpose: 'KIOSK', status: 'ASSIGNED', basePaise: q.basePaise,
        codeHash: sha256(code), codeLast4: code.slice(-4), codeIssuedAt: now, recipientName: input.buyerName, recipientPhoneCipher: encryptJson(input.buyerPhone),
        recipientMasked: maskPhone(input.buyerPhone), expiresAt: voucherExpiry(now), isDemo: k.isDemo,
      } });
      const sc = `HNW-KSL-${String(await nextSequence(tx, 'kiosk-sale')).padStart(6, '0')}`;
      const sale = await tx.kioskSale.create({ data: {
        code: sc, kioskId: k.id, orgId: k.orgId, operatorUserId: user.id, voucherOrderId: o.id, voucherId: v.id, tier: plan.tier, buyerName: input.buyerName,
        buyerPhoneCipher: encryptJson(input.buyerPhone), buyerMasked: maskPhone(input.buyerPhone), basePaise: q.basePaise, totalPaise: q.totalPaise, commissionPaise: commission,
        idempotencyKey: input.idempotencyKey, isDemo: k.isDemo,
      } });
      await this.ledger.post(tx, { kind: 'VOUCHER_SALE', memo: `${oc} ${plan.name} sold at kiosk ${k.code}`, entries: [
        { account: VOUCHER_ACCOUNTS.GATEWAY_CLEARING, debitPaise: q.totalPaise },
        { account: VOUCHER_ACCOUNTS.UNREDEEMED, creditPaise: q.basePaise },
        { account: VOUCHER_ACCOUNTS.GST_OUTPUT, creditPaise: q.gstPaise },
      ] });
      if (commission) await this.ledger.post(tx, { kind: 'KIOSK_SALE_COMMISSION', memo: `${sc} commission`, entries: [
        { account: KIOSK_ACCOUNTS.SALE_COMMISSION, debitPaise: commission },
        { account: KIOSK_ACCOUNTS.PAYABLE, orgId: k.orgId, creditPaise: commission },
      ] });
      await this.audit.log({ actorUserId: user.id, action: 'kiosk.membership_sold', entityType: 'KioskSale', entityId: sale.id, orgId: k.orgId, metadata: { tier: plan.tier, totalPaise: q.totalPaise } }, tx);
      return sale;
    });
    // The activation code is returned once and never stored in clear.
    return { id: sale.id, code: sale.code, plan: { tier: plan.tier, name: plan.name, durationMonths: plan.durationMonths }, totalPaise: q.totalPaise, gstPaise: q.gstPaise, activationCode: code, buyerMasked: sale.buyerMasked, expiresAt: voucherExpiry(new Date()) };
  }

  async sales(user: AuthUser, orgId: string) {
    await this.operator(user, orgId, 'VIEWER', true);
    const rows = await this.prisma.kioskSale.findMany({ where: { orgId }, include: { kiosk: { select: { name: true } } }, orderBy: { createdAt: 'desc' }, take: 100 });
    const vouchers = await this.prisma.membershipVoucher.findMany({ where: { id: { in: rows.map((r) => r.voucherId) } }, select: { id: true, status: true, redeemedAt: true, expiresAt: true } });
    const vm = new Map(vouchers.map((v) => [v.id, v]));
    return rows.map((r) => ({ id: r.id, code: r.code, kiosk: r.kiosk.name, tier: r.tier, buyerName: r.buyerName, buyerMasked: r.buyerMasked, totalPaise: r.totalPaise, commissionPaise: r.commissionPaise, createdAt: r.createdAt, activation: vm.get(r.voucherId) ?? null }));
  }

  /* ================================================================ earnings */

  private async earningsTotals(orgId: string) {
    const payable = await this.prisma.ledgerEntry.aggregate({ where: { account: KIOSK_ACCOUNTS.PAYABLE, orgId }, _sum: { creditPaise: true, debitPaise: true } });
    const paid = await this.prisma.kioskPayout.aggregate({ where: { orgId }, _sum: { grossPaise: true, netPaise: true, tdsPaise: true } });
    return { balancePaise: (payable._sum.creditPaise ?? 0) - (payable._sum.debitPaise ?? 0), paidGrossPaise: paid._sum.grossPaise ?? 0, paidNetPaise: paid._sum.netPaise ?? 0, tdsPaise: paid._sum.tdsPaise ?? 0 };
  }

  async earnings(user: AuthUser, orgId: string) {
    await this.operator(user, orgId, 'ADMIN', true);
    const since = new Date(); since.setMonth(since.getMonth() - 11); since.setDate(1); since.setHours(0, 0, 0, 0);
    const [sessions, sales, payouts] = await Promise.all([
      this.prisma.kioskSession.findMany({ where: { kiosk: { orgId }, status: 'COMPLETED', completedAt: { gte: since } }, select: { completedAt: true, feePaise: true } }),
      this.prisma.kioskSale.findMany({ where: { orgId, createdAt: { gte: since } }, select: { createdAt: true, commissionPaise: true } }),
      this.prisma.kioskPayout.findMany({ where: { orgId }, orderBy: { createdAt: 'desc' }, take: 50 }),
    ]);
    const months: Array<{ month: string; visits: number; visitFeesPaise: number; sales: number; commissionPaise: number }> = [];
    for (let i = 0; i < 12; i++) { const d = new Date(since); d.setMonth(since.getMonth() + i); months.push({ month: monthKey(d), visits: 0, visitFeesPaise: 0, sales: 0, commissionPaise: 0 }); }
    const at = (d: Date) => months.find((m) => m.month === monthKey(d));
    for (const s of sessions) { const m = at(s.completedAt!); if (m) { m.visits += 1; m.visitFeesPaise += s.feePaise; } }
    for (const s of sales) { const m = at(s.createdAt); if (m) { m.sales += 1; m.commissionPaise += s.commissionPaise; } }
    return {
      fees: await this.fees(), totals: await this.earningsTotals(orgId), months, payouts,
      note: 'You earn a flat fee per screening visit (one per member per kiosk per day) and a commission on memberships you sell. Nothing you earn depends on suggesting doctors. Bank payouts start once HNW connects its payout provider; until then payouts are recorded in HNW’s ledger.',
    };
  }

  /* ================================================================ maintenance */

  async tickets(user: AuthUser, orgId: string) {
    await this.operator(user, orgId, 'VIEWER', true);
    return this.prisma.kioskTicket.findMany({ where: { kiosk: { orgId } }, include: { kiosk: { select: { name: true, code: true } }, device: { select: { type: true, make: true, model: true, serialNumber: true } } }, orderBy: [{ status: 'asc' }, { createdAt: 'desc' }], take: 100 });
  }

  async raiseTicket(user: AuthUser, input: z.infer<typeof kioskTicketCreateSchema>) {
    const k = await this.kioskOf(user, input.kioskId, 'STAFF');
    if (input.deviceId) {
      const d = await this.prisma.kioskDevice.findUnique({ where: { id: input.deviceId } });
      if (!d || d.kioskId !== k.id) throw new NotFoundException('Device not found at this kiosk');
    }
    const t = await this.prisma.$transaction(async (tx) => {
      const code = `HNW-KT-${String(await nextSequence(tx, 'kiosk-ticket')).padStart(5, '0')}`;
      const t = await tx.kioskTicket.create({ data: { code, kioskId: k.id, deviceId: input.deviceId || null, category: input.category, description: input.description, raisedById: user.id } });
      if (input.deviceId && input.takeOutOfService) await tx.kioskDevice.update({ where: { id: input.deviceId }, data: { status: 'OUT_OF_SERVICE' } });
      await this.audit.log({ actorUserId: user.id, action: 'kiosk.ticket_raised', entityType: 'KioskTicket', entityId: t.id, orgId: k.orgId, metadata: { category: input.category } }, tx);
      return t;
    });
    return t;
  }

  async updateTicket(user: AuthUser, id: string, input: z.infer<typeof kioskTicketUpdateSchema>) {
    const t = await this.prisma.kioskTicket.findUnique({ where: { id }, include: { kiosk: true } });
    if (!t) throw new NotFoundException('Ticket not found');
    if (!isSupport(user)) requireOrgRole(user, t.kiosk.orgId, 'STAFF');
    if (t.status === 'RESOLVED') throw new BadRequestException('This ticket is already resolved');
    const u = await this.prisma.kioskTicket.update({ where: { id }, data: { status: input.status, resolution: input.resolution, resolvedAt: input.status === 'RESOLVED' ? new Date() : null } });
    await this.audit.log({ actorUserId: user.id, action: 'kiosk.ticket_updated', entityType: 'KioskTicket', entityId: id, orgId: t.kiosk.orgId, metadata: { status: input.status } });
    return u;
  }

  /* ================================================================ member */

  async myVisits(user: AuthUser) {
    const rows = await this.prisma.kioskSession.findMany({ where: { userId: user.id, status: 'COMPLETED' }, include: { kiosk: { select: { name: true, city: true, code: true } }, measurements: { orderBy: { takenAt: 'asc' } }, referral: true }, orderBy: { completedAt: 'desc' }, take: 50 });
    return {
      note: SCREENING_NOTE,
      visits: rows.map((s) => {
        const r = this.readings(s.measurements);
        return {
          id: s.id, code: s.code, kiosk: s.kiosk, completedAt: s.completedAt, readings: r.readings.map(({ device: _d, ...x }) => x), bmi: r.bmi,
          referral: s.referral ? { specialty: s.referral.specialty, specialtyLabel: specialtyLabel(s.referral.specialty), urgency: s.referral.urgency, status: s.referral.status, note: s.referral.noteCipher ? decryptJson<string>(s.referral.noteCipher) : null } : null,
        };
      }),
    };
  }

  async dismissReferral(user: AuthUser, sessionId: string, status: 'BOOKED' | 'DISMISSED') {
    const r = await this.prisma.kioskReferral.findUnique({ where: { sessionId } });
    if (!r || r.userId !== user.id) throw new NotFoundException('Suggestion not found');
    return this.prisma.kioskReferral.update({ where: { sessionId }, data: { status } });
  }

  /* ================================================================ HNW admin */

  async adminOverview(user: AuthUser) {
    const now = new Date();
    const [kiosks, tickets, ops] = await Promise.all([
      this.prisma.kiosk.findMany({ include: { org: { select: { id: true, displayName: true, verificationStatus: true, isDemo: true } }, _count: { select: { sessions: { where: { status: 'COMPLETED' } }, sales: true } } }, orderBy: [{ status: 'asc' }, { createdAt: 'asc' }] }),
      this.prisma.kioskTicket.findMany({ where: { status: { not: 'RESOLVED' } }, include: { kiosk: { select: { name: true, code: true } }, device: { select: { type: true, serialNumber: true } } }, orderBy: { createdAt: 'asc' }, take: 50 }),
      this.prisma.organization.findMany({ where: { type: 'KIOSK_OPERATOR' }, select: { id: true, displayName: true, verificationStatus: true } }),
    ]);
    const devs = (await this.devicesOf(kiosks.map((k) => k.id))).map((d) => this.presentDevice(d, now));
    const balances = await Promise.all(ops.map(async (o) => ({ ...o, ...(await this.earningsTotals(o.id)) })));
    await this.audit.log({ actorUserId: user.id, action: 'admin.kiosks_viewed', entityType: 'Kiosk', entityId: 'ALL' });
    return {
      fees: await this.fees(),
      kiosks: kiosks.map((k) => {
        const kd = devs.filter((d) => d.kioskId === k.id);
        return { id: k.id, code: k.code, name: k.name, city: k.city, state: k.state, status: k.status, reviewNote: k.reviewNote, createdAt: k.createdAt, isDemo: k.isDemo, org: k.org, visits: k._count.sessions, sales: k._count.sales, devices: kd.length, devicesReady: kd.filter((d) => !d.problems.length).length, calibrationOverdue: kd.filter((d) => d.calibrationDays < 0).length };
      }),
      tickets,
      operators: balances,
    };
  }

  async adminSetStatus(user: AuthUser, kioskId: string, status: 'ACTIVE' | 'SUSPENDED' | 'CLOSED', note?: string) {
    const k = await this.prisma.kiosk.findUnique({ where: { id: kioskId }, include: { org: true } });
    if (!k) throw new NotFoundException('Kiosk not found');
    if (status === 'ACTIVE') {
      if (k.org.verificationStatus !== 'VERIFIED') throw new BadRequestException('Verify the operator’s business first under Partner approval');
      const devs = await this.prisma.kioskDevice.count({ where: { kioskId, status: 'ACTIVE', calibrationDueAt: { gt: new Date() } } });
      if (!devs) throw new BadRequestException('The kiosk needs at least one registered, calibrated device before it can go live');
    }
    if (status !== 'ACTIVE' && (!note || note.trim().length < 5)) throw new BadRequestException('Give a reason');
    const u = await this.prisma.kiosk.update({ where: { id: kioskId }, data: { status, reviewNote: note ?? null, ...(status === 'ACTIVE' ? { approvedAt: new Date(), approvedById: user.id } : {}) } });
    await this.audit.log({ actorUserId: user.id, action: 'admin.kiosk_status', entityType: 'Kiosk', entityId: kioskId, orgId: k.orgId, metadata: { from: k.status, to: status, note } });
    await this.notify.notifyOrg(k.orgId, status === 'ACTIVE' ? 'Kiosk approved' : 'Kiosk status changed', status === 'ACTIVE' ? `${k.name} is live. Do the device checks each morning before screening.` : `${k.name} is now ${status.toLowerCase()}: ${note}`, '/portal/kiosk/operator-overview');
    return u;
  }

  async adminSetFees(user: AuthUser, input: z.infer<typeof kioskFeesSchema>) {
    const before = await this.fees();
    await this.prisma.platformSetting.upsert({ where: { key: FEES_KEY }, create: { key: FEES_KEY, value: input, updatedById: user.id }, update: { value: input, updatedById: user.id } });
    await this.audit.log({ actorUserId: user.id, action: 'admin.kiosk_fees', entityType: 'PlatformSetting', entityId: FEES_KEY, metadata: { before, after: input } });
    return this.fees();
  }

  /** Records a payout of everything owed to an operator, less TDS on commission (s.194H). */
  async adminPayout(user: AuthUser, orgId: string, reference?: string) {
    const org = await this.prisma.organization.findUnique({ where: { id: orgId } });
    if (!org || org.type !== 'KIOSK_OPERATOR') throw new NotFoundException('Kiosk operator not found');
    const fees = await this.fees();
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Organization" WHERE "id" = ${orgId} FOR UPDATE`;
      const bal = await tx.ledgerEntry.aggregate({ where: { account: KIOSK_ACCOUNTS.PAYABLE, orgId }, _sum: { creditPaise: true, debitPaise: true } });
      const gross = (bal._sum.creditPaise ?? 0) - (bal._sum.debitPaise ?? 0);
      if (gross <= 0) throw new BadRequestException('Nothing is owed to this operator');
      const split = payoutSplit(gross, fees);
      const code = `HNW-KP-${String(await nextSequence(tx, 'kiosk-payout')).padStart(5, '0')}`;
      const p = await tx.kioskPayout.create({ data: { code, orgId, ...split, reference: reference || `TEST-${randomBytes(4).toString('hex').toUpperCase()}`, createdById: user.id, isDemo: org.isDemo } });
      await this.ledger.post(tx, { kind: 'KIOSK_PAYOUT', memo: `${code} payout to ${org.displayName}`, entries: [
        { account: KIOSK_ACCOUNTS.PAYABLE, orgId, debitPaise: split.grossPaise },
        { account: KIOSK_ACCOUNTS.TDS_194H, creditPaise: split.tdsPaise },
        { account: KIOSK_ACCOUNTS.CLEARING, creditPaise: split.netPaise },
      ] });
      await this.audit.log({ actorUserId: user.id, action: 'admin.kiosk_payout', entityType: 'KioskPayout', entityId: p.id, orgId, metadata: split }, tx);
      await this.notify.notifyOrg(orgId, 'Payout recorded', `${code}: ₹${(split.netPaise / 100).toFixed(2)} after TDS.`, '/portal/kiosk/earnings', tx);
      return p;
    });
  }
}
