import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { randomBytes } from 'node:crypto';
import { addMember, createApp, makeUser, makeVerifiedOrg, prisma, resetDb } from './helpers';

let app: INestApplication;
const api = () => request(app.getHttpServer());
type U = Awaited<ReturnType<typeof makeUser>>;
let owner: U, staff: U, outsider: U, member: U, member2: U, buyer: U, admin: U, support: U;
let orgId: string, kioskId: string, otherOrgId: string;
let devices: Record<string, string> = {};
let token: string, cardNumber: string;
const DAY = 86_400_000;

async function activeMembership(userId: string, name: string) {
  const plan = await prisma.membershipPlan.findUniqueOrThrow({ where: { tier: 'SILVER' } });
  return prisma.membership.create({ data: { cardNumber: `HNW${Date.now()}${randomBytes(2).toString('hex')}`, verifyToken: randomBytes(24).toString('base64url'), userId, planId: plan.id, status: 'ACTIVE', holderName: name, city: 'Pune', startsAt: new Date(Date.now() - DAY), endsAt: new Date(Date.now() + 300 * DAY) } });
}

const DEVICE = (type: string, serial: string) => ({ type, make: 'TestMed', model: 'T1', serialNumber: serial, calibratedAt: new Date(Date.now() - 30 * DAY).toISOString(), calibrationDueAt: new Date(Date.now() + 300 * DAY).toISOString(), certificateRef: `CAL-${serial}` });

beforeAll(async () => {
  app = await createApp();
  await resetDb();
  [owner, staff, outsider, member, member2, buyer] = [await makeUser(app), await makeUser(app), await makeUser(app), await makeUser(app, { name: 'Asha Kulkarni' }), await makeUser(app, { name: 'Ravi Patil' }), await makeUser(app, { name: 'Neha Joshi' })];
  admin = await makeUser(app, { role: 'PLATFORM_ADMIN' });
  support = await makeUser(app, { role: 'SUPPORT_AGENT' });
  await prisma.membershipPlan.create({ data: { tier: 'SILVER', name: 'Silver', tagline: 'test', pricePaise: 1_999_00, gstRateBps: 1800, status: 'ACTIVE', sortOrder: 0 } });
  orgId = (await makeVerifiedOrg(owner.user.id, 'KIOSK_OPERATOR', { name: 'Test Kiosks' })).id;
  await addMember(orgId, staff.user.id, 'STAFF');
  otherOrgId = (await makeVerifiedOrg(outsider.user.id, 'KIOSK_OPERATOR', { name: 'Other Kiosks' })).id;
  const m = await activeMembership(member.user.id, 'Asha Kulkarni');
  token = m.verifyToken; cardNumber = m.cardNumber;
  await activeMembership(member2.user.id, 'Ravi Patil');
});
afterAll(async () => { await app.close(); });

