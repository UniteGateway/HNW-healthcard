import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { NotificationsService } from '../src/common/notifications.service';
import { createApp, resetDb, prisma, makeUser, makeVerifiedOrg, PASSWORD } from './helpers';

let app: INestApplication;
const api = () => request(app.getHttpServer());
const YEAR = 365 * 86_400_000;
type U = Awaited<ReturnType<typeof makeUser>>;

let member: U;
let desk: U;
let admin: U;
let hospitalId: string;
let membershipToken: string;

beforeAll(async () => {
  app = await createApp();
  await resetDb();
  member = await makeUser(app, { name: 'Asha Rao' });
  desk = await makeUser(app, { name: 'Desk' });
  admin = await makeUser(app, { role: 'PLATFORM_ADMIN' });
  hospitalId = (await makeVerifiedOrg(desk.user.id, 'HOSPITAL', { name: 'Family Hospital', city: 'Pune' })).id;
  await makeVerifiedOrg(desk.user.id, 'DIAGNOSTIC_LAB', { name: 'Unverified Lab', verify: false });
  const agr = await prisma.partnerAgreement.create({ data: { reference: `AGR-F-${Date.now()}`, title: 'OPD', partnerName: 'Family Hospital', orgId: hospitalId, category: 'OPD', cities: ['Pune'], startsAt: new Date(Date.now() - YEAR), endsAt: new Date(Date.now() + YEAR), status: 'ACTIVE', settlementTerms: 'Monthly' } });
  const plan = await prisma.membershipPlan.create({
    data: {
      tier: 'GOLD', name: 'Gold', tagline: 't', pricePaise: 100, familySeats: 2,
      benefits: { create: [
        { code: 'OPD', title: 'Free OPD', description: 'x', category: 'OPD', limitCount: 2, familyEligible: true, agreementId: agr.id },
        { code: 'CHECK', title: 'Annual check-up', description: 'x', category: 'OPD', limitCount: 1, familyEligible: false, agreementId: agr.id },
      ] },
    },
  });
  const m = await prisma.membership.create({ data: { cardNumber: '6075000000000001', verifyToken: 'primary-token-abcdefghijklmnop', userId: member.user.id, planId: plan.id, status: 'ACTIVE', holderName: 'Asha Rao', city: 'Pune', activatedAt: new Date(), startsAt: new Date(Date.now() - 86_400_000), endsAt: new Date(Date.now() + YEAR) } });
  membershipToken = m.verifyToken;
});
afterAll(async () => { await app.close(); await prisma.$disconnect(); });

describe('profile and preferences', () => {
  it('updates details and refuses a future date of birth', async () => {
    const r = await api().patch('/api/me/details').set(member.auth).send({ dateOfBirth: '1988-04-02', sex: 'FEMALE', language: 'hi', city: 'Pune' }).expect(200);
    expect(r.body.language).toBe('hi');
    await api().patch('/api/me/details').set(member.auth).send({ dateOfBirth: '2999-01-01' }).expect(400);
  });

  it('keeps required notifications on and links offers to marketing consent', async () => {
    await api().patch('/api/me/preferences/notifications').set(member.auth).send({ category: 'BOOKINGS', channel: 'inApp', enabled: false }).expect(200);
    let p = (await api().get('/api/me/preferences').set(member.auth).expect(200)).body;
    expect(p.notifications.BOOKINGS.inApp).toBe(true);
    p = (await api().patch('/api/me/preferences/notifications').set(member.auth).send({ category: 'OFFERS', channel: 'email', enabled: true }).expect(200)).body;
    expect(p.marketingConsent).toBe(true);
    p = (await api().patch('/api/me/preferences/notifications').set(member.auth).send({ category: 'OFFERS', channel: 'email', enabled: false }).expect(200)).body;
    expect(p.marketingConsent).toBe(false);
    expect(await prisma.consentRecord.count({ where: { userId: member.user.id, purpose: 'MARKETING_COMMUNICATIONS' } })).toBe(2);
  });

  it('suppresses optional in-app notifications the member turned off', async () => {
    await api().patch('/api/me/preferences/notifications').set(member.auth).send({ category: 'HEALTH_REMINDERS', channel: 'inApp', enabled: false }).expect(200);
    const n = app.get(NotificationsService);
    const before = await prisma.notification.count({ where: { userId: member.user.id } });
    await n.notifyUsers([member.user.id], 'Reminder', 'x', undefined, undefined, 'HEALTH_REMINDERS');
    expect(await prisma.notification.count({ where: { userId: member.user.id } })).toBe(before);
    await n.notifyUsers([member.user.id], 'Booking', 'x', undefined, undefined, 'BOOKINGS');
    expect(await prisma.notification.count({ where: { userId: member.user.id } })).toBe(before + 1);
  });
});

