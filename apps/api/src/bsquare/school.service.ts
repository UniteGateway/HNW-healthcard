import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { CampAttendanceStatus, ChildScreeningKind, OrgRole, SafeguardingStatus } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import {
  BSQUARE_LIMITS,
  MANDATORY_REPORT_CATEGORIES,
  ORG_REQUIRED_CREDENTIALS,
  SCREENING_KINDS,
  SCREENING_OUTCOMES,
  ageInMonths,
  evaluateCredentials,
  inviteExpiry,
  schoolSuppress,
  campSchema,
  noticeSchema,
  percentileSchema,
  safeguardingSchema,
  safeguardingUpdateSchema,
  schoolProfileSchema,
  screeningRecordSchema,
  studentSchema,
} from '@hnw/validation';
import { PrismaService } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { NotificationsService } from '../common/notifications.service';
import { nextSequence } from '../common/counters';
import { decryptJson, encryptJson } from '../common/crypto';
import { isAdmin, isSupport, requireOrgRole } from '../common/access';
import type { AuthUser } from '../common/auth.decorators';
import { createConcern, normPhone, phoneHash, type ScreeningDetails } from './bsquare.service';

const DAY = 86_400_000;
const istDay = (d: Date) => new Date(new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10) + 'T00:00:00.000Z');
const PROVIDER_TYPES = ['HOSPITAL', 'DOCTOR_PRACTICE', 'DIAGNOSTIC_LAB'] as const;
const CLINICAL_ROLES = ['SURGEON', 'ANAESTHESIOLOGIST', 'PHYSICIAN', 'INTENSIVIST', 'RADIOLOGIST', 'PATHOLOGIST', 'RESIDENT_DOCTOR', 'NURSE', 'PHYSIOTHERAPIST'];
type Student = z.infer<typeof studentSchema>;
type CampInput = z.infer<typeof campSchema>;
type NoticeInput = z.infer<typeof noticeSchema>;
type ProfileInput = z.infer<typeof schoolProfileSchema>;
type ConcernInput = z.infer<typeof safeguardingSchema>;
type ConcernUpdate = z.infer<typeof safeguardingUpdateSchema>;
export const screeningBody = screeningRecordSchema.extend(percentileSchema.shape);
type ScreeningInput = z.infer<typeof screeningBody>;
interface HistoryItem { at: string; status: string; note: string; by: string; referredTo?: string }