describe('kiosk set-up and approval', () => {
  it('creates a kiosk that waits for HNW approval', async () => {
    await api().post(`/api/orgs/${orgId}/kiosks`).set(staff.auth).send({ name: 'Test Kiosk', addressLine: '1 Market Road', city: 'Pune', state: 'Maharashtra', pincode: '411001' }).expect(403);
    const k = await api().post(`/api/orgs/${orgId}/kiosks`).set(owner.auth).send({ name: 'Test Kiosk', addressLine: '1 Market Road', city: 'Pune', state: 'Maharashtra', pincode: '411001' }).expect(201);
    kioskId = k.body.id;
    expect(k.body.status).toBe('PENDING');
  });
  it('refuses an expired calibration and duplicate serials', async () => {
    await api().post(`/api/kiosks/${kioskId}/devices`).set(owner.auth).send({ ...DEVICE('BP_MONITOR', 'OLD-1'), calibratedAt: new Date(Date.now() - 400 * DAY).toISOString(), calibrationDueAt: new Date(Date.now() - DAY).toISOString() }).expect(400);
    for (const [t, s] of [['BP_MONITOR', 'BP-1'], ['PULSE_OXIMETER', 'OX-1'], ['WEIGHING_SCALE', 'WS-1'], ['STADIOMETER', 'HT-1'], ['GLUCOMETER', 'GL-1']]) {
      const d = await api().post(`/api/kiosks/${kioskId}/devices`).set(owner.auth).send(DEVICE(t!, s!)).expect(201);
      devices[t!] = d.body.id;
    }
    await api().post(`/api/kiosks/${kioskId}/devices`).set(owner.auth).send(DEVICE('BP_MONITOR', 'BP-1')).expect(409);
    await api().post(`/api/kiosks/${kioskId}/devices`).set(outsider.auth).send(DEVICE('BP_MONITOR', 'BP-9')).expect(404);
  });
  it('can’t be used before approval; only admins approve', async () => {
    await api().post('/api/kiosk/sessions').set(staff.auth).send({ kioskId, card: token, memberConsent: true, adultConfirmed: true }).expect(403);
    await api().patch(`/api/admin/kiosks/${kioskId}`).set(support.auth).send({ status: 'ACTIVE' }).expect(403);
    await api().patch(`/api/admin/kiosks/${kioskId}`).set(admin.auth).send({ status: 'SUSPENDED' }).expect(400);
    await api().patch(`/api/admin/kiosks/${kioskId}`).set(admin.auth).send({ status: 'ACTIVE' }).expect(200);
  });
});

