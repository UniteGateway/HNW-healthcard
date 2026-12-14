import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createApp, resetDb, prisma, makeUser, makeVerifiedOrg, makeProfessional } from './helpers';

let app: INestApplication;
const api = () => request(app.getHttpServer());
type U = Awaited<ReturnType<typeof makeUser>>;
let member: U, support: U, admin: U, superA: U, superB: U;
let hospitalId: string;

beforeAll(async () => {
  app = await createApp();
  await resetDb();
  member = await makeUser(app, { name: 'Ravi Member' });
  support = await makeUser(app, { role: 'SUPPORT_AGENT' });
  admin = await makeUser(app, { role: 'PLATFORM_ADMIN' });
  superA = await makeUser(app, { role: 'SUPER_ADMIN', name: 'Super A' });
  superB = await makeUser(app, { role: 'SUPER_ADMIN', name: 'Super B' });
  hospitalId = (await makeVerifiedOrg(admin.user.id, 'HOSPITAL', { name: 'Oversight Hospital' })).id;
});
afterAll(async () => { await app.close(); });

describe('permissions', () => {
  it('keeps members out and gives each staff role only its permissions', async () => {
    await api().get('/api/admin/members').set(member.auth).expect(403);
    await api().get('/api/admin/members').set(support.auth).expect(200);
    await api().get('/api/admin/executive').set(support.auth).expect(403);
    await api().get('/api/admin/payments').set(support.auth).expect(403);
    await api().get('/api/admin/executive').set(admin.auth).expect(200);
    await api().get('/api/admin/fraud').set(admin.auth).expect(200);
    await api().post(`/api/admin/members/${member.user.id}/role`).set(admin.auth).send({ role: 'SUPPORT_AGENT', reason: 'Joining support' }).expect(403);
    const p = (await api().get('/api/admin/permissions').set(support.auth).expect(200)).body;
    expect(p.permissions.find((x: { code: string }) => x.code === 'roles.manage').roles).toEqual(['SUPER_ADMIN']);
  });
});

describe('members', () => {
  it('finds members and shows account facts without health details, audited', async () => {
    const list = (await api().get('/api/admin/members?q=Ravi').set(support.auth).expect(200)).body;
    expect(list.rows.map((r: { id: string }) => r.id)).toContain(member.user.id);
    // Text with stray digits must not fall back to matching phone numbers.
    const mixed = (await api().get('/api/admin/members?q=nobody99@').set(support.auth).expect(200)).body;
    expect(mixed.total).toBe(0);
    const d = (await api().get(`/api/admin/members/${member.user.id}`).set(support.auth).expect(200)).body;
    expect(d.state).toBe('ACTIVE');
    expect(JSON.stringify(d)).not.toMatch(/patientCipher|notesCipher|reason/);
    expect(await prisma.auditEvent.count({ where: { action: 'admin.member.viewed', entityId: member.user.id, actorUserId: support.user.id } })).toBe(1);
  });

  it('disables an account (signing it out) and re-enables it, with reasons', async () => {
    await api().post(`/api/admin/members/${member.user.id}/disable`).set(support.auth).send({ reason: 'Fraud check' }).expect(403);
    await api().post(`/api/admin/members/${member.user.id}/disable`).set(admin.auth).send({ reason: 'x' }).expect(400);
    await api().post(`/api/admin/members/${member.user.id}/disable`).set(admin.auth).send({ reason: 'Card fraud under review' }).expect(200);
    await api().get('/api/me').set(member.auth).expect(401);
    const list = (await api().get('/api/admin/members?state=DISABLED').set(admin.auth).expect(200)).body;
    expect(list.rows.map((r: { id: string }) => r.id)).toContain(member.user.id);
    await api().post(`/api/admin/members/${member.user.id}/enable`).set(admin.auth).send({ reason: 'Review cleared' }).expect(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: member.user.id } })).disabledAt).toBeNull();
  });

  it('stops admins disabling themselves or other staff', async () => {
    await api().post(`/api/admin/members/${admin.user.id}/disable`).set(admin.auth).send({ reason: 'Testing self' }).expect(403);
    await api().post(`/api/admin/members/${support.user.id}/disable`).set(admin.auth).send({ reason: 'Testing staff' }).expect(403);
  });
});

