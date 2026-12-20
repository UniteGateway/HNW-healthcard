import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createApp, makeUser, prisma, resetDb } from './helpers';
import { AGENT_ACCOUNTS, AgentsService } from '../src/agents/agents.service';
import { PrivacyService } from '../src/privacy/privacy.service';

let app: INestApplication;
const api = () => request(app.getHttpServer());
type U = Awaited<ReturnType<typeof makeUser>>;
let k = 0;
const idem = () => `ag-${Date.now()}-${++k}`;
let admin: U, support: U, agentUser: U, buyer: U, buyer2: U;
let agentId: string, code: string;

const APPLY = { kind: 'INDIVIDUAL', displayName: 'Kavita D', pan: 'ABCDE1234F', city: 'Pune', channel: 'Society meetings', acceptCode: true };

async function balanced() {
  const t = await prisma.ledgerEntry.aggregate({ _sum: { debitPaise: true, creditPaise: true } });
  expect(t._sum.debitPaise).toBe(t._sum.creditPaise);
}
async function buy(auth: Record<string, string>, agentCode?: string) {
  const o = await api().post('/api/membership/checkout').set(auth).send({ tier: 'GOLD', holderName: 'Buyer', city: 'Pune', idempotencyKey: idem(), agentCode });
  if (o.status !== 201) return o;
  await api().post(`/api/membership/orders/${o.body.id}/pay`).set(auth).send({}).expect(200);
  return o;
}

beforeAll(async () => {
  app = await createApp();
  await resetDb();
  admin = await makeUser(app, { role: 'PLATFORM_ADMIN' });
  support = await makeUser(app, { role: 'SUPPORT_AGENT' });
  agentUser = await makeUser(app, { name: 'Kavita Deshmukh' });
  buyer = await makeUser(app, { name: 'Rohan Mehta' });
  buyer2 = await makeUser(app, { name: 'Sara Khan' });
  await prisma.membershipPlan.create({ data: { tier: 'GOLD', name: 'Gold', tagline: 't', pricePaise: 500_000, status: 'ACTIVE', sortOrder: 0, benefits: { create: [{ code: 'CARD', title: 'Card', description: 'c', category: 'SUPPORT', selfProvided: true, sortOrder: 0 }] } } });
});
afterAll(async () => { await app.close(); });

describe('becoming a sales partner', () => {
  it('needs a verified mobile number and the code of conduct', async () => {
    await api().post('/api/agents/apply').set(agentUser.auth).send(APPLY).expect(400);
    await prisma.user.update({ where: { id: agentUser.user.id }, data: { phone: '+919822222222', phoneVerifiedAt: new Date() } });
    await api().post('/api/agents/apply').set(agentUser.auth).send({ ...APPLY, acceptCode: false }).expect(400);
    const r = await api().post('/api/agents/apply').set(agentUser.auth).send(APPLY).expect(201);
    expect(r.body.status).toBe('PENDING');
    expect(r.body.code).toMatch(/^HNWA-/);
    expect(JSON.stringify(r.body)).not.toContain('ABCDE1234F');
    await api().post('/api/agents/apply').set(agentUser.auth).send(APPLY).expect(409);
    agentId = r.body.id; code = r.body.code;
  });

  it('a pending code is refused at checkout; only admins approve', async () => {
    expect((await buy(buyer.auth, code)).status).toBe(400);
    await api().get('/api/admin/agents').set(support.auth).expect(403);
    await api().post(`/api/admin/agents/${agentId}/review`).set(support.auth).send({ decision: 'APPROVE', note: 'ok' }).expect(403);
    await api().post(`/api/admin/agents/${agentId}/review`).set(admin.auth).send({ decision: 'APPROVE', note: 'Documents checked' }).expect(200);
    const v = await api().get(`/api/agents/validate/${code.toLowerCase()}`).expect(200);
    expect(v.body.valid).toBe(true);
  });
});

