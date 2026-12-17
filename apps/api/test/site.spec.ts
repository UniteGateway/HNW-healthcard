import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createApp, resetDb, prisma, makeUser, makeVerifiedOrg, makeProfessional } from './helpers';

let app: INestApplication;
const api = () => request(app.getHttpServer());
type U = Awaited<ReturnType<typeof makeUser>>;
let member: U, support: U, admin: U;
const DAY = 86_400_000;
const base = { summary: 'A short summary for testing.', body: 'A body long enough to pass validation rules.' };
const who = (n: number) => ({ name: `Visitor ${n}`, email: `visitor${n}@example.com`, phone: '9876543210', consent: true });

beforeAll(async () => {
  app = await createApp();
  await resetDb();
  member = await makeUser(app);
  support = await makeUser(app, { role: 'SUPPORT_AGENT' });
  admin = await makeUser(app, { role: 'PLATFORM_ADMIN' });
});
afterAll(async () => { await app.close(); });

describe('website content', () => {
  it('only shows published items, keeps permissions, and keeps a published slug stable', async () => {
    await api().post('/api/admin/content').set(member.auth).send({ ...base, kind: 'ARTICLE', category: 'HEALTH', title: 'Hidden draft' }).expect(403);
    await api().post('/api/admin/content').set(support.auth).send({ ...base, kind: 'ARTICLE', category: 'HEALTH', title: 'Hidden draft' }).expect(403);
    const a = (await api().post('/api/admin/content').set(admin.auth).send({ ...base, kind: 'ARTICLE', category: 'HEALTH', title: 'Eye care basics' }).expect(201)).body;
    expect(a.slug).toBe('eye-care-basics');
    await api().get('/api/site/content/eye-care-basics').expect(404);
    expect((await api().get('/api/site/content?kind=ARTICLE').expect(200)).body.total).toBe(0);
    await api().post(`/api/admin/content/${a.id}/status`).set(admin.auth).send({ status: 'PUBLISHED' }).expect(200);
    const pub = (await api().get('/api/site/content/eye-care-basics').expect(200)).body;
    expect(pub.title).toBe('Eye care basics');
    expect(pub).not.toHaveProperty('authorId');
    await api().patch(`/api/admin/content/${a.id}`).set(admin.auth).send({ ...base, kind: 'ARTICLE', category: 'HEALTH', title: 'Eye care basics, updated' }).expect(200);
    await api().get('/api/site/content/eye-care-basics').expect(200);
    const dup = (await api().post('/api/admin/content').set(admin.auth).send({ ...base, kind: 'ARTICLE', category: 'WELLNESS', title: 'Eye care basics' }).expect(201)).body;
    expect(dup.slug).toBe('eye-care-basics-2');
    await api().patch(`/api/admin/content/${a.id}`).set(admin.auth).send({ ...base, kind: 'JOB', employment: 'FULL_TIME', title: 'x job title' }).expect(400);
  });

  it('refuses a real-person story without consent, and an event that has started', async () => {
    await api().post('/api/admin/content').set(admin.auth).send({ ...base, kind: 'STORY', title: 'A member story' }).expect(400);
    await api().post('/api/admin/content').set(admin.auth).send({ ...base, kind: 'STORY', title: 'A member story', illustrative: true }).expect(201);
    const past = (await api().post('/api/admin/content').set(admin.auth).send({ ...base, kind: 'EVENT', title: 'Old camp', startsAt: new Date(Date.now() - DAY), location: 'Hall', capacity: 10 }).expect(201)).body;
    await api().post(`/api/admin/content/${past.id}/status`).set(admin.auth).send({ status: 'PUBLISHED' }).expect(400);
  });
});

