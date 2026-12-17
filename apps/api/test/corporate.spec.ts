import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createApp, makeUser, makeVerifiedOrg, prisma, resetDb } from './helpers';
import { VOUCHER_ACCOUNTS } from '../src/corporate/corporate.service';

let app: INestApplication;
const api = () => request(app.getHttpServer());
type U = Awaited<ReturnType<typeof makeUser>>;
let k = 0;
const idem = () => `co-${Date.now()}-${++k}`;
let owner: U, staffer: U, outsider: U, admin: U, support: U, employeeUser: U, giver: U;
let orgId: string;
let employeeId: string;
let orderId: string;

async function balanced() {
  const t = await prisma.ledgerEntry.aggregate({ _sum: { debitPaise: true, creditPaise: true } });
  expect(t._sum.debitPaise).toBe(t._sum.creditPaise);
}
async function liability() {
  const a = await prisma.ledgerEntry.aggregate({ where: { account: VOUCHER_ACCOUNTS.UNREDEEMED }, _sum: { creditPaise: true, debitPaise: true } });
  return (a._sum.creditPaise ?? 0) - (a._sum.debitPaise ?? 0);
}

beforeAll(async () => {
  app = await createApp();
  await resetDb();
  owner = await makeUser(app, { name: 'HR Owner' });
  staffer = await makeUser(app, { name: 'HR Staff' });
  outsider = await makeUser(app);
  admin = await makeUser(app, { role: 'PLATFORM_ADMIN' });
  support = await makeUser(app, { role: 'SUPPORT_AGENT' });
  employeeUser = await makeUser(app, { name: 'Asha Patil' });
  giver = await makeUser(app, { name: 'Giver Member' });
  await prisma.membershipPlan.create({ data: { tier: 'GOLD', name: 'Gold', tagline: 'test', pricePaise: 499_900, gstRateBps: 1800, status: 'ACTIVE', sortOrder: 0, benefits: { create: [{ code: 'OPD', title: 'OPD', description: 'OPD visits', category: 'OPD', limitCount: 4, selfProvided: true, sortOrder: 0 }] } } });
  await prisma.membershipPlan.create({ data: { tier: 'ELITE', name: 'Elite', tagline: 'test', pricePaise: 999_900, status: 'PROPOSED', sortOrder: 1 } });
  const org = await makeVerifiedOrg(owner.user.id, 'CORPORATE', { name: 'Acme Test Co' });
  orgId = org.id;
  await prisma.organization.update({ where: { id: orgId }, data: { gstin: '27AAACA1234F1Z5' } });
  await prisma.orgMembership.create({ data: { orgId, userId: staffer.user.id, role: 'STAFF' } });
});
afterAll(async () => { await app.close(); });

describe('roster', () => {
  it('adds employees one at a time and in bulk, skipping duplicates', async () => {
    const one = await api().post(`/api/corporate/${orgId}/employees`).set(staffer.auth).send({ employeeCode: 'E-1', name: 'Asha Patil', workEmail: 'asha@acme.test', department: 'Engineering' }).expect(201);
    expect(one.body.added).toBe(1);
    const bulk = await api().post(`/api/corporate/${orgId}/employees/bulk`).set(staffer.auth).send({ rows: [
      { employeeCode: 'E-2', name: 'Bala Rao', workEmail: 'bala@acme.test' },
      { employeeCode: 'E-1', name: 'Dup Code', workEmail: 'dup@acme.test' },
      { employeeCode: 'E-3', name: 'Dup Email', workEmail: 'ASHA@acme.test' },
      { employeeCode: 'E-2', name: 'Twice', workEmail: 'twice@acme.test' },
    ] }).expect(201);
    expect(bulk.body.added).toBe(1);
    expect(bulk.body.skipped).toHaveLength(3);
    const list = await api().get(`/api/corporate/${orgId}/employees`).set(owner.auth).expect(200);
    expect(list.body.rows).toHaveLength(2);
    employeeId = list.body.rows.find((r: { employeeCode: string }) => r.employeeCode === 'E-1').id;
  });

  it('keeps other companies and members out', async () => {
    await api().get(`/api/corporate/${orgId}/employees`).set(outsider.auth).expect(404);
    await api().post(`/api/corporate/${orgId}/employees`).set(outsider.auth).send({ employeeCode: 'X', name: 'Xx', workEmail: 'x@x.test' }).expect(404);
    // HNW support may look, but not act.
    await api().get(`/api/corporate/${orgId}/dashboard`).set(support.auth).expect(200);
    await api().post(`/api/corporate/${orgId}/employees`).set(support.auth).send({ employeeCode: 'S', name: 'Ss', workEmail: 's@x.test' }).expect(404);
  });
});

