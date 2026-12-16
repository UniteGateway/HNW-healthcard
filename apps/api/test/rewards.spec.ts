import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createApp, makeUser, makeVerifiedOrg, prisma, resetDb } from './helpers';
import { ACCOUNTS } from '../src/finance/ledger.service';
import { encryptJson } from '../src/common/crypto';

let app: INestApplication;
const api = () => request(app.getHttpServer());
type U = Awaited<ReturnType<typeof makeUser>>;
const DAY = 86_400_000;
let k = 0;
const idem = () => `rw-${Date.now()}-${++k}`;
let admin: U, support: U, referrer: U, shopper: U;
let referralCampaignId: string;
let code: string;
let sellerOrgId: string;

const TERMS = 'Test terms: rewards are funded by HNW, single level only, held until refunds are no longer possible.';
const campaign = (over: Record<string, unknown> = {}) => ({ name: 'Test referral', kind: 'REFERRAL_BONUS', summary: 'Earn for each friend', termsText: TERMS, startsAt: new Date(Date.now() - DAY).toISOString(), endsAt: new Date(Date.now() + 30 * DAY).toISOString(), budgetPaise: 100_000_00, perMemberCapPaise: 1_000_00, referrerBonusPaise: 200_00, refereeBonusPaise: 100_00, holdDays: 14, ...over });

async function balanced() {
  const t = await prisma.ledgerEntry.aggregate({ _sum: { debitPaise: true, creditPaise: true } });
  expect(t._sum.debitPaise).toBe(t._sum.creditPaise);
}
async function payable() {
  const a = await prisma.ledgerEntry.aggregate({ where: { account: ACCOUNTS.REWARDS_PAYABLE }, _sum: { creditPaise: true, debitPaise: true } });
  return (a._sum.creditPaise ?? 0) - (a._sum.debitPaise ?? 0);
}
let regN = 0;
async function register(referralCode?: string, phone?: string) {
  const email = `friend${++regN}-${Date.now()}@example.test`;
  const r = await api().post('/api/auth/register').send({ name: `Friend Number${regN}`, email, password: 'Secure-pass-123', acceptTerms: true, referralCode, phone });
  expect(r.status).toBe(201);
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  return { user, auth: { Authorization: `Bearer ${r.body.accessToken ?? r.body.token}` } };
}
async function buyMembership(auth: Record<string, string>) {
  const o = await api().post('/api/membership/checkout').set(auth).send({ tier: 'SILVER', holderName: 'Friend', city: 'Pune', idempotencyKey: idem() });
  expect(o.status).toBe(201);
  const p = await api().post(`/api/membership/orders/${o.body.id}/pay`).set(auth).send({});
  expect(p.status).toBe(200);
  return o.body.id as string;
}
async function deliveredOrder(userId: string, opts: { goods: number; category?: string; settleAfter?: Date; returnRequested?: boolean }) {
  const n = ++k;
  const co = await prisma.martCheckout.create({ data: { code: `T-MC-${n}-${Date.now()}`, userId, totalPaise: opts.goods, idempotencyKey: idem(), paidAt: new Date() } });
  const o = await prisma.martOrder.create({ data: {
    code: `T-MO-${n}-${Date.now()}`, checkoutId: co.id, userId, orgId: sellerOrgId, status: 'DELIVERED', deliveryCipher: encryptJson({}), goodsPaise: opts.goods, totalPaise: opts.goods, taxablePaise: opts.goods,
    commissionBps: 1000, tcsBps: 50, tdsBps: 10, deliveredAt: new Date(), settleAfter: opts.settleAfter ?? new Date(Date.now() - 1000),
    items: { create: [{ productId: 'p', name: 'Test oil', brand: 'B', unit: '1 l', category: opts.category ?? 'Organic staples', food: true, qty: 1, unitPricePaise: opts.goods, mrpPaise: opts.goods, lineTotalPaise: opts.goods, gstRateBps: 500, hsnCode: '1508', returnDays: 7 }] },
  }, include: { items: true } });
  if (opts.returnRequested) await prisma.martReturn.create({ data: { code: `T-RT-${n}`, orderId: o.id, itemId: o.items[0].id, userId, qty: 1, reason: 'DAMAGED', amountPaise: opts.goods } });
  return o;
}