describe('enquiries', () => {
  it('stores contact enquiries encrypted and shows them to support, audited', async () => {
    await api().post('/api/site/enquiries').send({ ...who(1), kind: 'CONTACT', topic: 'GENERAL', message: 'Hi', }).expect(400);
    await api().post('/api/site/enquiries').send({ ...who(1), kind: 'CONTACT', topic: 'GENERAL', message: 'Do you cover Nagpur yet?', website: 'http://spam' }).expect(400);
    const r = (await api().post('/api/site/enquiries').send({ ...who(1), kind: 'CONTACT', topic: 'GENERAL', message: 'Do you cover Nagpur yet?' }).expect(201)).body;
    expect(r.code).toMatch(/^HNW-EN-\d{6}$/);
    const row = await prisma.enquiry.findUnique({ where: { code: r.code } });
    expect(row!.contactCipher).not.toContain('visitor1@example.com');
    expect(row!.contactCipher).not.toContain('Nagpur');
    await api().get('/api/admin/enquiries').set(member.auth).expect(403);
    const list = (await api().get('/api/admin/enquiries').set(support.auth).expect(200)).body;
    expect(list.rows[0]).not.toHaveProperty('contact');
    const d = (await api().get(`/api/admin/enquiries/${row!.id}`).set(support.auth).expect(200)).body;
    expect(d.contact.email).toBe('visitor1@example.com');
    expect(d).not.toHaveProperty('emailHash');
    expect(await prisma.auditEvent.count({ where: { action: 'site.enquiry.viewed', entityId: row!.id } })).toBe(1);
    await api().post(`/api/admin/enquiries/${row!.id}/status`).set(support.auth).send({ status: 'CLOSED', note: 'Replied by email' }).expect(200);
    expect((await prisma.enquiry.findUnique({ where: { id: row!.id } }))!.closedAt).not.toBeNull();
  });

  it('fills an event up to capacity, once per email, even when requests arrive together', async () => {
    const ev = (await api().post('/api/admin/content').set(admin.auth).send({ ...base, kind: 'EVENT', title: 'Tiny camp', startsAt: new Date(Date.now() + 5 * DAY), location: 'Hall', capacity: 2 }).expect(201)).body;
    await api().post('/api/site/enquiries').send({ ...who(10), kind: 'EVENT', contentId: ev.id }).expect(404); // not published yet
    await api().post(`/api/admin/content/${ev.id}/status`).set(admin.auth).send({ status: 'PUBLISHED' }).expect(200);
    const results = await Promise.all([11, 12, 13, 14].map((n) => api().post('/api/site/enquiries').send({ ...who(n), kind: 'EVENT', contentId: ev.id })));
    expect(results.filter((x) => x.status === 201)).toHaveLength(2);
    expect(results.filter((x) => x.status === 409)).toHaveLength(2);
    expect((await api().get('/api/site/content/tiny-camp').expect(200)).body.seatsLeft).toBe(0);
    const ok = results.find((x) => x.status === 201)!;
    const again = results.indexOf(ok) + 11;
    expect((await api().post('/api/site/enquiries').send({ ...who(again), kind: 'EVENT', contentId: ev.id })).status).toBe(409);
  });

  it('accepts job applications only for open jobs and requires corporate details', async () => {
    const job = (await api().post('/api/admin/content').set(admin.auth).send({ ...base, kind: 'JOB', title: 'Support specialist', employment: 'FULL_TIME' }).expect(201)).body;
    await api().post('/api/site/enquiries').send({ ...who(20), kind: 'CAREERS', contentId: job.id }).expect(404);
    await api().post(`/api/admin/content/${job.id}/status`).set(admin.auth).send({ status: 'PUBLISHED' }).expect(200);
    await api().post('/api/site/enquiries').send({ ...who(20), kind: 'CAREERS', contentId: job.id, link: 'https://example.com/cv' }).expect(201);
    await api().post('/api/site/enquiries').send({ ...who(20), kind: 'CAREERS', contentId: job.id }).expect(409);
    await api().post('/api/site/enquiries').send({ ...who(21), kind: 'CORPORATE' }).expect(400);
    await api().post('/api/site/enquiries').send({ ...who(21), kind: 'CORPORATE', organisation: 'Test Co', employees: '50-249' }).expect(201);
  });

  it('deletes enquiries older than a year when the inbox opens', async () => {
    const old = await prisma.enquiry.create({ data: { code: 'HNW-EN-OLD001', kind: 'CONTACT', contactCipher: 'x', emailHash: 'y', createdAt: new Date(Date.now() - 400 * DAY) } });
    await api().get('/api/admin/enquiries').set(support.auth).expect(200);
    expect(await prisma.enquiry.findUnique({ where: { id: old.id } })).toBeNull();
  });
});

describe('network', () => {
  it('counts and lists only verified providers and doctors', async () => {
    const h = await makeVerifiedOrg(admin.user.id, 'HOSPITAL', { name: 'Net Hospital', city: 'Pune' });
    const pending = await makeVerifiedOrg(admin.user.id, 'HOSPITAL', { name: 'Pending Hospital', verify: false });
    await makeProfessional(h.id, 'PHYSICIAN');
    await makeProfessional(pending.id, 'PHYSICIAN');
    const n = (await api().get('/api/site/network').expect(200)).body;
    expect(n.hospitals).toBe(1);
    expect(n.cities).toContain('Pune');
    const docs = (await api().get('/api/site/doctors').expect(200)).body;
    expect(docs.every((d: { org: { name: string } }) => d.org.name !== 'Pending Hospital')).toBe(true);
    expect(docs.length).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(docs)).not.toMatch(/registrationNumber|phone|email/);
  });
});
