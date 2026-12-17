import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { addMember, createApp, makeProfessional, makeUser, makeVerifiedOrg, prisma, resetDb } from './helpers';

let app: INestApplication;
const api = () => request(app.getHttpServer());
type U = Awaited<ReturnType<typeof makeUser>>;
let parent: U, parent2: U, stranger: U, schoolOwner: U, schoolStaff: U, docOwner: U, clinician: U, frontDesk: U, otherPro: U, admin: U, support: U;
let schoolId: string, pendingSchoolId: string, hospitalId: string, otherHospitalId: string, childId: string, child2Id: string;
const DAY = 86_400_000;
const consent = (purposes: string[]) => ({ purposes, relationship: 'MOTHER', declaration: true });
const kid = (name = 'Asha Rao', dob = '2016-06-10') => ({ name, dateOfBirth: dob, sex: 'FEMALE' });

async function verifyPhone(u: U, phone: string) {
  await prisma.user.update({ where: { id: u.user.id }, data: { phone, phoneVerifiedAt: new Date() } });
}

beforeAll(async () => {
  app = await createApp();
  await resetDb();
  parent = await makeUser(app, { name: 'Meera Rao' });
  parent2 = await makeUser(app, { name: 'Kiran Patil' });
  stranger = await makeUser(app, { name: 'Stranger' });
  schoolOwner = await makeUser(app, { name: 'Principal' });
  schoolStaff = await makeUser(app, { name: 'Teacher' });
  docOwner = await makeUser(app, { name: 'Hospital Owner' });
  clinician = await makeUser(app, { name: 'Dr Clinician' });
  frontDesk = await makeUser(app, { name: 'Front Desk' });
  otherPro = await makeUser(app, { name: 'Dr Elsewhere' });
  admin = await makeUser(app, { role: 'PLATFORM_ADMIN' });
  support = await makeUser(app, { role: 'SUPPORT_AGENT' });
  await verifyPhone(parent, '9876500001');
  await verifyPhone(parent2, '9876500002');
  schoolId = (await makeVerifiedOrg(schoolOwner.user.id, 'SCHOOL', { name: 'Test School', city: 'Pune' })).id;
  await addMember(schoolId, schoolStaff.user.id, 'STAFF');
  pendingSchoolId = (await makeVerifiedOrg(schoolOwner.user.id, 'SCHOOL', { name: 'Pending School', verify: false })).id;
  hospitalId = (await makeVerifiedOrg(docOwner.user.id, 'HOSPITAL', { name: 'Camp Hospital', city: 'Pune' })).id;
  await addMember(hospitalId, clinician.user.id, 'STAFF');
  await addMember(hospitalId, frontDesk.user.id, 'STAFF');
  const p = await makeProfessional(hospitalId, 'PHYSICIAN');
  await prisma.professional.update({ where: { id: p.id }, data: { userId: clinician.user.id } });
  otherHospitalId = (await makeVerifiedOrg(otherPro.user.id, 'HOSPITAL', { name: 'Other Hospital', city: 'Pune' })).id;
  const p2 = await makeProfessional(otherHospitalId, 'PHYSICIAN');
  await prisma.professional.update({ where: { id: p2.id }, data: { userId: otherPro.user.id } });
});
afterAll(async () => { await app.close(); });

describe('child registration and parental consent', () => {
  it('needs a verified mobile number', async () => {
    const r = await api().post('/api/bsq/children').set(stranger.auth).send({ child: kid(), consent: consent(['PROFILE']) }).expect(403);
    expect(r.body.message).toMatch(/Verify your mobile/);
  });
  it('needs profile consent and the guardian declaration', async () => {
    await api().post('/api/bsq/children').set(parent.auth).send({ child: kid(), consent: consent(['GROWTH_TRACKING']) }).expect(400);
    await api().post('/api/bsq/children').set(parent.auth).send({ child: kid(), consent: { ...consent(['PROFILE']), declaration: false } }).expect(400);
  });
  it('rejects adults', async () => {
    await api().post('/api/bsq/children').set(parent.auth).send({ child: kid('Grown Up', '2000-01-01'), consent: consent(['PROFILE']) }).expect(400);
  });
  it('creates a profile with a card and recorded consent', async () => {
    const r = await api().post('/api/bsq/children').set(parent.auth).send({ child: kid(), consent: consent(['PROFILE', 'GROWTH_TRACKING']) }).expect(201);
    childId = r.body.id;
    expect(r.body.cardNumber).toMatch(/^BSQ-/);
    const c = await api().get(`/api/bsq/children/${childId}/consents`).set(parent.auth).expect(200);
    expect(c.body.active.sort()).toEqual(['GROWTH_TRACKING', 'PROFILE']);
    expect(c.body.history[0].version).toBe('BSQ-2026-12');
    const c2 = await api().post('/api/bsq/children').set(parent2.auth).send({ child: kid('Rohan Patil', '2015-02-02'), consent: { ...consent(['PROFILE']), relationship: 'FATHER' } }).expect(201);
    child2Id = c2.body.id;
  });
  it('hides a child from everyone but the guardian', async () => {
    await api().get(`/api/bsq/children/${childId}`).set(stranger.auth).expect(404);
    await api().get(`/api/bsq/children/${childId}`).set(support.auth).expect(404);
    await api().get(`/api/bsq/children/${childId}/card`).set(parent2.auth).expect(404);
  });
});