let sessionId: string;
describe('screening visit', () => {
  it('requires the member’s consent and an adult', async () => {
    await api().post('/api/kiosk/sessions').set(staff.auth).send({ kioskId, card: token, memberConsent: false, adultConfirmed: true }).expect(400);
    await api().post('/api/kiosk/sessions').set(staff.auth).send({ kioskId, card: token, memberConsent: true, adultConfirmed: false }).expect(400);
  });
  it('doesn’t reveal anything for an unknown card, and other operators can’t use the kiosk', async () => {
    await api().post('/api/kiosk/sessions').set(staff.auth).send({ kioskId, card: 'not-a-real-card-token', memberConsent: true, adultConfirmed: true }).expect(404);
    await api().post('/api/kiosk/sessions').set(outsider.auth).send({ kioskId, card: token, memberConsent: true, adultConfirmed: true }).expect(404);
  });
  it('starts from the card, shows only a masked name and records consent', async () => {
    const s = await api().post('/api/kiosk/sessions').set(staff.auth).send({ kioskId, card: cardNumber, memberConsent: true, adultConfirmed: true }).expect(201);
    sessionId = s.body.id;
    expect(s.body.holder).not.toContain('Kulkarni');
    expect(JSON.stringify(s.body)).not.toMatch(/email|phone/i);
    const c = await prisma.consentRecord.findFirst({ where: { userId: member.user.id, purpose: 'KIOSK_SCREENING' } });
    expect(c?.granted).toBe(true);
    // Scanning again returns the same open visit.
    const again = await api().post('/api/kiosk/sessions').set(staff.auth).send({ kioskId, card: token, memberConsent: true, adultConfirmed: true }).expect(201);
    expect(again.body.id).toBe(sessionId);
    // A camera scan sends the whole card link; the token is taken from it.
    const viaLink = await api().post('/api/kiosk/sessions').set(staff.auth).send({ kioskId, card: `https://www.hnw.one/membership/qr-verification?t=${token}`, memberConsent: true, adultConfirmed: true }).expect(201);
    expect(viaLink.body.id).toBe(sessionId);
  });
  it('refuses readings until the device passes today’s check', async () => {
    const r = await api().post(`/api/kiosk/sessions/${sessionId}/measurements`).set(staff.auth).send({ deviceId: devices.BP_MONITOR, values: { type: 'BLOOD_PRESSURE', systolic: 150, diastolic: 95, pulse: 78 } }).expect(400);
    expect(r.body.message).toMatch(/check not done/);
    await api().post(`/api/kiosk-devices/${devices.BP_MONITOR}/checks`).set(staff.auth).send({ result: 'FAIL' }).expect(400);
    await api().post(`/api/kiosk-devices/${devices.BP_MONITOR}/checks`).set(staff.auth).send({ result: 'FAIL', note: 'Cuff leaking air' }).expect(201);
    const f = await api().post(`/api/kiosk/sessions/${sessionId}/measurements`).set(staff.auth).send({ deviceId: devices.BP_MONITOR, values: { type: 'BLOOD_PRESSURE', systolic: 150, diastolic: 95, pulse: 78 } }).expect(400);
    expect(f.body.message).toMatch(/failed today/);
    for (const id of Object.values(devices)) await api().post(`/api/kiosk-devices/${id}/checks`).set(staff.auth).send({ result: 'PASS' }).expect(201);
  });
  it('refuses the wrong device and implausible values', async () => {
    await api().post(`/api/kiosk/sessions/${sessionId}/measurements`).set(staff.auth).send({ deviceId: devices.PULSE_OXIMETER, values: { type: 'BLOOD_PRESSURE', systolic: 150, diastolic: 95, pulse: 78 } }).expect(400);
    await api().post(`/api/kiosk/sessions/${sessionId}/measurements`).set(staff.auth).send({ deviceId: devices.PULSE_OXIMETER, values: { type: 'SPO2', spo2: 40, pulse: 78 } }).expect(400);
  });
  it('flags readings against screening ranges, saves weight to wellness, and works out BMI', async () => {
    const bp = await api().post(`/api/kiosk/sessions/${sessionId}/measurements`).set(staff.auth).send({ deviceId: devices.BP_MONITOR, values: { type: 'BLOOD_PRESSURE', systolic: 150, diastolic: 95, pulse: 78 } }).expect(201);
    expect(bp.body).toMatchObject({ flag: 'ATTENTION', display: '150/95 mmHg · pulse 78' });
    await api().post(`/api/kiosk/sessions/${sessionId}/measurements`).set(staff.auth).send({ deviceId: devices.WEIGHING_SCALE, values: { type: 'WEIGHT', kg: 80 } }).expect(201);
    await api().post(`/api/kiosk/sessions/${sessionId}/measurements`).set(staff.auth).send({ deviceId: devices.STADIOMETER, values: { type: 'HEIGHT', cm: 170 } }).expect(201);
    const s = await api().get(`/api/kiosk/sessions/${sessionId}`).set(staff.auth).expect(200);
    expect(s.body.bmi).toMatchObject({ bmi: 27.7, flag: 'ATTENTION' });
    expect(s.body.suggestion).toMatchObject({ urgency: 'SOON', specialty: 'general-medicine' });
    expect(await prisma.bodyMeasurement.count({ where: { userId: member.user.id, source: 'KIOSK' } })).toBe(1);
    // Values are encrypted at rest.
    const row = await prisma.kioskMeasurement.findFirstOrThrow({ where: { sessionId, type: 'BLOOD_PRESSURE' } });
    expect(row.valuesCipher).not.toContain('150');
    await api().get(`/api/kiosk/sessions/${sessionId}`).set(outsider.auth).expect(404);
  });
  it('suggests a doctor without booking, and notifies the member', async () => {
    await api().post(`/api/kiosk/sessions/${sessionId}/referral`).set(staff.auth).send({ specialty: 'general-medicine', urgency: 'SOON', note: 'BP high on one reading' }).expect(201);
    await api().post(`/api/kiosk/sessions/${sessionId}/referral`).set(staff.auth).send({ specialty: 'general-medicine', urgency: 'SOON' }).expect(409);
    const n = await prisma.notification.findFirst({ where: { userId: member.user.id, title: { contains: 'Doctor suggested' } } });
    expect(n?.body).toMatch(/You choose where and when/);
  });
  it('pays one flat fee per member per kiosk per day, posted to the ledger', async () => {
    const done = await api().post(`/api/kiosk/sessions/${sessionId}/complete`).set(staff.auth).expect(201);
    expect(done.body.status).toBe('COMPLETED');
    await api().post(`/api/kiosk/sessions/${sessionId}/complete`).set(staff.auth).expect(400);
    const again = await api().post('/api/kiosk/sessions').set(staff.auth).send({ kioskId, card: token, memberConsent: true, adultConfirmed: true }).expect(201);
    await api().post(`/api/kiosk/sessions/${again.body.id}/measurements`).set(staff.auth).send({ deviceId: devices.PULSE_OXIMETER, values: { type: 'SPO2', spo2: 98, pulse: 70 } }).expect(201);
    await api().post(`/api/kiosk/sessions/${again.body.id}/complete`).set(staff.auth).expect(201);
    const fees = await prisma.kioskSession.findMany({ where: { userId: member.user.id }, select: { feePaise: true } });
    expect(fees.map((f) => f.feePaise).sort()).toEqual([0, 2000]);
    const e = await prisma.ledgerEntry.aggregate({ where: { account: 'LIABILITY:PROVIDER_PAYABLE', orgId }, _sum: { creditPaise: true } });
    expect(e._sum.creditPaise).toBe(2000);
  });
  it('requires emergency advice before closing a visit with an urgent reading', async () => {
    const s = await api().post('/api/kiosk/sessions').set(staff.auth).send({ kioskId, card: (await prisma.membership.findFirstOrThrow({ where: { userId: member2.user.id } })).verifyToken, memberConsent: true, adultConfirmed: true }).expect(201);
    const r = await api().post(`/api/kiosk/sessions/${s.body.id}/measurements`).set(staff.auth).send({ deviceId: devices.PULSE_OXIMETER, values: { type: 'SPO2', spo2: 88, pulse: 110 } }).expect(201);
    expect(r.body.flag).toBe('URGENT');
    await api().post(`/api/kiosk/sessions/${s.body.id}/complete`).set(staff.auth).expect(400);
    await api().post(`/api/kiosk/sessions/${s.body.id}/referral`).set(staff.auth).send({ specialty: 'general-medicine', urgency: 'SOON' }).expect(400);
    await api().post(`/api/kiosk/sessions/${s.body.id}/referral`).set(staff.auth).send({ specialty: 'general-medicine', urgency: 'URGENT' }).expect(201);
    await api().post(`/api/kiosk/sessions/${s.body.id}/complete`).set(staff.auth).expect(201);
    const n = await prisma.notification.findFirst({ where: { userId: member2.user.id, title: { contains: 'urgent' } } });
    expect(n?.body).toMatch(/108/);
  });
  it('lets only the member see their readings later', async () => {
    const v = await api().get('/api/kiosk/my-visits').set(member.auth).expect(200);
    expect(v.body.visits).toHaveLength(2);
    expect(v.body.visits.find((x: { referral: unknown }) => x.referral).referral).toMatchObject({ urgency: 'SOON', note: 'BP high on one reading' });
    const other = await api().get('/api/kiosk/my-visits').set(member2.auth).expect(200);
    expect(other.body.visits).toHaveLength(1);
  });
});