describe('family members and family cards', () => {
  let child: string;
  let parent: string;
  let childCard: string;

  it('needs an adult family member to have agreed', async () => {
    await api().post('/api/me/family').set(member.auth).send({ name: 'Ravi Rao', relation: 'PARENT', dateOfBirth: '1955-03-01', sex: 'MALE' }).expect(400);
    parent = (await api().post('/api/me/family').set(member.auth).send({ name: 'Ravi Rao', relation: 'PARENT', dateOfBirth: '1955-03-01', sex: 'MALE', adultConsent: true }).expect(201)).body.id;
    child = (await api().post('/api/me/family').set(member.auth).send({ name: 'Meera Rao', relation: 'CHILD', dateOfBirth: '2016-06-01', sex: 'FEMALE' }).expect(201)).body.id;
    const third = (await api().post('/api/me/family').set(member.auth).send({ name: 'Kiran Rao', relation: 'CHILD', dateOfBirth: '2019-06-01', sex: 'MALE' }).expect(201)).body.id;
    // Two seats; three cards requested at once: exactly two succeed.
    const res = await Promise.all([parent, child, third].map((id) => api().post(`/api/me/family/${id}/card`).set(member.auth)));
    expect(res.filter((r) => r.status === 201)).toHaveLength(2);
    expect(res.filter((r) => r.status === 409)).toHaveLength(1);
    const fam = (await api().get('/api/me/family').set(member.auth).expect(200)).body;
    expect(fam.seatsUsed).toBe(2);
    const withCard = fam.members.filter((x: { card: unknown }) => x.card);
    if (!withCard.some((x: { id: string }) => x.id === child)) {
      const other = withCard.find((x: { id: string }) => x.id !== parent) ?? withCard[0];
      await api().post(`/api/me/family-cards/${other.card.id}/revoke`).set(member.auth).expect(200);
      await api().post(`/api/me/family/${child}/card`).set(member.auth).expect(201);
    }
    const again = (await api().get('/api/me/family').set(member.auth).expect(200)).body;
    childCard = again.members.find((x: { id: string }) => x.id === child).card.id;
  });

  it('shows a family card at a partner with only family benefits, sharing the plan limit', async () => {
    const card = (await api().get(`/api/me/family-cards/${childCard}`).set(member.auth).expect(200)).body;
    const v = (await api().post('/api/membership/verify').set(desk.auth).send({ token: card.verifyToken, orgId: hospitalId }).expect(200)).body;
    expect(v.holder).not.toContain('Meera Rao');
    expect(v.familyCard.relation).toBe('CHILD');
    expect(v.benefits.map((b: { code: string }) => b.code)).toEqual(['OPD']);
    const plan = await prisma.planBenefit.findMany({ where: { code: { in: ['OPD', 'CHECK'] } } });
    const opd = plan.find((b) => b.code === 'OPD')!;
    const check = plan.find((b) => b.code === 'CHECK')!;
    await api().post('/api/membership/redeem').set(desk.auth).send({ token: card.verifyToken, orgId: hospitalId, benefitId: check.id }).expect(403);
    await api().post('/api/membership/redeem').set(desk.auth).send({ token: card.verifyToken, orgId: hospitalId, benefitId: opd.id }).expect(201);
    await api().post('/api/membership/redeem').set(desk.auth).send({ token: membershipToken, orgId: hospitalId, benefitId: opd.id }).expect(201);
    await api().post('/api/membership/redeem').set(desk.auth).send({ token: card.verifyToken, orgId: hospitalId, benefitId: opd.id }).expect(409);
    expect(await prisma.benefitUsage.count({ where: { familyCardId: childCard } })).toBe(1);
  });

  it('removing a family member blocks their card; other members cannot see it', async () => {
    const other = await makeUser(app);
    await api().get(`/api/me/family-cards/${childCard}`).set(other.auth).expect(404);
    const card = (await api().get(`/api/me/family-cards/${childCard}`).set(member.auth).expect(200)).body;
    await api().delete(`/api/me/family/${child}`).set(member.auth).expect(200);
    await api().post('/api/membership/verify').set(desk.auth).send({ token: card.verifyToken, orgId: hospitalId }).expect(404);
  });
});