describe('growth, development and wellness', () => {
  it('adds growth entries and flags a likely typo', async () => {
    await api().post(`/api/bsq/children/${childId}/growth`).set(parent.auth).send({ measuredOn: new Date(Date.now() - 90 * DAY).toISOString(), heightCm: 130, weightKg: 26 }).expect(201);
    const r = await api().post(`/api/bsq/children/${childId}/growth`).set(parent.auth).send({ measuredOn: new Date().toISOString(), heightCm: 125, weightKg: 27 }).expect(201);
    expect(r.body.warning).toMatch(/check/);
    expect(r.body.bmi).toBeCloseTo(17.3, 1);
    const g = await api().get(`/api/bsq/children/${childId}/growth`).set(parent.auth).expect(200);
    expect(g.body.entries).toHaveLength(2);
    expect(g.body.entries[0].heightPercentile).toBeNull();
  });
  it('refuses head circumference after age 3', async () => {
    await api().post(`/api/bsq/children/${childId}/growth`).set(parent.auth).send({ measuredOn: new Date().toISOString(), headCm: 50 }).expect(400);
  });
  it('lists follow-ups from the milestone checklist without a score', async () => {
    const items = (await api().get(`/api/bsq/children/${childId}/checklist`).set(parent.auth).expect(200)).body.items;
    const r = await api().post('/api/bsq/checklist').set(parent.auth).send({ childId, answers: { [items[0].key]: 'YES', [items[1].key]: 'NOT_YET', bogus: 'YES' } }).expect(201);
    expect(r.body.discuss).toHaveLength(1);
    expect(r.body).not.toHaveProperty('score');
    expect(r.body.answered).toBe(2);
  });
  it('logs a wellness day once and refuses future days', async () => {
    const today = new Date().toISOString();
    await api().put('/api/bsq/wellness').set(parent.auth).send({ childId, loggedOn: today, sleepHours: 8, activeMinutes: 30, screenMinutes: 180 }).expect(200);
    const r = await api().put('/api/bsq/wellness').set(parent.auth).send({ childId, loggedOn: today, sleepHours: 10 }).expect(200);
    expect(r.body.feedback.sleep).toBe('WITHIN');
    await api().put('/api/bsq/wellness').set(parent.auth).send({ childId, loggedOn: new Date(Date.now() + 3 * DAY).toISOString(), sleepHours: 9 }).expect(400);
    const w = await api().get(`/api/bsq/children/${childId}/wellness`).set(parent.auth).expect(200);
    expect(w.body.logs).toHaveLength(1);
  });
  it('stops growth tracking when consent is withdrawn', async () => {
    await api().post(`/api/bsq/children/${child2Id}/growth`).set(parent2.auth).send({ measuredOn: new Date().toISOString(), heightCm: 140 }).expect(403);
    await api().post(`/api/bsq/children/${child2Id}/consents`).set(parent2.auth).send({ ...consent(['GROWTH_TRACKING']), relationship: 'FATHER' }).expect(201);
    await api().post(`/api/bsq/children/${child2Id}/growth`).set(parent2.auth).send({ measuredOn: new Date().toISOString(), heightCm: 140 }).expect(201);
    await api().delete(`/api/bsq/children/${child2Id}/consents/GROWTH_TRACKING`).set(parent2.auth).expect(200);
    await api().post(`/api/bsq/children/${child2Id}/growth`).set(parent2.auth).send({ measuredOn: new Date().toISOString(), heightCm: 141 }).expect(403);
  });
});

