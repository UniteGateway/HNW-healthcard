import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { ChildConsentPurpose, Prisma } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import {
  BSQUARE_LIMITS,
  CHILD_CONSENT_INFO,
  MILESTONES,
  WELLNESS_GUIDE,
  ageBand,
  ageInMonths,
  bmi,
  checklistFollowUps,
  implausibleChange,
  wellnessFeedback,
  type MilestoneAnswer,
  childConsentSchema,
  childRegistrationSchema,
  developmentChecklistSchema,
  growthEntrySchema,
  safeguardingSchema,
  wellnessLogSchema,
} from '@hnw/validation';
import { PrismaService, Tx } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { NotificationsService } from '../common/notifications.service';
import { nextSequence } from '../common/counters';
import { decryptJson, encryptJson, sha256 } from '../common/crypto';
import type { AuthUser } from '../common/auth.decorators';

const DAY = 86_400_000;
type Registration = z.infer<typeof childRegistrationSchema>;
type ConsentInput = z.infer<typeof childConsentSchema>;
type GrowthInput = z.infer<typeof growthEntrySchema>;
type WellnessInput = z.infer<typeof wellnessLogSchema>;
type ChecklistInput = z.infer<typeof developmentChecklistSchema>;
type ConcernInput = z.infer<typeof safeguardingSchema>;
export interface ScreeningDetails { observations: string; advice?: string; professionalName?: string }

export const normPhone = (p: string) => p.replace(/\D/g, '').slice(-10);
export const phoneHash = (p: string) => sha256(`bsq-phone:${normPhone(p)}`);
const token = () => randomBytes(18).toString('base64url');
const istDay = (d: Date) => new Date(new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10) + 'T00:00:00.000Z');

