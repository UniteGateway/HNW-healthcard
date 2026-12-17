import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createApp, makeUser, prisma, resetDb } from './helpers';

let app: INestApplication;
const api = () => request(app.getHttpServer());
type U = Awaited<ReturnType<typeof makeUser>>;
let m: U, m2: U, m3: U, m4: U, teen: U, admin: U, support: U;
const DAY = 86_400_000;
const today = () => new Date().toISOString().slice(0, 10);
const assess = (answers: Record<string, boolean> = {}) => ({ heightCm: 170, weightKg: 80, activityLevel: 'LIGHT', goal: 'WEIGHT', diet: 'VEG', answers });

beforeAll(async () => {
  app = await createApp();
  await resetDb();
  [m, m2, m3, m4] = [await makeUser(app, { name: 'Asha Kulkarni' }), await makeUser(app, { name: 'Ravi Menon' }), await makeUser(app, { name: 'Neha Shah' }), await makeUser(app, { name: 'Imran Khan' })];
  teen = await makeUser(app, { name: 'Teen' });
  await prisma.user.update({ where: { id: teen.user.id }, data: { dateOfBirth: new Date(Date.now() - 15 * 365 * DAY) } });
  admin = await makeUser(app, { role: 'PLATFORM_ADMIN' });
  support = await makeUser(app, { role: 'SUPPORT_AGENT' });
});
afterAll(async () => { await app.close(); });