describe('role changes', () => {
  it('needs two-factor sign-in before granting an admin role, and signs the account out after a change', async () => {
    const t = await makeUser(app, { name: 'Future Admin' });
    await api().post(`/api/admin/members/${t.user.id}/role`).set(superA.auth).send({ role: 'PLATFORM_ADMIN', reason: 'New operations lead' }).expect(422);
    await prisma.user.update({ where: { id: t.user.id }, data: { totpEnabledAt: new Date() } });
    await api().post(`/api/admin/members/${t.user.id}/role`).set(superA.auth).send({ role: 'PLATFORM_ADMIN', reason: 'New operations lead' }).expect(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: t.user.id } })).platformRole).toBe('PLATFORM_ADMIN');
    await api().get('/api/me').set(t.auth).expect(401);
    const staff = (await api().get('/api/admin/staff').set(superA.auth).expect(200)).body;
    expect(staff.history[0]).toMatchObject({ from: 'MEMBER', to: 'PLATFORM_ADMIN', reason: 'New operations lead' });
  });

  it('never lets a super admin change their own role or leave the platform without one', async () => {
    await api().post(`/api/admin/members/${superA.user.id}/role`).set(superA.auth).send({ role: 'MEMBER', reason: 'Stepping down' }).expect(422);
    // Two super admins demote each other at the same moment: at most one change can succeed.
    const [a, b] = await Promise.all([
      api().post(`/api/admin/members/${superB.user.id}/role`).set(superA.auth).send({ role: 'MEMBER', reason: 'Race test A' }),
      api().post(`/api/admin/members/${superA.user.id}/role`).set(superB.auth).send({ role: 'MEMBER', reason: 'Race test B' }),
    ]);
    expect([a.status, b.status].filter((s) => s === 200)).toHaveLength(1);
    expect(await prisma.user.count({ where: { platformRole: 'SUPER_ADMIN' } })).toBe(1);
  });
});

describe('providers and doctors', () => {
  it('suspends a provider (hiding it) and reinstates it only with valid licences', async () => {
    const list = (await api().get('/api/admin/providers/hospitals').set(support.auth).expect(200)).body;
    expect(list.find((h: { id: string }) => h.id === hospitalId).licences.ok).toBe(true);
    await api().post(`/api/admin/providers/${hospitalId}/action`).set(support.auth).send({ action: 'SUSPEND', reason: 'Licence query' }).expect(403);
    await api().post(`/api/admin/providers/${hospitalId}/action`).set(admin.auth).send({ action: 'SUSPEND', reason: 'Licence query' }).expect(200);
    await api().get(`/api/hospitals/${hospitalId}`).expect(404);
    await prisma.credential.updateMany({ where: { orgId: hospitalId, type: 'FIRE_NOC' }, data: { expiresAt: new Date(Date.now() - 86_400_000) } });
    await api().post(`/api/admin/providers/${hospitalId}/action`).set(admin.auth).send({ action: 'REINSTATE', reason: 'Query answered' }).expect(422);
    await prisma.credential.updateMany({ where: { orgId: hospitalId, type: 'FIRE_NOC' }, data: { expiresAt: new Date(Date.now() + 365 * 86_400_000) } });
    await api().post(`/api/admin/providers/${hospitalId}/action`).set(admin.auth).send({ action: 'REINSTATE', reason: 'Query answered' }).expect(200);
  });

  it('suspends a doctor and takes them offline', async () => {
    const doc = await makeProfessional(hospitalId, 'PHYSICIAN');
    const tp = await prisma.teleProvider.create({ data: { professionalId: doc.id, orgId: hospitalId, specialty: 'general-medicine', feePaise: 30000, status: 'ONLINE', trainingDeclaredAt: new Date() } });
    const docs = (await api().get('/api/admin/doctors?q=' + encodeURIComponent(doc.fullName)).set(admin.auth).expect(200)).body;
    expect(docs[0].credentials.ok).toBe(true);
    await api().post(`/api/admin/doctors/${doc.id}/action`).set(admin.auth).send({ action: 'SUSPEND', reason: 'Registration check' }).expect(200);
    expect((await prisma.teleProvider.findUniqueOrThrow({ where: { id: tp.id } })).status).toBe('OFFLINE');
    await api().get(`/api/tele/doctors/${tp.id}`).expect(404);
    await api().post(`/api/admin/doctors/${doc.id}/action`).set(admin.auth).send({ action: 'REINSTATE', reason: 'Registration confirmed' }).expect(200);
  });
});