@Injectable()
export class BsquareService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
  ) {}

  /* ================================================================== helpers */

  /** Loads a child the caller is guardian of. Others get 404 so profiles can't be probed. */
  async child(user: AuthUser, childId: string, opts: { allowClosed?: boolean } = {}) {
    const c = await this.prisma.bsqChild.findUnique({ where: { id: childId }, include: { familyMember: true, consents: { where: { withdrawnAt: null } } } });
    if (!c || c.guardianUserId !== user.id || (c.closedAt && !opts.allowClosed)) throw new NotFoundException('Child profile not found');
    return c;
  }

  activePurposes(c: { consents: Array<{ purpose: ChildConsentPurpose; withdrawnAt: Date | null }> }) {
    return new Set(c.consents.filter((x) => !x.withdrawnAt).map((x) => x.purpose));
  }

  private need(c: { consents: Array<{ purpose: ChildConsentPurpose; withdrawnAt: Date | null }> }, p: ChildConsentPurpose) {
    if (!this.activePurposes(c).has(p)) throw new ForbiddenException(`${CHILD_CONSENT_INFO[p].label} consent is needed first. You can give it under Parental consent.`);
  }

  private async guardianReady(user: AuthUser) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    if (!u.phone || !u.phoneVerifiedAt) throw new ForbiddenException('Verify your mobile number before adding a child. Consent for a child must come from a verified parent or guardian.');
    if (u.dateOfBirth && ageInMonths(u.dateOfBirth) < 18 * 12) throw new ForbiddenException('Only an adult parent or guardian can add a child.');
    return u;
  }

  private async cardNumber(tx: Tx) {
    for (let i = 0; i < 5; i++) {
      const n = `BSQ-${randomBytes(4).toString('hex').toUpperCase().slice(0, 4)}-${randomBytes(4).toString('hex').toUpperCase().slice(0, 4)}`;
      if (!(await tx.bsqChild.findUnique({ where: { cardNumber: n } }))) return n;
    }
    throw new ConflictException('Could not create a card number. Try again.');
  }

  private view(c: Awaited<ReturnType<BsquareService['child']>>) {
    const months = ageInMonths(c.familyMember.dateOfBirth);
    return {
      id: c.id, name: c.familyMember.name, firstName: c.familyMember.name.split(/\s+/)[0], dateOfBirth: c.familyMember.dateOfBirth, sex: c.familyMember.sex,
      ageMonths: months, band: ageBand(months), cardNumber: c.cardNumber, relationship: c.relationship, isDemo: c.isDemo, createdAt: c.createdAt,
      consents: [...this.activePurposes(c)],
    };
  }

  /* ================================================================== children */

  async list(user: AuthUser) {
    const rows = await this.prisma.bsqChild.findMany({
      where: { guardianUserId: user.id, closedAt: null }, orderBy: { createdAt: 'asc' },
      include: { familyMember: true, consents: { where: { withdrawnAt: null } }, enrolments: { where: { status: 'LINKED' }, include: { org: { select: { displayName: true } } } } },
    });
    const invites = await this.pendingInvites(user);
    return {
      children: rows.map((c) => ({ ...this.view(c), schools: c.enrolments.map((e) => ({ enrolmentId: e.id, orgId: e.orgId, school: e.org.displayName, classSection: e.classSection })) })),
      invites,
      limits: { max: BSQUARE_LIMITS.maxChildrenPerGuardian },
    };
  }

  async register(user: AuthUser, input: Registration, consent: ConsentInput) {
    const u = await this.guardianReady(user);
    if (!consent.purposes.includes('PROFILE')) throw new BadRequestException('Consent for the child profile is required.');
    const count = await this.prisma.bsqChild.count({ where: { guardianUserId: user.id, closedAt: null } });
    if (count >= BSQUARE_LIMITS.maxChildrenPerGuardian) throw new ConflictException(`You can add up to ${BSQUARE_LIMITS.maxChildrenPerGuardian} children.`);
    return this.prisma.$transaction(async (tx) => {
      let familyMemberId = input.familyMemberId;
      if (familyMemberId) {
        const fm = await tx.familyMember.findUnique({ where: { id: familyMemberId }, include: { bsqChild: true } });
        if (!fm || fm.userId !== user.id || fm.removedAt) throw new NotFoundException('Family member not found');
        if (ageInMonths(fm.dateOfBirth) >= BSQUARE_LIMITS.maxAgeYears * 12) throw new BadRequestException('BSquare is for children under 18.');
        if (fm.bsqChild && !fm.bsqChild.closedAt) throw new ConflictException('This child already has a BSquare profile.');
        if (fm.bsqChild) await tx.bsqChild.delete({ where: { id: fm.bsqChild.id } });
      } else {
        const fm = await tx.familyMember.create({ data: { userId: user.id, name: input.name, relation: 'CHILD', dateOfBirth: input.dateOfBirth, sex: input.sex } });
        familyMemberId = fm.id;
      }
      const child = await tx.bsqChild.create({
        data: {
          guardianUserId: user.id, familyMemberId, cardNumber: await this.cardNumber(tx), qrToken: token(), relationship: consent.relationship,
          consents: { create: consent.purposes.map((purpose) => ({ purpose, version: BSQUARE_LIMITS.consentVersion, grantedByUserId: user.id, relationship: consent.relationship })) },
        },
      });
      await this.audit.log({ actorUserId: user.id, action: 'bsquare.child_registered', entityType: 'BsqChild', entityId: child.id, metadata: { purposes: consent.purposes, phoneVerified: !!u.phoneVerifiedAt } }, tx);
      return { id: child.id, cardNumber: child.cardNumber };
    });
  }

  async detail(user: AuthUser, childId: string) {
    const c = await this.child(user, childId);
    const purposes = this.activePurposes(c);
    const [growth, screenings, checklist, wellness, enrolments] = await Promise.all([
      this.prisma.bsqGrowth.findMany({ where: { childId }, orderBy: { measuredOn: 'desc' }, take: 1 }),
      this.prisma.bsqScreening.findMany({ where: { childId, releasedAt: { not: null } }, orderBy: { releasedAt: 'desc' }, take: 5, include: { org: { select: { displayName: true } } } }),
      this.prisma.bsqChecklist.findFirst({ where: { childId }, orderBy: { completedAt: 'desc' } }),
      this.prisma.bsqWellnessLog.findMany({ where: { childId, loggedOn: { gte: new Date(Date.now() - 7 * DAY) } }, orderBy: { loggedOn: 'desc' } }),
      this.prisma.schoolEnrolment.findMany({ where: { childId, status: 'LINKED' }, include: { org: { select: { id: true, displayName: true } } } }),
    ]);
    const v = this.view(c);
    const latest = growth[0];
    const camps = enrolments.length ? await this.prisma.schoolCamp.findMany({
      where: { OR: enrolments.map((e) => ({ schoolOrgId: e.orgId, classes: { has: e.classSection } })), status: { in: ['REQUESTED', 'CONFIRMED'] }, date: { gte: istDay(new Date()) } },
      orderBy: { date: 'asc' }, take: 3, include: { provider: { select: { displayName: true } } },
    }) : [];
    const checklistSummary = checklist ? { band: checklist.band, completedAt: checklist.completedAt, ...checklistFollowUps(checklist.band as never, checklist.answers as Record<string, MilestoneAnswer>) } : null;
    return {
      child: v,
      consentInfo: Object.fromEntries(Object.entries(CHILD_CONSENT_INFO).map(([k, x]) => [k, { label: x.label, active: purposes.has(k as ChildConsentPurpose) }])),
      latestGrowth: latest ? { ...latest, bmi: bmi(latest.heightCm, latest.weightKg) } : null,
      screenings: screenings.map((s) => ({ id: s.id, kind: s.kind, outcome: s.outcome, provider: s.org.displayName, releasedAt: s.releasedAt })),
      checklist: checklistSummary,
      wellness: { days: wellness.length, guide: WELLNESS_GUIDE[v.band], latest: wellness[0] ? { ...wellness[0], feedback: wellnessFeedback(v.band, wellness[0]) } : null },
      schools: enrolments.map((e) => ({ enrolmentId: e.id, orgId: e.org.id, school: e.org.displayName, classSection: e.classSection, studentRef: e.studentRef })),
      upcomingCamps: camps.map((k) => ({ id: k.id, title: k.title, date: k.date, kinds: k.kinds, provider: k.provider.displayName, status: k.status, consented: purposes.has('SCHOOL_SCREENING') })),
    };
  }

  /* ================================================================== consent */

  async consents(user: AuthUser, childId: string) {
    const c = await this.child(user, childId);
    const history = await this.prisma.bsqConsent.findMany({ where: { childId }, orderBy: { grantedAt: 'desc' } });
    return { child: this.view(c), info: CHILD_CONSENT_INFO, version: BSQUARE_LIMITS.consentVersion, active: [...this.activePurposes(c)], history };
  }

  async grant(user: AuthUser, childId: string, input: ConsentInput) {
    const c = await this.child(user, childId);
    await this.guardianReady(user);
    const active = this.activePurposes(c);
    const add = input.purposes.filter((p) => !active.has(p));
    if (add.length) {
      await this.prisma.bsqConsent.createMany({ data: add.map((purpose) => ({ childId, purpose, version: BSQUARE_LIMITS.consentVersion, grantedByUserId: user.id, relationship: input.relationship })) });
      await this.audit.log({ actorUserId: user.id, action: 'bsquare.consent_granted', entityType: 'BsqChild', entityId: childId, metadata: { purposes: add } });
    }
    return { granted: add };
  }

  async withdraw(user: AuthUser, childId: string, purpose: ChildConsentPurpose) {
    const c = await this.child(user, childId);
    if (purpose === 'PROFILE') return this.close(user, childId);
    const r = await this.prisma.bsqConsent.updateMany({ where: { childId, purpose, withdrawnAt: null }, data: { withdrawnAt: new Date() } });
    if (!r.count) throw new NotFoundException('That consent is not active');
    await this.audit.log({ actorUserId: user.id, action: 'bsquare.consent_withdrawn', entityType: 'BsqChild', entityId: c.id, metadata: { purpose } });
    return { withdrawn: purpose };
  }

  /**
   * Closes a profile: withdraws every consent, unlinks schools, and deletes what the parent entered.
   * Professional screening records stay under clinical-record retention but are no longer shown or processed.
   */
  async close(user: AuthUser, childId: string) {
    await this.child(user, childId);
    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      await tx.bsqConsent.updateMany({ where: { childId, withdrawnAt: null }, data: { withdrawnAt: now } });
      await tx.schoolEnrolment.updateMany({ where: { childId, status: 'LINKED' }, data: { status: 'WITHDRAWN', childId: null } });
      await tx.bsqGrowth.deleteMany({ where: { childId, source: 'PARENT' } });
      await tx.bsqWellnessLog.deleteMany({ where: { childId } });
      await tx.bsqChecklist.deleteMany({ where: { childId } });
      await tx.bsqChild.update({ where: { id: childId }, data: { closedAt: now, qrToken: token() } });
      await this.audit.log({ actorUserId: user.id, action: 'bsquare.profile_closed', entityType: 'BsqChild', entityId: childId }, tx);
    });
    return { closed: true };
  }

  /* ================================================================== card */

  async card(user: AuthUser, childId: string) {
    const c = await this.child(user, childId);
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    return { child: this.view(c), qrToken: c.qrToken, guardianName: u.name, guardianPhoneLast4: u.phone ? normPhone(u.phone).slice(-4) : null, schools: (await this.prisma.schoolEnrolment.findMany({ where: { childId, status: 'LINKED' }, include: { org: { select: { displayName: true } } } })).map((e) => e.org.displayName) };
  }

  async rotateCard(user: AuthUser, childId: string) {
    await this.child(user, childId);
    await this.prisma.bsqChild.update({ where: { id: childId }, data: { qrToken: token() } });
    await this.audit.log({ actorUserId: user.id, action: 'bsquare.card_rotated', entityType: 'BsqChild', entityId: childId });
    return { rotated: true };
  }

  /* ================================================================== growth */

  async growth(user: AuthUser, childId: string) {
    const c = await this.child(user, childId);
    const rows = await this.prisma.bsqGrowth.findMany({ where: { childId }, orderBy: { measuredOn: 'asc' } });
    const v = this.view(c);
    return {
      child: v,
      canAdd: this.activePurposes(c).has('GROWTH_TRACKING'),
      entries: rows.map((r) => ({ ...r, bmi: bmi(r.heightCm, r.weightKg), ageMonths: ageInMonths(c.familyMember.dateOfBirth, r.measuredOn) })),
    };
  }

  async addGrowth(user: AuthUser, childId: string, input: GrowthInput) {
    const c = await this.child(user, childId);
    this.need(c, 'GROWTH_TRACKING');
    if (input.measuredOn < c.familyMember.dateOfBirth) throw new BadRequestException('The date is before your child’s date of birth.');
    if (input.headCm != null && ageInMonths(c.familyMember.dateOfBirth, input.measuredOn) >= 36) throw new BadRequestException('Head circumference is tracked only up to age 3.');
    const today = await this.prisma.bsqGrowth.count({ where: { childId, source: 'PARENT', createdAt: { gte: new Date(Date.now() - DAY) } } });
    if (today >= BSQUARE_LIMITS.maxGrowthPerDay) throw new ConflictException('You have added several entries today. Try again tomorrow.');
    const prev = await this.prisma.bsqGrowth.findFirst({ where: { childId, measuredOn: { lt: input.measuredOn }, heightCm: { not: null } }, orderBy: { measuredOn: 'desc' } });
    const row = await this.prisma.bsqGrowth.create({ data: { childId, measuredOn: input.measuredOn, heightCm: input.heightCm, weightKg: input.weightKg, headCm: input.headCm, source: 'PARENT', recordedByUserId: user.id } });
    return { id: row.id, bmi: bmi(row.heightCm, row.weightKg), warning: implausibleChange(prev, input) };
  }

  async deleteGrowth(user: AuthUser, childId: string, growthId: string) {
    await this.child(user, childId);
    const g = await this.prisma.bsqGrowth.findUnique({ where: { id: growthId } });
    if (!g || g.childId !== childId) throw new NotFoundException('Entry not found');
    if (g.source !== 'PARENT') throw new ForbiddenException('Entries recorded by a professional can’t be deleted here.');
    await this.prisma.bsqGrowth.delete({ where: { id: growthId } });
    return { deleted: true };
  }

  /* ================================================================== screenings and reports */

  async screenings(user: AuthUser, childId: string) {
    const c = await this.child(user, childId);
    const rows = await this.prisma.bsqScreening.findMany({ where: { childId, releasedAt: { not: null } }, orderBy: { releasedAt: 'desc' }, include: { org: { select: { displayName: true } }, camp: { select: { title: true, date: true, school: { select: { displayName: true } } } } } });
    return {
      child: this.view(c),
      screenings: rows.map((s) => {
        const d = decryptJson<ScreeningDetails>(s.detailsEnc);
        return { id: s.id, kind: s.kind, outcome: s.outcome, observations: d.observations, advice: d.advice ?? null, professionalName: d.professionalName ?? null, provider: s.org.displayName, camp: s.camp ? { title: s.camp.title, date: s.camp.date, school: s.camp.school.displayName } : null, releasedAt: s.releasedAt };
      }),
    };
  }

  async report(user: AuthUser, childId: string, log = true) {
    const [g, s, d] = await Promise.all([this.growth(user, childId), this.screenings(user, childId), this.detail(user, childId)]);
    const checklists = await this.prisma.bsqChecklist.findMany({ where: { childId }, orderBy: { completedAt: 'desc' }, take: 5 });
    if (log) await this.audit.log({ actorUserId: user.id, action: 'bsquare.report_viewed', entityType: 'BsqChild', entityId: childId });
    return {
      child: g.child, generatedAt: new Date(), growth: g.entries, screenings: s.screenings, schools: d.schools,
      checklists: checklists.map((c) => ({ completedAt: c.completedAt, band: c.band, ...checklistFollowUps(c.band as never, c.answers as Record<string, MilestoneAnswer>) })),
      disclaimer: 'This report collects what you and verified professionals recorded. It is not a diagnosis. Share it with your child’s doctor.',
    };
  }

  /* ================================================================== development, wellness */

  async checklist(user: AuthUser, childId: string) {
    const c = await this.child(user, childId);
    const v = this.view(c);
    const history = await this.prisma.bsqChecklist.findMany({ where: { childId }, orderBy: { completedAt: 'desc' }, take: 10 });
    return { child: v, items: MILESTONES[v.band], history: history.map((h) => ({ id: h.id, band: h.band, completedAt: h.completedAt, answers: h.answers, ...checklistFollowUps(h.band as never, h.answers as Record<string, MilestoneAnswer>) })) };
  }

  async saveChecklist(user: AuthUser, input: ChecklistInput) {
    const c = await this.child(user, input.childId);
    this.need(c, 'GROWTH_TRACKING');
    const band = this.view(c).band;
    const keys = new Set(MILESTONES[band].map((m) => m.key));
    const answers = Object.fromEntries(Object.entries(input.answers).filter(([k]) => keys.has(k)));
    if (!Object.keys(answers).length) throw new BadRequestException('Answer at least one item for your child’s age.');
    const row = await this.prisma.bsqChecklist.create({ data: { childId: c.id, band, answers } });
    return { id: row.id, ...checklistFollowUps(band, answers as Record<string, MilestoneAnswer>) };
  }

  async wellness(user: AuthUser, childId: string, days = 14) {
    const c = await this.child(user, childId);
    const v = this.view(c);
    const rows = await this.prisma.bsqWellnessLog.findMany({ where: { childId, loggedOn: { gte: istDay(new Date(Date.now() - (days - 1) * DAY)) } }, orderBy: { loggedOn: 'asc' } });
    const avg = (k: 'sleepHours' | 'activeMinutes' | 'screenMinutes' | 'fruitVegServings') => {
      const xs = rows.map((r) => r[k]).filter((x): x is number => x != null);
      return xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null;
    };
    const averages = { sleepHours: avg('sleepHours'), activeMinutes: avg('activeMinutes'), screenMinutes: avg('screenMinutes'), fruitVegServings: avg('fruitVegServings') };
    return { child: v, canLog: this.activePurposes(c).has('GROWTH_TRACKING'), guide: WELLNESS_GUIDE[v.band], logs: rows.map((r) => ({ ...r, feedback: wellnessFeedback(v.band, r) })), averages, feedback: wellnessFeedback(v.band, averages) };
  }

  async logWellness(user: AuthUser, input: WellnessInput) {
    const c = await this.child(user, input.childId);
    this.need(c, 'GROWTH_TRACKING');
    const day = istDay(input.loggedOn);
    if (day.getTime() > istDay(new Date()).getTime()) throw new BadRequestException('You can’t log a future day.');
    if (day.getTime() < istDay(new Date()).getTime() - 30 * DAY) throw new BadRequestException('You can log the last 30 days only.');
    const data = { sleepHours: input.sleepHours, activeMinutes: input.activeMinutes, screenMinutes: input.screenMinutes, fruitVegServings: input.fruitVegServings };
    const row = await this.prisma.bsqWellnessLog.upsert({ where: { childId_loggedOn: { childId: c.id, loggedOn: day } }, create: { childId: c.id, loggedOn: day, ...data }, update: data });
    return { id: row.id, feedback: wellnessFeedback(this.view(c).band, row) };
  }

  /* ================================================================== schools (parent side) */

  private async pendingInvites(user: AuthUser) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    if (!u.phone || !u.phoneVerifiedAt) return [];
    const rows = await this.prisma.schoolEnrolment.findMany({ where: { guardianPhoneHash: phoneHash(u.phone), status: 'INVITED', inviteExpiresAt: { gt: new Date() } }, include: { org: { select: { displayName: true, city: true } } } });
    return rows.map((r) => ({ enrolmentId: r.id, school: r.org.displayName, city: r.org.city, studentName: r.studentName, classSection: r.classSection, expiresAt: r.inviteExpiresAt }));
  }

  /** Links a child to a school roll entry. The invite must match the guardian's verified mobile number. */
  async link(user: AuthUser, body: { inviteCode?: string; enrolmentId?: string; childId: string; screening: boolean; communications: boolean }) {
    const c = await this.child(user, body.childId);
    const u = await this.guardianReady(user);
    const e = body.enrolmentId
      ? await this.prisma.schoolEnrolment.findUnique({ where: { id: body.enrolmentId }, include: { org: true } })
      : await this.prisma.schoolEnrolment.findUnique({ where: { inviteCode: (body.inviteCode ?? '').trim().toUpperCase() }, include: { org: true } });
    // Same reply for a wrong code and someone else's code, so invites can't be probed.
    if (!e || e.guardianPhoneHash !== phoneHash(u.phone!) || e.status !== 'INVITED' || e.inviteExpiresAt < new Date()) throw new NotFoundException('That invitation was not found for your mobile number, or it has expired. Ask the school for a new one.');
    if (e.org.verificationStatus !== 'VERIFIED') throw new ForbiddenException('This school is not verified on HNW yet.');
    const purposes: ChildConsentPurpose[] = [...(body.screening ? ['SCHOOL_SCREENING' as const] : []), ...(body.communications ? ['SCHOOL_COMMUNICATIONS' as const] : [])];
    await this.prisma.$transaction(async (tx) => {
      await tx.schoolEnrolment.update({ where: { id: e.id }, data: { status: 'LINKED', childId: c.id, linkedAt: new Date() } });
      const active = this.activePurposes(c);
      const add = purposes.filter((p) => !active.has(p));
      if (add.length) await tx.bsqConsent.createMany({ data: add.map((purpose) => ({ childId: c.id, purpose, version: BSQUARE_LIMITS.consentVersion, grantedByUserId: user.id, relationship: c.relationship })) });
      await this.audit.log({ actorUserId: user.id, action: 'bsquare.school_linked', entityType: 'BsqChild', entityId: c.id, orgId: e.orgId, metadata: { enrolmentId: e.id, purposes } }, tx);
      await this.notify.notifyOrg(e.orgId, 'A parent linked a student', `${e.studentName} (${e.classSection}) is now linked on BSquare.`, `/portal/school/parental-consent`, tx);
    });
    return { linked: true, school: e.org.displayName };
  }

  async declineInvite(user: AuthUser, enrolmentId: string) {
    const u = await this.guardianReady(user);
    const e = await this.prisma.schoolEnrolment.findUnique({ where: { id: enrolmentId } });
    if (!e || e.guardianPhoneHash !== phoneHash(u.phone!) || e.status !== 'INVITED') throw new NotFoundException('Invitation not found');
    await this.prisma.schoolEnrolment.update({ where: { id: e.id }, data: { status: 'DECLINED' } });
    await this.audit.log({ actorUserId: user.id, action: 'bsquare.school_declined', entityType: 'SchoolEnrolment', entityId: e.id, orgId: e.orgId });
    return { declined: true };
  }

  async unlink(user: AuthUser, childId: string, enrolmentId: string) {
    await this.child(user, childId);
    const e = await this.prisma.schoolEnrolment.findUnique({ where: { id: enrolmentId } });
    if (!e || e.childId !== childId || e.status !== 'LINKED') throw new NotFoundException('School link not found');
    await this.prisma.schoolEnrolment.update({ where: { id: e.id }, data: { status: 'WITHDRAWN', childId: null } });
    await this.audit.log({ actorUserId: user.id, action: 'bsquare.school_unlinked', entityType: 'BsqChild', entityId: childId, orgId: e.orgId });
    return { unlinked: true };
  }

  private async linkedFor(user: AuthUser, purpose?: ChildConsentPurpose) {
    const kids = await this.prisma.bsqChild.findMany({ where: { guardianUserId: user.id, closedAt: null }, include: { familyMember: true, consents: { where: { withdrawnAt: null } }, enrolments: { where: { status: 'LINKED' }, include: { org: { select: { id: true, displayName: true } } } } } });
    return kids.flatMap((k) => (purpose && !this.activePurposes(k).has(purpose) ? [] : k.enrolments.map((e) => ({ child: k, enrolment: e, screening: this.activePurposes(k).has('SCHOOL_SCREENING') }))));
  }

  async calendar(user: AuthUser) {
    const links = await this.linkedFor(user);
    if (!links.length) return { events: [], linked: 0 };
    const from = istDay(new Date(Date.now() - 7 * DAY));
    const [camps, notices] = await Promise.all([
      this.prisma.schoolCamp.findMany({ where: { OR: links.map((l) => ({ schoolOrgId: l.enrolment.orgId, classes: { has: l.enrolment.classSection } })), status: { in: ['REQUESTED', 'CONFIRMED', 'COMPLETED'] }, date: { gte: from } }, include: { school: { select: { displayName: true } }, provider: { select: { displayName: true } } }, orderBy: { date: 'asc' } }),
      this.prisma.schoolNotice.findMany({ where: { orgId: { in: [...new Set(links.map((l) => l.enrolment.orgId))] }, eventOn: { gte: from } }, include: { org: { select: { displayName: true } } }, orderBy: { eventOn: 'asc' } }),
    ]);
    const events = [
      ...camps.map((k) => ({
        id: k.id, type: 'CAMP' as const, title: k.title, date: k.date, school: k.school.displayName, detail: `Screening by ${k.provider.displayName}`, kinds: k.kinds, status: k.status,
        children: links.filter((l) => l.enrolment.orgId === k.schoolOrgId && k.classes.includes(l.enrolment.classSection)).map((l) => ({ name: l.child.familyMember.name.split(/\s+/)[0], consented: l.screening })),
      })),
      ...notices.filter((n) => !n.classes.length || links.some((l) => l.enrolment.orgId === n.orgId && n.classes.includes(l.enrolment.classSection))).map((n) => ({ id: n.id, type: n.kind as string, title: n.title, date: n.eventOn!, school: n.org.displayName, detail: n.body.slice(0, 160), kinds: [], status: null, children: [] })),
    ].sort((a, b) => +new Date(a.date) - +new Date(b.date));
    return { events, linked: links.length };
  }

  async messages(user: AuthUser) {
    const links = await this.linkedFor(user, 'SCHOOL_COMMUNICATIONS');
    const all = await this.linkedFor(user);
    if (!links.length) return { notices: [], linked: all.length, consented: 0 };
    const rows = await this.prisma.schoolNotice.findMany({ where: { orgId: { in: [...new Set(links.map((l) => l.enrolment.orgId))] } }, include: { org: { select: { displayName: true } } }, orderBy: { createdAt: 'desc' }, take: 50 });
    const visible = rows.filter((n) => !n.classes.length || links.some((l) => l.enrolment.orgId === n.orgId && n.classes.includes(l.enrolment.classSection)));
    return { notices: visible.map((n) => ({ id: n.id, title: n.title, body: n.body, kind: n.kind, eventOn: n.eventOn, school: n.org.displayName, createdAt: n.createdAt, classes: n.classes })), linked: all.length, consented: links.length };
  }

  /* ================================================================== expert sharing */

  async createShare(user: AuthUser, childId: string) {
    const c = await this.child(user, childId);
    this.need(c, 'EXPERT_SHARING');
    const code = randomBytes(5).toString('hex').toUpperCase();
    const expiresAt = new Date(Date.now() + 7 * DAY);
    const row = await this.prisma.bsqShare.create({ data: { childId, codeHash: sha256(`bsq-share:${code}`), expiresAt } });
    await this.audit.log({ actorUserId: user.id, action: 'bsquare.share_created', entityType: 'BsqChild', entityId: childId, metadata: { shareId: row.id, expiresAt } });
    return { id: row.id, code, expiresAt };
  }

  async shares(user: AuthUser, childId: string) {
    await this.child(user, childId);
    const rows = await this.prisma.bsqShare.findMany({ where: { childId }, orderBy: { createdAt: 'desc' }, take: 20 });
    return { shares: rows.map((r) => ({ id: r.id, expiresAt: r.expiresAt, revokedAt: r.revokedAt, viewCount: r.viewCount, createdAt: r.createdAt, active: !r.revokedAt && r.expiresAt > new Date() })) };
  }

  async revokeShare(user: AuthUser, childId: string, shareId: string) {
    await this.child(user, childId);
    const r = await this.prisma.bsqShare.updateMany({ where: { id: shareId, childId, revokedAt: null }, data: { revokedAt: new Date() } });
    if (!r.count) throw new NotFoundException('Share code not found');
    return { revoked: true };
  }

  /** A verified professional opens a parent's share code. Every view is logged and shown to the parent. */
  async expertView(user: AuthUser, code: string) {
    const pro = await this.prisma.professional.findFirst({ where: { userId: user.id, verificationStatus: 'VERIFIED' }, include: { org: true } });
    if (!pro || pro.org.verificationStatus !== 'VERIFIED') throw new ForbiddenException('Only verified professionals can open a BSquare share code.');
    const share = await this.prisma.bsqShare.findUnique({ where: { codeHash: sha256(`bsq-share:${code.trim().toUpperCase()}`) } });
    const c = share && !share.revokedAt && share.expiresAt > new Date()
      ? await this.prisma.bsqChild.findUnique({ where: { id: share.childId }, include: { familyMember: true, consents: { where: { withdrawnAt: null } } } })
      : null;
    if (!share || !c || c.closedAt || !this.activePurposes(c).has('EXPERT_SHARING')) throw new NotFoundException('That code was not found or has expired.');
    const r = await this.report({ id: c.guardianUserId, memberships: [] } as unknown as AuthUser, c.id, false);
    await this.prisma.bsqShare.update({ where: { id: share.id }, data: { viewCount: { increment: 1 } } });
    await this.audit.log({ actorUserId: user.id, action: 'bsquare.expert_viewed', entityType: 'BsqChild', entityId: c.id, orgId: pro.orgId, metadata: { professional: pro.fullName } });
    await this.notify.notifyUsers([c.guardianUserId], 'An expert opened your child’s BSquare summary', `${pro.fullName} (${pro.org.displayName}) viewed ${c.familyMember.name.split(/\s+/)[0]}’s summary with your share code.`, `/bsquare/child-privacy?child=${c.id}`);
    return { ...r, viewer: { name: pro.fullName, org: pro.org.displayName } };
  }

  /* ================================================================== privacy */

  async privacy(user: AuthUser, childId: string) {
    const c = await this.child(user, childId);
    const [history, access, counts] = await Promise.all([
      this.prisma.bsqConsent.findMany({ where: { childId }, orderBy: { grantedAt: 'desc' } }),
      this.prisma.auditEvent.findMany({ where: { entityType: 'BsqChild', entityId: childId, NOT: { actorUserId: user.id } }, orderBy: { createdAt: 'desc' }, take: 50 }),
      Promise.all([this.prisma.bsqGrowth.count({ where: { childId } }), this.prisma.bsqScreening.count({ where: { childId, releasedAt: { not: null } } }), this.prisma.bsqWellnessLog.count({ where: { childId } }), this.prisma.bsqChecklist.count({ where: { childId } })]),
    ]);
    const actors = await this.prisma.user.findMany({ where: { id: { in: access.map((a) => a.actorUserId!).filter(Boolean) } }, select: { id: true, name: true } });
    const orgs = await this.prisma.organization.findMany({ where: { id: { in: access.map((a) => a.orgId!).filter(Boolean) } }, select: { id: true, displayName: true } });
    return {
      child: this.view(c), consentHistory: history,
      access: access.map((a) => ({ id: a.id, action: a.action, at: a.createdAt, who: actors.find((x) => x.id === a.actorUserId)?.name ?? 'HNW system', org: orgs.find((o) => o.id === a.orgId)?.displayName ?? null })),
      holdings: { growth: counts[0], screenings: counts[1], wellnessDays: counts[2], checklists: counts[3] },
      promises: [
        'No advertising, tracking or recommendations are aimed at your child.',
        'Schools see attendance and totals across many children, never your child’s results.',
        'Banks, insurers, sellers and advertisers never get your child’s information.',
        'Professionals see records only at a school camp you consented to, or with a share code you create.',
      ],
    };
  }

  async exportData(user: AuthUser, childId: string) {
    const r = await this.report(user, childId);
    const consents = await this.prisma.bsqConsent.findMany({ where: { childId } });
    const wellness = await this.prisma.bsqWellnessLog.findMany({ where: { childId } });
    await this.audit.log({ actorUserId: user.id, action: 'bsquare.data_exported', entityType: 'BsqChild', entityId: childId });
    return { exportedAt: new Date(), ...r, consents, wellness };
  }

  /* ================================================================== safeguarding (anyone signed in) */

  async reportConcern(user: AuthUser, input: ConcernInput & { schoolOrgId?: string }) {
    if (input.schoolOrgId) {
      const s = await this.prisma.organization.findUnique({ where: { id: input.schoolOrgId } });
      if (!s || s.type !== 'SCHOOL') throw new NotFoundException('School not found');
    }
    return createConcern(this.prisma, this.audit, this.notify, user, { ...input, orgId: input.schoolOrgId ?? null });
  }
}