describe('membership sale', () => {
  let code: string;
  it('sells a membership and returns the activation code once', async () => {
    const r = await api().post('/api/kiosk/sales').set(staff.auth).send({ kioskId, tier: 'SILVER', buyerName: 'Neha Joshi', buyerPhone: '9876500001', idempotencyKey: 'sale-test-0001', buyerConsent: true }).expect(201);
    code = r.body.activationCode;
    expect(code).toMatch(/^HNWG-/);
    expect(r.body.totalPaise).toBe(2_358_82);
    await api().post('/api/kiosk/sales').set(staff.auth).send({ kioskId, tier: 'SILVER', buyerName: 'Neha Joshi', buyerPhone: '9876500001', idempotencyKey: 'sale-test-0001', buyerConsent: true }).expect(409);
    const list = await api().get(`/api/orgs/${orgId}/kiosk/sales`).set(owner.auth).expect(200);
    expect(JSON.stringify(list.body)).not.toContain(code);
    expect(list.body[0]).toMatchObject({ buyerMasked: '••••••0001', commissionPaise: 199_90 });
  });
  it('a failed payment sells nothing', async () => {
    await api().post('/api/kiosk/sales').set(staff.auth).send({ kioskId, tier: 'SILVER', buyerName: 'X Y', buyerPhone: '9876500002', idempotencyKey: 'sale-test-0002', buyerConsent: true, simulateFailure: true }).expect(400);
    expect(await prisma.kioskSale.count()).toBe(1);
  });
  it('the buyer activates it in the app, with no sponsor shown', async () => {
    const r = await api().post('/api/vouchers/redeem').set(buyer.auth).send({ code, holderName: 'Neha Joshi', city: 'Pune' }).expect(200);
    expect(r.body.sponsorName).toBeNull();
  });
});

