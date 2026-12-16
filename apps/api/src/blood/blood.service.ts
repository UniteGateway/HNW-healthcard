import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { BloodComponent, BloodGroup, BloodRequestStatus, OrgRole, Prisma } from '@prisma/client';
import { z } from 'zod';
import {
  DONOR_RULES,
  REQUEST_STATUSES,
  ORG_REQUIRED_CREDENTIALS,
  SCREENING_QUESTIONS,
  BLOOD_COMPONENTS,
  BLOOD_GROUPS,
  compatibleGroups,
  donorBadges,
  donorCanHelp,
  evaluateCredentials,
  nextEligibleDate,
  screenDonor,
  testsClear,
  unitExpiry,
  type BloodRequestInput,
  type DonationKind,
  type DonorFacts,
  type DonorRegistrationInput,
  type ScreeningKey,
  appointmentSchema,
  bloodBankProfileSchema,
  bloodDriveSchema,
  donationRecordSchema,
  testResultSchema,
} from '@hnw/validation';
import { PrismaService, Tx } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { NotificationsService } from '../common/notifications.service';
import { nextSequence } from '../common/counters';
import { decryptJson, encryptJson } from '../common/crypto';
import { requireOrgRole, isSupport } from '../common/access';
import type { AuthUser } from '../common/auth.decorators';

const DAY = 86_400_000;
const HOUR = 3_600_000;
const pad = (n: number, w = 6) => String(n).padStart(w, '0');
const initials = (name: string) => name.split(/\s+/).filter(Boolean).map((w) => w[0]!.toUpperCase()).slice(0, 3).join('.') + '.';
const maskPhone = (p: string) => `••••••${p.replace(/\D/g, '').slice(-4)}`;
/** Approximate volume of each component prepared from one bag. */
const COMPONENT_ML: Record<BloodComponent, (bag: number) => number> = {
  WHOLE_BLOOD: (b) => b, PRBC: (b) => (b === 450 ? 280 : 220), FFP: (b) => (b === 450 ? 220 : 180), PLATELETS: () => 60, CRYO: () => 20,
};
const COMPONENT_ABBR: Record<BloodComponent, string> = { WHOLE_BLOOD: 'WB', PRBC: 'RC', FFP: 'FP', PLATELETS: 'PL', CRYO: 'CR' };

type AppointmentInput = z.infer<typeof appointmentSchema>;
type ProfileInput = z.infer<typeof bloodBankProfileSchema>;
type DriveInput = z.infer<typeof bloodDriveSchema>;
type RecordInput = z.infer<typeof donationRecordSchema>;
type TestInput = z.infer<typeof testResultSchema>;

interface PatientDetails { name: string; age: number; hospitalName: string; doctorName: string; requisitionRef: string; contactPhone: string }