beforeAll(async () => {
  app = await createApp();
  await resetDb();
  admin = await makeUser(app, { role: 'PLATFORM_ADMIN', name: 'Rewards Admin' });
  support = await makeUser(app, { role: 'SUPPORT_AGENT' });
  referrer = await makeUser(app, { name: 'Priya Raghavan' });
  shopper = await makeUser(app, { name: 'Shopper One' });
  await prisma.user.update({ where: { id: referrer.user.id }, data: { phone: '+919811111111', phoneVerifiedAt: new Date() } });
  await prisma.membershipPlan.create({ data: { tier: 'SILVER', name: 'Silver', tagline: 'test', pricePaise: 299_900, status: 'ACTIVE', sortOrder: 0, benefits: { create: [{ code: 'CARD', title: 'Digital card', description: 'HNW card', category: 'SUPPORT', selfProvided: true, sortOrder: 0 }] } } });
  const sellerOwner = await makeUser(app);
  sellerOrgId = (await makeVerifiedOrg(sellerOwner.user.id, 'SELLER')).id;
});
afterAll(async () => { await app.close(); });

describe('campaign set-up', () => {
  it('only admins manage campaigns; a draft launches only when complete', async () => {
    await api().post('/api/admin/campaigns').set(support.auth).send(campaign()).expect(403);
    await api().post('/api/admin/campaigns').set(admin.auth).send(campaign({ perMemberCapPaise: 200_000_00 })).expect(400);
    const c = await api().post('/api/admin/campaigns').set(admin.auth).send(campaign()).expect(201);
    expect(c.body.status).toBe('DRAFT');
    referralCampaignId = c.body.id;
    // Drafts aren't public.
    await api().get(`/api/rewards/campaigns/${c.body.code}`).expect(404);
    await api().post(`/api/admin/campaigns/${c.body.id}/status`).set(admin.auth).send({ status: 'ACTIVE' }).expect(200);
    // Only one referral bonus may run at a time.
    const second = await api().post('/api/admin/campaigns').set(admin.auth).send(campaign({ name: 'Overlap' })).expect(201);
    await api().post(`/api/admin/campaigns/${second.body.id}/status`).set(admin.auth).send({ status: 'ACTIVE' }).expect(409);
    // Live terms can't change; budget can grow.
    await api().put(`/api/admin/campaigns/${c.body.id}`).set(admin.auth).send(campaign({ referrerBonusPaise: 500_00 })).expect(409);
    await api().put(`/api/admin/campaigns/${c.body.id}`).set(admin.auth).send(campaign({ budgetPaise: 200_000_00, endsAt: c.body.endsAt })).expect(200);
    const pub = await api().get(`/api/rewards/campaigns/${c.body.code}`).expect(200);
    expect(pub.body.headline).toContain('₹200');
    expect(pub.body.budgetLeftPaise).toBe(200_000_00);
  });
});