describe('fitness & lifestyle', () => {
  it('refuses children', async () => {
    await api().post('/api/wellness/assessment').set(teen.auth).send(assess()).expect(403);
  });
  it('gives a light-only plan when a readiness answer is yes', async () => {
    const r = await api().post('/api/wellness/assessment').set(m2.auth).send(assess({ chestPain: true })).expect(201);
    expect(r.body.readiness.status).toBe('DOCTOR_FIRST');
    expect(r.body.plan.days.every((d: { minutes: number }) => d.minutes <= 10)).toBe(true);
    const p = await api().get('/api/wellness/profile').set(m2.auth).expect(200);
    expect(p.body.flagged).toEqual(['chestPain']);
    const row = await prisma.wellnessProfile.findUnique({ where: { userId: m2.user.id } });
    expect(row!.readinessCipher).not.toContain('chestPain');
  });
  it('assesses, records weight and builds a plan', async () => {
    const r = await api().post('/api/wellness/assessment').set(m.auth).send(assess()).expect(201);
    expect(r.body).toMatchObject({ bmi: 27.7, bmiBand: 'OBESE', readiness: { status: 'CLEARED' } });
    const plan = await api().get('/api/wellness/plan').set(m.auth).expect(200);
    expect(plan.body.days).toHaveLength(7);
    expect((await api().get('/api/wellness/measurements').set(m.auth).expect(200)).body.items).toHaveLength(1);
  });
  it('refuses unsafe weight goals', async () => {
    const soon = new Date(Date.now() + 28 * DAY).toISOString();
    const r = await api().put('/api/wellness/goal').set(m.auth).send({ targetKg: 70, targetDate: soon }).expect(400);
    expect(r.body.message).toMatch(/safe pace/);
    await api().put('/api/wellness/goal').set(m.auth).send({ targetKg: 50, targetDate: new Date(Date.now() + 400 * DAY).toISOString() }).expect(400);
    await api().put('/api/wellness/goal').set(m.auth).send({ targetKg: 76, targetDate: new Date(Date.now() + 70 * DAY).toISOString() }).expect(200);
  });
  it('checks implausible weights', async () => {
    await prisma.bodyMeasurement.updateMany({ where: { userId: m.user.id }, data: { measuredOn: new Date(Date.now() - 2 * DAY), weightKg: 80 } });
    const bad = await api().post('/api/wellness/measurements').set(m.auth).send({ measuredOn: today(), weightKg: 60 }).expect(400);
    expect(bad.body.message).toMatch(/big change/);
    await api().post('/api/wellness/measurements').set(m.auth).send({ measuredOn: today(), weightKg: 79.2, waistCm: 91 }).expect(201);
  });
  it('logs workouts and counts vigorous minutes double', async () => {
    await api().post('/api/wellness/workouts').set(m.auth).send({ loggedOn: today(), type: 'WALK', minutes: 30, intensity: 'MODERATE', steps: 4000 }).expect(201);
    await api().post('/api/wellness/workouts').set(m.auth).send({ loggedOn: today(), type: 'RUN', minutes: 20, intensity: 'VIGOROUS' }).expect(201);
    await api().post('/api/wellness/workouts').set(m.auth).send({ loggedOn: new Date(Date.now() + 3 * DAY).toISOString(), type: 'RUN', minutes: 20, intensity: 'VIGOROUS' }).expect(400);
    const d = await api().get('/api/wellness/dashboard').set(m.auth).expect(200);
    expect(d.body.activeMinutes).toBe(70);
    expect(d.body.steps).toBe(4000);
    const other = await api().get('/api/wellness/workouts').set(m2.auth).expect(200);
    expect(other.body.items).toHaveLength(0);
  });
  it('mood check shows crisis help and stays encrypted', async () => {
    const r = await api().post('/api/wellness/mood-check').set(m.auth).send({ answers: { nervous: 0, worry: 0, interest: 1, down: 1 }, selfHarm: true }).expect(201);
    expect(r.body.crisis).toBe(true);
    expect(r.body.message).toMatch(/14416/);
    const row = await prisma.moodEntry.findFirst({ where: { userId: m.user.id, kind: 'PHQ4' } });
    expect(row!.dataCipher).not.toContain('selfHarm');
  });
  it('wearables need consent and only the test device works', async () => {
    await api().post('/api/wellness/wearables').set(m.auth).send({ provider: 'TEST_DEVICE', scopes: ['STEPS'], consent: false }).expect(400);
    await api().post('/api/wellness/wearables').set(m.auth).send({ provider: 'FITBIT', scopes: ['STEPS'], consent: true }).expect(400);
    const w = await api().post('/api/wellness/wearables').set(m.auth).send({ provider: 'TEST_DEVICE', scopes: ['STEPS', 'SLEEP'], consent: true }).expect(201);
    const s = await api().post(`/api/wellness/wearables/${w.body.id}/sync`).set(m.auth).expect(201);
    expect(s.body).toEqual({ workouts: 7, nights: 7 });
    await api().post(`/api/wellness/wearables/${w.body.id}/sync`).set(m.auth).expect(201);
    expect(await prisma.workoutLog.count({ where: { userId: m.user.id, source: 'TEST_DEVICE' } })).toBe(7);
    await api().post(`/api/wellness/wearables/${w.body.id}/sync`).set(m2.auth).expect(404);
    await api().post(`/api/wellness/wearables/${w.body.id}/disconnect`).set(m.auth).send({ removeData: true }).expect(201);
    expect(await prisma.workoutLog.count({ where: { userId: m.user.id, source: 'TEST_DEVICE' } })).toBe(0);
    expect(await prisma.consentRecord.count({ where: { userId: m.user.id, purpose: 'WEARABLE_DATA' } })).toBe(2);
  });
  it('challenges track progress from logs; only admins create them', async () => {
    const body = { title: 'Test minutes', description: 'Move 50 active minutes this week.', metric: 'ACTIVE_MINUTES', target: 50, startsOn: new Date(Date.now() - DAY).toISOString(), endsOn: new Date(Date.now() + 6 * DAY).toISOString() };
    await api().post('/api/admin/wellness/challenges').set(support.auth).send(body).expect(403);
    const c = await api().post('/api/admin/wellness/challenges').set(admin.auth).send(body).expect(201);
    await api().post(`/api/wellness/challenges/${c.body.id}/join`).set(m.auth).expect(201);
    const list = await api().get('/api/wellness/challenges').set(m.auth).expect(200);
    const mine = list.body.find((x: { id: string }) => x.id === c.body.id);
    expect(mine).toMatchObject({ joined: true, progress: 70, completed: true });
  });
  it('lifestyle offers take interest only', async () => {
    const o = await prisma.lifestyleOffer.create({ data: { slug: 'test-offer', kind: 'HOTEL', title: 'Test stay', partner: 'P', city: 'Pune', summary: 'S', isDemo: true } });
    await api().post(`/api/wellness/offers/${o.id}/interest`).set(m.auth).send({ guests: 2 }).expect(400);
    await api().post(`/api/wellness/offers/${o.id}/interest`).set(m.auth).send({ guests: 2, contactConsent: true }).expect(201);
    const l = await api().get('/api/wellness/offers').set(m.auth).expect(200);
    expect(l.body[0].interested).toBe('NEW');
  });
});

