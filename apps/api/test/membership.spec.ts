import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { MembershipTier } from '@prisma/client';
import { createApp, resetDb, prisma, makeUser, makeVerifiedOrg, addMember } from './helpers';

let app: INestApplication;
const api = () => request(app.getHttpServer());
let key = 0;
const idem = () => `idem-key-${Date.now()}-${++key}`;

const YEAR = 365 * 86_400_000;

async function seedPlans(partnerOrgId: string) {
  const agreement = await prisma.partnerAgreement.create({
    data: { reference: `AGR-${Date.now()}`, title: 'OPD consultations (test)', partnerName: 'Partner Hospital', orgId: partnerOrgId, category: 'OPD', cities: ['Pune'], startsAt: new Date(Date.now() - YEAR), endsAt: new Date(Date.now() + YEAR), status: 'ACTIVE', settlementTerms: 'Monthly' },
  });
  const draft = await prisma.partnerAgreement.create({
    data: { reference: `AGR-D-${Date.now()}`, title: 'Free MRI (proposed)', partnerName: 'Imaging Partner', category: 'DIAGNOSTICS', cities: [], startsAt: new Date(), endsAt: new Date(Date.now() + YEAR), status: 'DRAFT', settlementTerms: 'TBD' },
  });
  const tiers: Array<[MembershipTier, number, 'ACTIVE' | 'PROPOSED']> = [
    ['SILVER', 299_900, 'ACTIVE'],
    ['GOLD', 599_900, 'ACTIVE'],
    ['ELITE', 2_499_900, 'PROPOSED'],
  ];
  for (const [i, [tier, price, status]] of tiers.entries()) {
    await prisma.membershipPlan.create({
      data: {
        tier,
        name: tier[0] + tier.slice(1).toLowerCase(),
        tagline: 'test',
        pricePaise: price,
        status,
        sortOrder: i,
        benefits: {
          create: [
            { code: 'CARD', title: 'Digital card', description: 'HNW card', category: 'SUPPORT', selfProvided: true, sortOrder: 0 },
            { code: 'OPD', title: 'Free OPD consultation', description: 'At partner hospitals', category: 'OPD', limitCount: 2, agreementId: agreement.id, sortOrder: 1 },
            { code: 'MRI', title: 'Free MRI', description: 'Proposed', category: 'DIAGNOSTICS', limitCount: 1, agreementId: draft.id, sortOrder: 2 },
          ],
        },
      },
    });
  }
  return { agreement, draft };
}

let partner: Awaited<ReturnType<typeof makeUser>>;
let partnerOrgId: string;
let otherOrgId: string;
let otherStaff: Awaited<ReturnType<typeof makeUser>>;