describe('single-level referral', () => {
  it('gives each member a code that the sign-up page can check', async () => {
    const s = await api().get('/api/rewards/summary').set(referrer.auth).expect(200);
    code = s.body.code;
    expect(code).toMatch(/^HNW[A-HJ-NP-Z2-9]{5}$/);
    expect(s.body.sharePath).toBe(`/register?ref=${code}`);
    const again = await api().get('/api/rewards/summary').set(referrer.auth).expect(200);
    expect(again.body.code).toBe(code);
    const look = await api().get(`/api/rewards/code/${code}`).expect(200);
    expect(look.body.referrer).toBe('Priya R.');
    expect(look.body.welcomeBonusPaise).toBe(100_00);
    await api().get('/api/rewards/code/HNWZZZZZ').expect(404);
  });

  it('rewards the referrer only after the friend buys a paid membership, once', async () => {
    const f = await register(code);
    const ref = await prisma.rewardReferral.findUniqueOrThrow({ where: { refereeId: f.user.id } });
    expect(ref.status).toBe('JOINED');
    expect(await prisma.rewardEntry.count({ where: { referralId: ref.id } })).toBe(0);
    const orderId = await buyMembership(f.auth);
    await api().post(`/api/membership/orders/${orderId}/pay`).set(f.auth).send({}).expect(200); // retry is idempotent
    const q = await prisma.rewardReferral.findUniqueOrThrow({ where: { id: ref.id } });
    expect(q.status).toBe('QUALIFIED');
    const entries = await prisma.rewardEntry.findMany({ where: { referralId: ref.id }, orderBy: { kind: 'asc' } });
    expect(entries.map((e) => [e.kind, e.userId === referrer.user.id, e.amountPaise, e.status])).toEqual([
      ['REFERRAL_BONUS', true, 200_00, 'PENDING'],
      ['WELCOME_BONUS', false, 100_00, 'PENDING'],
    ]);
    expect((await prisma.rewardCampaign.findUniqueOrThrow({ where: { id: referralCampaignId } })).committedPaise).toBe(300_00);
    // Nothing is withdrawable while held.
    const s = await api().get('/api/rewards/summary').set(referrer.auth).expect(200);
    expect(s.body.balances).toMatchObject({ pendingPaise: 200_00, availablePaise: 0 });
    // The referrer sees a short name only.
    const net = await api().get('/api/rewards/referrals').set(referrer.auth).expect(200);
    expect(net.body[0].name).toBe(`Friend N.`);
  });

  it('never rewards a referral of a referral, a self-referral or a shared phone', async () => {
    const f = await prisma.rewardReferral.findFirstOrThrow({ where: { referrerId: referrer.user.id } });
    const friendCode = (await api().get('/api/rewards/summary').set((await makeUserFor(f.refereeId)).auth).expect(200)).body.code;
    const grand = await register(friendCode);
    await buyMembership(grand.auth);
    // The original referrer earns nothing from the friend's referral.
    expect(await prisma.rewardEntry.count({ where: { userId: referrer.user.id, referralId: { not: f.id } } })).toBe(0);
    const same = await register(code, '9811111111');
    expect((await prisma.rewardReferral.findUniqueOrThrow({ where: { refereeId: same.user.id } })).status).toBe('REJECTED');
    await buyMembership(same.auth);
    expect(await prisma.rewardEntry.count({ where: { userId: referrer.user.id } })).toBe(1);
  });

  it('holds bursts of sign-ups for a person to check, then qualifies on approval', async () => {
    const burster = await makeUser(app, { name: 'Busy Referrer' });
    const bc = (await api().get('/api/rewards/summary').set(burster.auth).expect(200)).body.code;
    const fillers = await Promise.all(Array.from({ length: 10 }, () => makeUser(app)));
    await prisma.rewardReferral.createMany({ data: fillers.map((u) => ({ code: bc, referrerId: burster.user.id, refereeId: u.user.id })) });
    const f = await register(bc);
    const ref = await prisma.rewardReferral.findUniqueOrThrow({ where: { refereeId: f.user.id } });
    expect(ref.status).toBe('HELD');
    await buyMembership(f.auth);
    expect(await prisma.rewardEntry.count({ where: { referralId: ref.id } })).toBe(0);
    await api().post(`/api/admin/rewards/referrals/${ref.id}`).set(support.auth).send({ action: 'APPROVE', note: 'Checked: real people' }).expect(403);
    const signals = await api().get('/api/admin/fraud').set(admin.auth);
    if (signals.status === 200) expect(JSON.stringify(signals.body)).toContain('referral-burst');
    await api().post(`/api/admin/rewards/referrals/${ref.id}`).set(admin.auth).send({ action: 'APPROVE', note: 'Checked: office colleagues' }).expect(200);
    expect((await prisma.rewardReferral.findUniqueOrThrow({ where: { id: ref.id } })).status).toBe('QUALIFIED');
    expect(await prisma.rewardEntry.count({ where: { referralId: ref.id, status: 'PENDING' } })).toBe(2);
  });
});

async function makeUserFor(userId: string) {
  const { JwtService } = await import('@nestjs/jwt');
  const session = await prisma.session.create({ data: { userId, expiresAt: new Date(Date.now() + DAY) } });
  return { auth: { Authorization: `Bearer ${await app.get(JwtService).signAsync({ sub: userId, sid: session.id })}` } };
}