describe('earnings, maintenance and admin', () => {
  it('shows earnings to admins of the operator only', async () => {
    await api().get(`/api/orgs/${orgId}/kiosk/earnings`).set(staff.auth).expect(403);
    const e = await api().get(`/api/orgs/${orgId}/kiosk/earnings`).set(owner.auth).expect(200);
    expect(e.body.totals.balancePaise).toBe(2000 + 199_90 + 2000);
    expect(e.body.note).toMatch(/Nothing you earn depends on suggesting doctors/);
  });
  it('raises a ticket and can take a device out of service', async () => {
    const t = await api().post('/api/kiosk/tickets').set(staff.auth).send({ kioskId, deviceId: devices.GLUCOMETER, category: 'DEVICE_FAULT', description: 'Strip port not reading strips', takeOutOfService: true }).expect(201);
    const d = await prisma.kioskDevice.findUniqueOrThrow({ where: { id: devices.GLUCOMETER } });
    expect(d.status).toBe('OUT_OF_SERVICE');
    await api().patch(`/api/kiosk/tickets/${t.body.id}`).set(staff.auth).send({ status: 'RESOLVED' }).expect(400);
    await api().patch(`/api/kiosk/tickets/${t.body.id}`).set(staff.auth).send({ status: 'RESOLVED', resolution: 'Replaced the device' }).expect(200);
  });
  it('lets admins set fees and record a payout with TDS', async () => {
    await api().put('/api/admin/kiosks/fees').set(owner.auth).send({ sessionFeePaise: 3000, saleCommissionBps: 1200, tdsBps: 200 }).expect(403);
    await api().put('/api/admin/kiosks/fees').set(admin.auth).send({ sessionFeePaise: 3000, saleCommissionBps: 1200, tdsBps: 200 }).expect(200);
    const p = await api().post(`/api/admin/kiosks/operators/${orgId}/payout`).set(admin.auth).send({}).expect(201);
    expect(p.body).toMatchObject({ grossPaise: 23_990, tdsPaise: 480, netPaise: 23_510 });
    await api().post(`/api/admin/kiosks/operators/${orgId}/payout`).set(admin.auth).send({}).expect(400);
    await api().post(`/api/admin/kiosks/operators/${otherOrgId}/payout`).set(admin.auth).send({}).expect(400);
    const o = await api().get('/api/admin/kiosks').set(admin.auth).expect(200);
    expect(o.body.fees.sessionFeePaise).toBe(3000);
    expect(o.body.kiosks[0]).toMatchObject({ code: expect.stringMatching(/^HNW-KS-/), devices: 5 });
    await api().get('/api/admin/kiosks').set(support.auth).expect(403);
  });
  it('erases kiosk readings and suggestions when the member’s account is deleted', async () => {
    expect(await prisma.kioskMeasurement.count({ where: { userId: member2.user.id } })).toBe(1);
    const r = (await api().post('/api/me/deletion').set(member2.auth).send({ confirm: 'DELETE' }).expect(200)).body;
    await prisma.deletionRequest.update({ where: { id: r.id }, data: { scheduledFor: new Date(Date.now() - 1000) } });
    await api().post('/api/admin/privacy/deletions/process').set(admin.auth).expect(200);
    expect(await prisma.kioskMeasurement.count({ where: { userId: member2.user.id } })).toBe(0);
    expect(await prisma.kioskReferral.count({ where: { userId: member2.user.id } })).toBe(0);
    const s = await prisma.kioskSession.findFirstOrThrow({ where: { userId: member2.user.id } });
    expect(s.holderMasked).toBe('Deleted account');
  });
});