describe('commission on card sales', () => {
  it('a paid order with the code earns a held commission; own and unknown codes are refused', async () => {
    expect((await buy(agentUser.auth, code)).status).toBe(400);
    expect((await buy(buyer.auth, 'HNWA-ZZZZZZ')).status).toBe(400);
    const o = await buy(buyer.auth, code);
    expect(o.status).toBe(201);
    const order = await prisma.membershipOrder.findUniqueOrThrow({ where: { id: o.body.id } });
    expect(order.agentId).toBe(agentId);
    const c = await prisma.agentCommission.findUniqueOrThrow({ where: { orderId: order.id } });
    expect(c.status).toBe('HELD');
    expect(c.rateBps).toBe(1200);
    expect(c.amountPaise).toBe(Math.round(c.basePaise * 0.12));
    // Paying again doesn't double the commission.
    await app.get(AgentsService).onOrderPaid(order.id);
    expect(await prisma.agentCommission.count({ where: { orderId: order.id } })).toBe(1);
    const me = await api().get('/api/agents/me').set(agentUser.auth).expect(200);
    expect(me.body.totals.HELD.amountPaise).toBe(c.amountPaise);
    const sales = await api().get('/api/agents/me/sales').set(agentUser.auth).expect(200);
    expect(JSON.stringify(sales.body)).not.toContain('Rohan Mehta');
  });

  it('releases after the hold period, then pays out with TDS through the ledger', async () => {
    await api().post(`/api/admin/agents/${agentId}/payout`).set(admin.auth).send({}).expect(400); // no payout details
    await api().put('/api/agents/me/payout-details').set(agentUser.auth).send({ method: 'UPI', upiId: 'kavita@okbank', holderName: 'Kavita Deshmukh' }).expect(200);
    await api().post(`/api/admin/agents/${agentId}/payout`).set(admin.auth).send({}).expect(400); // still held
    await prisma.agentCommission.updateMany({ where: { agentId }, data: { releaseAt: new Date(Date.now() - 1000) } });
    const p = await api().post(`/api/admin/agents/${agentId}/payout`).set(admin.auth).send({}).expect(200);
    expect(p.body.tdsPaise).toBe(Math.round(p.body.grossPaise * 0.02));
    expect(p.body.netPaise).toBe(p.body.grossPaise - p.body.tdsPaise);
    expect(await prisma.agentCommission.count({ where: { agentId, status: 'PAID' } })).toBe(1);
    const pay = await prisma.ledgerEntry.aggregate({ where: { account: AGENT_ACCOUNTS.PAYABLE }, _sum: { creditPaise: true, debitPaise: true } });
    expect(pay._sum.creditPaise).toBe(pay._sum.debitPaise);
    await balanced();
  });

  it('enforces the minimum payout and lets admins reverse a commission', async () => {
    await api().put('/api/admin/agents/settings').set(admin.auth).send({ ratesBps: { OXYGEN: 1000, SILVER: 1000, GOLD: 1200, PLATINUM: 1500 }, holdDays: 7, tdsBps: 200, minPayoutPaise: 5_000_00, attributionDays: 30 }).expect(200);
    const o = await buy(buyer2.auth, code);
    const c = await prisma.agentCommission.findUniqueOrThrow({ where: { orderId: o.body.id } });
    await prisma.agentCommission.update({ where: { id: c.id }, data: { releaseAt: new Date(Date.now() - 1000) } });
    await api().post(`/api/admin/agents/${agentId}/payout`).set(admin.auth).send({}).expect(400); // 600 < 5,000 minimum
    expect((await prisma.agentCommission.findUniqueOrThrow({ where: { id: c.id } })).status).toBe('APPROVED');
    await api().post(`/api/admin/agents/commissions/${c.id}/reverse`).set(support.auth).send({ reason: 'Refunded' }).expect(403);
    await api().post(`/api/admin/agents/commissions/${c.id}/reverse`).set(admin.auth).send({ reason: 'Order refunded' }).expect(200);
    expect((await prisma.agentCommission.findUniqueOrThrow({ where: { id: c.id } })).status).toBe('REVERSED');
    await api().post(`/api/admin/agents/commissions/${c.id}/reverse`).set(admin.auth).send({ reason: 'again' }).expect(400);
    await balanced();
  });

  it('pays nothing for recruiting other partners (single level)', async () => {
    const other = await makeUser(app);
    await prisma.user.update({ where: { id: other.user.id }, data: { phone: '+919833333333', phoneVerifiedAt: new Date() } });
    const before = await prisma.agentCommission.count({ where: { agentId } });
    await api().post('/api/agents/apply').set(other.auth).send({ ...APPLY, pan: 'PQRSX6789K', channel: `referred by ${code}` }).expect(201);
    expect(await prisma.agentCommission.count({ where: { agentId } })).toBe(before);
  });

  it('a suspended code stops working; deleting the account suspends the partner and drops bank details', async () => {
    await api().post(`/api/admin/agents/${agentId}/review`).set(admin.auth).send({ decision: 'SUSPEND', note: 'Complaint under review' }).expect(200);
    const b3 = await makeUser(app);
    expect((await buy(b3.auth, code)).status).toBe(400);
    await api().post(`/api/admin/agents/${agentId}/review`).set(admin.auth).send({ decision: 'REINSTATE', note: 'Resolved' }).expect(200);
    await prisma.deletionRequest.create({ data: { userId: agentUser.user.id, scheduledFor: new Date(Date.now() - 1000) } });
    await app.get(PrivacyService).processDue(null);
    const a = await prisma.salesAgent.findUniqueOrThrow({ where: { id: agentId } });
    expect(a.status).toBe('SUSPENDED');
    expect(a.payoutCipher).toBeNull();
  });
});