@Injectable()
export class BloodService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
  ) {}

  /* ================================================================== shared */

  private async bank(user: AuthUser, orgId: string, min: OrgRole, adminRead = false) {
    requireOrgRole(user, orgId, min, { adminRead });
    const org = await this.prisma.organization.findUnique({ where: { id: orgId }, include: { bloodBankProfile: true } });
    if (!org || org.type !== 'BLOOD_BANK') throw new NotFoundException('Blood centre not found');
    return org;
  }

  private async touch(tx: Tx, orgId: string) {
    await tx.bloodBankProfile.upsert({ where: { orgId }, create: { orgId, stockUpdatedAt: new Date() }, update: { stockUpdatedAt: new Date() } });
  }

  /** Expire out-of-date units and stale requests. Runs on read until a scheduled worker exists. */
  async expireDue(orgId?: string) {
    const now = new Date();
    const where = orgId ? { orgId } : {};
    const units = await this.prisma.bloodUnit.updateMany({ where: { ...where, status: { in: ['AVAILABLE', 'QUARANTINE'] }, expiresAt: { lte: now } }, data: { status: 'EXPIRED' } });
    const stale = await this.prisma.bloodRequest.findMany({ where: { ...where, status: { in: ['SUBMITTED', 'ACCEPTED'] }, neededBy: { lt: new Date(now.getTime() - DAY) } }, select: { id: true, orgId: true, requesterId: true, code: true } });
    for (const r of stale) {
      await this.prisma.$transaction(async (tx) => {
        const n = await tx.bloodRequest.updateMany({ where: { id: r.id, status: { in: ['SUBMITTED', 'ACCEPTED'] } }, data: { status: 'EXPIRED', closedAt: now } });
        if (!n.count) return;
        await this.releaseUnits(tx, r.id);
        await this.touch(tx, r.orgId);
        await this.notify.notifyUsers([r.requesterId], 'Blood request closed', `Request ${r.code} has passed the date it was needed by and was closed. Raise a new request if blood is still needed.`, `/blood-bank/request-tracking?code=${r.code}`, tx);
      });
    }
    if (units.count && orgId) await this.prisma.bloodBankProfile.updateMany({ where: { orgId }, data: { stockUpdatedAt: now } });
    return { unitsExpired: units.count, requestsExpired: stale.length };
  }

  private async releaseUnits(tx: Tx, requestId: string) {
    const now = new Date();
    await tx.bloodUnit.updateMany({ where: { requestId, status: 'RESERVED', expiresAt: { gt: now } }, data: { status: 'AVAILABLE', requestId: null, reservedAt: null } });
    await tx.bloodUnit.updateMany({ where: { requestId, status: 'RESERVED' }, data: { status: 'EXPIRED', requestId: null, reservedAt: null } });
  }

  private licenceOk(o: { type: string; credentials: Array<{ type: string; status: string; expiresAt: Date | null }> }) {
    return evaluateCredentials(ORG_REQUIRED_CREDENTIALS.BLOOD_BANK, o.credentials as never, new Date());
  }

  /** Available, unexpired units by group and component. */
  private async stock(orgIds: string[]) {
    if (!orgIds.length) return new Map<string, Record<string, Record<string, number>>>();
    const rows = await this.prisma.bloodUnit.groupBy({ by: ['orgId', 'bloodGroup', 'component'], where: { orgId: { in: orgIds }, status: 'AVAILABLE', expiresAt: { gt: new Date() } }, _count: { _all: true } });
    const out = new Map<string, Record<string, Record<string, number>>>();
    for (const r of rows) {
      if (!r.bloodGroup) continue;
      const m = out.get(r.orgId) ?? {};
      (m[r.component] ??= {})[r.bloodGroup] = r._count._all;
      out.set(r.orgId, m);
    }
    return out;
  }

  private publicBank(o: { id: string; displayName: string; city: string; state: string; addressLine: string; pincode: string; isDemo: boolean; bloodBankProfile: { category: string; open24x7: boolean; hours: string | null; helpline: string | null; componentSeparation: boolean; apheresis: boolean; processingChargesPaise: unknown; stockUpdatedAt: Date | null } | null }) {
    const p = o.bloodBankProfile;
    return {
      id: o.id, name: o.displayName, city: o.city, state: o.state, address: [o.addressLine, o.city, o.pincode].filter(Boolean).join(', '), isDemo: o.isDemo,
      category: p?.category ?? 'PRIVATE', open24x7: p?.open24x7 ?? false, hours: p?.hours ?? null, helpline: p?.helpline ?? null,
      componentSeparation: p?.componentSeparation ?? false, apheresis: p?.apheresis ?? false,
      processingChargesPaise: (p?.processingChargesPaise ?? {}) as Record<string, number>, stockUpdatedAt: p?.stockUpdatedAt ?? null,
    };
  }

  private liveBanks(extra: Prisma.OrganizationWhereInput = {}) {
    return this.prisma.organization.findMany({
      where: { type: 'BLOOD_BANK', verificationStatus: 'VERIFIED', ...extra },
      include: { bloodBankProfile: true }, orderBy: { displayName: 'asc' },
    });
  }

  /* ================================================================== public */

  async directory(q: { city?: string; category?: string; open24x7?: string; q?: string }) {
    await this.expireDue();
    const orgs = await this.liveBanks({
      ...(q.city ? { city: { equals: q.city.trim(), mode: 'insensitive' } } : {}),
      ...(q.q ? { displayName: { contains: q.q.trim().slice(0, 60), mode: 'insensitive' } } : {}),
      ...(q.category || q.open24x7 === 'true' ? { bloodBankProfile: { ...(q.category ? { category: q.category } : {}), ...(q.open24x7 === 'true' ? { open24x7: true } : {}) } } : {}),
    });
    const stock = await this.stock(orgs.map((o) => o.id));
    const cities = await this.prisma.organization.groupBy({ by: ['city'], where: { type: 'BLOOD_BANK', verificationStatus: 'VERIFIED' }, _count: { _all: true }, orderBy: { city: 'asc' } });
    return {
      cities: cities.map((c) => ({ city: c.city, banks: c._count._all })),
      banks: orgs.map((o) => {
        const s = stock.get(o.id) ?? {};
        const total = Object.values(s).reduce((a, m) => a + Object.values(m).reduce((x, y) => x + y, 0), 0);
        return { ...this.publicBank(o), unitsAvailable: total };
      }),
    };
  }

  async availability(q: { group?: string; component?: string; city?: string }) {
    const group = BLOOD_GROUPS.includes(q.group as BloodGroup) ? (q.group as BloodGroup) : null;
    const component = BLOOD_COMPONENTS.includes(q.component as BloodComponent) ? (q.component as BloodComponent) : 'PRBC';
    if (!group) throw new BadRequestException('Choose the patient’s blood group');
    await this.expireDue();
    const orgs = await this.liveBanks(q.city ? { city: { equals: q.city.trim(), mode: 'insensitive' } } : {});
    const stock = await this.stock(orgs.map((o) => o.id));
    const groups = compatibleGroups(component, group);
    const rows = orgs.map((o) => {
      const s = stock.get(o.id)?.[component] ?? {};
      const exact = s[group] ?? 0;
      const compatible = groups.reduce((a, g) => a + (s[g] ?? 0), 0);
      return { ...this.publicBank(o), exact, compatible, byGroup: groups.map((g) => ({ group: g, units: s[g] ?? 0 })) };
    }).sort((a, b) => b.exact - a.exact || b.compatible - a.compatible || a.name.localeCompare(b.name));
    return { group, component, compatibleGroups: groups, banks: rows };
  }

  async bankPublic(id: string) {
    await this.expireDue(id);
    const o = await this.prisma.organization.findFirst({ where: { id, type: 'BLOOD_BANK', verificationStatus: 'VERIFIED' }, include: { bloodBankProfile: true } });
    if (!o) throw new NotFoundException('Blood centre not found');
    const s = (await this.stock([o.id])).get(o.id) ?? {};
    const drives = await this.prisma.bloodDrive.findMany({ where: { orgId: id, status: 'PUBLISHED', endsAt: { gt: new Date() } }, orderBy: { startsAt: 'asc' }, take: 5 });
    return { ...this.publicBank(o), stock: s, drives: drives.map((d) => this.drivePublic(d, o.displayName, 0)) };
  }

  private drivePublic(d: { id: string; title: string; venue: string; city: string; organiser: string | null; startsAt: Date; endsAt: Date; capacity: number; status: string; isDemo: boolean; orgId: string }, bank: string, booked: number) {
    return { id: d.id, title: d.title, venue: d.venue, city: d.city, organiser: d.organiser, startsAt: d.startsAt, endsAt: d.endsAt, capacity: d.capacity, seatsLeft: Math.max(0, d.capacity - booked), status: d.status, bank, bankId: d.orgId, isDemo: d.isDemo };
  }

  async drives(q: { city?: string }) {
    const rows = await this.prisma.bloodDrive.findMany({
      where: { status: 'PUBLISHED', endsAt: { gt: new Date() }, org: { verificationStatus: 'VERIFIED' }, ...(q.city ? { city: { equals: q.city.trim(), mode: 'insensitive' } } : {}) },
      include: { org: { select: { displayName: true } }, _count: { select: { appointments: { where: { status: { in: ['BOOKED', 'DONATED', 'DEFERRED'] } } } } } },
      orderBy: { startsAt: 'asc' }, take: 50,
    });
    return rows.map((d) => this.drivePublic(d, d.org.displayName, d._count.appointments));
  }

  /** Donation slots for a day at a blood centre, with places left. */
  async slots(orgId: string, date: string) {
    const o = await this.prisma.organization.findFirst({ where: { id: orgId, type: 'BLOOD_BANK', verificationStatus: 'VERIFIED' }, include: { bloodBankProfile: true } });
    if (!o) throw new NotFoundException('Blood centre not found');
    const p = o.bloodBankProfile ?? { slotMinutes: 30, donorsPerSlot: 4, openHour: 9, closeHour: 17 };
    const day = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : new Date().toISOString().slice(0, 10);
    // Slots are in India time (UTC+5:30).
    const start = new Date(`${day}T00:00:00+05:30`);
    const out: Array<{ startsAt: Date; left: number }> = [];
    const booked = await this.prisma.bloodAppointment.groupBy({ by: ['startsAt'], where: { orgId, driveId: null, status: { in: ['BOOKED', 'DONATED', 'DEFERRED'] }, startsAt: { gte: start, lt: new Date(start.getTime() + DAY) } }, _count: { _all: true } });
    const taken = new Map(booked.map((b) => [b.startsAt.getTime(), b._count._all]));
    const now = Date.now();
    for (let m = p.openHour * 60; m + p.slotMinutes <= p.closeHour * 60; m += p.slotMinutes) {
      const t = new Date(start.getTime() + m * 60_000);
      if (t.getTime() < now + HOUR) continue;
      out.push({ startsAt: t, left: Math.max(0, p.donorsPerSlot - (taken.get(t.getTime()) ?? 0)) });
    }
    return { date: day, slotMinutes: p.slotMinutes, slots: out };
  }

  /* ================================================================== donor */

  private async donorOf(userId: string) {
    return this.prisma.bloodDonor.findUnique({ where: { userId }, include: { user: { select: { name: true, dateOfBirth: true, sex: true } } } });
  }

  private async facts(donor: { id: string; weightKg: number; deferredUntil: Date | null; deferredPermanently: boolean; user: { dateOfBirth: Date | null; sex: string | null } }): Promise<DonorFacts & { permanent: boolean }> {
    const [wb, ap, count] = await Promise.all([
      this.prisma.bloodDonation.findFirst({ where: { donorId: donor.id, kind: 'WHOLE_BLOOD' }, orderBy: { donatedAt: 'desc' }, select: { donatedAt: true } }),
      this.prisma.bloodDonation.findFirst({ where: { donorId: donor.id, kind: 'APHERESIS' }, orderBy: { donatedAt: 'desc' }, select: { donatedAt: true } }),
      this.prisma.bloodDonation.count({ where: { donorId: donor.id } }),
    ]);
    return {
      dateOfBirth: donor.user.dateOfBirth, sex: donor.user.sex, weightKg: donor.weightKg,
      lastWholeBloodAt: wb?.donatedAt ?? null, lastApheresisAt: ap?.donatedAt ?? null, donatedBefore: count > 0,
      deferredUntil: donor.deferredUntil, permanent: donor.deferredPermanently,
    };
  }

  async donorMe(user: AuthUser) {
    const d = await this.donorOf(user.id);
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { name: true, dateOfBirth: true, sex: true, city: true } });
    if (!d) return { registered: false as const, prefill: { name: u.name, dateOfBirth: u.dateOfBirth, sex: u.sex, city: u.city } };
    const f = await this.facts(d);
    const [donations, appointments] = await Promise.all([
      this.prisma.bloodDonation.findMany({ where: { donorId: d.id }, orderBy: { donatedAt: 'desc' }, include: { org: { select: { displayName: true, city: true } }, drive: { select: { title: true } } } }),
      this.prisma.bloodAppointment.findMany({ where: { donorId: d.id }, orderBy: { startsAt: 'desc' }, take: 20, include: { org: { select: { displayName: true, city: true } }, drive: { select: { title: true, venue: true } } } }),
    ]);
    const now = new Date();
    return {
      registered: true as const,
      donor: {
        donorCode: d.donorCode, name: u.name, bloodGroup: d.bloodGroup, groupConfirmed: !!d.groupConfirmedAt, weightKg: d.weightKg, city: d.city,
        dateOfBirth: u.dateOfBirth, sex: u.sex, availableForAlerts: d.availableForAlerts, isDemo: d.isDemo,
        screening: d.screenedAt ? { at: d.screenedAt, outcome: d.screeningOutcome, until: d.screeningUntil } : null,
        permanentlyDeferred: d.deferredPermanently,
        nextEligible: { WHOLE_BLOOD: nextEligibleDate(f, 'WHOLE_BLOOD'), APHERESIS: nextEligibleDate(f, 'APHERESIS') },
        canBookNow: !d.deferredPermanently && (nextEligibleDate(f, 'WHOLE_BLOOD') ?? now) <= now,
      },
      donations: donations.map((x) => ({
        id: x.id, bagNumber: x.bagNumber, kind: x.kind, volumeMl: x.volumeMl, donatedAt: x.donatedAt, bank: x.org.displayName, city: x.org.city, drive: x.drive?.title ?? null,
        // Reactive results are never shown in the app; the donor is asked to contact the centre.
        result: x.testStatus === 'PENDING' ? 'PENDING' : x.testStatus === 'CLEAR' ? 'CLEAR' : 'CONTACT_CENTRE', isDemo: x.isDemo,
      })),
      appointments: appointments.map((a) => ({ id: a.id, code: a.code, startsAt: a.startsAt, kind: a.kind, status: a.status, bank: a.org.displayName, bankId: a.orgId, city: a.org.city, drive: a.drive ? `${a.drive.title} · ${a.drive.venue}` : null, upcoming: a.status === 'BOOKED' && a.startsAt > now })),
      recognition: { donations: donations.length, badges: donorBadges(donations.length), cleared: donations.filter((x) => x.testStatus === 'CLEAR').length },
    };
  }

  async registerDonor(user: AuthUser, input: DonorRegistrationInput) {
    const dob = new Date(input.dateOfBirth);
    if (dob > new Date()) throw new BadRequestException('Date of birth can’t be in the future');
    return this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { dateOfBirth: dob, sex: input.sex } });
      const existing = await tx.bloodDonor.findUnique({ where: { userId: user.id } });
      const data = { weightKg: input.weightKg, city: input.city.trim(), availableForAlerts: input.availableForAlerts, ...(existing?.groupConfirmedAt ? {} : { bloodGroup: input.bloodGroup }) };
      const d = existing
        ? await tx.bloodDonor.update({ where: { id: existing.id }, data })
        : await tx.bloodDonor.create({ data: { ...data, userId: user.id, donorCode: `HNW-BD-${pad(await nextSequence(tx, 'blood-donor'))}`, consentAt: new Date() } });
      if (!existing) await tx.consentRecord.create({ data: { userId: user.id, purpose: 'BLOOD_DONOR', granted: true, version: 'blood-donor-v1', source: 'blood-bank/donor-registration' } });
      await this.audit.log({ actorUserId: user.id, action: existing ? 'blood.donor_updated' : 'blood.donor_registered', entityType: 'BloodDonor', entityId: d.id }, tx);
      return { donorCode: d.donorCode };
    });
  }

  async screen(user: AuthUser, kind: DonationKind, answers: Record<string, boolean>) {
    const d = await this.donorOf(user.id);
    if (!d) throw new NotFoundException('Register as a donor first');
    const keys = new Set<string>(SCREENING_QUESTIONS.map((q) => q.key));
    const clean = Object.fromEntries(Object.entries(answers).filter(([k]) => keys.has(k))) as Partial<Record<ScreeningKey, boolean>>;
    const f = await this.facts(d);
    const now = new Date();
    const r = f.permanent ? { outcome: 'NOT_ELIGIBLE' as const, until: null, reasons: ['The blood centre has advised you not to donate. Please speak to them for details.'] } : screenDonor(f, clean, now, kind);
    await this.prisma.bloodDonor.update({ where: { id: d.id }, data: { screenedAt: now, screeningOutcome: r.outcome, screeningUntil: r.until, screeningCipher: encryptJson({ kind, answers: clean }) } });
    return { ...r, kind, note: 'This is guidance only. A doctor at the blood centre checks your haemoglobin, blood pressure and health on the day and makes the final decision.' };
  }

  async book(user: AuthUser, input: AppointmentInput) {
    const d = await this.donorOf(user.id);
    if (!d) throw new NotFoundException('Register as a donor first');
    if (d.deferredPermanently) throw new ForbiddenException('The blood centre has advised you not to donate. Please speak to them for details.');
    const startsAt = new Date(input.startsAt);
    if (startsAt.getTime() < Date.now() + 30 * 60_000) throw new BadRequestException('Choose a time at least 30 minutes from now');
    if (startsAt.getTime() > Date.now() + 60 * DAY) throw new BadRequestException('You can book up to 60 days ahead');
    if (!d.screenedAt || d.screenedAt.getTime() < Date.now() - 30 * DAY) throw new ConflictException('Answer the eligibility questions first (they’re valid for 30 days)');
    if (d.screeningOutcome === 'NOT_ELIGIBLE') throw new ConflictException('Your answers show you can’t donate. Please speak to a blood centre if you think this is wrong.');
    if (d.screeningUntil && d.screeningUntil > startsAt) throw new ConflictException(`Based on your answers, the earliest you can donate is ${d.screeningUntil.toISOString().slice(0, 10)}`);
    const f = await this.facts(d);
    const next = nextEligibleDate(f, input.kind);
    if (next && next > startsAt) throw new ConflictException(`You can next donate from ${next.toISOString().slice(0, 10)}`);

    return this.prisma.$transaction(async (tx) => {
      let orgId: string; let driveId: string | null = null; let capacity: number;
      if (input.driveId) {
        const dr = await tx.bloodDrive.findFirst({ where: { id: input.driveId, status: 'PUBLISHED', org: { verificationStatus: 'VERIFIED' } } });
        if (!dr) throw new NotFoundException('Blood drive not found');
        if (startsAt < dr.startsAt || startsAt >= dr.endsAt) throw new BadRequestException('Choose a time during the drive');
        if (input.kind !== 'WHOLE_BLOOD') throw new BadRequestException('Blood drives take whole blood donations only');
        orgId = dr.orgId; driveId = dr.id; capacity = dr.capacity;
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'blood-drive:' + dr.id}))`;
        const n = await tx.bloodAppointment.count({ where: { driveId: dr.id, status: { in: ['BOOKED', 'DONATED', 'DEFERRED'] } } });
        if (n >= capacity) throw new ConflictException('This blood drive is full');
      } else {
        const o = await tx.organization.findFirst({ where: { id: input.bloodBankId!, type: 'BLOOD_BANK', verificationStatus: 'VERIFIED' }, include: { bloodBankProfile: true } });
        if (!o) throw new NotFoundException('Blood centre not found');
        const p = o.bloodBankProfile ?? { slotMinutes: 30, donorsPerSlot: 4, openHour: 9, closeHour: 17, apheresis: false };
        if (input.kind === 'APHERESIS' && !p.apheresis) throw new BadRequestException('This blood centre doesn’t offer platelet (apheresis) donation');
        const ist = new Date(startsAt.getTime() + 330 * 60_000);
        const minutes = ist.getUTCHours() * 60 + ist.getUTCMinutes();
        if (minutes < p.openHour * 60 || minutes + p.slotMinutes > p.closeHour * 60 || (minutes - p.openHour * 60) % p.slotMinutes !== 0) throw new BadRequestException('Choose one of the listed times');
        orgId = o.id; capacity = p.donorsPerSlot;
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'blood-slot:' + o.id + ':' + startsAt.toISOString()}))`;
        const n = await tx.bloodAppointment.count({ where: { orgId, driveId: null, startsAt, status: { in: ['BOOKED', 'DONATED', 'DEFERRED'] } } });
        if (n >= capacity) throw new ConflictException('That time is now full. Please choose another.');
      }
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'blood-donor:' + d.id}))`;
      const open = await tx.bloodAppointment.findFirst({ where: { donorId: d.id, status: 'BOOKED', startsAt: { gt: new Date() } } });
      if (open) throw new ConflictException('You already have an upcoming donation booked. Cancel it first to choose another time.');
      let requestId: string | null = null;
      if (input.requestCode) {
        const r = await tx.bloodRequest.findFirst({ where: { code: input.requestCode, orgId, status: { in: ['SUBMITTED', 'ACCEPTED'] } } });
        if (r) requestId = r.id;
      }
      const a = await tx.bloodAppointment.create({ data: { code: `HNW-BA-${pad(await nextSequence(tx, 'blood-appointment'))}`, donorId: d.id, orgId, driveId, requestId, startsAt, kind: input.kind } });
      await this.notify.notifyOrg(orgId, 'New donor booking', `A donor booked ${input.kind === 'APHERESIS' ? 'a platelet donation' : 'a donation'} for ${startsAt.toISOString().slice(0, 16).replace('T', ' ')} UTC.`, `/portal/blood-bank/calendar`, tx);
      await this.audit.log({ actorUserId: user.id, action: 'blood.appointment_booked', entityType: 'BloodAppointment', entityId: a.id, orgId }, tx);
      return { id: a.id, code: a.code, startsAt: a.startsAt };
    });
  }

  async cancelAppointment(user: AuthUser, id: string) {
    const d = await this.donorOf(user.id);
    const a = d && (await this.prisma.bloodAppointment.findFirst({ where: { id, donorId: d.id } }));
    if (!a) throw new NotFoundException('Appointment not found');
    if (a.status !== 'BOOKED') throw new ConflictException('This appointment can’t be cancelled');
    await this.prisma.bloodAppointment.update({ where: { id }, data: { status: 'CANCELLED', cancelledAt: new Date() } });
    await this.audit.log({ actorUserId: user.id, action: 'blood.appointment_cancelled', entityType: 'BloodAppointment', entityId: id, orgId: a.orgId });
    return { ok: true };
  }

  /** Open requests in the donor's city that their blood group could help with. Patient details are never included. */
  async matching(user: AuthUser) {
    const d = await this.donorOf(user.id);
    if (!d) throw new NotFoundException('Register as a donor first');
    await this.expireDue();
    const rows = await this.prisma.bloodRequest.findMany({
      where: { status: { in: ['SUBMITTED', 'ACCEPTED'] }, askDonors: true, neededBy: { gt: new Date() }, city: { equals: d.city, mode: 'insensitive' }, requesterId: { not: user.id } },
      include: { org: { select: { id: true, displayName: true, city: true } }, responses: { where: { donorId: d.id } } }, orderBy: { neededBy: 'asc' }, take: 50,
    });
    const f = await this.facts(d);
    const next = nextEligibleDate(f, 'WHOLE_BLOOD');
    const list = rows.filter((r) => !d.bloodGroup || donorCanHelp(d.bloodGroup, r.component, r.bloodGroup)).map((r) => ({
      id: r.id, code: r.code, bloodGroup: r.bloodGroup, component: r.component, units: r.units, urgency: r.urgency, neededBy: r.neededBy,
      bank: r.org.displayName, bankId: r.org.id, city: r.org.city, isDemo: r.isDemo,
      myResponse: r.responses[0]?.respondedAt ? (r.responses[0].willing ? 'WILLING' : 'DECLINED') : null,
      canHelpInTime: !next || next <= r.neededBy,
    }));
    return { bloodGroup: d.bloodGroup, city: d.city, availableForAlerts: d.availableForAlerts, nextEligible: next, permanentlyDeferred: d.deferredPermanently, requests: list };
  }

  async respond(user: AuthUser, requestId: string, willing: boolean) {
    const d = await this.donorOf(user.id);
    if (!d) throw new NotFoundException('Register as a donor first');
    if (willing && d.deferredPermanently) throw new ForbiddenException('The blood centre has advised you not to donate.');
    const r = await this.prisma.bloodRequest.findFirst({ where: { id: requestId, status: { in: ['SUBMITTED', 'ACCEPTED'] }, askDonors: true, city: { equals: d.city, mode: 'insensitive' } } });
    if (!r || r.requesterId === user.id) throw new NotFoundException('Request not found or already closed');
    if (willing && d.bloodGroup && !donorCanHelp(d.bloodGroup, r.component, r.bloodGroup)) throw new ConflictException('Your blood group doesn’t match this request');
    const now = new Date();
    await this.prisma.bloodDonorResponse.upsert({ where: { requestId_donorId: { requestId, donorId: d.id } }, create: { requestId, donorId: d.id, willing, respondedAt: now }, update: { willing, respondedAt: now } });
    if (willing) await this.notify.notifyOrg(r.orgId, 'A donor offered to help', `A registered donor offered to donate for request ${r.code}. Their contact details are on the request.`, `/portal/blood-bank/requests?code=${r.code}`);
    await this.audit.log({ actorUserId: user.id, action: willing ? 'blood.donor_willing' : 'blood.donor_declined', entityType: 'BloodRequest', entityId: r.id, orgId: r.orgId });
    return { ok: true, bankId: r.orgId, requestCode: r.code };
  }

  /* ================================================================== requests (member or hospital) */

  async createRequest(user: AuthUser, input: BloodRequestInput) {
    const neededBy = new Date(input.neededBy);
    if (neededBy.getTime() < Date.now()) throw new BadRequestException('“Needed by” must be in the future');
    if (neededBy.getTime() > Date.now() + 14 * DAY) throw new BadRequestException('Requests can be for up to 14 days ahead');
    if (input.onBehalfOfOrgId) {
      const m = user.memberships.find((o) => o.orgId === input.onBehalfOfOrgId);
      if (!m || m.orgType !== 'HOSPITAL') throw new ForbiddenException('You can request on behalf of a hospital you work for only');
    }
    const bank = await this.prisma.organization.findFirst({ where: { id: input.bloodBankId, type: 'BLOOD_BANK', verificationStatus: 'VERIFIED' } });
    if (!bank) throw new NotFoundException('Blood centre not found');
    const patient: PatientDetails = { name: input.patientName.trim(), age: input.patientAge, hospitalName: input.hospitalName.trim(), doctorName: input.doctorName.trim(), requisitionRef: input.requisitionRef.trim(), contactPhone: input.contactPhone };
    const created = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'blood-req:' + user.id}))`;
      const open = await tx.bloodRequest.count({ where: { requesterId: user.id, status: { in: ['SUBMITTED', 'ACCEPTED'] } } });
      if (open >= DONOR_RULES.maxOpenRequests) throw new ConflictException(`You can have up to ${DONOR_RULES.maxOpenRequests} open requests. Close one that is no longer needed first.`);
      const r = await tx.bloodRequest.create({
        data: {
          code: `HNW-BR-${pad(await nextSequence(tx, 'blood-request'))}`, requesterId: user.id, hospitalOrgId: input.onBehalfOfOrgId ?? null, orgId: bank.id,
          patientCipher: encryptJson(patient), patientInitials: initials(patient.name), bloodGroup: input.bloodGroup, component: input.component, units: input.units,
          city: bank.city, neededBy, urgency: input.urgency, askDonors: input.askDonors,
        },
      });
      await this.notify.notifyOrg(bank.id, input.urgency === 'URGENT' ? 'Urgent blood request' : 'New blood request', `${r.code}: ${input.units} unit(s) of ${input.component.replace('_', ' ').toLowerCase()} for a ${input.bloodGroup.replace('_POS', '+').replace('_NEG', '−')} patient.`, `/portal/blood-bank/requests?code=${r.code}`, tx);
      await this.audit.log({ actorUserId: user.id, action: 'blood.request_created', entityType: 'BloodRequest', entityId: r.id, orgId: bank.id, metadata: { units: input.units, component: input.component, urgency: input.urgency } }, tx);
      return r;
    });
    let alerted = 0;
    if (input.askDonors) alerted = await this.alertDonors(created.id);
    return { code: created.code, donorsAlerted: alerted };
  }

  /** Tell up to 25 opted-in, eligible donors in the city whose group could help. They see no patient details. */
  private async alertDonors(requestId: string) {
    const r = await this.prisma.bloodRequest.findUniqueOrThrow({ where: { id: requestId }, include: { org: { select: { displayName: true } } } });
    const donors = await this.prisma.bloodDonor.findMany({
      where: { availableForAlerts: true, deferredPermanently: false, bloodGroup: { not: null }, city: { equals: r.city, mode: 'insensitive' }, userId: { not: r.requesterId }, OR: [{ deferredUntil: null }, { deferredUntil: { lt: r.neededBy } }], user: { disabledAt: null, deactivatedAt: null, deletedAt: null } },
      include: { user: { select: { dateOfBirth: true, sex: true } } }, take: 200,
    });
    const picked: string[] = []; const users: string[] = [];
    for (const d of donors) {
      if (picked.length >= DONOR_RULES.maxAlerts) break;
      if (!donorCanHelp(d.bloodGroup!, r.component, r.bloodGroup)) continue;
      const next = nextEligibleDate(await this.facts(d), 'WHOLE_BLOOD');
      if (next && next > r.neededBy) continue;
      picked.push(d.id); users.push(d.userId);
    }
    if (!picked.length) return 0;
    const now = new Date();
    await this.prisma.bloodDonorResponse.createMany({ data: picked.map((donorId) => ({ requestId, donorId, willing: false, alertedAt: now })), skipDuplicates: true });
    await this.prisma.bloodRequest.update({ where: { id: requestId }, data: { donorsAlerted: { increment: picked.length } } });
    await this.notify.notifyUsers(users, 'A patient near you needs blood', `${r.org.displayName} has a request your blood group can help with. If you’re able to donate, let them know — your details go only to the blood centre.`, '/blood-bank/donor-matching');
    return picked.length;
  }

  private presentRequest(r: Prisma.BloodRequestGetPayload<{ include: { org: { select: { id: true; displayName: true; city: true; bloodBankProfile: { select: { helpline: true } } } }; responses: true } }>, withPatient: boolean) {
    return {
      id: r.id, code: r.code, status: r.status, bloodGroup: r.bloodGroup, component: r.component, units: r.units, unitsReserved: r.unitsReserved,
      neededBy: r.neededBy, urgency: r.urgency, askDonors: r.askDonors, donorsAlerted: r.donorsAlerted,
      donorsWilling: r.responses.filter((x) => x.willing && x.respondedAt).length,
      decisionNote: r.decisionNote, createdAt: r.createdAt, acceptedAt: r.acceptedAt, issuedAt: r.issuedAt, closedAt: r.closedAt, isDemo: r.isDemo,
      bank: { id: r.org.id, name: r.org.displayName, city: r.org.city, helpline: r.org.bloodBankProfile?.helpline ?? null },
      patientInitials: r.patientInitials,
      patient: withPatient ? decryptJson<PatientDetails>(r.patientCipher) : null,
    };
  }

  private requestInclude = { org: { select: { id: true, displayName: true, city: true, bloodBankProfile: { select: { helpline: true } } } }, responses: true } as const;

  async myRequests(user: AuthUser) {
    await this.expireDue();
    const rows = await this.prisma.bloodRequest.findMany({ where: { requesterId: user.id }, include: this.requestInclude, orderBy: { createdAt: 'desc' }, take: 50 });
    return rows.map((r) => this.presentRequest(r, false));
  }

  async myRequest(user: AuthUser, code: string) {
    const r = await this.prisma.bloodRequest.findFirst({ where: { code, requesterId: user.id }, include: this.requestInclude });
    if (!r) throw new NotFoundException('Request not found');
    return this.presentRequest(r, true);
  }

  async cancelRequest(user: AuthUser, code: string) {
    const r = await this.prisma.bloodRequest.findFirst({ where: { code, requesterId: user.id } });
    if (!r) throw new NotFoundException('Request not found');
    await this.prisma.$transaction(async (tx) => {
      const n = await tx.bloodRequest.updateMany({ where: { id: r.id, status: { in: ['SUBMITTED', 'ACCEPTED'] } }, data: { status: 'CANCELLED', closedAt: new Date() } });
      if (!n.count) throw new ConflictException('This request is already closed');
      await this.releaseUnits(tx, r.id);
      await this.touch(tx, r.orgId);
      await this.notify.notifyOrg(r.orgId, 'Blood request cancelled', `${r.code} was cancelled by the requester. Any reserved units are available again.`, `/portal/blood-bank/requests?code=${r.code}`, tx);
      await this.audit.log({ actorUserId: user.id, action: 'blood.request_cancelled', entityType: 'BloodRequest', entityId: r.id, orgId: r.orgId }, tx);
    });
    return { ok: true };
  }

  /* ================================================================== blood centre */

  async overview(user: AuthUser, orgId: string) {
    const org = await this.bank(user, orgId, 'VIEWER', true);
    await this.expireDue(orgId);
    const now = new Date();
    const dayStart = new Date(new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10) + 'T00:00:00+05:30');
    const [stock, expiring, quarantine, openReq, urgent, today, pendingTests, drives, creds] = await Promise.all([
      this.stock([orgId]),
      this.prisma.bloodUnit.count({ where: { orgId, status: 'AVAILABLE', expiresAt: { gt: now, lt: new Date(now.getTime() + 3 * DAY) } } }),
      this.prisma.bloodUnit.count({ where: { orgId, status: 'QUARANTINE' } }),
      this.prisma.bloodRequest.count({ where: { orgId, status: { in: ['SUBMITTED', 'ACCEPTED'] } } }),
      this.prisma.bloodRequest.count({ where: { orgId, status: 'SUBMITTED', urgency: 'URGENT' } }),
      this.prisma.bloodAppointment.count({ where: { orgId, status: 'BOOKED', startsAt: { gte: dayStart, lt: new Date(dayStart.getTime() + DAY) } } }),
      this.prisma.bloodDonation.count({ where: { orgId, testStatus: 'PENDING' } }),
      this.prisma.bloodDrive.count({ where: { orgId, status: 'PUBLISHED', endsAt: { gt: now } } }),
      this.prisma.credential.findMany({ where: { orgId, professionalId: null, resourceId: null }, select: { type: true, status: true, expiresAt: true } }),
    ]);
    const s = stock.get(orgId) ?? {};
    const byGroup = BLOOD_GROUPS.map((g) => ({ group: g, units: Object.values(s).reduce((a, m) => a + (m[g] ?? 0), 0) }));
    const [d30, issued30] = await Promise.all([
      this.prisma.bloodDonation.count({ where: { orgId, donatedAt: { gte: new Date(now.getTime() - 30 * DAY) } } }),
      this.prisma.bloodUnit.count({ where: { orgId, status: 'ISSUED', issuedAt: { gte: new Date(now.getTime() - 30 * DAY) } } }),
    ]);
    return {
      org: { id: org.id, name: org.displayName, city: org.city, verificationStatus: org.verificationStatus, isDemo: org.isDemo },
      licences: evaluateCredentials(ORG_REQUIRED_CREDENTIALS.BLOOD_BANK, creds, now),
      stockUpdatedAt: org.bloodBankProfile?.stockUpdatedAt ?? null,
      totals: { available: byGroup.reduce((a, b) => a + b.units, 0), expiring3d: expiring, quarantine, openRequests: openReq, urgentNew: urgent, todayAppointments: today, pendingTests, upcomingDrives: drives, donations30: d30, issued30 },
      byGroup, stock: s,
    };
  }

  async profile(user: AuthUser, orgId: string) {
    const org = await this.bank(user, orgId, 'VIEWER', true);
    const creds = await this.prisma.credential.findMany({ where: { orgId, professionalId: null, resourceId: null }, select: { id: true, type: true, status: true, number: true, issuingAuthority: true, expiresAt: true } });
    const p = org.bloodBankProfile;
    return {
      org: { id: org.id, name: org.displayName, legalName: org.legalName, city: org.city, state: org.state, verificationStatus: org.verificationStatus },
      profile: {
        category: p?.category ?? 'PRIVATE', open24x7: p?.open24x7 ?? false, hours: p?.hours ?? null, helpline: p?.helpline ?? null, componentSeparation: p?.componentSeparation ?? true,
        apheresis: p?.apheresis ?? false, slotMinutes: p?.slotMinutes ?? 30, donorsPerSlot: p?.donorsPerSlot ?? 4, openHour: p?.openHour ?? 9, closeHour: p?.closeHour ?? 17,
        processingChargesPaise: (p?.processingChargesPaise ?? {}) as Record<string, number>,
      },
      required: ORG_REQUIRED_CREDENTIALS.BLOOD_BANK,
      licences: evaluateCredentials(ORG_REQUIRED_CREDENTIALS.BLOOD_BANK, creds, new Date()),
      credentials: creds,
    };
  }

  async updateProfile(user: AuthUser, orgId: string, input: ProfileInput) {
    await this.bank(user, orgId, 'ADMIN');
    const data = { ...input, processingChargesPaise: input.processingChargesPaise as Prisma.InputJsonValue };
    await this.prisma.bloodBankProfile.upsert({ where: { orgId }, create: { orgId, ...data }, update: data });
    await this.audit.log({ actorUserId: user.id, action: 'blood.profile_updated', entityType: 'Organization', entityId: orgId, orgId });
    return this.profile(user, orgId);
  }

  async units(user: AuthUser, orgId: string, q: { status?: string; group?: string; component?: string; search?: string }) {
    await this.bank(user, orgId, 'VIEWER', true);
    await this.expireDue(orgId);
    const rows = await this.prisma.bloodUnit.findMany({
      where: {
        orgId,
        ...(q.status ? { status: q.status as never } : { status: { in: ['AVAILABLE', 'QUARANTINE', 'RESERVED'] } }),
        ...(q.group && BLOOD_GROUPS.includes(q.group as BloodGroup) ? { bloodGroup: q.group as BloodGroup } : {}),
        ...(q.component && BLOOD_COMPONENTS.includes(q.component as BloodComponent) ? { component: q.component as BloodComponent } : {}),
        ...(q.search ? { unitNumber: { contains: q.search.trim().slice(0, 30), mode: 'insensitive' } } : {}),
      },
      include: { request: { select: { code: true } } }, orderBy: [{ expiresAt: 'asc' }], take: 300,
    });
    return rows.map((u) => ({ id: u.id, unitNumber: u.unitNumber, bloodGroup: u.bloodGroup, component: u.component, volumeMl: u.volumeMl, collectedAt: u.collectedAt, expiresAt: u.expiresAt, status: u.status, request: u.request?.code ?? null, discardReason: u.discardReason, isDemo: u.isDemo }));
  }

  async expiry(user: AuthUser, orgId: string) {
    const o = await this.overview(user, orgId);
    const now = new Date();
    const soon = await this.prisma.bloodUnit.findMany({ where: { orgId, status: 'AVAILABLE', expiresAt: { gt: now, lt: new Date(now.getTime() + 7 * DAY) } }, orderBy: { expiresAt: 'asc' }, take: 100 });
    const wasted = await this.prisma.bloodUnit.groupBy({ by: ['component'], where: { orgId, status: 'EXPIRED', expiresAt: { gte: new Date(now.getTime() - 30 * DAY) } }, _count: { _all: true } });
    return {
      stock: o.stock, byGroup: o.byGroup,
      expiringSoon: soon.map((u) => ({ id: u.id, unitNumber: u.unitNumber, bloodGroup: u.bloodGroup, component: u.component, expiresAt: u.expiresAt, hoursLeft: Math.round((u.expiresAt.getTime() - now.getTime()) / HOUR) })),
      expired30: Object.fromEntries(wasted.map((w) => [w.component, w._count._all])),
    };
  }

  async discard(user: AuthUser, orgId: string, unitId: string, reason: string) {
    await this.bank(user, orgId, 'STAFF');
    await this.prisma.$transaction(async (tx) => {
      const n = await tx.bloodUnit.updateMany({ where: { id: unitId, orgId, status: { in: ['AVAILABLE', 'QUARANTINE'] } }, data: { status: 'DISCARDED', discardedAt: new Date(), discardReason: reason } });
      if (!n.count) throw new ConflictException('Only an available or untested unit can be discarded. Release it from its request first.');
      await this.touch(tx, orgId);
      await this.audit.log({ actorUserId: user.id, action: 'blood.unit_discarded', entityType: 'BloodUnit', entityId: unitId, orgId, metadata: { reason } }, tx);
    });
    return { ok: true };
  }

  async requests(user: AuthUser, orgId: string, status?: string) {
    await this.bank(user, orgId, 'VIEWER', true);
    await this.expireDue(orgId);
    const rows = await this.prisma.bloodRequest.findMany({
      where: { orgId, ...(status === 'open' || !status ? { status: { in: ['SUBMITTED', 'ACCEPTED'] } } : status === 'closed' ? { status: { in: ['ISSUED', 'DECLINED', 'CANCELLED', 'EXPIRED'] } } : (REQUEST_STATUSES as readonly string[]).includes(status) ? { status: status as BloodRequestStatus } : {}) },
      include: this.requestInclude, orderBy: [{ urgency: 'desc' }, { neededBy: 'asc' }], take: 200,
    });
    const s = (await this.stock([orgId])).get(orgId) ?? {};
    return rows.map((r) => ({ ...this.presentRequest(r, false), compatibleInStock: compatibleGroups(r.component, r.bloodGroup).reduce((a, g) => a + (s[r.component]?.[g] ?? 0), 0) }));
  }

  /** Full request with patient details and willing donors, for the blood centre's staff. Logged. */
  async request(user: AuthUser, orgId: string, code: string) {
    const role = await this.bank(user, orgId, 'VIEWER', true);
    const r = await this.prisma.bloodRequest.findFirst({ where: { orgId, code }, include: { ...this.requestInclude, reservedUnits: { orderBy: { expiresAt: 'asc' } }, responses: { include: { donor: { include: { user: { select: { name: true, phone: true } } } } } } } });
    if (!r) throw new NotFoundException('Request not found');
    const support = isSupport(user) && !user.memberships.some((o) => o.orgId === orgId);
    await this.audit.log({ actorUserId: user.id, action: 'blood.request_viewed', entityType: 'BloodRequest', entityId: r.id, orgId, metadata: { patientDetails: !support } });
    const s = (await this.stock([orgId])).get(orgId) ?? {};
    void role;
    return {
      ...this.presentRequest(r, !support),
      compatibleGroups: compatibleGroups(r.component, r.bloodGroup),
      inStock: compatibleGroups(r.component, r.bloodGroup).map((g) => ({ group: g, units: s[r.component]?.[g] ?? 0 })),
      reserved: r.reservedUnits.map((u) => ({ id: u.id, unitNumber: u.unitNumber, bloodGroup: u.bloodGroup, component: u.component, expiresAt: u.expiresAt, status: u.status })),
      willingDonors: support ? [] : r.responses.filter((x) => x.willing && x.respondedAt).map((x) => ({ donorCode: x.donor.donorCode, name: x.donor.user.name, phone: x.donor.user.phone, bloodGroup: x.donor.bloodGroup, respondedAt: x.respondedAt })),
    };
  }

  async decide(user: AuthUser, orgId: string, code: string, action: 'ACCEPT' | 'DECLINE' | 'ISSUE', units?: number, reason?: string) {
    await this.bank(user, orgId, 'STAFF');
    await this.expireDue(orgId);
    return this.prisma.$transaction(async (tx) => {
      const [r] = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "BloodRequest" WHERE "orgId" = ${orgId} AND code = ${code} FOR UPDATE`;
      if (!r) throw new NotFoundException('Request not found');
      const req = await tx.bloodRequest.findUniqueOrThrow({ where: { id: r.id } });
      const now = new Date();
      if (action === 'DECLINE') {
        if (!['SUBMITTED', 'ACCEPTED'].includes(req.status)) throw new ConflictException('This request is already closed');
        if (!reason || reason.trim().length < 3) throw new BadRequestException('Give a reason the requester will see');
        await this.releaseUnits(tx, req.id);
        await tx.bloodRequest.update({ where: { id: req.id }, data: { status: 'DECLINED', decisionNote: reason.trim(), unitsReserved: 0, closedAt: now } });
        await this.notify.notifyUsers([req.requesterId], 'Blood request declined', `${req.code}: ${reason.trim()}. You can send the request to another blood centre.`, `/blood-bank/request-tracking?code=${req.code}`, tx);
      } else if (action === 'ACCEPT') {
        if (req.status !== 'SUBMITTED') throw new ConflictException('Only a new request can be accepted');
        const want = Math.min(units ?? req.units, req.units);
        const groups = compatibleGroups(req.component, req.bloodGroup);
        // Lock compatible units, identical group first, earliest expiry first (FEFO).
        const free = await tx.$queryRaw<Array<{ id: string; bloodGroup: BloodGroup }>>`
          SELECT id, "bloodGroup" FROM "BloodUnit"
          WHERE "orgId" = ${orgId} AND status = 'AVAILABLE' AND component = ${req.component}::"BloodComponent" AND "expiresAt" > ${now}
            AND "bloodGroup"::text = ANY(${groups}::text[])
          ORDER BY ("bloodGroup"::text = ${req.bloodGroup}) DESC, "expiresAt" ASC
          LIMIT ${want} FOR UPDATE SKIP LOCKED`;
        if (!free.length) throw new ConflictException('No compatible units are available. Decline the request or wait for stock.');
        await tx.bloodUnit.updateMany({ where: { id: { in: free.map((f) => f.id) } }, data: { status: 'RESERVED', requestId: req.id, reservedAt: now } });
        await tx.bloodRequest.update({ where: { id: req.id }, data: { status: 'ACCEPTED', unitsReserved: free.length, acceptedAt: now, decisionNote: reason?.trim() || null } });
        await this.notify.notifyUsers([req.requesterId], 'Blood units reserved', `${req.code}: ${free.length} of ${req.units} unit(s) reserved. Bring the doctor’s signed requisition and the patient’s blood sample for cross-matching.`, `/blood-bank/request-tracking?code=${req.code}`, tx);
      } else {
        if (req.status !== 'ACCEPTED') throw new ConflictException('Reserve units before issuing');
        const n = await tx.bloodUnit.updateMany({ where: { requestId: req.id, status: 'RESERVED', expiresAt: { gt: now } }, data: { status: 'ISSUED', issuedAt: now } });
        if (!n.count) throw new ConflictException('The reserved units have expired. Release and reserve again.');
        await tx.bloodRequest.update({ where: { id: req.id }, data: { status: 'ISSUED', issuedAt: now, closedAt: now, unitsReserved: n.count } });
        await this.notify.notifyUsers([req.requesterId], 'Blood issued', `${req.code}: ${n.count} unit(s) issued after cross-matching.`, `/blood-bank/request-tracking?code=${req.code}`, tx);
      }
      await this.touch(tx, orgId);
      await this.audit.log({ actorUserId: user.id, action: `blood.request_${action.toLowerCase()}`, entityType: 'BloodRequest', entityId: req.id, orgId, metadata: { units } }, tx);
      return { ok: true };
    });
  }

  async calendar(user: AuthUser, orgId: string, from?: string, days = 7) {
    await this.bank(user, orgId, 'VIEWER', true);
    const start = from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? new Date(`${from}T00:00:00+05:30`) : new Date(new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10) + 'T00:00:00+05:30');
    const rows = await this.prisma.bloodAppointment.findMany({
      where: { orgId, startsAt: { gte: start, lt: new Date(start.getTime() + Math.min(days, 31) * DAY) } },
      include: { donor: { include: { user: { select: { name: true } } } }, drive: { select: { title: true } }, request: { select: { code: true } } }, orderBy: { startsAt: 'asc' },
    });
    return {
      from: start, days,
      appointments: rows.map((a) => ({ id: a.id, code: a.code, startsAt: a.startsAt, kind: a.kind, status: a.status, donor: { code: a.donor.donorCode, name: a.donor.user.name, bloodGroup: a.donor.bloodGroup }, drive: a.drive?.title ?? null, request: a.request?.code ?? null, isDemo: a.isDemo })),
    };
  }

  async walkIn(user: AuthUser, orgId: string, donorCode: string, kind: DonationKind = 'WHOLE_BLOOD') {
    await this.bank(user, orgId, 'STAFF');
    const d = await this.prisma.bloodDonor.findUnique({ where: { donorCode: donorCode.trim().toUpperCase() } });
    if (!d) throw new NotFoundException('No donor with that code');
    const a = await this.prisma.$transaction(async (tx) => tx.bloodAppointment.create({ data: { code: `HNW-BA-${pad(await nextSequence(tx, 'blood-appointment'))}`, donorId: d.id, orgId, startsAt: new Date(), kind } }));
    await this.audit.log({ actorUserId: user.id, action: 'blood.walk_in', entityType: 'BloodAppointment', entityId: a.id, orgId });
    return { id: a.id, code: a.code };
  }

  async donors(user: AuthUser, orgId: string, search?: string) {
    await this.bank(user, orgId, 'VIEWER', true);
    const s = search?.trim().slice(0, 60);
    const rows = await this.prisma.bloodDonor.findMany({
      where: { OR: [{ appointments: { some: { orgId } } }, { donations: { some: { orgId } } }], ...(s ? { OR: [{ donorCode: { contains: s, mode: 'insensitive' } }, { user: { name: { contains: s, mode: 'insensitive' } } }] } : {}) },
      include: { user: { select: { name: true, phone: true, dateOfBirth: true, sex: true } }, donations: { where: { orgId }, orderBy: { donatedAt: 'desc' }, select: { donatedAt: true } } },
      orderBy: { createdAt: 'desc' }, take: 200,
    });
    const support = isSupport(user) && !user.memberships.some((o) => o.orgId === orgId);
    const out = [];
    for (const d of rows) {
      const f = await this.facts(d);
      out.push({
        donorCode: d.donorCode, name: d.user.name, phone: support || !d.user.phone ? null : maskPhone(d.user.phone), bloodGroup: d.bloodGroup, groupConfirmed: !!d.groupConfirmedAt,
        donationsHere: d.donations.length, lastDonationHere: d.donations[0]?.donatedAt ?? null, nextEligible: nextEligibleDate(f, 'WHOLE_BLOOD'),
        deferred: d.deferredPermanently ? 'PERMANENT' : d.deferredUntil && d.deferredUntil > new Date() ? 'TEMPORARY' : null, isDemo: d.isDemo,
      });
    }
    return out;
  }

  async record(user: AuthUser, orgId: string, appointmentId: string, input: RecordInput) {
    const org = await this.bank(user, orgId, 'STAFF');
    return this.prisma.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "BloodAppointment" WHERE id = ${appointmentId} AND "orgId" = ${orgId} FOR UPDATE`;
      if (!row) throw new NotFoundException('Appointment not found');
      const a = await tx.bloodAppointment.findUniqueOrThrow({ where: { id: appointmentId }, include: { donor: true } });
      if (a.status !== 'BOOKED') throw new ConflictException('This appointment has already been recorded');
      if (a.startsAt.getTime() > Date.now() + 12 * HOUR) throw new ConflictException('This appointment is in the future');
      const now = new Date();
      if (input.outcome === 'NO_SHOW') {
        await tx.bloodAppointment.update({ where: { id: a.id }, data: { status: 'NO_SHOW' } });
      } else if (input.outcome === 'DEFERRED') {
        const permanent = (input.deferDays ?? 0) >= 3650;
        await tx.bloodAppointment.update({ where: { id: a.id }, data: { status: 'DEFERRED' } });
        await tx.bloodDonor.update({ where: { id: a.donorId }, data: { deferredUntil: permanent ? null : new Date(now.getTime() + input.deferDays! * DAY), deferredPermanently: permanent || a.donor.deferredPermanently, deferralCipher: encryptJson({ reason: input.deferReason ?? null, by: orgId, at: now }) } });
        await this.notify.notifyUsers([a.donor.userId], 'Thank you for coming in', permanent ? `${org.displayName} has advised you not to donate. Please speak to them for details.` : `${org.displayName} asked you to wait before donating. You can donate again from ${new Date(now.getTime() + input.deferDays! * DAY).toISOString().slice(0, 10)}.`, '/blood-bank/donation-history', tx);
      } else {
        const comps = Array.from(new Set(input.components!));
        const p = org.bloodBankProfile;
        if (a.kind === 'APHERESIS' && (comps.length !== 1 || comps[0] !== 'PLATELETS')) throw new BadRequestException('A platelet (apheresis) donation gives platelets only');
        if (a.kind === 'WHOLE_BLOOD' && comps.includes('WHOLE_BLOOD') && comps.length > 1) throw new BadRequestException('Keep it as whole blood, or separate it into components — not both');
        if (a.kind === 'WHOLE_BLOOD' && !comps.includes('WHOLE_BLOOD') && p && !p.componentSeparation) throw new BadRequestException('This centre isn’t set up for component separation');
        const bag = input.bagNumber!.toUpperCase();
        const dup = await tx.bloodDonation.findFirst({ where: { orgId, bagNumber: bag } });
        if (dup) throw new ConflictException('That bag number is already recorded');
        const volume = a.kind === 'APHERESIS' ? 200 : input.volumeMl!;
        if (a.kind === 'WHOLE_BLOOD' && volume === 450 && a.donor.weightKg < 55) throw new BadRequestException('Donors under 55 kg give 350 ml');
        const donation = await tx.bloodDonation.create({ data: { orgId, donorId: a.donorId, appointmentId: a.id, driveId: a.driveId, bagNumber: bag, kind: a.kind, volumeMl: volume, donatedAt: now } });
        await tx.bloodUnit.createMany({
          data: comps.map((c) => ({
            orgId, donationId: donation.id, unitNumber: `${bag}-${COMPONENT_ABBR[c]}`, bloodGroup: a.donor.bloodGroup, component: c,
            volumeMl: a.kind === 'APHERESIS' ? 200 : COMPONENT_ML[c](volume), collectedAt: now, expiresAt: unitExpiry(c, now), status: 'QUARANTINE',
          })),
        });
        await tx.bloodAppointment.update({ where: { id: a.id }, data: { status: 'DONATED' } });
        await this.touch(tx, orgId);
        await this.notify.notifyUsers([a.donor.userId], 'Thank you for donating blood', `Your donation at ${org.displayName} can help up to ${comps.length} patient${comps.length > 1 ? 's' : ''}. It’s being tested now.`, '/blood-bank/donation-history', tx);
      }
      await this.audit.log({ actorUserId: user.id, action: `blood.appointment_${input.outcome.toLowerCase()}`, entityType: 'BloodAppointment', entityId: a.id, orgId }, tx);
      return { ok: true };
    });
  }

  async pendingTests(user: AuthUser, orgId: string, status = 'PENDING') {
    await this.bank(user, orgId, 'VIEWER', true);
    const rows = await this.prisma.bloodDonation.findMany({
      where: { orgId, testStatus: status === 'done' ? { in: ['CLEAR', 'REACTIVE'] } : 'PENDING' },
      include: { donor: { select: { donorCode: true, bloodGroup: true } }, units: { select: { unitNumber: true, component: true, status: true } } },
      orderBy: { donatedAt: status === 'done' ? 'desc' : 'asc' }, take: 200,
    });
    return rows.map((d) => ({
      id: d.id, bagNumber: d.bagNumber, kind: d.kind, volumeMl: d.volumeMl, donatedAt: d.donatedAt, donorCode: d.donor.donorCode, declaredGroup: d.donor.bloodGroup,
      confirmedGroup: d.confirmedGroup, testStatus: d.testStatus, testedAt: d.testedAt, units: d.units, isDemo: d.isDemo,
    }));
  }

  /** Detailed marker results; blood centre staff only (never support), logged. */
  async testRecord(user: AuthUser, orgId: string, donationId: string) {
    await this.bank(user, orgId, 'STAFF');
    const d = await this.prisma.bloodDonation.findFirst({ where: { id: donationId, orgId } });
    if (!d) throw new NotFoundException('Donation not found');
    await this.audit.log({ actorUserId: user.id, action: 'blood.test_record_viewed', entityType: 'BloodDonation', entityId: d.id, orgId });
    return { id: d.id, bagNumber: d.bagNumber, testStatus: d.testStatus, testedAt: d.testedAt, confirmedGroup: d.confirmedGroup, results: d.testsCipher ? decryptJson<TestInput>(d.testsCipher) : null };
  }

  async recordTests(user: AuthUser, orgId: string, donationId: string, input: TestInput) {
    const org = await this.bank(user, orgId, 'STAFF');
    return this.prisma.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "BloodDonation" WHERE id = ${donationId} AND "orgId" = ${orgId} FOR UPDATE`;
      if (!row) throw new NotFoundException('Donation not found');
      const d = await tx.bloodDonation.findUniqueOrThrow({ where: { id: donationId }, include: { donor: true } });
      if (d.testStatus !== 'PENDING') throw new ConflictException('Results are already recorded for this donation');
      const outcome = testsClear(input.results);
      if (outcome === 'INCOMPLETE') throw new BadRequestException('Enter every mandatory test');
      const now = new Date();
      await tx.bloodDonation.update({ where: { id: d.id }, data: { testStatus: outcome, testedAt: now, testedByUserId: user.id, confirmedGroup: input.bloodGroup, testsCipher: encryptJson(input) } });
      if (outcome === 'CLEAR') {
        await tx.bloodUnit.updateMany({ where: { donationId: d.id, status: 'QUARANTINE', expiresAt: { gt: now } }, data: { status: 'AVAILABLE', bloodGroup: input.bloodGroup } });
        await tx.bloodUnit.updateMany({ where: { donationId: d.id, status: 'QUARANTINE' }, data: { status: 'EXPIRED', bloodGroup: input.bloodGroup } });
        await tx.bloodDonor.update({ where: { id: d.donorId }, data: { bloodGroup: input.bloodGroup, groupConfirmedAt: now } });
        await this.notify.notifyUsers([d.donor.userId], 'Your donation is ready to help a patient', `Your donation at ${org.displayName} has passed its tests. Your blood group is confirmed. Thank you.`, '/blood-bank/donation-history', tx);
      } else {
        // Reactive: discard every unit, defer the donor, and ask them to contact the centre. The result stays confidential.
        await tx.bloodUnit.updateMany({ where: { donationId: d.id, status: { in: ['QUARANTINE', 'AVAILABLE'] } }, data: { status: 'DISCARDED', discardedAt: now, discardReason: 'Screening test reactive' } });
        await tx.bloodDonor.update({ where: { id: d.donorId }, data: { deferredPermanently: true, availableForAlerts: false, deferralCipher: encryptJson({ reason: 'Screening test', by: orgId, at: now }) } });
        await this.notify.notifyUsers([d.donor.userId], 'Please contact the blood centre', `Please contact ${org.displayName} about your recent donation. This is confidential, and their doctor will explain and help with next steps.`, '/blood-bank/donation-history', tx);
      }
      await this.touch(tx, orgId);
      await this.audit.log({ actorUserId: user.id, action: 'blood.tests_recorded', entityType: 'BloodDonation', entityId: d.id, orgId }, tx);
      return { ok: true, outcome };
    });
  }

  async orgDrives(user: AuthUser, orgId: string) {
    const org = await this.bank(user, orgId, 'VIEWER', true);
    const rows = await this.prisma.bloodDrive.findMany({ where: { orgId }, include: { _count: { select: { appointments: { where: { status: { in: ['BOOKED', 'DONATED', 'DEFERRED'] } } }, donations: true } } }, orderBy: { startsAt: 'desc' }, take: 100 });
    return rows.map((d) => ({ ...this.drivePublic(d, org.displayName, d._count.appointments), campApprovalRef: d.campApprovalRef, booked: d._count.appointments, donations: d._count.donations }));
  }

  async createDrive(user: AuthUser, orgId: string, input: DriveInput) {
    await this.bank(user, orgId, 'ADMIN');
    if (new Date(input.startsAt).getTime() < Date.now()) throw new BadRequestException('The drive must start in the future');
    const d = await this.prisma.bloodDrive.create({ data: { orgId, title: input.title, venue: input.venue, city: input.city, organiser: input.organiser || null, startsAt: input.startsAt, endsAt: input.endsAt, capacity: input.capacity, campApprovalRef: input.campApprovalRef } });
    await this.audit.log({ actorUserId: user.id, action: 'blood.drive_created', entityType: 'BloodDrive', entityId: d.id, orgId });
    return { id: d.id };
  }

  async driveStatus(user: AuthUser, orgId: string, id: string, status: 'PUBLISHED' | 'CANCELLED' | 'COMPLETED') {
    const org = await this.bank(user, orgId, 'ADMIN');
    const d = await this.prisma.bloodDrive.findFirst({ where: { id, orgId } });
    if (!d) throw new NotFoundException('Drive not found');
    const allowed: Record<string, string[]> = { PUBLISHED: ['DRAFT'], CANCELLED: ['DRAFT', 'PUBLISHED'], COMPLETED: ['PUBLISHED'] };
    if (!allowed[status]!.includes(d.status)) throw new ConflictException(`A ${d.status.toLowerCase()} drive can’t be ${status.toLowerCase()}`);
    if (status === 'PUBLISHED') {
      if (org.verificationStatus !== 'VERIFIED') throw new ConflictException('Your blood centre must be verified before publishing drives');
      if (d.startsAt.getTime() < Date.now()) throw new ConflictException('This drive has already started');
    }
    if (status === 'COMPLETED' && d.endsAt.getTime() > Date.now()) throw new ConflictException('The drive hasn’t ended yet');
    await this.prisma.$transaction(async (tx) => {
      await tx.bloodDrive.update({ where: { id }, data: { status } });
      if (status === 'CANCELLED') {
        const appts = await tx.bloodAppointment.findMany({ where: { driveId: id, status: 'BOOKED' }, include: { donor: { select: { userId: true } } } });
        await tx.bloodAppointment.updateMany({ where: { driveId: id, status: 'BOOKED' }, data: { status: 'CANCELLED', cancelledAt: new Date() } });
        if (appts.length) await this.notify.notifyUsers(appts.map((a) => a.donor.userId), 'Blood drive cancelled', `${d.title} on ${d.startsAt.toISOString().slice(0, 10)} was cancelled. Thank you for signing up — you can book at a blood centre instead.`, '/blood-bank/blood-drives', tx);
      }
      if (status === 'COMPLETED') await tx.bloodAppointment.updateMany({ where: { driveId: id, status: 'BOOKED' }, data: { status: 'NO_SHOW' } });
      await this.audit.log({ actorUserId: user.id, action: `blood.drive_${status.toLowerCase()}`, entityType: 'BloodDrive', entityId: id, orgId }, tx);
    });
    return { ok: true };
  }

  /* ================================================================== admin */

  async adminBanks() {
    await this.expireDue();
    const now = new Date();
    const orgs = await this.prisma.organization.findMany({ where: { type: 'BLOOD_BANK' }, include: { bloodBankProfile: true, credentials: { where: { professionalId: null, resourceId: null }, select: { type: true, status: true, expiresAt: true } } }, orderBy: [{ verificationStatus: 'asc' }, { displayName: 'asc' }] });
    const ids = orgs.map((o) => o.id);
    const [stock, expiring, openReq, pending, wasted] = await Promise.all([
      this.stock(ids),
      this.prisma.bloodUnit.groupBy({ by: ['orgId'], where: { orgId: { in: ids }, status: 'AVAILABLE', expiresAt: { gt: now, lt: new Date(now.getTime() + 7 * DAY) } }, _count: { _all: true } }),
      this.prisma.bloodRequest.groupBy({ by: ['orgId'], where: { orgId: { in: ids }, status: { in: ['SUBMITTED', 'ACCEPTED'] } }, _count: { _all: true } }),
      this.prisma.bloodDonation.groupBy({ by: ['orgId'], where: { orgId: { in: ids }, testStatus: 'PENDING' }, _count: { _all: true } }),
      this.prisma.bloodUnit.groupBy({ by: ['orgId'], where: { orgId: { in: ids }, status: 'EXPIRED', expiresAt: { gte: new Date(now.getTime() - 30 * DAY) } }, _count: { _all: true } }),
    ]);
    const m = (rows: Array<{ orgId: string; _count: { _all: number } }>) => new Map(rows.map((r) => [r.orgId, r._count._all]));
    const [ex, op, pe, wa] = [m(expiring), m(openReq), m(pending), m(wasted)];
    const [donors, requests30, issued30] = await Promise.all([
      this.prisma.bloodDonor.count(),
      this.prisma.bloodRequest.count({ where: { createdAt: { gte: new Date(now.getTime() - 30 * DAY) } } }),
      this.prisma.bloodRequest.count({ where: { status: 'ISSUED', issuedAt: { gte: new Date(now.getTime() - 30 * DAY) } } }),
    ]);
    return {
      totals: { banks: orgs.length, verified: orgs.filter((o) => o.verificationStatus === 'VERIFIED').length, donors, requests30, issued30 },
      banks: orgs.map((o) => {
        const s = stock.get(o.id) ?? {};
        const ev = this.licenceOk(o);
        return {
          id: o.id, name: o.displayName, city: o.city, status: o.verificationStatus, category: o.bloodBankProfile?.category ?? 'PRIVATE', open24x7: o.bloodBankProfile?.open24x7 ?? false, isDemo: o.isDemo,
          available: Object.values(s).reduce((a, x) => a + Object.values(x).reduce((p, q) => p + q, 0), 0), expiring7d: ex.get(o.id) ?? 0, expired30: wa.get(o.id) ?? 0,
          openRequests: op.get(o.id) ?? 0, pendingTests: pe.get(o.id) ?? 0, stockUpdatedAt: o.bloodBankProfile?.stockUpdatedAt ?? null,
          licences: { ok: ev.ok, missing: ev.missing, expired: ev.expired, expiringSoon: ev.expiringSoon },
        };
      }),
    };
  }
}