describe('release, withdrawal and payout', () => {
  it('releases a held reward after the hold and posts it to the ledger', async () => {
    await prisma.rewardEntry.updateMany({ where: { userId: referrer.user.id, status: 'PENDING' }, data: { releaseAt: new Date(Date.now() - 1000) } });
    const before = await payable();
    await api().post('/api/admin/rewards/process-due').set(admin.auth).expect(200);
    expect(await payable()).toBe(before + 200_00);
    const s = await api().get('/api/rewards/summary').set(referrer.auth).expect(200);
    expect(s.body.balances).toMatchObject({ availablePaise: 200_00, pendingPaise: 0 });
    await balanced();
  });

  it('reverses a held reward when the membership payment is no longer valid', async () => {
    const ref = await prisma.rewardReferral.findFirstOrThrow({ where: { status: 'QUALIFIED', referrerId: { not: referrer.user.id }, membershipOrderId: { not: null } } });
    await prisma.membershipOrder.update({ where: { id: ref.membershipOrderId! }, data: { status: 'FAILED' } });
    await prisma.rewardEntry.updateMany({ where: { referralId: ref.id }, data: { releaseAt: new Date(Date.now() - 1000) } });
    const c0 = (await prisma.rewardCampaign.findUniqueOrThrow({ where: { id: referralCampaignId } })).committedPaise;
    await api().post('/api/admin/rewards/process-due').set(admin.auth).expect(200);
    const es = await prisma.rewardEntry.findMany({ where: { referralId: ref.id } });
    expect(es.every((e) => e.status === 'REVERSED')).toBe(true);
    expect((await prisma.rewardCampaign.findUniqueOrThrow({ where: { id: referralCampaignId } })).committedPaise).toBe(c0 - es.reduce((n, e) => n + e.amountPaise, 0));
  });

  it('withdraws to the member’s own account, one request at a time', async () => {
    await api().post('/api/rewards/payouts').set(shopper.auth).send({ method: 'UPI', amountPaise: 100_00, upiId: 'shop@okaxis', holderName: 'Shopper' }).expect(400); // phone not verified
    await api().post('/api/rewards/payouts').set(referrer.auth).send({ method: 'UPI', amountPaise: 50_00, upiId: 'priya@okaxis', holderName: 'Priya' }).expect(400); // below minimum
    await api().post('/api/rewards/payouts').set(referrer.auth).send({ method: 'UPI', amountPaise: 500_00, upiId: 'priya@okaxis', holderName: 'Priya' }).expect(400); // more than available
    const [a, b] = await Promise.all([
      api().post('/api/rewards/payouts').set(referrer.auth).send({ method: 'UPI', amountPaise: 150_00, upiId: 'priya@okaxis', holderName: 'Priya' }),
      api().post('/api/rewards/payouts').set(referrer.auth).send({ method: 'BANK', amountPaise: 150_00, accountNumber: '123456789012', ifsc: 'HDFC0001234', holderName: 'Priya' }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    const p = (a.status === 201 ? a : b).body;
    const s = await api().get('/api/rewards/payouts').set(referrer.auth).expect(200);
    expect(s.body.balances).toMatchObject({ availablePaise: 50_00, inProcessPaise: 150_00 });
    expect(JSON.stringify(s.body)).not.toContain('123456789012');
    await api().post(`/api/admin/rewards/payouts/${p.id}`).set(admin.auth).send({ action: 'REJECT' }).expect(400); // reason needed
    const before = await payable();
    const paid = await api().post(`/api/admin/rewards/payouts/${p.id}`).set(admin.auth).send({ action: 'PAY' }).expect(200);
    expect(paid.body.gatewayRef).toMatch(/^sbx_payout_/);
    await api().post(`/api/admin/rewards/payouts/${p.id}`).set(admin.auth).send({ action: 'PAY' }).expect(409);
    expect(await payable()).toBe(before - 150_00);
    const after = await api().get('/api/rewards/payouts').set(referrer.auth).expect(200);
    expect(after.body.balances).toMatchObject({ availablePaise: 50_00, withdrawnPaise: 150_00, inProcessPaise: 0 });
    await balanced();
  });

  it('flags a payout account used by another member', async () => {
    await prisma.user.update({ where: { id: shopper.user.id }, data: { phoneVerifiedAt: new Date() } });
    await prisma.rewardEntry.create({ data: { code: `T-ADJ-${Date.now()}`, userId: shopper.user.id, kind: 'ADJUSTMENT', status: 'AVAILABLE', amountPaise: 200_00, description: 'test' } });
    const r = await api().post('/api/rewards/payouts').set(shopper.auth).send({ method: 'UPI', amountPaise: 100_00, upiId: 'priya@okaxis', holderName: 'Shopper' }).expect(201);
    const list = await api().get('/api/admin/rewards/payouts?status=REQUESTED').set(admin.auth).expect(200);
    expect(list.body.find((x: { id: string }) => x.id === r.body.id).riskNote).toMatch(/1 other member/);
    await api().post(`/api/admin/rewards/payouts/${r.body.id}`).set(admin.auth).send({ action: 'REJECT', note: 'Account belongs to someone else' }).expect(200);
    expect((await api().get('/api/rewards/payouts').set(shopper.auth)).body.balances.availablePaise).toBe(200_00);
  });
});

describe('budget limits', () => {
  it('stops granting when the budget runs out and says so', async () => {
    const c = await prisma.rewardCampaign.findUniqueOrThrow({ where: { id: referralCampaignId } });
    await prisma.rewardCampaign.update({ where: { id: c.id }, data: { budgetPaise: c.committedPaise + 50_00 } });
    const f1 = await register(code);
    await buyMembership(f1.auth);
    const e1 = await prisma.rewardEntry.findMany({ where: { referralId: (await prisma.rewardReferral.findUniqueOrThrow({ where: { refereeId: f1.user.id } })).id } });
    expect(e1).toHaveLength(1);
    expect(e1[0].amountPaise).toBe(50_00);
    expect((e1[0].calculation as { limitedBy: string }).limitedBy).toBe('BUDGET');
    const pub = await api().get(`/api/rewards/campaigns/${c.code}`).expect(200);
    expect(pub.body).toMatchObject({ open: false, budgetLeftPaise: 0 });
    const f2 = await register(code);
    await buyMembership(f2.auth);
    const ref2 = await prisma.rewardReferral.findUniqueOrThrow({ where: { refereeId: f2.user.id } });
    expect(ref2.status).toBe('QUALIFIED');
    expect(await prisma.rewardEntry.count({ where: { referralId: ref2.id } })).toBe(0);
  });
});

describe('HNWmart cashback', () => {
  it('pays cashback on the category after the return window, never during a return', async () => {
    const c = await api().post('/api/admin/campaigns').set(admin.auth).send(campaign({ name: 'Staples cashback', kind: 'CASHBACK', cashbackBps: 1000, perMemberCapPaise: 150_00, referrerBonusPaise: null, refereeBonusPaise: null, category: 'Organic staples', startsAt: new Date(Date.now() - 2 * DAY).toISOString() })).expect(201);
    await api().post(`/api/admin/campaigns/${c.body.id}/status`).set(admin.auth).send({ status: 'ACTIVE' }).expect(200);
    const o1 = await deliveredOrder(shopper.user.id, { goods: 1000_00 });
    const o2 = await deliveredOrder(shopper.user.id, { goods: 800_00, returnRequested: true });
    const o3 = await deliveredOrder(shopper.user.id, { goods: 900_00, category: 'Fitness equipment' });
    await deliveredOrder(shopper.user.id, { goods: 900_00, settleAfter: new Date(Date.now() + 5 * DAY) });
    await api().get('/api/rewards/summary').set(shopper.auth).expect(200);
    const es = await prisma.rewardEntry.findMany({ where: { campaignId: c.body.id }, orderBy: { createdAt: 'asc' } });
    const by = (id: string) => es.find((e) => e.martOrderId === id);
    expect(by(o1.id)).toMatchObject({ amountPaise: 100_00, status: 'AVAILABLE' });
    expect(by(o2.id)).toMatchObject({ amountPaise: 50_00, status: 'PENDING' }); // capped at ₹150 total, waits for the return
    expect(by(o3.id)).toBeUndefined();
    expect(es).toHaveLength(2); // cap reached, so the future order earns nothing
    // The return is approved and refunded: the cashback is reversed and the budget released.
    await prisma.martReturn.updateMany({ where: { orderId: o2.id }, data: { status: 'APPROVED' } });
    await prisma.martOrder.update({ where: { id: o2.id }, data: { refundedPaise: 800_00 } });
    await api().post('/api/admin/rewards/process-due').set(admin.auth).expect(200);
    expect((await prisma.rewardEntry.findFirstOrThrow({ where: { martOrderId: o2.id } })).status).toBe('REVERSED');
    expect((await prisma.rewardCampaign.findUniqueOrThrow({ where: { id: c.body.id } })).committedPaise).toBe(100_00);
    await balanced();
  });
});

describe('referral-unlock campaign', () => {
  it('reserves the cap on joining and reverses cashback when the target is missed', async () => {
    const c = await api().post('/api/admin/campaigns').set(admin.auth).send(campaign({ name: 'Unlock test', kind: 'REFERRAL_UNLOCK', cashbackBps: 10_000, perMemberCapPaise: 300_00, requiredReferrals: 2, windowDays: 10, referrerBonusPaise: null, refereeBonusPaise: null })).expect(201);
    await api().post(`/api/admin/campaigns/${c.body.id}/status`).set(admin.auth).send({ status: 'ACTIVE' }).expect(200);
    const nophone = await makeUser(app);
    await api().post(`/api/rewards/campaigns/${c.body.code}/join`).set(nophone.auth).expect(400);
    const j = await api().post(`/api/rewards/campaigns/${c.body.code}/join`).set(shopper.auth).expect(201);
    expect(j.body.reservedPaise).toBe(300_00);
    await api().post(`/api/rewards/campaigns/${c.body.code}/join`).set(shopper.auth).expect(409);
    expect((await prisma.rewardCampaign.findUniqueOrThrow({ where: { id: c.body.id } })).committedPaise).toBe(300_00);
    const o = await deliveredOrder(shopper.user.id, { goods: 250_00, category: 'Fitness equipment' });
    await api().get('/api/rewards/summary').set(shopper.auth).expect(200);
    const e = await prisma.rewardEntry.findFirstOrThrow({ where: { martOrderId: o.id, kind: 'UNLOCK_CASHBACK' } });
    expect(e).toMatchObject({ amountPaise: 250_00, status: 'PENDING' }); // waits for the referral target even after the return window
    const detail = await api().get(`/api/rewards/campaigns/${c.body.code}`).set(shopper.auth).expect(200);
    expect(detail.body.mine.enrollment.progress).toMatchObject({ done: 0, required: 2, met: false });
    await prisma.rewardEnrollment.updateMany({ where: { campaignId: c.body.id }, data: { deadline: new Date(Date.now() - 1000) } });
    await api().post('/api/admin/rewards/process-due').set(admin.auth).expect(200);
    expect((await prisma.rewardEntry.findUniqueOrThrow({ where: { id: e.id } })).status).toBe('REVERSED');
    expect((await prisma.rewardEnrollment.findFirstOrThrow({ where: { campaignId: c.body.id } })).status).toBe('EXPIRED');
    expect((await prisma.rewardCampaign.findUniqueOrThrow({ where: { id: c.body.id } })).committedPaise).toBe(0);
  });
});

describe('disputes', () => {
  it('lets a member raise a dispute and an admin settle it with an adjustment', async () => {
    const d = await api().post('/api/rewards/disputes').set(referrer.auth).send({ topic: 'MISSING_REFERRAL', reference: 'friend@x', details: 'My friend joined but is not showing.' }).expect(201);
    await api().post(`/api/admin/rewards/disputes/${d.body.id}`).set(support.auth).send({ outcome: 'RESOLVED', note: 'Added', adjustmentPaise: 200_00 }).expect(403);
    await api().post(`/api/admin/rewards/disputes/${d.body.id}`).set(admin.auth).send({ outcome: 'RESOLVED', note: 'We found the referral and added the bonus', adjustmentPaise: 200_00 }).expect(200);
    await api().post(`/api/admin/rewards/disputes/${d.body.id}`).set(admin.auth).send({ outcome: 'REJECTED', note: 'Again' }).expect(409);
    const s = await api().get('/api/rewards/summary').set(referrer.auth).expect(200);
    expect(s.body.balances.availablePaise).toBe(250_00);
    const d2 = await api().post('/api/rewards/disputes').set(referrer.auth).send({ topic: 'OTHER', details: 'Please take back too much.' }).expect(201);
    await api().post(`/api/admin/rewards/disputes/${d2.body.id}`).set(admin.auth).send({ outcome: 'RESOLVED', note: 'Too much', adjustmentPaise: -1_000_00 }).expect(400);
    await balanced();
  });

  it('shows a reward’s calculation only to its owner', async () => {
    const e = await prisma.rewardEntry.findFirstOrThrow({ where: { userId: referrer.user.id, kind: 'REFERRAL_BONUS' } });
    const r = await api().get(`/api/rewards/entries/${e.code}`).set(referrer.auth).expect(200);
    expect(r.body.calculation).toMatchObject({ formulaPaise: 200_00, grantedPaise: 200_00 });
    await api().get(`/api/rewards/entries/${e.code}`).set(shopper.auth).expect(404);
  });
});