describe('bulk purchase', () => {
  it('quotes volume discounts and refuses proposed plans', async () => {
    const q = await api().get('/api/corporate/quote?tier=GOLD&quantity=12').set(owner.auth).expect(200);
    expect(q.body.discountBps).toBe(500);
    expect(q.body.totalPaise).toBe(q.body.basePaise + q.body.gstPaise);
    await api().get('/api/corporate/quote?tier=ELITE&quantity=12').set(owner.auth).expect(400);
  });

  it('only company admins buy, and only once HNW has verified the company', async () => {
    await api().post(`/api/corporate/${orgId}/orders`).set(staffer.auth).send({ tier: 'GOLD', quantity: 12, idempotencyKey: idem() }).expect(403);
    await prisma.organization.update({ where: { id: orgId }, data: { verificationStatus: 'PENDING' } });
    await api().post(`/api/corporate/${orgId}/orders`).set(owner.auth).send({ tier: 'GOLD', quantity: 12, idempotencyKey: idem() }).expect(403);
    await prisma.organization.update({ where: { id: orgId }, data: { verificationStatus: 'VERIFIED' } });
  });

  it('a failed payment creates nothing; a paid order creates vouchers, an invoice and balanced ledger entries', async () => {
    const key = idem();
    const o = await api().post(`/api/corporate/${orgId}/orders`).set(owner.auth).send({ tier: 'GOLD', quantity: 12, poNumber: 'PO-77', idempotencyKey: key }).expect(201);
    orderId = o.body.id;
    const again = await api().post(`/api/corporate/${orgId}/orders`).set(owner.auth).send({ tier: 'GOLD', quantity: 12, idempotencyKey: key }).expect(201);
    expect(again.body.id).toBe(orderId);
    await api().post(`/api/corporate/${orgId}/orders/${orderId}/pay`).set(owner.auth).send({ simulateFailure: true }).expect(400);
    expect(await prisma.membershipVoucher.count()).toBe(0);
    await api().get(`/api/corporate/${orgId}/orders/${orderId}/invoice`).set(owner.auth).expect(400);
    const paid = await api().post(`/api/corporate/${orgId}/orders/${orderId}/pay`).set(owner.auth).send({}).expect(200);
    expect(paid.body.status).toBe('SUCCEEDED');
    expect(paid.body.invoiceNumber).toMatch(/^HNW\/VO\//);
    // Paying twice is harmless.
    await api().post(`/api/corporate/${orgId}/orders/${orderId}/pay`).set(owner.auth).send({}).expect(200);
    const vouchers = await prisma.membershipVoucher.findMany({ where: { orderId } });
    expect(vouchers).toHaveLength(12);
    expect(vouchers.reduce((a, v) => a + v.basePaise, 0)).toBe(paid.body.basePaise);
    expect(await liability()).toBe(paid.body.basePaise);
    const inv = await api().get(`/api/corporate/${orgId}/orders/${orderId}/invoice`).set(owner.auth).expect(200);
    expect(inv.body.tax.cgstPaise + inv.body.tax.sgstPaise).toBe(paid.body.gstPaise);
    expect(inv.body.buyer.gstin).toBe('27AAACA1234F1Z5');
    await balanced();
  });
});

describe('allocation and activation', () => {
  let code: string;
  let voucherId: string;
  it('assigns a voucher to an employee, once per employee, and shows the code only then', async () => {
    const list = await api().get(`/api/corporate/${orgId}/vouchers?status=AVAILABLE`).set(staffer.auth).expect(200);
    voucherId = list.body[0].id;
    expect(list.body[0]).not.toHaveProperty('codeHash');
    const a = await api().post(`/api/corporate/${orgId}/vouchers/${voucherId}/assign`).set(staffer.auth).send({ employeeId }).expect(200);
    code = a.body.code;
    expect(code).toMatch(/^HNWG-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const second = list.body[1].id;
    await api().post(`/api/corporate/${orgId}/vouchers/${second}/assign`).set(staffer.auth).send({ employeeId }).expect(409);
    const after = await api().get(`/api/corporate/${orgId}/vouchers`).set(staffer.auth).expect(200);
    expect(JSON.stringify(after.body)).not.toContain(code);
  });

  it('a replaced code stops working', async () => {
    const r = await api().post(`/api/corporate/${orgId}/vouchers/${voucherId}/reissue`).set(staffer.auth).expect(200);
    await api().post('/api/vouchers/check').set(employeeUser.auth).send({ code }).expect(404);
    code = r.body.code;
    const c = await api().post('/api/vouchers/check').set(employeeUser.auth).send({ code: code.toLowerCase().replace(/-/g, ' ') }).expect(200);
    expect(c.body.from).toContain('your employer');
    expect(c.body.needsSponsorAcknowledgement).toBe(true);
  });

  it('activation needs the employee to acknowledge what the employer sees, then starts an active membership', async () => {
    await api().post('/api/vouchers/redeem').set(employeeUser.auth).send({ code, holderName: 'Asha Patil', city: 'Pune' }).expect(400);
    const before = await liability();
    const r = await api().post('/api/vouchers/redeem').set(employeeUser.auth).send({ code, holderName: 'Asha Patil', city: 'Pune', sponsorAcknowledged: true }).expect(200);
    expect(r.body.sponsorName).toBe('Acme Test Co');
    const m = await prisma.membership.findUniqueOrThrow({ where: { id: r.body.id } });
    expect(m.status).toBe('ACTIVE');
    expect(m.endsAt!.getTime()).toBeGreaterThan(Date.now() + 360 * 86_400_000);
    const v = await prisma.membershipVoucher.findUniqueOrThrow({ where: { id: voucherId } });
    expect(v.status).toBe('REDEEMED');
    expect(v.codeHash).toBeNull();
    expect(await liability()).toBe(before - v.basePaise);
    // The same code can't be used twice, by anyone.
    await api().post('/api/vouchers/redeem').set(outsider.auth).send({ code, holderName: 'Someone', city: 'Pune', sponsorAcknowledged: true }).expect(404);
    await balanced();
  });

  it('a member with an active membership can’t activate a second one', async () => {
    const list = await api().get(`/api/corporate/${orgId}/vouchers?status=AVAILABLE`).set(staffer.auth).expect(200);
    const g = await api().post(`/api/corporate/${orgId}/vouchers/${list.body[0].id}/gift`).set(staffer.auth).send({ recipientName: 'Client One', recipientPhone: '9822001234', message: 'Thanks' }).expect(200);
    const chk = await api().post('/api/vouchers/check').set(employeeUser.auth).send({ code: g.body.code }).expect(200);
    expect(chk.body.blockedBy).toContain('already have an active');
    await api().post('/api/vouchers/redeem').set(employeeUser.auth).send({ code: g.body.code, holderName: 'Asha', city: 'Pune' }).expect(409);
    // A gift is taken back and its code stops working.
    await api().post(`/api/corporate/${orgId}/vouchers/${list.body[0].id}/recall`).set(staffer.auth).expect(200);
    await api().post('/api/vouchers/check').set(outsider.auth).send({ code: g.body.code }).expect(404);
  });

  it('marking an employee as left frees their unactivated voucher but leaves an active membership alone', async () => {
    const add = await api().post(`/api/corporate/${orgId}/employees`).set(staffer.auth).send({ employeeCode: 'E-9', name: 'Leaving Soon', workEmail: 'leaving@acme.test' }).expect(201);
    expect(add.body.added).toBe(1);
    const emp = await prisma.corporateEmployee.findFirstOrThrow({ where: { orgId, employeeCode: 'E-9' } });
    const avail = await prisma.membershipVoucher.findFirstOrThrow({ where: { orgId, status: 'AVAILABLE' } });
    await api().post(`/api/corporate/${orgId}/vouchers/${avail.id}/assign`).set(staffer.auth).send({ employeeId: emp.id }).expect(200);
    const left = await api().patch(`/api/corporate/${orgId}/employees/${emp.id}`).set(staffer.auth).send({ status: 'LEFT' }).expect(200);
    expect(left.body.freedVouchers).toBe(1);
    expect((await prisma.membershipVoucher.findUniqueOrThrow({ where: { id: avail.id } })).status).toBe('AVAILABLE');
    await api().patch(`/api/corporate/${orgId}/employees/${employeeId}`).set(staffer.auth).send({ status: 'LEFT' }).expect(200);
    const m = await prisma.membership.findFirstOrThrow({ where: { userId: employeeUser.user.id } });
    expect(m.status).toBe('ACTIVE');
  });
});

describe('reports', () => {
  it('shows counts only, hiding any group smaller than five', async () => {
    const u = await api().get(`/api/corporate/${orgId}/utilization`).set(owner.auth).expect(200);
    expect(u.body.activated).toBe(1);
    expect(u.body.shown).toBe(false);
    expect(u.body.categories).toEqual([]);
    const hr = await api().get(`/api/corporate/${orgId}/hr-report`).set(owner.auth).expect(200);
    const row = hr.body.rows.find((r: { employeeCode: string }) => r.employeeCode === 'E-1');
    expect(row.cardStatus).toBe('REDEEMED');
    expect(Object.keys(row)).not.toContain('usage');
    expect(JSON.stringify(hr.body)).not.toMatch(/OPD|diagnos|prescription/i);
  });
});

describe('member gifts', () => {
  it('needs a verified mobile, has no volume discount and is capped at five', async () => {
    await api().post('/api/gifts/orders').set(giver.auth).send({ tier: 'GOLD', quantity: 1, idempotencyKey: idem() }).expect(403);
    await prisma.user.update({ where: { id: giver.user.id }, data: { phoneVerifiedAt: new Date() } });
    await api().post('/api/gifts/orders').set(giver.auth).send({ tier: 'GOLD', quantity: 6, idempotencyKey: idem() }).expect(400);
    const o = await api().post('/api/gifts/orders').set(giver.auth).send({ tier: 'GOLD', quantity: 2, idempotencyKey: idem() }).expect(201);
    expect(o.body.discountBps).toBe(0);
    await api().post(`/api/gifts/orders/${o.body.id}/pay`).set(outsider.auth).send({}).expect(404);
    await api().post(`/api/gifts/orders/${o.body.id}/pay`).set(giver.auth).send({}).expect(200);
    const mine = await api().get('/api/gifts').set(giver.auth).expect(200);
    expect(mine.body.vouchers).toHaveLength(2);
    const v = mine.body.vouchers[0];
    await api().post(`/api/gifts/${v.id}/send`).set(outsider.auth).send({ recipientName: 'Xavier', recipientPhone: '9822000000' }).expect(404);
    const s = await api().post(`/api/gifts/${v.id}/send`).set(giver.auth).send({ recipientName: 'Friend Gift', recipientPhone: '9822009999', message: 'Happy birthday' }).expect(200);
    const after = await api().get('/api/gifts').set(giver.auth).expect(200);
    expect(after.body.vouchers.find((x: { id: string }) => x.id === v.id).recipientMasked).toBe('••••••9999');
    const chk = await api().post('/api/vouchers/check').set(outsider.auth).send({ code: s.body.code }).expect(200);
    expect(chk.body.from).toBe('A gift from Giver M.');
    expect(chk.body.needsSponsorAcknowledgement).toBe(false);
    const r = await api().post('/api/vouchers/redeem').set(outsider.auth).send({ code: s.body.code, holderName: 'Friend Gift', city: 'Mumbai' }).expect(200);
    expect(r.body.plan).toBe('Gold');
    await balanced();
  });
});

describe('admin', () => {
  it('lists companies and withdraws an unused voucher; support agents can’t', async () => {
    await api().get('/api/admin/corporates').set(support.auth).expect(403);
    const l = await api().get('/api/admin/corporates').set(admin.auth).expect(200);
    const co = l.body.companies.find((c: { id: string }) => c.id === orgId);
    expect(co.seats.redeemed).toBe(1);
    expect(l.body.memberGifts.vouchers).toBe(2);
    const avail = await prisma.membershipVoucher.findFirstOrThrow({ where: { orgId, status: 'AVAILABLE' } });
    await api().post(`/api/admin/corporates/vouchers/${avail.id}/revoke`).set(support.auth).send({ reason: 'Code leaked online' }).expect(403);
    await api().post(`/api/admin/corporates/vouchers/${avail.id}/revoke`).set(admin.auth).send({ reason: 'Code leaked online' }).expect(200);
    await api().post(`/api/admin/corporates/vouchers/${avail.id}/revoke`).set(admin.auth).send({ reason: 'Code leaked online' }).expect(400);
    await balanced();
  });

  it('expires unused vouchers after their validity and books the breakage', async () => {
    const v = await prisma.membershipVoucher.findFirstOrThrow({ where: { orgId, status: 'AVAILABLE' } });
    await prisma.membershipVoucher.update({ where: { id: v.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const before = await liability();
    const r = await api().post('/api/admin/corporates/expire-due').set(admin.auth).expect(200);
    expect(r.body.expired).toBeGreaterThanOrEqual(1);
    expect((await prisma.membershipVoucher.findUniqueOrThrow({ where: { id: v.id } })).status).toBe('EXPIRED');
    expect(await liability()).toBe(before - v.basePaise);
    await balanced();
  });
});