describe('community', () => {
  let groupSlug: string, code: string;
  beforeAll(async () => {
    groupSlug = (await prisma.communityGroup.create({ data: { slug: 'walkers', name: 'Walkers', topic: 'FITNESS', description: 'Walk together', rules: [] } })).slug;
  });
  it('blocks contact details and selling, flags crisis', async () => {
    const base = { groupSlug, title: 'Hello walkers', guidelines: true };
    const r = await api().post('/api/community/posts').set(m.auth).send({ ...base, body: 'Message me on 98765 43210 to walk together' }).expect(400);
    expect(r.body.message).toMatch(/phone numbers/);
    await api().post('/api/community/posts').set(m.auth).send({ ...base, body: 'Selling cheap tablets for weight loss, DM' }).expect(400);
    await api().post('/api/community/posts').set(m.auth).send({ ...base, body: 'A walk a day helps.', guidelines: false }).expect(400);
    const c = await api().post('/api/community/posts').set(m.auth).send({ ...base, body: 'Some nights I feel I want to die, walking helps a little.', anonymous: true }).expect(201);
    expect(c.body.crisis).toBe(true);
    code = c.body.code;
  });
  it('anonymous posts hide the author', async () => {
    const r = await api().get(`/api/community/posts/${code}`).set(m2.auth).expect(200);
    expect(r.body.author).not.toMatch(/Asha/);
    expect(r.body.mine).toBe(false);
    expect(JSON.stringify(r.body)).not.toContain(m.user.id);
  });
  it('comments, helpful toggles', async () => {
    await api().post(`/api/community/posts/${code}/comments`).set(m2.auth).send({ body: 'You are not alone. Please call 14416.' }).expect(201);
    await api().post(`/api/community/posts/${code}/helpful`).set(m2.auth).send({ on: true }).expect(201);
    await api().post(`/api/community/posts/${code}/helpful`).set(m2.auth).send({ on: true }).expect(201);
    const r = await api().get(`/api/community/posts/${code}`).set(m.auth).expect(200);
    expect(r.body).toMatchObject({ helpful: 1, comments: 1 });
    expect(r.body.commentList[0].author).toBe('Ravi');
  });
  it('three reports hide a post; moderators restore or remove', async () => {
    const p = await api().post('/api/community/posts').set(m.auth).send({ groupSlug, title: 'Oil that cures diabetes', body: 'My uncle says this oil cures diabetes fully.', guidelines: true }).expect(201);
    expect(p.body.cureClaim).toBe(true);
    await api().post(`/api/community/posts/${p.body.code}/report`).set(m.auth).send({ reason: 'SPAM' }).expect(400);
    for (const u of [m2, m3]) await api().post(`/api/community/posts/${p.body.code}/report`).set(u.auth).send({ reason: 'MEDICAL_MISINFORMATION' }).expect(201);
    await api().post(`/api/community/posts/${p.body.code}/report`).set(m2.auth).send({ reason: 'SPAM' }).expect(409);
    const third = await api().post(`/api/community/posts/${p.body.code}/report`).set(m4.auth).send({ reason: 'MEDICAL_MISINFORMATION' }).expect(201);
    expect(third.body.hidden).toBe(true);
    await api().get(`/api/community/posts/${p.body.code}`).set(m2.auth).expect(404);
    await api().get('/api/admin/community/moderation').set(m2.auth).expect(403);
    const q = await api().get('/api/admin/community/moderation').set(support.auth).expect(200);
    const item = q.body.find((x: { code: string }) => x.code === p.body.code);
    expect(item.reports).toHaveLength(3);
    await api().post(`/api/admin/community/posts/${item.id}/moderate`).set(support.auth).send({ action: 'REMOVE', note: 'Unsafe health claim' }).expect(201);
    expect((await prisma.notification.count({ where: { userId: m.user.id, title: 'Your post was removed' } }))).toBe(1);
  });
  it('a self-harm report hides immediately', async () => {
    const r = await api().post(`/api/community/posts/${code}/report`).set(m3.auth).send({ reason: 'SELF_HARM' }).expect(201);
    expect(r.body.hidden).toBe(true);
  });
  it('event registration shares capacity with website sign-ups and can be cancelled', async () => {
    const ev = await prisma.siteContent.create({ data: { kind: 'EVENT', slug: 'test-camp', title: 'Free BP screening camp', summary: 's', body: 'b', status: 'PUBLISHED', startsAt: new Date(Date.now() + 5 * DAY), capacity: 2, location: 'Hall' } });
    await api().post('/api/site/enquiries').send({ kind: 'EVENT', contentId: ev.id, name: 'Visitor', email: 'v@example.test', phone: '9876543210', consent: true }).then((r) => expect([201, 200]).toContain(r.status));
    await api().post(`/api/community/events/${ev.id}/register`).set(m.auth).send({ consent: false }).expect(400);
    const t = await api().post(`/api/community/events/${ev.id}/register`).set(m.auth).send({ consent: true }).expect(201);
    expect(t.body.code).toMatch(/^TKT-/);
    await api().post(`/api/community/events/${ev.id}/register`).set(m.auth).send({ consent: true }).expect(409);
    const full = await api().post(`/api/community/events/${ev.id}/register`).set(m2.auth).send({ consent: true }).expect(409);
    expect(full.body.message).toMatch(/full/);
    const camps = await api().get('/api/community/events?camps=1').set(m.auth).expect(200);
    expect(camps.body.find((e: { id: string }) => e.id === ev.id).ticket).toBe(t.body.code);
    await api().get(`/api/community/tickets/${t.body.code}`).set(m2.auth).expect(404);
    const tk = await api().get(`/api/community/tickets/${t.body.code}`).set(m.auth).expect(200);
    expect(tk.body.qr).toBe(`hnw-ticket:${t.body.code}`);
    await api().post(`/api/community/tickets/${t.body.code}/cancel`).set(m.auth).expect(201);
    await api().post(`/api/community/events/${ev.id}/register`).set(m2.auth).send({ consent: true }).expect(201);
  });
  it('clinical volunteer roles wait for a verified registration', async () => {
    const o = await prisma.volunteerOpportunity.create({ data: { slug: 'camp-help', title: 'Camp help', organiser: 'HNW', city: 'Pune', startsAt: new Date(Date.now() + 9 * DAY), description: 'd', skills: ['REGISTRATION', 'MEDICAL'], slots: 1 } });
    await api().post(`/api/community/volunteering/${o.id}`).set(m.auth).send({ skill: 'TRANSLATION', hours: 2, consent: true }).expect(400);
    const r = await api().post(`/api/community/volunteering/${o.id}`).set(m.auth).send({ skill: 'MEDICAL', hours: 2, consent: true }).expect(201);
    expect(r.body.status).toBe('PENDING_VERIFICATION');
    await api().post(`/api/community/volunteering/${o.id}`).set(m2.auth).send({ skill: 'REGISTRATION', hours: 2, consent: true }).expect(409);
  });
  it('safety reports are encrypted; child-safety closure needs a referral', async () => {
    const r = await api().post('/api/community/safety-reports').set(m.auth).send({ category: 'CHILD_SAFETY', details: 'A volunteer at the camp was alone with children and made them uncomfortable.', anonymous: false }).expect(201);
    const anon = await api().post('/api/community/safety-reports').set(m.auth).send({ category: 'FAKE_PROVIDER', details: 'Someone at the event said they were a doctor but had no registration.', anonymous: true }).expect(201);
    expect((await prisma.safetyReport.findUnique({ where: { code: anon.body.code } }))!.userId).toBeNull();
    const row = await prisma.safetyReport.findUnique({ where: { code: r.body.code } });
    expect(row!.detailCipher).not.toContain('volunteer');
    await api().get('/api/admin/community/safety').set(m.auth).expect(403);
    const list = await api().get('/api/admin/community/safety').set(support.auth).expect(200);
    expect(list.body.find((x: { code: string }) => x.code === r.body.code).details).toMatch(/volunteer/);
    await api().post(`/api/admin/community/safety/${row!.id}`).set(support.auth).send({ status: 'CLOSED', note: 'Spoke to organiser' }).expect(400);
    await api().post(`/api/admin/community/safety/${row!.id}`).set(support.auth).send({ status: 'CLOSED', note: 'Referred to Childline 1098 and the police' }).expect(201);
    const mine = await api().get('/api/community/safety-reports').set(m.auth).expect(200);
    expect(mine.body).toHaveLength(1);
    expect(mine.body[0].updates[0]).not.toHaveProperty('by');
  });
});