describe('oversight, fraud and compliance', () => {
  it('lists activity and payments without clinical details', async () => {
    const a = (await api().get('/api/admin/activity').set(support.auth).expect(200)).body;
    expect(a.note).toMatch(/not shown/);
    const p = (await api().get('/api/admin/payments').set(admin.auth).expect(200)).body;
    expect(p.testMode).toBe(true);
    await api().get('/api/admin/orders').set(admin.auth).expect(200);
  });

  it('raises a signal for repeated failed sign-ins, records a review, and reopens on new activity', async () => {
    const victim = await makeUser(app, { name: 'Target Account' });
    for (let i = 0; i < 5; i++) await prisma.auditEvent.create({ data: { action: 'auth.login_failed', entityType: 'User', entityId: victim.user.id } });
    let s = (await api().get('/api/admin/fraud').set(admin.auth).expect(200)).body.find((x: { rule: string; subject: { id: string } }) => x.rule === 'FAILED_LOGINS' && x.subject.id === victim.user.id);
    expect(s).toMatchObject({ state: 'OPEN', count: 5, subject: { label: 'Target Account' } });
    await api().post('/api/admin/fraud/review').set(admin.auth).send({ fingerprint: 'made-up:1', outcome: 'NO_ISSUE', note: 'Nothing here' }).expect(400);
    await api().post('/api/admin/fraud/review').set(admin.auth).send({ fingerprint: s.fingerprint, outcome: 'WATCHING', note: 'Member says they forgot the password' }).expect(201);
    s = (await api().get('/api/admin/fraud').set(admin.auth).expect(200)).body.find((x: { fingerprint: string }) => x.fingerprint === s.fingerprint);
    expect(s.state).toBe('REVIEWED');
    await new Promise((r) => setTimeout(r, 5));
    await prisma.auditEvent.create({ data: { action: 'auth.login_failed', entityType: 'User', entityId: victim.user.id } });
    s = (await api().get('/api/admin/fraud').set(admin.auth).expect(200)).body.find((x: { fingerprint: string }) => x.fingerprint === s.fingerprint);
    expect(s.state).toBe('OPEN');
    // A signal never blocks the account by itself.
    expect((await prisma.user.findUniqueOrThrow({ where: { id: victim.user.id } })).disabledAt).toBeNull();
  });

  it('flags expired licences on verified providers', async () => {
    const lab = await makeVerifiedOrg(admin.user.id, 'DIAGNOSTIC_LAB', { name: 'Expiring Lab' });
    await prisma.credential.updateMany({ where: { orgId: lab.id }, data: { expiresAt: new Date(Date.now() - 86_400_000) } });
    const c = (await api().get('/api/admin/compliance').set(admin.auth).expect(200)).body;
    expect(c.unlicensed.map((x: { id: string }) => x.id)).toContain(lab.id);
    expect(c.summary.expiredCredentials).toBeGreaterThan(0);
    await api().get('/api/admin/compliance').set(support.auth).expect(403);
  });

  it('builds the executive dashboard and analytics', async () => {
    const e = (await api().get('/api/admin/executive').set(admin.auth).expect(200)).body;
    expect(e.members.total).toBeGreaterThan(0);
    expect(e.revenue30.gross).toHaveProperty('MEMBERSHIP');
    const an = (await api().get('/api/admin/platform-analytics').set(admin.auth).expect(200)).body;
    expect(an.months).toHaveLength(12);
    expect(an.funnel[0].step).toBe('Registered');
  });
});
