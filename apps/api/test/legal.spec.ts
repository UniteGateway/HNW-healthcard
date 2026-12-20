import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createApp, makeUser, prisma, resetDb } from './helpers';

let app: INestApplication;
const api = () => request(app.getHttpServer());
type U = Awaited<ReturnType<typeof makeUser>>;
let admin: U, support: U, member: U;
const BODY = 'HNW connects members with verified partners.\n\n- One\n- Two';

beforeAll(async () => {
  app = await createApp();
  await resetDb();
  admin = await makeUser(app, { role: 'PLATFORM_ADMIN' });
  support = await makeUser(app, { role: 'SUPPORT_AGENT' });
  member = await makeUser(app);
});
afterAll(async () => { await app.close(); });

describe('legal documents', () => {
  let v1: string;
  it('only content admins draft and publish; drafts are not public', async () => {
    await api().post('/api/admin/legal').set(support.auth).send({ slug: 'terms', title: 'Terms of use', body: BODY }).expect(403);
    v1 = (await api().post('/api/admin/legal').set(admin.auth).send({ slug: 'terms', title: 'Terms of use', body: BODY }).expect(201)).body.id;
    await api().post('/api/admin/legal').set(admin.auth).send({ slug: 'terms', title: 'Terms again', body: BODY }).expect(409);
    await api().get('/api/legal/terms').expect(404);
    await api().post(`/api/admin/legal/${v1}/publish`).set(admin.auth).expect(200);
    const pub = await api().get('/api/legal/terms').expect(200);
    expect(pub.body).toMatchObject({ version: 1, current: true });
    await api().patch(`/api/admin/legal/${v1}`).set(admin.auth).send({ title: 'Changed' }).expect(400);
  });

  it('asks members to accept new versions and keeps every acceptance', async () => {
    let me = (await api().get('/api/me/legal').set(member.auth).expect(200)).body;
    expect(me.pending.map((p: { slug: string }) => p.slug)).toEqual(['terms']);
    await api().post('/api/me/legal/accept').set(member.auth).send({ slug: 'terms', version: 1 }).expect(200);
    me = (await api().get('/api/me/legal').set(member.auth).expect(200)).body;
    expect(me.pending).toHaveLength(0);
    const v2 = (await api().post('/api/admin/legal').set(admin.auth).send({ slug: 'terms', title: 'Terms of use', body: BODY + '\n\nNew clause.' }).expect(201)).body.id;
    await api().post(`/api/admin/legal/${v2}/publish`).set(admin.auth).expect(400);
    await api().patch(`/api/admin/legal/${v2}`).set(admin.auth).send({ summary: 'Adds a clause on AI assistance' }).expect(200);
    await api().post(`/api/admin/legal/${v2}/publish`).set(admin.auth).expect(200);
    me = (await api().get('/api/me/legal').set(member.auth).expect(200)).body;
    expect(me.pending[0]).toMatchObject({ slug: 'terms', version: 2, previouslyAccepted: 1, summary: 'Adds a clause on AI assistance' });
    await api().post('/api/me/legal/accept').set(member.auth).send({ slug: 'terms', version: 1 }).expect(409);
    await api().post('/api/me/legal/accept').set(member.auth).send({ slug: 'terms', version: 2 }).expect(200);
    expect(await prisma.legalAcceptance.count({ where: { userId: member.user.id } })).toBe(2);
    const old = await api().get('/api/legal/terms?version=1').expect(200);
    expect(old.body).toMatchObject({ version: 1, current: false });
    expect(old.body.versions).toHaveLength(2);
  });

  it('records which versions were accepted at sign-up', async () => {
    const r = await api().post('/api/auth/register').send({ name: 'New Member', email: 'legal-new@example.test', password: 'Secure-pass-123', acceptTerms: true }).expect(201);
    const u = await prisma.user.findUniqueOrThrow({ where: { email: 'legal-new@example.test' } });
    void r;
    const acc = await prisma.legalAcceptance.findMany({ where: { userId: u.id } });
    expect(acc.map((a) => `${a.slug}:${a.version}`)).toEqual(['terms:2']);
  });
});