describe('addresses and printed cards', () => {
  let addressId: string;
  let deliveryId: string;
  it('stores street lines encrypted and the default address sets the city', async () => {
    const list = (await api().post('/api/me/addresses').set(member.auth).send({ label: 'Home', line1: '14 Lotus Residency, Baner Road', city: 'Pune', state: 'Maharashtra', pincode: '411045' }).expect(201)).body;
    addressId = list[0].id;
    expect(list[0].line1).toContain('Lotus');
    const raw = await prisma.address.findUniqueOrThrow({ where: { id: addressId } });
    expect(raw.linesCipher).not.toContain('Lotus');
    await api().post('/api/me/addresses').set(member.auth).send({ label: 'Home', line1: 'x 1', city: 'Pune', state: 'Maharashtra', pincode: '41104' }).expect(400);
  });

  it('sends the first card once and follows the courier steps', async () => {
    await api().post('/api/me/card-replacement').set(member.auth).send({ addressId, reason: 'LOST' }).expect(400);
    deliveryId = (await api().post('/api/me/card-deliveries').set(member.auth).send({ addressId }).expect(201)).body.id;
    await api().post('/api/me/card-deliveries').set(member.auth).send({ addressId }).expect(409);
    await api().post(`/api/admin/card-deliveries/${deliveryId}/status`).set(member.auth).send({ status: 'PRINTED' }).expect(403);
    await api().post(`/api/admin/card-deliveries/${deliveryId}/status`).set(admin.auth).send({ status: 'DELIVERED' }).expect(400);
    for (const s of ['PRINTED', 'DISPATCHED', 'DELIVERED']) await api().post(`/api/admin/card-deliveries/${deliveryId}/status`).set(admin.auth).send({ status: s }).expect(200);
    const d = (await api().get('/api/me/card-deliveries').set(member.auth).expect(200)).body;
    expect(d.deliveries[0].trackingNumber).toMatch(/^SBX/);
    expect(d.canReplace).toBe(true);
  });

  it('blocks a lost card at once', async () => {
    await api().post('/api/me/card-replacement').set(member.auth).send({ addressId, reason: 'LOST' }).expect(201);
    await api().post('/api/membership/verify').set(desk.auth).send({ token: membershipToken, orgId: hospitalId }).expect(404);
    const m = await prisma.membership.findFirstOrThrow({ where: { userId: member.user.id } });
    membershipToken = m.verifyToken;
    await api().post('/api/membership/verify').set(desk.auth).send({ token: membershipToken, orgId: hospitalId }).expect(200);
  });

  it('refuses the cards of a deactivated account and mutes its non-security notices', async () => {
    await prisma.user.update({ where: { id: member.user.id }, data: { deactivatedAt: new Date() } });
    try {
      await api().post('/api/membership/verify').set(desk.auth).send({ token: membershipToken, orgId: hospitalId }).expect(404);
      const n = app.get(NotificationsService);
      const before = await prisma.notification.count({ where: { userId: member.user.id } });
      await n.notifyUsers([member.user.id], 'Booking', 'x', undefined, undefined, 'BOOKINGS');
      expect(await prisma.notification.count({ where: { userId: member.user.id } })).toBe(before);
      await n.notifyUsers([member.user.id], 'Password changed', 'x', undefined, undefined, 'SECURITY');
      expect(await prisma.notification.count({ where: { userId: member.user.id } })).toBe(before + 1);
    } finally {
      await prisma.user.update({ where: { id: member.user.id }, data: { deactivatedAt: null } });
    }
    await api().post('/api/membership/verify').set(desk.auth).send({ token: membershipToken, orgId: hospitalId }).expect(200);
  });
});

