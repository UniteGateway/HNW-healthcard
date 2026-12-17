/**
 * BSquare and school sample data (Modules 14 and 24). Every school, student, parent, child and result is fictional
 * and marked isDemo. Screening results are invented examples, not real clinical data.
 */
import type { ChildScreeningKind, ChildScreeningOutcome, PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomBytes, createHash } from 'node:crypto';
import { BSQUARE_LIMITS } from '@hnw/validation';
import { encryptJson } from '../src/common/crypto';

const DOMAIN = 'hnw-demo.example';
const DAY = 86_400_000;
const phoneHash = (p: string) => createHash('sha256').update(`bsq-phone:${p.replace(/\D/g, '').slice(-10)}`).digest('hex');
const tok = () => randomBytes(18).toString('base64url');
const card = () => `BSQ-${randomBytes(2).toString('hex').toUpperCase()}-${randomBytes(2).toString('hex').toUpperCase()}`;
const code = () => `S${randomBytes(4).toString('hex').toUpperCase().slice(0, 7)}`;
const istMidnight = (offsetDays: number) => new Date(new Date(Date.now() + 330 * 60_000 + offsetDays * DAY).toISOString().slice(0, 10) + 'T00:00:00.000Z');

const SCHOOLS = [
  { name: 'Sunrise Public School (Sample)', city: 'Pune', state: 'Maharashtra', pincode: '411038', area: 'Kothrud', board: 'CBSE', status: 'VERIFIED', udise: '27251000101' },
  { name: 'Marine Drive Convent School (Sample)', city: 'Mumbai', state: 'Maharashtra', pincode: '400020', area: 'Churchgate', board: 'ICSE', status: 'VERIFIED', udise: '27230100202' },
  { name: 'Lalbagh Valley School (Sample)', city: 'Bengaluru', state: 'Karnataka', pincode: '560004', area: 'Basavanagudi', board: 'STATE', status: 'PENDING', udise: '29200400303' },
] as const;

const KIDS = [
  ['Aarohi Deshmukh', 'FEMALE', '2016-03-14', '4-A'], ['Kabir Joshi', 'MALE', '2016-07-02', '4-A'], ['Siya Kulkarni', 'FEMALE', '2016-01-25', '4-A'],
  ['Arjun Pawar', 'MALE', '2016-09-18', '4-A'], ['Myra Gokhale', 'FEMALE', '2016-05-30', '4-A'], ['Reyansh Bhosale', 'MALE', '2015-11-08', '5-A'],
  ['Anvi Shinde', 'FEMALE', '2015-04-21', '5-A'], ['Advait Patwardhan', 'MALE', '2015-08-12', '5-A'], ['Ira Sathe', 'FEMALE', '2015-02-03', '5-A'],
  ['Vivaan Chavan', 'MALE', '2015-06-27', '5-A'],
] as const;
const UNLINKED = [['Neel Jadhav', '4-A'], ['Tara Mane', '5-A'], ['Om Kale', '5-B'], ['Riya Salunkhe', '5-B'], ['Dev Thorat', '5-B']] as const;
const VISION: ChildScreeningOutcome[] = ['NO_CONCERN', 'NO_CONCERN', 'FOLLOW_UP_ADVISED', 'NO_CONCERN', 'NO_CONCERN', 'REFER_TO_SPECIALIST', 'NO_CONCERN', 'NO_CONCERN', 'FOLLOW_UP_ADVISED', 'NO_CONCERN', 'NO_CONCERN'];
const DENTAL: ChildScreeningOutcome[] = ['FOLLOW_UP_ADVISED', 'NO_CONCERN', 'NO_CONCERN', 'FOLLOW_UP_ADVISED', 'NO_CONCERN', 'NO_CONCERN', 'FOLLOW_UP_ADVISED', 'NO_CONCERN', 'NO_CONCERN', 'NO_CONCERN', 'NO_CONCERN'];
const NOTES: Record<ChildScreeningKind, Record<ChildScreeningOutcome, [string, string | undefined]>> = {
  VISION: {
    NO_CONCERN: ['Reads 6/6 on the distance chart with each eye. Eyes align normally.', undefined],
    FOLLOW_UP_ADVISED: ['Reads 6/9 with the right eye on the distance chart.', 'Please arrange an eye check with an optometrist or eye doctor.'],
    REFER_TO_SPECIALIST: ['Reads 6/18 with both eyes and squints at distance.', 'Please see an eye specialist (ophthalmologist) for a full examination.'],
  },
  DENTAL: {
    NO_CONCERN: ['Teeth and gums look healthy.', 'Keep brushing twice a day with fluoride toothpaste.'],
    FOLLOW_UP_ADVISED: ['Early signs of decay on a lower back tooth.', 'Please visit a dentist within the next few weeks.'],
    REFER_TO_SPECIALIST: ['Crowding of upper front teeth.', 'Consider an orthodontic consultation.'],
  },
  GROWTH: { NO_CONCERN: ['Measured standing, without shoes.', undefined], FOLLOW_UP_ADVISED: ['', undefined], REFER_TO_SPECIALIST: ['', undefined] },
  HEARING: { NO_CONCERN: ['', undefined], FOLLOW_UP_ADVISED: ['', undefined], REFER_TO_SPECIALIST: ['', undefined] },
  GENERAL: { NO_CONCERN: ['', undefined], FOLLOW_UP_ADVISED: ['', undefined], REFER_TO_SPECIALIST: ['', undefined] },
};