beforeAll(async () => {
  app = await createApp();
  await resetDb();
  partner = await makeUser(app, { name: 'Desk Staff' });
  partnerOrgId = (await makeVerifiedOrg(partner.user.id, 'HOSPITAL', { name: 'Partner Hospital' })).id;
  otherStaff = await makeUser(app);
  otherOrgId = (await makeVerifiedOrg(otherStaff.user.id, 'DIAGNOSTIC_LAB')).id;
  await seedPlans(partnerOrgId);
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

describe('membership catalogue', () => {
  it('lists only benefits backed by an active agreement in the member city; Elite is not purchasable', async () => {
    const pune = await api().get('/api/membership/plans?city=Pune').expect(200);
    const silver = pune.body.find((p: { tier: string }) => p.tier === 'SILVER');
    expect(silver.benefits.map((b: { code: string }) => b.code)).toEqual(['CARD', 'OPD']);
    expect(silver.pendingBenefits).toBe(1);
    expect(silver.price.totalPaise).toBe(Math.round(299_900 * 1.18));
    const mumbai = await api().get('/api/membership/plans?city=Mumbai').expect(200);
    expect(mumbai.body.find((p: { tier: string }) => p.tier === 'SILVER').benefits.map((b: { code: string }) => b.code)).toEqual(['CARD']);
    const elite = pune.body.find((p: { tier: string }) => p.tier === 'ELITE');
    expect(elite.purchasable).toBe(false);
    expect(elite.benefits).toEqual([]);
  });

  it('refuses to sell a proposed tier', async () => {
    const m = await makeUser(app);
    await api().post('/api/membership/checkout').set(m.auth).send({ tier: 'ELITE', holderName: 'Test', city: 'Pune', idempotencyKey: idem() }).expect(400);
  });
});

describe('member journey: checkout → payment → activation → QR redemption', () => {
  let member: Awaited<ReturnType<typeof makeUser>>;
  let token: string;
  let opdId: string;

  it('checks out idempotently, survives a failed payment, and posts a balanced ledger entry', async () => {
    member = await makeUser(app, { name: 'Riya Kapoor' });
    const key1 = idem();
    const o1 = await api().post('/api/membership/checkout').set(member.auth).send({ tier: 'SILVER', holderName: 'Riya Kapoor', city: 'Pune', idempotencyKey: key1 }).expect(201);
    const o2 = await api().post('/api/membership/checkout').set(member.auth).send({ tier: 'SILVER', holderName: 'Riya Kapoor', city: 'Pune', idempotencyKey: key1 }).expect(201);
    expect(o2.body.id).toBe(o1.body.id);
    expect(o1.body.gstPaise).toBe(53_982);

    await api().post(`/api/membership/orders/${o1.body.id}/pay`).set(member.auth).send({ simulateFailure: true }).expect(400);
    const paid = await api().post(`/api/membership/orders/${o1.body.id}/pay`).set(member.auth).send({}).expect(200);
    expect(paid.body.status).toBe('SUCCEEDED');
    // Paying again does not charge twice.
    await api().post(`/api/membership/orders/${o1.body.id}/pay`).set(member.auth).send({}).expect(200);
    const txs = await prisma.ledgerTransaction.findMany({ where: { kind: 'MEMBERSHIP_FEE', memo: { contains: o1.body.code } }, include: { entries: true } });
    expect(txs).toHaveLength(1);
    const e = txs[0].entries;
    expect(e.reduce((s, x) => s + x.debitPaise, 0)).toBe(e.reduce((s, x) => s + x.creditPaise, 0));

    const before = await api().get('/api/membership/me').set(member.auth).expect(200);
    expect(before.body.status).toBe('PAID');
    expect(before.body.benefits).toEqual([]);
  });

  it('activates the card, which starts the term and unlocks live benefits', async () => {
    await api().post('/api/membership/activate').set(member.auth).expect(200);
    const me = await api().get('/api/membership/me').set(member.auth).expect(200);
    expect(me.body.status).toBe('ACTIVE');
    expect(me.body.cardNumber).toMatch(/^6075\d{12}$/);
    expect(new Date(me.body.endsAt).getTime()).toBeGreaterThan(Date.now() + 360 * 86_400_000);
    token = me.body.verifyToken;
    opdId = me.body.benefits.find((b: { code: string }) => b.code === 'OPD').id;
    expect(me.body.benefits.find((b: { code: string }) => b.code === 'OPD').remaining).toBe(2);
    // A second checkout while active is refused.
    await api().post('/api/membership/checkout').set(member.auth).send({ tier: 'GOLD', holderName: 'Riya', city: 'Pune', idempotencyKey: idem() }).expect(409);
  });

  it('lets only verified partner staff verify a card, revealing a masked name and only their benefits', async () => {
    const stranger = await makeUser(app);
    await api().post('/api/membership/verify').set(stranger.auth).send({ token, orgId: partnerOrgId }).expect(404);
    const unverifiedOwner = await makeUser(app);
    const unverified = await makeVerifiedOrg(unverifiedOwner.user.id, 'HOSPITAL', { verify: false });
    await api().post('/api/membership/verify').set(unverifiedOwner.auth).send({ token, orgId: unverified.id }).expect(403);

    const v = await api().post('/api/membership/verify').set(partner.auth).send({ token, orgId: partnerOrgId }).expect(200);
    expect(v.body.valid).toBe(true);
    expect(v.body.holder).toBe('R•••• K••••');
    expect(JSON.stringify(v.body)).not.toContain('Riya');
    expect(v.body.benefits.map((b: { code: string }) => b.code)).toEqual(['OPD']);
    const other = await api().post('/api/membership/verify').set(otherStaff.auth).send({ token, orgId: otherOrgId }).expect(200);
    expect(other.body.benefits).toEqual([]);
    await api().post('/api/membership/verify').set(partner.auth).send({ token: 'x'.repeat(32), orgId: partnerOrgId }).expect(404);
  });

  it('enforces usage limits, including under concurrent redemptions, and rejects other partners', async () => {
    await api().post('/api/membership/redeem').set(otherStaff.auth).send({ token, orgId: otherOrgId, benefitId: opdId }).expect(403);
    const results = await Promise.all([1, 2, 3, 4].map(() => api().post('/api/membership/redeem').set(partner.auth).send({ token, orgId: partnerOrgId, benefitId: opdId, note: 'General medicine OPD' })));
    expect(results.filter((r) => r.status === 201)).toHaveLength(2);
    expect(results.filter((r) => r.status === 409)).toHaveLength(2);
    const me = await api().get('/api/membership/me').set(member.auth).expect(200);
    expect(me.body.benefits.find((b: { code: string }) => b.code === 'OPD').remaining).toBe(0);
    const ledger = await api().get('/api/membership/usage').set(member.auth).expect(200);
    expect(ledger.body).toHaveLength(2);
    expect(ledger.body[0].provider).toBe('Partner Hospital');
  });

  it('quotes a pro-rata upgrade and moves the card to the higher tier on payment', async () => {
    await api().get('/api/membership/upgrade-quote?tier=SILVER').set(member.auth).expect(400);
    await api().get('/api/membership/upgrade-quote?tier=NOPE').set(member.auth).expect(400);
    const q = await api().get('/api/membership/upgrade-quote?tier=GOLD').set(member.auth).expect(200);
    expect(q.body.price.creditPaise).toBeGreaterThan(290_000);
    expect(q.body.price.netPaise).toBe(599_900 - q.body.price.creditPaise);
    const o = await api().post('/api/membership/upgrade').set(member.auth).send({ tier: 'GOLD', idempotencyKey: idem() }).expect(201);
    await api().post(`/api/membership/orders/${o.body.id}/pay`).set(member.auth).send({}).expect(200);
    const me = await api().get('/api/membership/me').set(member.auth).expect(200);
    expect(me.body.plan.tier).toBe('GOLD');
    expect(me.body.cardNumber).toBeDefined();
    const orders = await api().get('/api/membership/orders').set(member.auth).expect(200);
    expect(orders.body.map((x: { kind: string }) => x.kind).sort()).toEqual(['NEW', 'UPGRADE']);
  });

  it('opens renewal only in the last 30 days and extends from the current end date', async () => {
    await api().post('/api/membership/renew').set(member.auth).send({ idempotencyKey: idem() }).expect(400);
    const m = await prisma.membership.findFirstOrThrow({ where: { userId: member.user.id } });
    const end = new Date(Date.now() + 10 * 86_400_000);
    await prisma.membership.update({ where: { id: m.id }, data: { endsAt: end } });
    const o = await api().post('/api/membership/renew').set(member.auth).send({ idempotencyKey: idem() }).expect(201);
    await api().post(`/api/membership/orders/${o.body.id}/pay`).set(member.auth).send({}).expect(200);
    const after = await prisma.membership.findUniqueOrThrow({ where: { id: m.id } });
    expect(after.endsAt!.getTime() - end.getTime()).toBeGreaterThan(360 * 86_400_000);
  });

  it('marks expired cards invalid at the desk', async () => {
    const m = await prisma.membership.findFirstOrThrow({ where: { userId: member.user.id } });
    await prisma.membership.update({ where: { id: m.id }, data: { endsAt: new Date(Date.now() - 1000) } });
    const v = await api().post('/api/membership/verify').set(partner.auth).send({ token, orgId: partnerOrgId }).expect(200);
    expect(v.body.valid).toBe(false);
    expect(v.body.status).toBe('EXPIRED');
    await api().post('/api/membership/redeem').set(partner.auth).send({ token, orgId: partnerOrgId, benefitId: opdId }).expect(400);
  });
});

describe('admin plan & agreement controls', () => {
  it('only a super admin can launch a proposed tier; agreements need a verified partner', async () => {
    const admin = await makeUser(app, { role: 'PLATFORM_ADMIN' });
    const superAdmin = await makeUser(app, { role: 'SUPER_ADMIN' });
    const member = await makeUser(app);
    const plans = await api().get('/api/admin/membership/plans').set(admin.auth).expect(200);
    await api().get('/api/admin/membership/plans').set(member.auth).expect(403);
    const elite = plans.body.find((p: { tier: string }) => p.tier === 'ELITE');
    await api().patch(`/api/admin/membership/plans/${elite.id}`).set(admin.auth).send({ status: 'ACTIVE' }).expect(403);
    await api().patch(`/api/admin/membership/plans/${elite.id}`).set(superAdmin.auth).send({ status: 'ACTIVE' }).expect(200);
    await api().patch(`/api/admin/membership/plans/${elite.id}`).set(superAdmin.auth).send({ status: 'PROPOSED' }).expect(200);

    const draftOwner = await makeUser(app);
    const draftOrg = await makeVerifiedOrg(draftOwner.user.id, 'DIAGNOSTIC_LAB', { verify: false });
    const a = await prisma.partnerAgreement.create({ data: { reference: `AGR-X-${Date.now()}`, title: 'x', partnerName: 'x', orgId: draftOrg.id, category: 'DIAGNOSTICS', cities: [], startsAt: new Date(), endsAt: new Date(Date.now() + YEAR), settlementTerms: 'x' } });
    await api().post(`/api/admin/membership/agreements/${a.id}/status`).set(admin.auth).send({ status: 'ACTIVE' }).expect(400);
    // An agreement with no signed partner (like the proposed insurance incentive) can never be activated.
    const unsigned = await prisma.partnerAgreement.create({ data: { reference: `AGR-Y-${Date.now()}`, title: 'y', partnerName: 'Licensed insurer — approval required', category: 'FINANCE', cities: [], startsAt: new Date(), endsAt: new Date(Date.now() + YEAR), settlementTerms: 'y' } });
    await api().post(`/api/admin/membership/agreements/${unsigned.id}/status`).set(superAdmin.auth).send({ status: 'ACTIVE' }).expect(400);
    const audit = await prisma.auditEvent.count({ where: { action: 'membership.plan_updated' } });
    expect(audit).toBe(2);
  });
});

describe('consent records (DPDP)', () => {
  it('stores consent at registration and keeps an append-only history', async () => {
    await api().post('/api/auth/register').send({ name: 'No Consent', email: 'noconsent@example.test', password: 'Secure-pass-123' }).expect(400);
    const r = await api().post('/api/auth/register').send({ name: 'Consenting', email: 'consent@example.test', password: 'Secure-pass-123', acceptTerms: true, marketing: true }).expect(201);
    const auth = { Authorization: `Bearer ${r.body.token}` };
    const c = await api().get('/api/me/consents').set(auth).expect(200);
    const by = (code: string) => c.body.purposes.find((p: { code: string }) => p.code === code);
    expect(by('PRIVACY_NOTICE').granted).toBe(true);
    expect(by('MARKETING_COMMUNICATIONS').granted).toBe(true);
    expect(by('ANONYMISED_RESEARCH').granted).toBe(false);

    await api().post('/api/me/consents').set(auth).send({ purpose: 'MARKETING_COMMUNICATIONS', granted: false }).expect(200);
    await api().post('/api/me/consents').set(auth).send({ purpose: 'PRIVACY_NOTICE', granted: false }).expect(400);
    const after = await api().get('/api/me/consents').set(auth).expect(200);
    expect(after.body.purposes.find((p: { code: string }) => p.code === 'MARKETING_COMMUNICATIONS').granted).toBe(false);
    expect(after.body.history.filter((h: { purpose: string }) => h.purpose === 'MARKETING_COMMUNICATIONS')).toHaveLength(2);
  });
});

describe('mobile OTP', () => {
  it('verifies a phone, then signs in with a single-use code; wrong codes are limited', async () => {
    const m = await makeUser(app, { name: 'Otp Member' });
    await api().post('/api/auth/otp/request').send({ phone: '9123456780', purpose: 'VERIFY_PHONE' }).expect(401);
    const r = await api().post('/api/auth/otp/request').set(m.auth).send({ phone: '+91 91234 56780', purpose: 'VERIFY_PHONE' }).expect(200);
    expect(r.body.devCode).toMatch(/^\d{6}$/);
    const stored = await prisma.otpChallenge.findFirstOrThrow({ where: { phone: '9123456780' } });
    expect(stored.codeHash).not.toContain(r.body.devCode);
    await api().post('/api/auth/otp/verify').set(m.auth).send({ phone: '9123456780', purpose: 'VERIFY_PHONE', code: r.body.devCode }).expect(200);
    const profile = await api().get('/api/me/profile').set(m.auth).expect(200);
    expect(profile.body.phoneVerifiedAt).toBeTruthy();

    // Another account cannot claim the verified number.
    const other = await makeUser(app);
    await api().post('/api/auth/otp/request').set(other.auth).send({ phone: '9123456780', purpose: 'VERIFY_PHONE' }).expect(409);

    // Unknown numbers get the same answer, but no code is sent.
    const unknown = await api().post('/api/auth/otp/request').send({ phone: '9000000001', purpose: 'LOGIN' }).expect(200);
    expect(unknown.body.ok).toBe(true);
    expect(unknown.body.devCode).toBeUndefined();

    const login = await api().post('/api/auth/otp/request').send({ phone: '9123456780', purpose: 'LOGIN' }).expect(200);
    const wrong = login.body.devCode === '000000' ? '111111' : '000000';
    await api().post('/api/auth/otp/verify').send({ phone: '9123456780', purpose: 'LOGIN', code: wrong }).expect(401);
    const ok = await api().post('/api/auth/otp/verify').send({ phone: '9123456780', purpose: 'LOGIN', code: login.body.devCode }).expect(200);
    const me = await api().get('/api/me').set({ Authorization: `Bearer ${ok.body.token}` }).expect(200);
    expect(me.body.name).toBe('Otp Member');
    // Single use.
    await api().post('/api/auth/otp/verify').send({ phone: '9123456780', purpose: 'LOGIN', code: login.body.devCode }).expect(401);

    // Locked after too many wrong attempts, even with the right code.
    const l2 = await api().post('/api/auth/otp/request').send({ phone: '9123456780', purpose: 'LOGIN' }).expect(200);
    const bad = l2.body.devCode === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) await api().post('/api/auth/otp/verify').send({ phone: '9123456780', purpose: 'LOGIN', code: bad }).expect(401);
    await api().post('/api/auth/otp/verify').send({ phone: '9123456780', purpose: 'LOGIN', code: l2.body.devCode }).expect(401);
    // Request limit: 3 per 10 minutes per number and purpose (LOGIN already used 2).
    await api().post('/api/auth/otp/request').send({ phone: '9123456780', purpose: 'LOGIN' }).expect(200);
    await api().post('/api/auth/otp/request').send({ phone: '9123456780', purpose: 'LOGIN' }).expect(429);
  });
});

describe('member home', () => {
  it('summarises profile, membership, bookings and next steps without clinical data', async () => {
    const m = await makeUser(app);
    await api().patch('/api/me/profile').set(m.auth).send({ city: 'Pune' }).expect(200);
    const h = await api().get('/api/member/home').set(m.auth).expect(200);
    expect(h.body.membership).toBeNull();
    expect(h.body.checklist.find((c: { key: string }) => c.key === 'city').done).toBe(true);
    expect(h.body.checklist.find((c: { key: string }) => c.key === 'membership').done).toBe(false);
    expect(JSON.stringify(h.body)).not.toMatch(/patient|diagnos/i);
    await api().get('/api/member/home').expect(401);
  });
});

void addMember;