describe('schools, consent links and camps', () => {
  let campId: string;
  const codes: Record<string, string> = {};
  it('only verified schools can add students; duplicates are skipped', async () => {
    await api().post(`/api/schools/${pendingSchoolId}/students`).set(schoolOwner.auth).send({ rows: [{ studentRef: 'X1', name: 'Asha Rao', classSection: '5-A', guardianPhone: '9876500001' }] }).expect(403);
    const rows = [
      { studentRef: 'S1', name: 'Asha Rao', classSection: '5-a', guardianPhone: '9876500001' },
      { studentRef: 'S2', name: 'Rohan Patil', classSection: '5-A', guardianPhone: '9876500002' },
      { studentRef: 'S3', name: 'No Consent Kid', classSection: '5-A', guardianPhone: '9876500003' },
      { studentRef: 'S1', name: 'Dup', classSection: '5-A', guardianPhone: '9876500009' },
    ];
    const r = await api().post(`/api/schools/${schoolId}/students`).set(schoolStaff.auth).send({ rows }).expect(201);
    expect(r.body.created).toHaveLength(3);
    expect(r.body.skipped).toHaveLength(1);
    for (const c of r.body.created) codes[c.studentRef] = c.inviteCode;
    await api().get(`/api/schools/${schoolId}/students`).set(stranger.auth).expect(404);
  });
  it('links only with the guardian’s verified mobile number', async () => {
    await api().post('/api/bsq/link').set(parent2.auth).send({ inviteCode: codes.S1, childId: child2Id, screening: true }).expect(404);
    const inv = await api().get('/api/bsq/children').set(parent.auth).expect(200);
    expect(inv.body.invites.map((i: { studentName: string }) => i.studentName)).toContain('Asha Rao');
    await api().post('/api/bsq/link').set(parent.auth).send({ inviteCode: codes.S1, childId, screening: true, communications: true }).expect(201);
    await api().post('/api/bsq/link').set(parent.auth).send({ inviteCode: codes.S1, childId, screening: true }).expect(404);
    await api().post('/api/bsq/link').set(parent2.auth).send({ inviteCode: codes.S2, childId: child2Id, screening: false, communications: false }).expect(201);
  });
  it('shows the school consent status but no health data', async () => {
    const r = await api().get(`/api/schools/${schoolId}/students`).set(schoolStaff.auth).expect(200);
    const asha = r.body.students.find((s: { studentRef: string }) => s.studentRef === 'S1');
    expect(asha).toMatchObject({ status: 'LINKED', screeningConsent: true, communicationsConsent: true, inviteCode: null });
    expect(JSON.stringify(r.body)).not.toMatch(/heightCm|outcome|dateOfBirth/);
    const s = await api().get(`/api/schools/${schoolId}/consents`).set(schoolStaff.auth).expect(200);
    expect(s.body.classes[0]).toMatchObject({ classSection: '5-A', total: 3, linked: 2, screening: 1 });
  });
  it('requests a camp only from a verified provider', async () => {
    const base = { title: 'Eye and growth camp', date: new Date(Date.now() + 3 * DAY).toISOString(), kinds: ['VISION', 'GROWTH'], classes: ['5-A'] };
    await api().post(`/api/schools/${schoolId}/camps`).set(schoolStaff.auth).send({ ...base, providerOrgId: pendingSchoolId }).expect(400);
    const r = await api().post(`/api/schools/${schoolId}/camps`).set(schoolStaff.auth).send({ ...base, providerOrgId: hospitalId }).expect(201);
    campId = r.body.id;
    const roster = await api().get(`/api/schools/${schoolId}/camps/${campId}/roster`).set(schoolStaff.auth).expect(200);
    expect(roster.body.camp.canMark).toBe(false);
  });
  it('provider confirms; attendance opens on the camp day and needs consent', async () => {
    await api().post(`/api/providers/${otherHospitalId}/camps/${campId}/decide`).set(otherPro.auth).send({ accept: true }).expect(404);
    await api().post(`/api/providers/${hospitalId}/camps/${campId}/decide`).set(docOwner.auth).send({ accept: true }).expect(201);
    const s = await prisma.schoolEnrolment.findMany({ where: { orgId: schoolId }, orderBy: { studentRef: 'asc' } });
    await api().put(`/api/schools/${schoolId}/camps/${campId}/attendance`).set(schoolStaff.auth).send({ entries: [{ enrolmentId: s[0]!.id, status: 'PRESENT' }] }).expect(409);
    await prisma.schoolCamp.update({ where: { id: campId }, data: { date: new Date(Date.now() - 60_000) } });
    const r = await api().put(`/api/schools/${schoolId}/camps/${campId}/attendance`).set(schoolStaff.auth).send({ entries: s.map((e) => ({ enrolmentId: e.id, status: 'PRESENT' })) }).expect(200);
    expect(r.body.saved).toBe(1);
    expect(r.body.refused).toHaveLength(2);
  });
  it('only a verified clinician records screenings, for present consented children', async () => {
    const body = { childId, kind: 'VISION', outcome: 'FOLLOW_UP_ADVISED', observations: 'Squints at distance chart, 6/12 right eye.', advice: 'See an eye specialist.' };
    await api().post(`/api/providers/${hospitalId}/camps/${campId}/screenings`).set(frontDesk.auth).send(body).expect(403);
    await api().post(`/api/providers/${hospitalId}/camps/${campId}/screenings`).set(clinician.auth).send({ ...body, childId: child2Id }).expect(403);
    await api().post(`/api/providers/${hospitalId}/camps/${campId}/screenings`).set(clinician.auth).send({ ...body, kind: 'DENTAL' }).expect(400);
    await api().post(`/api/providers/${hospitalId}/camps/${campId}/screenings`).set(clinician.auth).send(body).expect(201);
    await api().post(`/api/providers/${hospitalId}/camps/${campId}/screenings`).set(clinician.auth).send({ childId, kind: 'GROWTH', outcome: 'NO_CONCERN', observations: 'Measured standing.', heightCm: 131, weightKg: 27, heightPercentile: 50 }).expect(201);
    const kids = await api().get(`/api/providers/${hospitalId}/camps/${campId}/children`).set(clinician.auth).expect(200);
    expect(kids.body.children).toHaveLength(1);
    expect(kids.body.children[0].studentName).toBe('Asha Rao');
    // Drafts are not visible to the parent yet.
    const before = await api().get(`/api/bsq/children/${childId}/screenings`).set(parent.auth).expect(200);
    expect(before.body.screenings).toHaveLength(0);
  });
  it('releases results to the parent only; the school sees suppressed totals', async () => {
    const r = await api().post(`/api/providers/${hospitalId}/camps/${campId}/release`).set(clinician.auth).expect(201);
    expect(r.body.released).toBe(2);
    const s = await api().get(`/api/bsq/children/${childId}/screenings`).set(parent.auth).expect(200);
    expect(s.body.screenings.map((x: { kind: string }) => x.kind).sort()).toEqual(['GROWTH', 'VISION']);
    expect(s.body.screenings.find((x: { kind: string }) => x.kind === 'VISION').observations).toMatch(/Squints/);
    const g = await api().get(`/api/bsq/children/${childId}/growth`).set(parent.auth).expect(200);
    const camp = g.body.entries.find((e: { source: string }) => e.source === 'SCHOOL_CAMP');
    expect(camp).toMatchObject({ heightCm: 131, heightPercentile: 50 });
    const rep = await api().get(`/api/schools/${schoolId}/reports`).set(schoolOwner.auth).expect(200);
    const vision = rep.body.kinds.find((k: { kind: string }) => k.kind === 'VISION');
    expect(vision).toMatchObject({ screened: null, hidden: true });
    expect(vision.outcomes.FOLLOW_UP_ADVISED).toBeNull();
    expect(JSON.stringify(rep.body)).not.toMatch(/Asha|Squints/);
    expect(rep.body.attendance.PRESENT).toBe(1);
  });
  it('posts notices only to parents who consented to school messages', async () => {
    const r = await api().post(`/api/schools/${schoolId}/notices`).set(schoolStaff.auth).send({ title: 'Sports day', body: 'Sports day on Friday.', kind: 'EVENT', eventOn: new Date(Date.now() + 5 * DAY).toISOString() }).expect(201);
    expect(r.body.recipients).toBe(1);
    const m1 = await api().get('/api/bsq/messages').set(parent.auth).expect(200);
    expect(m1.body.notices[0].title).toBe('Sports day');
    const m2 = await api().get('/api/bsq/messages').set(parent2.auth).expect(200);
    expect(m2.body.notices).toHaveLength(0);
    const cal = await api().get('/api/bsq/calendar').set(parent.auth).expect(200);
    expect(cal.body.events.map((e: { title: string }) => e.title)).toEqual(expect.arrayContaining(['Eye and growth camp', 'Sports day']));
  });
});