export async function seedBsquare(prisma: PrismaClient) {
  if (await prisma.organization.count({ where: { type: 'SCHOOL' } })) return { skipped: true };
  const now = Date.now();
  const hash = await bcrypt.hash('HnwDemo@2026', 10);
  const v = BSQUARE_LIMITS.consentVersion;

  const schoolIds: string[] = [];
  for (const [i, s] of SCHOOLS.entries()) {
    const email = i === 0 ? `school@${DOMAIN}` : `school${i + 1}@${DOMAIN}`;
    const owner = await prisma.user.upsert({ where: { email }, create: { email, name: i === 0 ? 'Mrs Anjali Kulkarni (Sample)' : `School Administrator ${i + 1} (Sample)`, passwordHash: hash, phone: `98202${String(30000 + i).slice(-5)}`, phoneVerifiedAt: new Date(), city: s.city, isDemo: true }, update: {} });
    const verified = s.status === 'VERIFIED';
    const org = await prisma.organization.create({
      data: {
        type: 'SCHOOL', legalName: `${s.name.replace(' (Sample)', '')} Education Trust (fictional)`, displayName: s.name, slug: s.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, ''),
        contactEmail: email, contactPhone: `020${String(43000000 + i * 1111)}`.slice(0, 10), addressLine: `${12 + i}, ${s.area}`, city: s.city, state: s.state, pincode: s.pincode,
        verificationStatus: s.status, verifiedAt: verified ? new Date(now - 200 * DAY) : null, platformFeeBps: 0, isDemo: true,
        description: `${s.board} school in ${s.area}, ${s.city}. Sample listing.`,
        members: { create: { userId: owner.id, role: 'OWNER' } },
        credentials: { create: { type: 'SCHOOL_RECOGNITION', number: `REC/${s.udise}`, issuingAuthority: `${s.state} School Education Department (fictional)`, expiresAt: new Date(now + 3 * 365 * DAY), status: verified ? 'VERIFIED' : 'PENDING', isDemo: true } },
        schoolProfile: { create: { board: s.board, udiseCode: s.udise, principalName: i === 0 ? 'Mrs Anjali Kulkarni (Sample)' : `Principal ${i + 1} (Sample)`, safeguardingLeadName: i === 0 ? 'Mr Sameer Naik (Sample)' : `Safeguarding Lead ${i + 1} (Sample)`, safeguardingLeadPhone: `98203${String(40000 + i).slice(-5)}`, studentCount: 640 + i * 210 } },
      },
    });
    schoolIds.push(org.id);
  }
  const sunrise = schoolIds[0]!;
  const staff = await prisma.user.upsert({ where: { email: `teacher@${DOMAIN}` }, create: { email: `teacher@${DOMAIN}`, name: 'Ms Pooja Rane (Sample)', passwordHash: hash, city: 'Pune', isDemo: true }, update: {} });
  await prisma.orgMembership.create({ data: { orgId: sunrise, userId: staff.id, role: 'STAFF' } });

  // Provider: the sample Pune hospital, with its verified OPD physician as the camp clinician.
  const hospital = await prisma.organization.findFirst({ where: { type: 'HOSPITAL', city: 'Pune', verificationStatus: 'VERIFIED', isDemo: true, members: { some: { user: { email: `hospital@${DOMAIN}` } } } } });
  const clinician = hospital ? await prisma.professional.findFirst({ where: { orgId: hospital.id, verificationStatus: 'VERIFIED', userId: { not: null }, role: 'PHYSICIAN' } }) : null;

  // The demo member's child, plus fictional families.
  const member = await prisma.user.findUnique({ where: { email: `member@${DOMAIN}` } });
  type Kid = { childId: string; enrolmentId: string; name: string; classSection: string; guardianId: string };
  const linked: Kid[] = [];
  let ref = 1001;
  const enrol = (name: string, classSection: string, phone: string, extra: object = {}) =>
    prisma.schoolEnrolment.create({ data: { orgId: sunrise, studentRef: `SPS-${ref++}`, studentName: name, classSection, guardianPhoneHash: phoneHash(phone), guardianPhoneLast4: phone.slice(-4), inviteCode: code(), inviteExpiresAt: new Date(now + 45 * DAY), isDemo: true, ...extra } });

  if (member?.phone) {
    const fm = await prisma.familyMember.findFirst({ where: { userId: member.id, relation: 'CHILD', removedAt: null } });
    if (fm) {
      const c = await prisma.bsqChild.create({
        data: {
          guardianUserId: member.id, familyMemberId: fm.id, cardNumber: card(), qrToken: tok(), relationship: 'FATHER', isDemo: true, createdAt: new Date(now - 60 * DAY),
          consents: { create: (['PROFILE', 'GROWTH_TRACKING', 'SCHOOL_SCREENING', 'SCHOOL_COMMUNICATIONS'] as const).map((purpose) => ({ purpose, version: v, grantedByUserId: member.id, relationship: 'FATHER', grantedAt: new Date(now - 60 * DAY) })) },
        },
      });
      const e = await enrol(fm.name, '4-A', member.phone, { status: 'LINKED', childId: c.id, linkedAt: new Date(now - 55 * DAY) });
      linked.push({ childId: c.id, enrolmentId: e.id, name: fm.name, classSection: '4-A', guardianId: member.id });
      // Parent-entered growth every ~6 months, and a recent wellness week and checklist.
      const points: Array<[number, number, number]> = [[-540, 118.2, 20.6], [-360, 121.5, 22.1], [-180, 124.9, 23.8], [-20, 127.6, 25.2]];
      for (const [d, h, w] of points) await prisma.bsqGrowth.create({ data: { childId: c.id, measuredOn: new Date(now + d * DAY), heightCm: h, weightKg: w, source: 'PARENT', recordedByUserId: member.id, createdAt: new Date(now + d * DAY) } });
      for (let d = 6; d >= 1; d--) await prisma.bsqWellnessLog.create({ data: { childId: c.id, loggedOn: istMidnight(-d), sleepHours: [9.5, 9, 8.5, 10, 9, 8][d - 1], activeMinutes: [70, 45, 60, 90, 30, 65][d - 1], screenMinutes: [90, 150, 120, 60, 180, 100][d - 1], fruitVegServings: [4, 3, 5, 4, 2, 4][d - 1] } });
      await prisma.bsqChecklist.create({ data: { childId: c.id, band: 'SCHOOL', answers: { 'sch-read': 'YES', 'sch-friends': 'YES', 'sch-coord': 'YES', 'sch-feelings': 'UNSURE', 'sch-sleep': 'YES', 'sch-focus': 'YES' }, completedAt: new Date(now - 14 * DAY) } });
      // A younger sibling the school has invited but who isn't on BSquare yet.
      await enrol('Anaya Sharma (Sample)', '1-A', member.phone);
    }
  }

  for (const [i, [name, sex, dob, cls]] of KIDS.entries()) {
    const phone = `98204${String(50000 + i).slice(-5)}`;
    const g = await prisma.user.create({ data: { email: `parent${i + 1}@${DOMAIN}`, name: `Parent of ${name.split(' ')[0]} (Sample)`, passwordHash: hash, phone, phoneVerifiedAt: new Date(), city: 'Pune', isDemo: true } });
    const fm = await prisma.familyMember.create({ data: { userId: g.id, name: `${name} (Sample)`, relation: 'CHILD', dateOfBirth: new Date(`${dob}T00:00:00Z`), sex, isDemo: true } });
    const c = await prisma.bsqChild.create({
      data: {
        guardianUserId: g.id, familyMemberId: fm.id, cardNumber: card(), qrToken: tok(), relationship: i % 2 ? 'FATHER' : 'MOTHER', isDemo: true,
        consents: { create: (['PROFILE', 'SCHOOL_SCREENING', ...(i % 3 ? ['SCHOOL_COMMUNICATIONS' as const] : [])] as const).map((purpose) => ({ purpose, version: v, grantedByUserId: g.id, relationship: i % 2 ? 'FATHER' : 'MOTHER' })) },
      },
    });
    const e = await enrol(`${name} (Sample)`, cls, phone, { status: 'LINKED', childId: c.id, linkedAt: new Date(now - (50 - i) * DAY) });
    linked.push({ childId: c.id, enrolmentId: e.id, name: `${name} (Sample)`, classSection: cls, guardianId: g.id });
  }
  for (const [i, [name, cls]] of UNLINKED.entries()) await enrol(`${name} (Sample)`, cls, `98205${String(60000 + i).slice(-5)}`, i === 4 ? { status: 'DECLINED' } : {});

  let camps = 0;
  if (hospital && clinician) {
    const done = await prisma.schoolCamp.create({
      data: { code: 'CAMP-00001', schoolOrgId: sunrise, providerOrgId: hospital.id, title: 'Annual eye, dental and growth camp', date: new Date(now - 40 * DAY), kinds: ['VISION', 'DENTAL', 'GROWTH'], classes: ['4-A', '5-A'], status: 'COMPLETED', decidedAt: new Date(now - 50 * DAY), decisionNote: 'Two doctors and a dental hygienist will attend.', completedAt: new Date(now - 39 * DAY), createdByUserId: staff.id, isDemo: true, createdAt: new Date(now - 55 * DAY) },
    });
    for (const [i, k] of linked.entries()) {
      await prisma.bsqCampAttendance.create({ data: { campId: done.id, enrolmentId: k.enrolmentId, status: 'PRESENT', markedByUserId: staff.id, markedAt: new Date(now - 40 * DAY) } });
      for (const kind of ['VISION', 'DENTAL'] as const) {
        const outcome = (kind === 'VISION' ? VISION : DENTAL)[i % 11]!;
        const [observations, advice] = NOTES[kind][outcome];
        await prisma.bsqScreening.create({ data: { childId: k.childId, campId: done.id, orgId: hospital.id, professionalId: clinician.id, kind, outcome, detailsEnc: encryptJson({ observations, advice, professionalName: clinician.fullName }), recordedByUserId: clinician.userId!, releasedAt: new Date(now - 39 * DAY), isDemo: true } });
      }
      const h = 126 + (i % 5) * 2.4, w = 24 + (i % 4) * 1.7;
      const g = await prisma.bsqScreening.create({ data: { childId: k.childId, campId: done.id, orgId: hospital.id, professionalId: clinician.id, kind: 'GROWTH', outcome: 'NO_CONCERN', detailsEnc: encryptJson({ observations: NOTES.GROWTH.NO_CONCERN[0], professionalName: clinician.fullName, heightCm: h, weightKg: w }), recordedByUserId: clinician.userId!, releasedAt: new Date(now - 39 * DAY), isDemo: true } });
      await prisma.bsqGrowth.create({ data: { childId: k.childId, measuredOn: new Date(now - 40 * DAY), heightCm: h, weightKg: w, source: 'SCHOOL_CAMP', recordedByUserId: clinician.userId!, orgId: hospital.id, screeningId: g.id, heightPercentile: i === 0 ? 45 : null, weightPercentile: i === 0 ? 40 : null, percentileById: i === 0 ? clinician.id : null, percentileAt: i === 0 ? new Date(now - 39 * DAY) : null, percentileNote: i === 0 ? 'Read from IAP 2015 growth charts.' : null } });
    }
    await prisma.schoolCamp.create({ data: { code: 'CAMP-00002', schoolOrgId: sunrise, providerOrgId: hospital.id, title: 'Hearing screening', date: istMidnight(10), kinds: ['HEARING'], classes: ['4-A', '5-A'], status: 'CONFIRMED', decidedAt: new Date(now - 2 * DAY), decisionNote: 'An audiologist will bring portable equipment.', createdByUserId: staff.id, isDemo: true } });
    await prisma.schoolCamp.create({ data: { code: 'CAMP-00003', schoolOrgId: sunrise, providerOrgId: hospital.id, title: 'General health check (class 5-B)', date: istMidnight(24), kinds: ['GENERAL', 'GROWTH'], classes: ['5-B'], status: 'REQUESTED', createdByUserId: staff.id, isDemo: true } });
    camps = 3;
  }

  const owner = await prisma.user.findUniqueOrThrow({ where: { email: `school@${DOMAIN}` } });
  await prisma.schoolNotice.createMany({
    data: [
      { orgId: sunrise, title: 'Hearing screening next week', body: 'An audiologist from Sahyadri Sample Hospital will screen classes 4-A and 5-A. Only children whose parents gave screening consent on BSquare will be screened. Results go to parents only.', kind: 'CAMP', eventOn: istMidnight(10), classes: ['4-A', '5-A'], createdByUserId: owner.id, isDemo: true, createdAt: new Date(now - 2 * DAY) },
      { orgId: sunrise, title: 'Annual sports day', body: 'Sports day is on the main ground from 8 am. Please send children in house T-shirts with a water bottle and a cap.', kind: 'EVENT', eventOn: istMidnight(17), classes: [], createdByUserId: owner.id, isDemo: true, createdAt: new Date(now - 5 * DAY) },
      { orgId: sunrise, title: 'Healthy tiffin week', body: 'This week we encourage fruit, sprouts and home-made snacks in tiffins. No packaged chips or sweets, please.', kind: 'GENERAL', classes: [], createdByUserId: owner.id, isDemo: true, createdAt: new Date(now - 12 * DAY) },
      { orgId: sunrise, title: 'Winter break', body: 'School will be closed for the winter break. Classes resume after the new year.', kind: 'HOLIDAY', eventOn: istMidnight(8), classes: [], createdByUserId: owner.id, isDemo: true, createdAt: new Date(now - 20 * DAY) },
    ],
  });
  await prisma.counter.upsert({ where: { key: 'school-camp' }, create: { key: 'school-camp', value: 3 }, update: { value: 3 } }).catch(() => undefined);
  await prisma.safeguardingConcern.create({
    data: {
      code: 'SG-000001', orgId: sunrise, reporterUserId: staff.id, category: 'BULLYING', status: 'ACKNOWLEDGED', isDemo: true, createdAt: new Date(now - 3 * DAY),
      detailsEnc: encryptJson({ description: 'A class 5 student reported repeated name-calling in the school bus over two weeks. (Sample concern.)', childRef: 'SPS-10xx (sample)' }),
      historyEnc: encryptJson([
        { at: new Date(now - 3 * DAY).toISOString(), status: 'OPEN', note: 'Concern reported', by: staff.id },
        { at: new Date(now - 2 * DAY).toISOString(), status: 'ACKNOWLEDGED', note: 'Spoke with the student and parents; bus attendant briefed.', by: owner.id },
      ]),
    },
  });
  await prisma.counter.upsert({ where: { key: 'safeguarding' }, create: { key: 'safeguarding', value: 1 }, update: { value: 1 } }).catch(() => undefined);

  return { schools: SCHOOLS.length, children: linked.length, enrolments: ref - 1001, camps };
}