describe('email verification and account recovery', () => {
  it('verifies email with a single-use link', async () => {
    const r = (await api().post('/api/me/email/verify').set(member.auth).expect(200)).body;
    const token = new URL(r.devLink, 'http://x').searchParams.get('token');
    await api().post('/api/auth/email/confirm').send({ token }).expect(200);
    await api().post('/api/auth/email/confirm').send({ token }).expect(400);
    expect((await api().get('/api/me/details').set(member.auth).expect(200)).body.emailVerified).toBe(true);
  });

  it('answers the same for unknown emails and resets with a link, signing out every device', async () => {
    const unknown = (await api().post('/api/auth/recovery/request').send({ email: 'nobody@example.test' }).expect(200)).body;
    expect(unknown.devLink).toBeUndefined();
    const u = await makeUser(app);
    const r = (await api().post('/api/auth/recovery/request').send({ email: u.user.email }).expect(200)).body;
    expect(r.message).toBe(unknown.message);
    const token = new URL(r.devLink, 'http://x').searchParams.get('token');
    await api().post('/api/auth/recovery/reset').send({ token, password: 'short' }).expect(400);
    await api().post('/api/auth/recovery/reset').send({ token, password: 'NewPassw0rd-2026' }).expect(200);
    await api().get('/api/me').set(u.auth).expect(401);
    await api().post('/api/auth/login').send({ email: u.user.email, password: PASSWORD }).expect(401);
    await api().post('/api/auth/login').send({ email: u.user.email, password: 'NewPassw0rd-2026' }).expect(200);
    await api().post('/api/auth/recovery/reset').send({ token, password: 'Another-Passw0rd' }).expect(400);
  });

  it('resets with a code sent to a verified mobile', async () => {
    const u = await makeUser(app);
    await prisma.user.update({ where: { id: u.user.id }, data: { phone: '9876512345', phoneVerifiedAt: new Date() } });
    const r = (await api().post('/api/auth/otp/request').send({ phone: '9876512345', purpose: 'RESET_PASSWORD' }).expect(200)).body;
    await api().post('/api/auth/recovery/reset-otp').send({ phone: '9876512345', code: r.devCode, password: 'Mobile-Reset-2026' }).expect(200);
    await api().post('/api/auth/login').send({ email: u.user.email, password: 'Mobile-Reset-2026' }).expect(200);
  });
});

describe('deactivation, identity, saved services and directory', () => {
  it('deactivates with the password and reactivates on sign-in', async () => {
    const u = await makeUser(app);
    await api().post('/api/me/deactivate').set(u.auth).send({ password: 'wrong' }).expect(403);
    await api().post('/api/me/deactivate').set(u.auth).send({ password: PASSWORD }).expect(200);
    await api().get('/api/me').set(u.auth).expect(401);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.user.id } })).deactivatedAt).not.toBeNull();
    await api().post('/api/auth/login').send({ email: u.user.email, password: PASSWORD }).expect(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.user.id } })).deactivatedAt).toBeNull();
  });

  it('never accepts a full Aadhaar number and keeps only the last 4 characters', async () => {
    await api().post('/api/me/identity').set(member.auth).send({ docType: 'AADHAAR', number: '1234 5678 9012', nameOnDoc: 'Asha Rao', consent: true }).expect(400);
    await api().post('/api/me/identity').set(member.auth).send({ docType: 'PAN', number: 'ABCDE1234F', nameOnDoc: 'Asha Rao', consent: true }).expect(201);
    await api().post('/api/me/identity').set(member.auth).send({ docType: 'AADHAAR', number: '9012', nameOnDoc: 'Asha Rao', consent: true }).expect(409);
    const rows = await prisma.identityCheck.findMany({ where: { userId: member.user.id } });
    expect(rows[0].last4).toBe('234F');
    expect(JSON.stringify(rows)).not.toContain('ABCDE');
  });

  it('runs the sandbox identity check and sends name mismatches to an HNW reviewer', async () => {
    const a = await makeUser(app);
    const name = (await prisma.user.findUniqueOrThrow({ where: { id: a.user.id } })).name;
    const ok = (await api().post('/api/me/identity').set(a.auth).send({ docType: 'PAN', number: 'ABCDE1234F', nameOnDoc: name, consent: true }).expect(201)).body;
    expect(ok.status).toBe('VERIFIED');
    await api().post('/api/me/identity').set(a.auth).send({ docType: 'PAN', number: 'ABCDE1234F', nameOnDoc: name, consent: true }).expect(409);

    const b = await makeUser(app);
    const bad = (await api().post('/api/me/identity').set(b.auth).send({ docType: 'VOTER_ID', number: 'ABC1230000', nameOnDoc: 'Someone', consent: true }).expect(201)).body;
    expect(bad.status).toBe('REJECTED');
    const review = (await api().post('/api/me/identity').set(b.auth).send({ docType: 'PAN', number: 'ABCDE1234F', nameOnDoc: 'Zz Unrelated Person', consent: true }).expect(201)).body;
    expect(review.status).toBe('SUBMITTED');

    await api().get('/api/admin/identity-checks').set(b.auth).expect(403);
    const q = (await api().get('/api/admin/identity-checks').set(admin.auth).expect(200)).body;
    const item = q.items.find((i: { id: string }) => i.id === review.id);
    expect(item.nameMatches).toBe(false);
    expect(JSON.stringify(q)).not.toContain('ABCDE1234F');
    await api().post(`/api/admin/identity-checks/${review.id}/decide`).set(admin.auth).send({ decision: 'REJECTED', note: 'Name does not match the account' }).expect(201);
    await api().post(`/api/admin/identity-checks/${review.id}/decide`).set(admin.auth).send({ decision: 'VERIFIED', note: 'Second try' }).expect(409);
    const mine = (await api().get('/api/me/identity').set(b.auth).expect(200)).body;
    expect(mine[0].status).toBe('REJECTED');
    expect(await prisma.notification.count({ where: { userId: b.user.id, title: 'Identity check not approved' } })).toBe(1);
  });

  it('saves only real, verified services and lists the directory of verified partners', async () => {
    await api().post('/api/me/saved').set(member.auth).send({ kind: 'HOSPITAL', refId: hospitalId }).expect(201);
    await api().post('/api/me/saved').set(member.auth).send({ kind: 'HOSPITAL', refId: hospitalId }).expect(201);
    await api().post('/api/me/saved').set(member.auth).send({ kind: 'HOSPITAL', refId: 'nope' }).expect(404);
    expect((await api().get('/api/me/saved').set(member.auth).expect(200)).body).toHaveLength(1);
    const dir = (await api().get('/api/directory').expect(200)).body;
    expect(dir.partners.map((p: { name: string }) => p.name)).toContain('Family Hospital');
    expect(dir.partners.map((p: { name: string }) => p.name)).not.toContain('Unverified Lab');
  });
});