describe('expert sharing', () => {
  let code: string;
  it('needs expert-sharing consent', async () => {
    await api().post(`/api/bsq/children/${childId}/shares`).set(parent.auth).expect(403);
    await api().post(`/api/bsq/children/${childId}/consents`).set(parent.auth).send(consent(['EXPERT_SHARING'])).expect(201);
    code = (await api().post(`/api/bsq/children/${childId}/shares`).set(parent.auth).expect(201)).body.code;
  });
  it('opens only for verified professionals and is shown to the parent', async () => {
    await api().post('/api/bsq/expert-view').set(stranger.auth).send({ code }).expect(403);
    const r = await api().post('/api/bsq/expert-view').set(otherPro.auth).send({ code }).expect(201);
    expect(r.body.child.name).toBe('Asha Rao');
    const p = await api().get(`/api/bsq/children/${childId}/privacy`).set(parent.auth).expect(200);
    expect(p.body.access.map((a: { action: string }) => a.action)).toContain('bsquare.expert_viewed');
    const share = (await api().get(`/api/bsq/children/${childId}/shares`).set(parent.auth).expect(200)).body.shares[0];
    await api().delete(`/api/bsq/children/${childId}/shares/${share.id}`).set(parent.auth).expect(200);
    await api().post('/api/bsq/expert-view').set(otherPro.auth).send({ code }).expect(404);
  });
});