/** Shared by parents, schools and staff. Details are encrypted; the school's leads and HNW admins are told without details. */
export async function createConcern(prisma: PrismaService, audit: AuditService, notify: NotificationsService, user: AuthUser, input: ConcernInput & { orgId: string | null }) {
  return prisma.$transaction(async (tx) => {
    const seq = await nextSequence(tx, 'safeguarding');
    const code = `SG-${String(seq).padStart(6, '0')}`;
    const row = await tx.safeguardingConcern.create({
      data: {
        code, orgId: input.orgId, reporterUserId: user.id, category: input.category, immediateDanger: input.immediateDanger,
        detailsEnc: encryptJson({ description: input.description, childRef: input.childRef ?? null }),
        historyEnc: encryptJson([{ at: new Date().toISOString(), status: 'OPEN', note: 'Concern reported', by: user.id }]),
      },
    });
    await audit.log({ actorUserId: user.id, action: 'safeguarding.reported', entityType: 'SafeguardingConcern', entityId: row.id, orgId: input.orgId, metadata: { category: input.category, immediateDanger: input.immediateDanger } }, tx);
    const admins = await tx.user.findMany({ where: { platformRole: { in: ['PLATFORM_ADMIN', 'SUPER_ADMIN'] }, disabledAt: null }, select: { id: true } });
    await notify.notifyUsers(admins.map((a) => a.id), `Safeguarding concern ${code}`, `A ${input.immediateDanger ? 'URGENT ' : ''}concern was reported. Open it in the admin console.`, '/admin/corporates-schools?tab=safeguarding', tx);
    if (input.orgId) {
      const leads = await tx.orgMembership.findMany({ where: { orgId: input.orgId, role: { in: ['OWNER', 'ADMIN'] } }, select: { userId: true } });
      await notify.notifyUsers(leads.map((l) => l.userId).filter((id) => id !== user.id), `Safeguarding concern ${code}`, 'A concern was reported for your school. Open Safeguarding to respond.', '/portal/school/safeguarding', tx);
    }
    return { id: row.id, code };
  });
}

export type ConcernRow = Prisma.SafeguardingConcernGetPayload<object>;