describe('calendar, timeline, recommendations and export', () => {
  it('validates the calendar range and exports an iCalendar file', async () => {
    await api().get('/api/member/calendar?from=2026-01-01&to=2025-01-01').set(member.auth).expect(400);
    const ev = (await api().get(`/api/member/calendar?from=${new Date(Date.now() - 86_400_000).toISOString()}&to=${new Date(Date.now() + YEAR + 86_400_000).toISOString()}`).set(member.auth).expect(200)).body;
    expect(ev.some((e: { kind: string }) => e.kind === 'MEMBERSHIP')).toBe(true);
    const ics = await api().get('/api/member/calendar.ics').set(member.auth).expect(200);
    expect(ics.headers['content-type']).toContain('text/calendar');
    expect(ics.text).toContain('BEGIN:VCALENDAR');
  });

  it('shows the activity timeline', async () => {
    const t = (await api().get('/api/member/timeline').set(member.auth).expect(200)).body;
    const kinds = t.items.map((i: { kind: string }) => i.kind);
    expect(kinds).toEqual(expect.arrayContaining(['family', 'card']));
  });

  it('explains each recommendation and respects dismissals', async () => {
    const u = await makeUser(app);
    const r = (await api().get('/api/member/recommendations').set(u.auth).expect(200)).body;
    expect(r.items.map((i: { id: string }) => i.id)).toEqual(expect.arrayContaining(['email', 'phone', 'membership', 'security']));
    expect(r.items.every((i: { why: string }) => i.why)).toBe(true);
    await api().post('/api/member/recommendations/email/dismiss').set(u.auth).expect(200);
    const after = (await api().get('/api/member/recommendations').set(u.auth).expect(200)).body;
    expect(after.items.map((i: { id: string }) => i.id)).not.toContain('email');
  });

  it('includes family and addresses in the data export without card tokens', async () => {
    const e = (await api().post('/api/me/exports').set(member.auth).expect(201)).body;
    const file = await api().get(`/api/me/exports/${e.id}/file`).set(member.auth).expect(200);
    const text = file.text || file.body.toString();
    const doc = JSON.parse(text);
    expect(doc.familyMembers.length).toBeGreaterThan(0);
    expect(doc.addresses[0].lines.line1).toContain('Lotus');
    expect(text).not.toContain('verifyToken');
  });

  it('refuses passkey sign-in with a forged request', async () => {
    await api().post('/api/me/passkeys/options').expect(401);
    const o = (await api().post('/api/me/passkeys/options').set(member.auth).expect(200)).body;
    expect(o.options.rp.id).toBe('localhost');
    await api().post('/api/auth/passkey/login').send({ ceremony: o.ceremony, response: { id: 'x' } }).expect(400);
  });
});