describe('safeguarding', () => {
  let concernId: string;
  it('lets a parent report and routes it to admins and the school lead', async () => {
    const r = await api().post('/api/bsq/safeguarding').set(parent.auth).send({ category: 'SEXUAL', description: 'My child said an adult on the bus touched her.', schoolOrgId: schoolId }).expect(201);
    concernId = r.body.id;
    expect(r.body.code).toMatch(/^SG-/);
  });
  it('shows details to the school’s admins and HNW admins only', async () => {
    await api().get(`/api/schools/${schoolId}/safeguarding`).set(schoolStaff.auth).expect(403);
    const s = await api().get(`/api/schools/${schoolId}/safeguarding`).set(schoolOwner.auth).expect(200);
    expect(s.body.concerns[0]).toMatchObject({ id: concernId, mandatoryReport: true });
    await api().get('/api/admin/safeguarding').set(support.auth).expect(403);
    const a = await api().get('/api/admin/safeguarding').set(admin.auth).expect(200);
    expect(a.body.concerns[0].description).toMatch(/bus/);
    const raw = await prisma.safeguardingConcern.findUniqueOrThrow({ where: { id: concernId } });
    expect(raw.detailsEnc).not.toMatch(/bus/);
  });
  it('can’t close a sexual-abuse concern without a referral', async () => {
    await api().post(`/api/schools/${schoolId}/safeguarding/${concernId}`).set(schoolOwner.auth).send({ status: 'CLOSED', note: 'Resolved' }).expect(400);
    await api().post(`/api/schools/${schoolId}/safeguarding/${concernId}`).set(schoolOwner.auth).send({ status: 'REFERRED', note: 'Reported', referredTo: 'Pune SJPU' }).expect(201);
    await api().post(`/api/admin/safeguarding/${concernId}`).set(admin.auth).send({ status: 'CLOSED', note: 'Police case registered' }).expect(201);
  });
});

describe('admin and closing a profile', () => {
  it('lists schools for support staff without child data', async () => {
    const r = await api().get('/api/admin/schools').set(support.auth).expect(200);
    const s = r.body.schools.find((x: { id: string }) => x.id === schoolId);
    expect(s).toMatchObject({ students: 3, linked: 2 });
    expect(JSON.stringify(r.body)).not.toMatch(/Asha/);
  });
  it('closing a profile deletes parent entries and unlinks schools', async () => {
    await api().delete(`/api/bsq/children/${childId}`).set(parent.auth).expect(200);
    expect(await prisma.bsqGrowth.count({ where: { childId, source: 'PARENT' } })).toBe(0);
    expect(await prisma.bsqWellnessLog.count({ where: { childId } })).toBe(0);
    expect(await prisma.schoolEnrolment.count({ where: { childId } })).toBe(0);
    await api().get(`/api/bsq/children/${childId}`).set(parent.auth).expect(404);
    const s = await api().get(`/api/schools/${schoolId}/students`).set(schoolStaff.auth).expect(200);
    expect(s.body.students.find((x: { studentRef: string }) => x.studentRef === 'S1').status).toBe('WITHDRAWN');
  });
});