@Injectable()
export class SchoolService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
  ) {}

  /* ================================================================== access */

  private async school(user: AuthUser, orgId: string, min: OrgRole, adminRead = false) {
    requireOrgRole(user, orgId, min, { adminRead });
    const org = await this.prisma.organization.findUnique({ where: { id: orgId }, include: { schoolProfile: true, credentials: { where: { professionalId: null, resourceId: null } } } });
    if (!org || org.type !== 'SCHOOL') throw new NotFoundException('School not found');
    return org;
  }

  private requireVerified(org: { verificationStatus: string }) {
    if (org.verificationStatus !== 'VERIFIED') throw new ForbiddenException('HNW must verify your school before you can do this.');
  }

  private async provider(user: AuthUser, orgId: string, min: OrgRole) {
    requireOrgRole(user, orgId, min);
    const org = await this.prisma.organization.findUnique({ where: { id: orgId } });
    if (!org || !(PROVIDER_TYPES as readonly string[]).includes(org.type)) throw new NotFoundException('Organisation not found');
    return org;
  }

  private async inviteCode() {
    for (let i = 0; i < 5; i++) {
      const c = `S${randomBytes(5).toString('hex').toUpperCase().slice(0, 7)}`;
      if (!(await this.prisma.schoolEnrolment.findUnique({ where: { inviteCode: c } }))) return c;
    }
    throw new ConflictException('Could not create an invitation code. Try again.');
  }

  /* ================================================================== school: overview, profile */

  async overview(user: AuthUser, orgId: string) {
    const org = await this.school(user, orgId, 'VIEWER', true);
    const [byStatus, consented, camps, concerns, notices] = await Promise.all([
      this.prisma.schoolEnrolment.groupBy({ by: ['status'], where: { orgId }, _count: true }),
      this.screeningConsented(orgId),
      this.prisma.schoolCamp.findMany({ where: { schoolOrgId: orgId, date: { gte: istDay(new Date()) }, status: { in: ['REQUESTED', 'CONFIRMED'] } }, orderBy: { date: 'asc' }, take: 5, include: { provider: { select: { displayName: true } } } }),
      this.prisma.safeguardingConcern.count({ where: { orgId, status: { in: ['OPEN', 'ACKNOWLEDGED'] } } }),
      this.prisma.schoolNotice.count({ where: { orgId } }),
    ]);
    const count = (s: string) => byStatus.find((b) => b.status === s)?._count ?? 0;
    const cred = evaluateCredentials(ORG_REQUIRED_CREDENTIALS.SCHOOL, org.credentials.map((c) => ({ type: c.type, status: c.status, expiresAt: c.expiresAt })));
    return {
      org: { id: org.id, name: org.displayName, city: org.city, verificationStatus: org.verificationStatus, isDemo: org.isDemo },
      profile: org.schoolProfile,
      students: { invited: count('INVITED'), linked: count('LINKED'), declined: count('DECLINED'), withdrawn: count('WITHDRAWN'), total: byStatus.reduce((a, b) => a + b._count, 0) },
      screeningConsented: consented.size,
      upcomingCamps: camps.map((c) => ({ id: c.id, code: c.code, title: c.title, date: c.date, status: c.status, provider: c.provider.displayName, kinds: c.kinds })),
      openConcerns: concerns,
      notices,
      credentials: cred,
    };
  }

  private async screeningConsented(orgId: string) {
    const rows = await this.prisma.schoolEnrolment.findMany({ where: { orgId, status: 'LINKED', child: { closedAt: null, consents: { some: { purpose: 'SCHOOL_SCREENING', withdrawnAt: null } } } }, select: { id: true } });
    return new Set(rows.map((r) => r.id));
  }

  async profile(user: AuthUser, orgId: string) {
    const org = await this.school(user, orgId, 'VIEWER', true);
    return {
      org: { id: org.id, displayName: org.displayName, legalName: org.legalName, city: org.city, state: org.state, addressLine: org.addressLine, contactEmail: org.contactEmail, contactPhone: org.contactPhone, verificationStatus: org.verificationStatus },
      profile: org.schoolProfile,
      credentials: org.credentials.map((c) => ({ id: c.id, type: c.type, number: c.number, issuingAuthority: c.issuingAuthority, expiresAt: c.expiresAt, status: c.status })),
    };
  }

  async saveProfile(user: AuthUser, orgId: string, input: ProfileInput) {
    await this.school(user, orgId, 'ADMIN');
    const data = { board: input.board, udiseCode: input.udiseCode ?? null, principalName: input.principalName, safeguardingLeadName: input.safeguardingLeadName, safeguardingLeadPhone: normPhone(input.safeguardingLeadPhone), studentCount: input.studentCount ?? null };
    await this.prisma.$transaction([
      this.prisma.organization.update({ where: { id: orgId }, data: { displayName: input.displayName, ...(input.contactEmail ? { contactEmail: input.contactEmail } : {}) } }),
      this.prisma.schoolProfile.upsert({ where: { orgId }, create: { orgId, ...data }, update: data }),
    ]);
    await this.audit.log({ actorUserId: user.id, action: 'school.profile_updated', entityType: 'Organization', entityId: orgId, orgId });
    return this.profile(user, orgId);
  }

  /* ================================================================== school: students and consent status */

  async students(user: AuthUser, orgId: string, q: Record<string, string>) {
    await this.school(user, orgId, 'VIEWER', true);
    const consented = await this.screeningConsented(orgId);
    const rows = await this.prisma.schoolEnrolment.findMany({
      where: { orgId, ...(q.classSection ? { classSection: q.classSection } : {}), ...(q.status ? { status: q.status as never } : {}), ...(q.q ? { OR: [{ studentName: { contains: q.q, mode: 'insensitive' } }, { studentRef: { contains: q.q, mode: 'insensitive' } }] } : {}) },
      orderBy: [{ classSection: 'asc' }, { studentName: 'asc' }],
      include: { child: { select: { consents: { where: { withdrawnAt: null }, select: { purpose: true } } } } },
    });
    const classes = await this.prisma.schoolEnrolment.findMany({ where: { orgId }, distinct: ['classSection'], select: { classSection: true }, orderBy: { classSection: 'asc' } });
    const support = !user.memberships.some((m) => m.orgId === orgId);
    return {
      classes: classes.map((c) => c.classSection),
      students: rows.map((r) => ({
        id: r.id, studentRef: r.studentRef, studentName: support ? `${r.studentName.split(/\s+/)[0]} ${r.studentName.split(/\s+/).slice(1).map((w) => w[0] + '.').join(' ')}`.trim() : r.studentName,
        classSection: r.classSection, status: r.status, guardianPhoneLast4: r.guardianPhoneLast4,
        inviteCode: r.status === 'INVITED' && !support ? r.inviteCode : null, inviteExpiresAt: r.inviteExpiresAt, linkedAt: r.linkedAt,
        screeningConsent: consented.has(r.id), communicationsConsent: !!r.child?.consents.some((c) => c.purpose === 'SCHOOL_COMMUNICATIONS'),
      })),
    };
  }

  async addStudents(user: AuthUser, orgId: string, rows: Student[]) {
    const org = await this.school(user, orgId, 'STAFF');
    this.requireVerified(org);
    const existing = new Set((await this.prisma.schoolEnrolment.findMany({ where: { orgId, studentRef: { in: rows.map((r) => r.studentRef) } }, select: { studentRef: true } })).map((r) => r.studentRef));
    const created: Array<{ studentRef: string; studentName: string; inviteCode: string }> = [];
    const skipped: Array<{ studentRef: string; reason: string }> = [];
    const seen = new Set<string>();
    for (const r of rows) {
      if (existing.has(r.studentRef) || seen.has(r.studentRef)) { skipped.push({ studentRef: r.studentRef, reason: 'Student ID already on the roll' }); continue; }
      seen.add(r.studentRef);
      const inviteCode = await this.inviteCode();
      await this.prisma.schoolEnrolment.create({ data: { orgId, studentRef: r.studentRef, studentName: r.name, classSection: r.classSection.toUpperCase(), guardianPhoneHash: phoneHash(r.guardianPhone), guardianPhoneLast4: normPhone(r.guardianPhone).slice(-4), inviteCode, inviteExpiresAt: inviteExpiry() } });
      created.push({ studentRef: r.studentRef, studentName: r.name, inviteCode });
    }
    await this.audit.log({ actorUserId: user.id, action: 'school.students_added', entityType: 'Organization', entityId: orgId, orgId, metadata: { created: created.length, skipped: skipped.length } });
    return { created, skipped, note: 'Give each family its invitation code. A parent can link only with the mobile number you entered.' };
  }

  async reinvite(user: AuthUser, orgId: string, enrolmentId: string) {
    await this.school(user, orgId, 'STAFF');
    const e = await this.prisma.schoolEnrolment.findUnique({ where: { id: enrolmentId } });
    if (!e || e.orgId !== orgId) throw new NotFoundException('Student not found');
    if (e.status === 'LINKED') throw new ConflictException('This student is already linked by a parent.');
    const inviteCode = await this.inviteCode();
    await this.prisma.schoolEnrolment.update({ where: { id: e.id }, data: { inviteCode, inviteExpiresAt: inviteExpiry(), status: 'INVITED' } });
    return { inviteCode };
  }

  async withdrawStudent(user: AuthUser, orgId: string, enrolmentId: string) {
    await this.school(user, orgId, 'ADMIN');
    const e = await this.prisma.schoolEnrolment.findUnique({ where: { id: enrolmentId } });
    if (!e || e.orgId !== orgId) throw new NotFoundException('Student not found');
    await this.prisma.schoolEnrolment.update({ where: { id: e.id }, data: { status: 'WITHDRAWN', childId: null } });
    await this.audit.log({ actorUserId: user.id, action: 'school.student_withdrawn', entityType: 'SchoolEnrolment', entityId: e.id, orgId });
    return { withdrawn: true };
  }

  async consentSummary(user: AuthUser, orgId: string) {
    await this.school(user, orgId, 'VIEWER', true);
    const consented = await this.screeningConsented(orgId);
    const rows = await this.prisma.schoolEnrolment.findMany({ where: { orgId, status: { not: 'WITHDRAWN' } }, select: { id: true, classSection: true, status: true } });
    const byClass = new Map<string, { classSection: string; total: number; linked: number; screening: number; declined: number }>();
    for (const r of rows) {
      const b = byClass.get(r.classSection) ?? { classSection: r.classSection, total: 0, linked: 0, screening: 0, declined: 0 };
      b.total++;
      if (r.status === 'LINKED') b.linked++;
      if (r.status === 'DECLINED') b.declined++;
      if (consented.has(r.id)) b.screening++;
      byClass.set(r.classSection, b);
    }
    return { classes: [...byClass.values()].sort((a, b) => a.classSection.localeCompare(b.classSection)), consentVersion: BSQUARE_LIMITS.consentVersion };
  }

  /* ================================================================== school: camps */

  async campProviders(user: AuthUser, orgId: string) {
    const org = await this.school(user, orgId, 'STAFF');
    const rows = await this.prisma.organization.findMany({ where: { type: { in: [...PROVIDER_TYPES] }, verificationStatus: 'VERIFIED', city: org.city }, select: { id: true, displayName: true, type: true, city: true }, orderBy: { displayName: 'asc' } });
    return { providers: rows };
  }

  async camps(user: AuthUser, orgId: string) {
    await this.school(user, orgId, 'VIEWER', true);
    const rows = await this.prisma.schoolCamp.findMany({ where: { schoolOrgId: orgId }, orderBy: { date: 'desc' }, include: { provider: { select: { displayName: true, contactPhone: true, contactEmail: true } }, _count: { select: { attendance: true, screenings: { where: { releasedAt: { not: null } } } } } } });
    return { camps: rows.map((c) => ({ id: c.id, code: c.code, title: c.title, date: c.date, kinds: c.kinds, classes: c.classes, notes: c.notes, status: c.status, decisionNote: c.decisionNote, decidedAt: c.decidedAt, completedAt: c.completedAt, provider: c.provider, marked: c._count.attendance, released: c._count.screenings, isDemo: c.isDemo })) };
  }

  async createCamp(user: AuthUser, orgId: string, input: CampInput) {
    const org = await this.school(user, orgId, 'STAFF');
    this.requireVerified(org);
    const p = await this.prisma.organization.findUnique({ where: { id: input.providerOrgId } });
    if (!p || !(PROVIDER_TYPES as readonly string[]).includes(p.type) || p.verificationStatus !== 'VERIFIED') throw new BadRequestException('Choose a verified hospital, doctor practice or lab.');
    const camp = await this.prisma.$transaction(async (tx) => {
      const seq = await nextSequence(tx, 'school-camp');
      const c = await tx.schoolCamp.create({ data: { code: `CAMP-${String(seq).padStart(5, '0')}`, schoolOrgId: orgId, providerOrgId: p.id, title: input.title, date: input.date, kinds: input.kinds, classes: input.classes.map((x) => x.toUpperCase()), notes: input.notes, createdByUserId: user.id } });
      await this.notify.notifyOrg(p.id, 'School health camp request', `${org.displayName} asked you to run “${input.title}”. Accept or decline under School camps.`, `/partner/${p.id}/camps`, tx);
      await this.audit.log({ actorUserId: user.id, action: 'school.camp_requested', entityType: 'SchoolCamp', entityId: c.id, orgId }, tx);
      return c;
    });
    return { id: camp.id, code: camp.code };
  }

  async cancelCamp(user: AuthUser, orgId: string, campId: string) {
    await this.school(user, orgId, 'STAFF');
    const c = await this.prisma.schoolCamp.findUnique({ where: { id: campId } });
    if (!c || c.schoolOrgId !== orgId) throw new NotFoundException('Camp not found');
    if (!['REQUESTED', 'CONFIRMED'].includes(c.status)) throw new ConflictException('Only upcoming camps can be cancelled.');
    if (await this.prisma.bsqScreening.count({ where: { campId } })) throw new ConflictException('Screenings are already recorded for this camp.');
    await this.prisma.schoolCamp.update({ where: { id: c.id }, data: { status: 'CANCELLED', decidedAt: new Date() } });
    await this.notify.notifyOrg(c.providerOrgId, 'School camp cancelled', `“${c.title}” on ${c.date.toISOString().slice(0, 10)} was cancelled by the school.`, `/partner/${c.providerOrgId}/camps`);
    return { cancelled: true };
  }

  /** Students in the camp's classes. Only those whose parent gave screening consent can be marked present. */
  async roster(user: AuthUser, orgId: string, campId: string) {
    await this.school(user, orgId, 'VIEWER', true);
    const camp = await this.prisma.schoolCamp.findUnique({ where: { id: campId }, include: { attendance: true } });
    if (!camp || camp.schoolOrgId !== orgId) throw new NotFoundException('Camp not found');
    const consented = await this.screeningConsented(orgId);
    const rows = await this.prisma.schoolEnrolment.findMany({ where: { orgId, classSection: { in: camp.classes }, status: { not: 'WITHDRAWN' } }, orderBy: [{ classSection: 'asc' }, { studentName: 'asc' }] });
    const marks = new Map(camp.attendance.map((a) => [a.enrolmentId, a.status]));
    return {
      camp: { id: camp.id, code: camp.code, title: camp.title, date: camp.date, status: camp.status, classes: camp.classes, kinds: camp.kinds, canMark: this.canMark(camp) },
      students: rows.map((r) => ({ id: r.id, studentRef: r.studentRef, studentName: r.studentName, classSection: r.classSection, eligible: consented.has(r.id), status: marks.get(r.id) ?? null })),
    };
  }

  private canMark(camp: { status: string; date: Date }) {
    return ['CONFIRMED', 'COMPLETED'].includes(camp.status) && istDay(camp.date).getTime() <= istDay(new Date()).getTime();
  }

  async markAttendance(user: AuthUser, orgId: string, campId: string, entries: Array<{ enrolmentId: string; status: CampAttendanceStatus }>) {
    await this.school(user, orgId, 'STAFF');
    const camp = await this.prisma.schoolCamp.findUnique({ where: { id: campId } });
    if (!camp || camp.schoolOrgId !== orgId) throw new NotFoundException('Camp not found');
    if (!this.canMark(camp)) throw new ConflictException('Attendance opens on the camp day, once the provider has confirmed.');
    const consented = await this.screeningConsented(orgId);
    const enrolments = await this.prisma.schoolEnrolment.findMany({ where: { id: { in: entries.map((e) => e.enrolmentId) }, orgId, classSection: { in: camp.classes } } });
    const valid = new Map(enrolments.map((e) => [e.id, e]));
    const refused: string[] = [];
    let saved = 0;
    for (const e of entries) {
      if (!valid.has(e.enrolmentId)) { refused.push(e.enrolmentId); continue; }
      if (e.status === 'PRESENT' && !consented.has(e.enrolmentId)) { refused.push(e.enrolmentId); continue; }
      await this.prisma.bsqCampAttendance.upsert({ where: { campId_enrolmentId: { campId, enrolmentId: e.enrolmentId } }, create: { campId, enrolmentId: e.enrolmentId, status: e.status, markedByUserId: user.id }, update: { status: e.status, markedByUserId: user.id, markedAt: new Date() } });
      saved++;
    }
    return { saved, refused, note: refused.length ? 'Students without a parent’s screening consent can’t be marked present.' : undefined };
  }

  /** Totals only. Any group of fewer than 5 children is hidden so no child's result can be inferred. */
  async reports(user: AuthUser, orgId: string, campId?: string) {
    await this.school(user, orgId, 'VIEWER', true);
    const camps = await this.prisma.schoolCamp.findMany({ where: { schoolOrgId: orgId, ...(campId ? { id: campId } : {}), status: { in: ['CONFIRMED', 'COMPLETED'] } }, orderBy: { date: 'desc' }, select: { id: true, code: true, title: true, date: true, status: true } });
    const ids = camps.map((c) => c.id);
    const [att, scr] = await Promise.all([
      this.prisma.bsqCampAttendance.groupBy({ by: ['status'], where: { campId: { in: ids } }, _count: true }),
      this.prisma.bsqScreening.groupBy({ by: ['kind', 'outcome'], where: { campId: { in: ids }, releasedAt: { not: null } }, _count: true }),
    ]);
    const kinds = SCREENING_KINDS.map((kind) => {
      const rows = scr.filter((s) => s.kind === kind);
      const screened = rows.reduce((a, b) => a + b._count, 0);
      return {
        kind, screened: screened && screened < BSQUARE_LIMITS.minGroup ? null : screened,
        outcomes: Object.fromEntries(SCREENING_OUTCOMES.map((o) => [o, schoolSuppress(rows.find((r) => r.outcome === o)?._count ?? 0, screened)])),
        hidden: screened > 0 && screened < BSQUARE_LIMITS.minGroup,
      };
    }).filter((k) => k.screened !== 0);
    await this.audit.log({ actorUserId: user.id, action: 'school.report_viewed', entityType: 'Organization', entityId: orgId, orgId, metadata: { campId: campId ?? null } });
    return {
      camps, minGroup: BSQUARE_LIMITS.minGroup,
      attendance: Object.fromEntries(['PRESENT', 'ABSENT', 'EXCUSED'].map((s) => [s, att.find((a) => a.status === s)?._count ?? 0])),
      kinds,
      note: 'Totals across children whose parents consented. Results for individual children go only to their parents.',
    };
  }

  /* ================================================================== school: notices */

  async notices(user: AuthUser, orgId: string) {
    await this.school(user, orgId, 'VIEWER', true);
    const rows = await this.prisma.schoolNotice.findMany({ where: { orgId }, orderBy: { createdAt: 'desc' }, take: 100 });
    return { notices: rows };
  }

  async postNotice(user: AuthUser, orgId: string, input: NoticeInput) {
    const org = await this.school(user, orgId, 'STAFF');
    this.requireVerified(org);
    const n = await this.prisma.schoolNotice.create({ data: { orgId, title: input.title, body: input.body, kind: input.kind, eventOn: input.eventOn, classes: input.classes.map((c) => c.toUpperCase()), createdByUserId: user.id } });
    const recipients = await this.prisma.schoolEnrolment.findMany({
      where: { orgId, status: 'LINKED', ...(n.classes.length ? { classSection: { in: n.classes } } : {}), child: { closedAt: null, consents: { some: { purpose: 'SCHOOL_COMMUNICATIONS', withdrawnAt: null } } } },
      select: { child: { select: { guardianUserId: true } } },
    });
    await this.notify.notifyUsers(recipients.map((r) => r.child!.guardianUserId), `${org.displayName}: ${n.title}`, n.body.slice(0, 140), '/bsquare/school-communications');
    return { id: n.id, recipients: new Set(recipients.map((r) => r.child!.guardianUserId)).size };
  }

  /* ================================================================== safeguarding */

  async concerns(user: AuthUser, orgId: string) {
    const org = await this.school(user, orgId, 'ADMIN');
    const rows = await this.prisma.safeguardingConcern.findMany({ where: { orgId }, orderBy: { createdAt: 'desc' } });
    await this.audit.log({ actorUserId: user.id, action: 'safeguarding.list_viewed', entityType: 'Organization', entityId: orgId, orgId });
    return { lead: { name: org.schoolProfile?.safeguardingLeadName ?? null, phone: org.schoolProfile?.safeguardingLeadPhone ?? null }, concerns: rows.map((r) => this.concernView(r)) };
  }

  private concernView(r: { id: string; code: string; category: string; status: string; immediateDanger: boolean; referredTo: string | null; detailsEnc: string; historyEnc: string; createdAt: Date; updatedAt: Date; orgId: string | null; isDemo: boolean }) {
    const d = decryptJson<{ description: string; childRef: string | null }>(r.detailsEnc);
    return { id: r.id, code: r.code, category: r.category, status: r.status, immediateDanger: r.immediateDanger, referredTo: r.referredTo, description: d.description, childRef: d.childRef, history: decryptJson<HistoryItem[]>(r.historyEnc), createdAt: r.createdAt, updatedAt: r.updatedAt, orgId: r.orgId, mandatoryReport: MANDATORY_REPORT_CATEGORIES.includes(r.category as never), isDemo: r.isDemo };
  }

  async schoolConcern(user: AuthUser, orgId: string, input: ConcernInput) {
    await this.school(user, orgId, 'STAFF');
    return createConcern(this.prisma, this.audit, this.notify, user, { ...input, orgId });
  }

  async updateConcern(user: AuthUser, concernId: string, input: ConcernUpdate, orgId?: string) {
    const r = await this.prisma.safeguardingConcern.findUnique({ where: { id: concernId } });
    if (!r) throw new NotFoundException('Concern not found');
    if (orgId) {
      await this.school(user, orgId, 'ADMIN');
      if (r.orgId !== orgId) throw new NotFoundException('Concern not found');
    } else if (!isAdmin(user)) throw new ForbiddenException('Admins only');
    if (r.status === 'CLOSED') throw new ConflictException('This concern is closed.');
    if (input.status === 'REFERRED' && !input.referredTo) throw new BadRequestException('Say who it was referred to (for example police, SJPU, Childline or the Child Welfare Committee).');
    if (input.status === 'CLOSED' && MANDATORY_REPORT_CATEGORIES.includes(r.category) && r.status !== 'REFERRED' && !r.referredTo) throw new BadRequestException('Concerns of sexual abuse must be referred to the police or SJPU under POCSO before they can be closed.');
    const history = decryptJson<HistoryItem[]>(r.historyEnc);
    history.push({ at: new Date().toISOString(), status: input.status, note: input.note, by: user.id, ...(input.referredTo ? { referredTo: input.referredTo } : {}) });
    await this.prisma.safeguardingConcern.update({ where: { id: r.id }, data: { status: input.status as SafeguardingStatus, historyEnc: encryptJson(history), ...(input.referredTo ? { referredTo: input.referredTo } : {}) } });
    await this.audit.log({ actorUserId: user.id, action: 'safeguarding.updated', entityType: 'SafeguardingConcern', entityId: r.id, orgId: r.orgId, metadata: { status: input.status } });
    return { updated: true };
  }

  /* ================================================================== provider side */

  async providerCamps(user: AuthUser, orgId: string) {
    await this.provider(user, orgId, 'VIEWER');
    const rows = await this.prisma.schoolCamp.findMany({ where: { providerOrgId: orgId }, orderBy: { date: 'desc' }, include: { school: { select: { displayName: true, city: true, addressLine: true, contactPhone: true } }, _count: { select: { screenings: true, attendance: { where: { status: 'PRESENT' } } } } } });
    return { camps: rows.map((c) => ({ id: c.id, code: c.code, title: c.title, date: c.date, kinds: c.kinds, classes: c.classes, notes: c.notes, status: c.status, decisionNote: c.decisionNote, school: c.school, present: c._count.attendance, recorded: c._count.screenings, isDemo: c.isDemo })) };
  }

  async decideCamp(user: AuthUser, orgId: string, campId: string, accept: boolean, note?: string) {
    await this.provider(user, orgId, 'ADMIN');
    const c = await this.prisma.schoolCamp.findUnique({ where: { id: campId } });
    if (!c || c.providerOrgId !== orgId) throw new NotFoundException('Camp not found');
    if (c.status !== 'REQUESTED') throw new ConflictException('This camp was already decided.');
    if (accept) {
      const pros = await this.prisma.professional.count({ where: { orgId, verificationStatus: 'VERIFIED', role: { in: CLINICAL_ROLES as never } } });
      if (!pros) throw new ForbiddenException('You need at least one verified clinician before accepting a camp.');
    }
    await this.prisma.schoolCamp.update({ where: { id: c.id }, data: { status: accept ? 'CONFIRMED' : 'DECLINED', decidedAt: new Date(), decisionNote: note ?? null } });
    await this.notify.notifyOrg(c.schoolOrgId, accept ? 'Health camp confirmed' : 'Health camp declined', `“${c.title}” was ${accept ? 'confirmed' : 'declined'} by the provider.${note ? ` Note: ${note}` : ''}`, '/portal/school/expert-coordination');
    await this.audit.log({ actorUserId: user.id, action: accept ? 'camp.accepted' : 'camp.declined', entityType: 'SchoolCamp', entityId: c.id, orgId });
    return { status: accept ? 'CONFIRMED' : 'DECLINED' };
  }

  /** Children marked present whose parent's screening consent is still active. Access is logged on each child. */
  async attendees(user: AuthUser, orgId: string, campId: string) {
    await this.provider(user, orgId, 'STAFF');
    const camp = await this.prisma.schoolCamp.findUnique({ where: { id: campId }, include: { school: { select: { displayName: true } } } });
    if (!camp || camp.providerOrgId !== orgId) throw new NotFoundException('Camp not found');
    if (!['CONFIRMED', 'COMPLETED'].includes(camp.status)) throw new ConflictException('This camp is not confirmed.');
    const rows = await this.prisma.bsqCampAttendance.findMany({
      where: { campId, status: 'PRESENT', enrolment: { status: 'LINKED', child: { closedAt: null, consents: { some: { purpose: 'SCHOOL_SCREENING', withdrawnAt: null } } } } },
      include: { enrolment: { include: { child: { include: { familyMember: true } } } } },
    });
    const recorded = await this.prisma.bsqScreening.findMany({ where: { campId }, select: { childId: true, kind: true, outcome: true, releasedAt: true } });
    for (const r of rows) await this.audit.log({ actorUserId: user.id, action: 'bsquare.camp_roster_viewed', entityType: 'BsqChild', entityId: r.enrolment.childId!, orgId });
    return {
      camp: { id: camp.id, code: camp.code, title: camp.title, date: camp.date, kinds: camp.kinds, status: camp.status, school: camp.school.displayName },
      children: rows.map((r) => {
        const c = r.enrolment.child!;
        return { childId: c.id, studentName: r.enrolment.studentName, classSection: r.enrolment.classSection, sex: c.familyMember.sex, ageMonths: ageInMonths(c.familyMember.dateOfBirth, camp.date), recorded: recorded.filter((x) => x.childId === c.id).map((x) => ({ kind: x.kind, outcome: x.outcome, released: !!x.releasedAt })) };
      }),
    };
  }

  async recordScreening(user: AuthUser, orgId: string, campId: string, input: ScreeningInput) {
    await this.provider(user, orgId, 'STAFF');
    const pro = await this.prisma.professional.findFirst({ where: { userId: user.id, orgId, verificationStatus: 'VERIFIED', role: { in: CLINICAL_ROLES as never } } });
    if (!pro) throw new ForbiddenException('Only a verified clinician of this organisation can record screenings.');
    const camp = await this.prisma.schoolCamp.findUnique({ where: { id: campId } });
    if (!camp || camp.providerOrgId !== orgId) throw new NotFoundException('Camp not found');
    if (!['CONFIRMED', 'COMPLETED'].includes(camp.status) || istDay(camp.date) > istDay(new Date())) throw new ConflictException('Screenings can be recorded from the camp day.');
    if (!camp.kinds.includes(input.kind as ChildScreeningKind)) throw new BadRequestException('This camp does not include that screening.');
    const present = await this.prisma.bsqCampAttendance.findFirst({ where: { campId, status: 'PRESENT', enrolment: { childId: input.childId, status: 'LINKED', child: { closedAt: null, consents: { some: { purpose: 'SCHOOL_SCREENING', withdrawnAt: null } } } } } });
    if (!present) throw new ForbiddenException('This child is not marked present with a parent’s screening consent.');
    const existing = await this.prisma.bsqScreening.findUnique({ where: { campId_childId_kind: { campId, childId: input.childId, kind: input.kind } } });
    if (existing?.releasedAt) throw new ConflictException('This screening was already released to the parent.');
    const details: ScreeningDetails & { heightCm?: number; weightKg?: number; percentiles?: Record<string, number | undefined>; percentileNote?: string } = {
      observations: input.observations, advice: input.advice, professionalName: pro.fullName, heightCm: input.heightCm, weightKg: input.weightKg,
      percentiles: { height: input.heightPercentile, weight: input.weightPercentile, bmi: input.bmiPercentile }, percentileNote: input.note,
    };
    const data = { outcome: input.outcome, detailsEnc: encryptJson(details), professionalId: pro.id, recordedByUserId: user.id };
    const row = existing
      ? await this.prisma.bsqScreening.update({ where: { id: existing.id }, data })
      : await this.prisma.bsqScreening.create({ data: { childId: input.childId, campId, orgId, kind: input.kind, ...data } });
    await this.audit.log({ actorUserId: user.id, action: 'bsquare.screening_recorded', entityType: 'BsqChild', entityId: input.childId, orgId, metadata: { kind: input.kind } });
    return { id: row.id, status: 'DRAFT' };
  }

  /** Releases a camp's drafts to parents, adds camp measurements to growth records, and completes the camp. */
  async releaseCamp(user: AuthUser, orgId: string, campId: string) {
    await this.provider(user, orgId, 'STAFF');
    const pro = await this.prisma.professional.findFirst({ where: { userId: user.id, orgId, verificationStatus: 'VERIFIED', role: { in: CLINICAL_ROLES as never } } });
    if (!pro) throw new ForbiddenException('Only a verified clinician of this organisation can release screenings.');
    const camp = await this.prisma.schoolCamp.findUnique({ where: { id: campId }, include: { school: { select: { displayName: true } } } });
    if (!camp || camp.providerOrgId !== orgId) throw new NotFoundException('Camp not found');
    const drafts = await this.prisma.bsqScreening.findMany({ where: { campId, releasedAt: null }, include: { child: { include: { consents: { where: { purpose: 'SCHOOL_SCREENING', withdrawnAt: null } } } } } });
    if (!drafts.length) throw new ConflictException('There are no draft screenings to release.');
    const now = new Date();
    const guardians = new Set<string>();
    let released = 0, held = 0;
    await this.prisma.$transaction(async (tx) => {
      for (const d of drafts) {
        if (d.child.closedAt || !d.child.consents.length) { held++; continue; }
        await tx.bsqScreening.update({ where: { id: d.id }, data: { releasedAt: now } });
        const det = decryptJson<{ heightCm?: number; weightKg?: number; percentiles?: { height?: number; weight?: number; bmi?: number }; percentileNote?: string }>(d.detailsEnc);
        if (d.kind === 'GROWTH' && (det.heightCm || det.weightKg)) {
          await tx.bsqGrowth.create({ data: { childId: d.childId, measuredOn: camp.date, heightCm: det.heightCm, weightKg: det.weightKg, source: 'SCHOOL_CAMP', recordedByUserId: d.recordedByUserId, orgId, screeningId: d.id, heightPercentile: det.percentiles?.height, weightPercentile: det.percentiles?.weight, bmiPercentile: det.percentiles?.bmi, percentileNote: det.percentileNote, percentileById: det.percentiles && Object.values(det.percentiles).some((x) => x != null) ? pro.id : null, percentileAt: now } });
        }
        guardians.add(d.child.guardianUserId);
        released++;
      }
      await tx.schoolCamp.update({ where: { id: camp.id }, data: { status: 'COMPLETED', completedAt: now } });
      await this.notify.notifyUsers([...guardians], 'School screening results are ready', `Results from “${camp.title}” at ${camp.school.displayName} are in BSquare. Results are shared only with you.`, '/bsquare/pediatric-screening', tx);
      await this.notify.notifyOrg(camp.schoolOrgId, 'Health camp completed', `“${camp.title}” is complete. Totals are in Aggregate reports.`, '/portal/school/aggregate-reports', tx);
      await this.audit.log({ actorUserId: user.id, action: 'camp.released', entityType: 'SchoolCamp', entityId: camp.id, orgId, metadata: { released, held } }, tx);
    });
    return { released, held };
  }

  /* ================================================================== admin */

  async adminSchools(user: AuthUser) {
    if (!isSupport(user)) throw new ForbiddenException();
    const rows = await this.prisma.organization.findMany({ where: { type: 'SCHOOL' }, orderBy: { createdAt: 'desc' }, include: { schoolProfile: true, credentials: { where: { professionalId: null, resourceId: null } }, _count: { select: { schoolEnrolments: true, campsHosted: true } } } });
    const linked = await this.prisma.schoolEnrolment.groupBy({ by: ['orgId'], where: { status: 'LINKED' }, _count: true });
    const open = await this.prisma.safeguardingConcern.groupBy({ by: ['orgId'], where: { status: { in: ['OPEN', 'ACKNOWLEDGED'] } }, _count: true });
    return {
      schools: rows.map((o) => ({
        id: o.id, name: o.displayName, city: o.city, verificationStatus: o.verificationStatus, isDemo: o.isDemo, board: o.schoolProfile?.board ?? null,
        safeguardingLead: o.schoolProfile?.safeguardingLeadName || null, students: o._count.schoolEnrolments, linked: linked.find((l) => l.orgId === o.id)?._count ?? 0, camps: o._count.campsHosted,
        openConcerns: open.find((x) => x.orgId === o.id)?._count ?? 0,
        credentials: evaluateCredentials(ORG_REQUIRED_CREDENTIALS.SCHOOL, o.credentials.map((c) => ({ type: c.type, status: c.status, expiresAt: c.expiresAt }))),
      })),
    };
  }

  async adminConcerns(user: AuthUser, status?: string) {
    if (!isAdmin(user)) throw new ForbiddenException('Safeguarding concerns are visible to HNW administrators only.');
    const rows = await this.prisma.safeguardingConcern.findMany({ where: status ? { status: status as SafeguardingStatus } : {}, orderBy: [{ immediateDanger: 'desc' }, { createdAt: 'desc' }], include: { org: { select: { displayName: true } } } });
    await this.audit.log({ actorUserId: user.id, action: 'safeguarding.admin_list_viewed', entityType: 'SafeguardingConcern' });
    return { concerns: rows.map((r) => ({ ...this.concernView(r), school: r.org?.displayName ?? null })) };
  }

  /* ================================================================== camp check-in by card */

  async lookupCard(user: AuthUser, orgId: string, campId: string, qrToken: string) {
    await this.school(user, orgId, 'STAFF');
    const camp = await this.prisma.schoolCamp.findUnique({ where: { id: campId } });
    if (!camp || camp.schoolOrgId !== orgId) throw new NotFoundException('Camp not found');
    const child = await this.prisma.bsqChild.findUnique({ where: { qrToken: qrToken.trim() } });
    const e = child && !child.closedAt ? await this.prisma.schoolEnrolment.findFirst({ where: { orgId, childId: child.id, status: 'LINKED', classSection: { in: camp.classes } } }) : null;
    if (!e) throw new NotFoundException('This card is not linked to a student in this camp’s classes.');
    await this.audit.log({ actorUserId: user.id, action: 'bsquare.card_checked', entityType: 'BsqChild', entityId: child!.id, orgId, metadata: { campId } });
    return { enrolmentId: e.id, studentName: e.studentName, classSection: e.classSection };
  }

  /** Days until a school's invitation codes expire, for the overview. */
  static expiresInDays(d: Date) { return Math.max(0, Math.ceil((d.getTime() - Date.now()) / DAY)); }
}
