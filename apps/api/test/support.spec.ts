import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createApp, makeUser, makeVerifiedOrg, PASSWORD, prisma, resetDb } from './helpers';
import { currentStep, totpAt } from '../src/security/totp';

let app: INestApplication;
const api = () => request(app.getHttpServer());
type U = Awaited<ReturnType<typeof makeUser>>;
let member: U, member2: U, agent: U, admin: U;

beforeAll(async () => {
  app = await createApp();
  await resetDb();
  member = await makeUser(app, { name: 'Riya Kapoor' });
  member2 = await makeUser(app);
  agent = await makeUser(app, { role: 'SUPPORT_AGENT', name: 'Agent Asha' });
  admin = await makeUser(app, { role: 'PLATFORM_ADMIN' });
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

describe('two-factor sign-in', () => {
  let secret = '';
  let u: U;
  beforeAll(async () => {
    u = await makeUser(app);
  });

  it('turns on only after a valid code, then signs other devices out', async () => {
    const other = await prisma.session.create({ data: { userId: u.user.id, expiresAt: new Date(Date.now() + 86_400_000) } });
    const s = (await api().post('/api/me/2fa/setup').set(u.auth).expect(200)).body;
    secret = s.secret;
    expect(s.uri).toContain('otpauth://totp/');
    await api().post('/api/me/2fa/enable').set(u.auth).send({ code: '000000' === totpAt(secret, currentStep()) ? '111111' : '000000' }).expect(400);
    const r = (await api().post('/api/me/2fa/enable').set(u.auth).send({ code: totpAt(secret, currentStep()) }).expect(200)).body;
    expect(r.backupCodes).toHaveLength(8);
    expect((await prisma.session.findUnique({ where: { id: other.id } }))!.revokedAt).not.toBeNull();
    const db = await prisma.user.findUniqueOrThrow({ where: { id: u.user.id } });
    expect(db.totpCipher).not.toContain(secret);
    expect(db.totpBackupHashes).not.toContain(r.backupCodes[0]);
    (global as Record<string, unknown>).backup = r.backupCodes;
  });

  it('asks for a second factor at sign-in; the challenge is not a session; codes cannot be replayed', async () => {
    const l = (await api().post('/api/auth/login').send({ email: u.user.email, password: PASSWORD }).expect(200)).body;
    expect(l.twoFactorRequired).toBe(true);
    expect(l.token).toBeUndefined();
    await api().get('/api/me').set({ Authorization: `Bearer ${l.challenge}` }).expect(401);
    await api().post('/api/auth/login/2fa').send({ challenge: l.challenge, code: '12345' }).expect(400);
    // The code used to turn 2FA on is refused now.
    const used = (await prisma.user.findUniqueOrThrow({ where: { id: u.user.id } })).totpLastStep!;
    await api().post('/api/auth/login/2fa').send({ challenge: l.challenge, code: totpAt(secret, used) }).expect(401);
    const next = totpAt(secret, Math.max(used + 1, currentStep()));
    const ok = (await api().post('/api/auth/login/2fa').send({ challenge: l.challenge, code: next }).expect(200)).body;
    expect(ok.token).toBeTruthy();
    await api().get('/api/me').set({ Authorization: `Bearer ${ok.token}` }).expect(200);
    await api().post('/api/auth/login/2fa').send({ challenge: l.challenge, code: next }).expect(401);
  });

  it('accepts each backup code once', async () => {
    const codes = (global as unknown as Record<string, string[]>).backup;
    const l = (await api().post('/api/auth/login').send({ email: u.user.email, password: PASSWORD }).expect(200)).body;
    await api().post('/api/auth/login/2fa').send({ challenge: l.challenge, code: codes[0].toLowerCase() }).expect(200);
    await api().post('/api/auth/login/2fa').send({ challenge: l.challenge, code: codes[0] }).expect(401);
    expect((await api().get('/api/me/2fa').set(u.auth).expect(200)).body.backupCodesLeft).toBe(7);
  });

  it('needs a valid code to turn off', async () => {
    await api().post('/api/me/2fa/disable').set(u.auth).send({ code: 'ZZZZ-ZZZZ' }).expect(400);
    const codes = (global as unknown as Record<string, string[]>).backup;
    await api().post('/api/me/2fa/disable').set(u.auth).send({ code: codes[1] }).expect(200);
    const l = (await api().post('/api/auth/login').send({ email: u.user.email, password: PASSWORD }).expect(200)).body;
    expect(l.token).toBeTruthy();
  });
});

describe('support requests, live chat and grievances', () => {
  let id = '';
  it('creates an encrypted request that only the member and support can see', async () => {
    const t = (await api().post('/api/support/tickets').set(member.auth).send({ category: 'PAYMENT_REFUND', subject: 'Refund not received', message: 'My lab booking refund for my thyroid test has not arrived.' }).expect(201)).body;
    id = t.id;
    expect(t.code).toMatch(/^HNW-SR-/);
    expect(t.status).toBe('OPEN');
    const row = await prisma.supportMessage.findFirstOrThrow({ where: { ticketId: id } });
    expect(row.bodyCipher).not.toContain('thyroid');
    await api().get(`/api/support/tickets/${id}`).set(member2.auth).expect(404);
    await api().get('/api/admin/support/queue').set(member.auth).expect(403);
    const q = (await api().get('/api/admin/support/queue').set(agent.auth).expect(200)).body;
    expect(q.tickets.some((x: { id: string }) => x.id === id)).toBe(true);
  });

  it('records the first response, moves the status, and needs a note to resolve', async () => {
    const r = (await api().post(`/api/support/tickets/${id}/messages`).set(agent.auth).send({ message: 'Checking with the payments team.' }).expect(200)).body;
    expect(r.status).toBe('IN_PROGRESS');
    expect(r.firstResponseAt).toBeTruthy();
    expect(r.assignedTo).toBe('Agent Asha');
    await api().post(`/api/support/tickets/${id}/status`).set(member.auth).send({ status: 'IN_PROGRESS' }).expect(409);
    await api().post(`/api/support/tickets/${id}/status`).set(agent.auth).send({ status: 'RESOLVED' }).expect(400);
    await api().post(`/api/support/tickets/${id}/status`).set(agent.auth).send({ status: 'RESOLVED', note: 'Refund re-issued.' }).expect(200);
    const m = (await api().get(`/api/support/tickets/${id}`).set(member.auth).expect(200)).body;
    expect(m.canRate).toBe(true);
    expect(m.messages.some((x: { system: boolean; body: string }) => x.system && /Refund re-issued/.test(x.body))).toBe(true);
    await api().post(`/api/support/tickets/${id}/rating`).set(member.auth).send({ rating: 5 }).expect(200);
    await api().post(`/api/support/tickets/${id}/rating`).set(member.auth).send({ rating: 1 }).expect(409);
    // A member reply reopens a resolved request.
    const again = (await api().post(`/api/support/tickets/${id}/messages`).set(member.auth).send({ message: 'Still not received.' }).expect(200)).body;
    expect(again.status).toBe('IN_PROGRESS');
    await api().post(`/api/support/tickets/${id}/status`).set(member.auth).send({ status: 'CLOSED' }).expect(200);
    await api().post(`/api/support/tickets/${id}/messages`).set(member.auth).send({ message: 'Hello?' }).expect(409);
  });

  it('gives grievances statutory deadlines and keeps one open chat per member', async () => {
    const g = (await api().post('/api/support/tickets').set(member.auth).send({ kind: 'GRIEVANCE', category: 'PROVIDER_CONDUCT', subject: 'Rude staff at the lab', message: 'The staff at the collection centre were rude and delayed my sample.' }).expect(201)).body;
    const created = new Date(g.createdAt).getTime();
    expect(Math.round((new Date(g.respondBy).getTime() - created) / 3_600_000)).toBe(48);
    expect(Math.round((new Date(g.resolveBy).getTime() - created) / 86_400_000)).toBe(30);
    const c1 = (await api().post('/api/support/tickets').set(member.auth).send({ kind: 'CHAT', category: 'TECHNICAL', subject: 'Chat about the app', message: 'The report page does not load for me.' }).expect(201)).body;
    const c2 = (await api().post('/api/support/tickets').set(member.auth).send({ kind: 'CHAT', category: 'TECHNICAL', subject: 'Another chat', message: 'Trying to start a second chat.' }).expect(201)).body;
    expect(c2.id).toBe(c1.id);
    await prisma.supportTicket.update({ where: { id: g.id }, data: { respondBy: new Date(Date.now() - 1000) } });
    const q = (await api().get('/api/admin/support/queue?overdue=1').set(agent.auth).expect(200)).body;
    expect(q.tickets.map((x: { id: string }) => x.id)).toContain(g.id);
    expect(q.overdue).toBeGreaterThanOrEqual(1);
  });
});

describe('privacy: dashboard, export and deletion', () => {
  it('exports readable data without secrets, for the owner only', async () => {
    await prisma.consentRecord.create({ data: { userId: member.user.id, purpose: 'TERMS', version: '1', granted: true } });
    const d = (await api().get('/api/me/privacy').set(member.auth).expect(200)).body;
    expect(d.consents[0].purpose).toBe('TERMS');
    const e = (await api().post('/api/me/exports').set(member.auth).expect(201)).body;
    await api().post('/api/me/exports').set(member.auth).expect(409);
    const f = await api().get(`/api/me/exports/${e.id}/file`).set(member.auth).buffer(true).parse((res, cb) => { let s = ''; res.on('data', (c: Buffer) => (s += c)); res.on('end', () => cb(null, s)); }).expect(200);
    const doc = JSON.parse(f.body as string);
    expect(doc.profile.email).toBe(member.user.email);
    expect(doc.profile.passwordHash).toBeUndefined();
    expect(JSON.stringify(doc.supportRequests)).toContain('thyroid');
    await api().get(`/api/me/exports/${e.id}/file`).set(member2.auth).expect(404);
    await prisma.dataExport.update({ where: { id: e.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await api().get(`/api/me/exports/${e.id}/file`).set(member.auth).expect(404);
  });

  it('schedules deletion after a cooling-off period, can be cancelled, and erases on processing', async () => {
    await api().post('/api/me/deletion').set(member.auth).send({ confirm: 'yes' }).expect(400);
    const owner = await makeUser(app);
    await makeVerifiedOrg(owner.user.id, 'HOSPITAL');
    await api().post('/api/me/deletion').set(owner.auth).send({ confirm: 'DELETE' }).expect(409);

    const r = (await api().post('/api/me/deletion').set(member.auth).send({ confirm: 'DELETE', reason: 'Moving abroad' }).expect(200)).body;
    expect(Math.round((new Date(r.scheduledFor).getTime() - Date.now()) / 86_400_000)).toBe(14);
    await api().post('/api/me/deletion').set(member.auth).send({ confirm: 'DELETE' }).expect(409);
    await api().post('/api/me/deletion/cancel').set(member.auth).expect(200);
    const r2 = (await api().post('/api/me/deletion').set(member.auth).send({ confirm: 'DELETE' }).expect(200)).body;

    const rec = await prisma.medicalRecord.create({ data: { userId: member.user.id, kind: 'OTHER', source: 'UPLOAD', title: 'Old note', recordDate: new Date() } });
    // Not due yet: nothing happens.
    expect((await api().post('/api/admin/privacy/deletions/process').set(admin.auth).expect(200)).body.processed).toBe(0);
    await api().post('/api/admin/privacy/deletions/process').set(member2.auth).expect(403);
    await prisma.deletionRequest.update({ where: { id: r2.id }, data: { scheduledFor: new Date(Date.now() - 1000) } });
    expect((await api().post('/api/admin/privacy/deletions/process').set(admin.auth).expect(200)).body.processed).toBe(1);

    const u = await prisma.user.findUniqueOrThrow({ where: { id: member.user.id } });
    expect(u.name).toBe('Deleted member');
    expect(u.email).toMatch(/@deleted\.invalid$/);
    expect(u.deletedAt).not.toBeNull();
    expect((await prisma.medicalRecord.findUniqueOrThrow({ where: { id: rec.id } })).deletedAt).not.toBeNull();
    await api().get('/api/me').set(member.auth).expect(401);
    await api().post('/api/auth/login').send({ email: member.user.email, password: PASSWORD }).expect(401);
    // Grievances are kept for the record; other requests are removed.
    const kinds = (await prisma.supportTicket.findMany({ where: { userId: member.user.id } })).map((t) => t.kind);
    expect(kinds).toEqual(['GRIEVANCE']);
    const audit = await prisma.auditEvent.findFirst({ where: { action: 'privacy.account_erased', entityId: member.user.id } });
    expect(audit).not.toBeNull();
  });
});
