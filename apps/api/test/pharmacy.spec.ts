import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { addMember, createApp, makeProfessional, makeUser, makeVerifiedOrg, prisma, resetDb } from './helpers';
import { encryptJson } from '../src/common/crypto';
import { ACCOUNTS } from '../src/finance/ledger.service';

let app: INestApplication;
const api = () => request(app.getHttpServer());
type U = Awaited<ReturnType<typeof makeUser>>;
const DAY = 86_400_000;
let k = 0;
const idem = () => `ph-${Date.now()}-${++k}`;
const PDF = Buffer.from('%PDF-1.4\n% test prescription\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n').toString('base64');

let owner: U, pharmacist: U, counter: U, otherOwner: U, member: U, member2: U, support: U, admin: U;
let orgId: string, otherOrgId: string;
const med: Record<string, string> = {};
const prod: Record<string, string> = {};
let addressId: string, address2Id: string, farAddressId: string;

async function medicine(name: string, schedule: 'OTC' | 'H' | 'H1' | 'X', category = 'Pain & fever', generic = name, mrp = 10000) {
  const m = await prisma.medicine.create({ data: { name, genericName: generic, strength: '500 mg', form: 'TABLET', packSize: '10 tablets', manufacturer: 'Test Labs', schedule, category, mrpPaise: mrp } });
  med[name] = m.id;
  return m;
}
async function address(userId: string, pincode: string) {
  return (await prisma.address.create({ data: { userId, label: 'Home', linesCipher: encryptJson({ line1: '1 Test Lane' }), city: 'Pune', state: 'Maharashtra', pincode } })).id;
}
async function addProduct(name: string, price = 9000, mrp = 10000) {
  const r = await api().post(`/api/orgs/${orgId}/pharmacy/products`).set(owner.auth).send({ medicineId: med[name], pricePaise: price, mrpPaise: mrp });
  expect(r.status).toBe(201);
  prod[name] = r.body.id;
  return r.body.id as string;
}
async function stock(name: string, qty: number, days = 400, batchNo = `B-${++k}`) {
  const r = await api().post(`/api/orgs/${orgId}/pharmacy/batches`).set(counter.auth).send({ productId: prod[name], batchNo, expiresOn: new Date(Date.now() + days * DAY).toISOString(), qty });
  expect(r.status).toBe(201);
  return r.body.id as string;
}
const onHand = async (name: string) => (await prisma.stockBatch.aggregate({ where: { productId: prod[name] }, _sum: { qtyOnHand: true } }))._sum.qtyOnHand ?? 0;
async function order(u: U, lines: Array<[string, number]>, extra: Record<string, unknown> = {}) {
  await api().delete('/api/pharmacy/cart').set(u.auth);
  for (const [name, qty] of lines) expect((await api().post('/api/pharmacy/cart').set(u.auth).send({ productId: prod[name], qty })).status).toBe(200);
  return api().post('/api/pharmacy/orders').set(u.auth).send({ mode: 'HOME_DELIVERY', addressId: u === member ? addressId : address2Id, patientName: 'Kavya Rao', phone: '9876543210', idempotencyKey: idem(), ...extra });
}
async function balanced() {
  const t = await prisma.ledgerEntry.aggregate({ _sum: { debitPaise: true, creditPaise: true } });
  expect(t._sum.debitPaise).toBe(t._sum.creditPaise);
}
async function uploadRx(u: U) {
  const r = await api().post('/api/pharmacy/rx/upload').set(u.auth).send({ doctorName: 'Dr Sunita Rao', doctorRegNo: 'MMC-123', issuedOn: new Date(Date.now() - 2 * DAY).toISOString(), patientName: 'Kavya Rao', file: { name: 'rx.pdf', mime: 'application/pdf', base64: PDF } });
  expect(r.status).toBe(201);
  return r.body.id as string;
}

beforeAll(async () => {
  app = await createApp();
  await resetDb();
  owner = await makeUser(app, { name: 'Pharmacy Owner' });
  orgId = (await makeVerifiedOrg(owner.user.id, 'PHARMACY', { name: 'Test Pharmacy', city: 'Pune' })).id;
  await prisma.organization.update({ where: { id: orgId }, data: { platformFeeBps: 800 } });
  await prisma.pharmacyProfile.create({ data: { orgId, servicePincodes: ['411001', '411045'], homeDelivery: true, storePickup: true } });
  pharmacist = await makeUser(app, { name: 'Pharmacist Priya' });
  counter = await makeUser(app, { name: 'Counter Staff' });
  await addMember(orgId, pharmacist.user.id, 'STAFF');
  await addMember(orgId, counter.user.id, 'STAFF');
  const ph = await makeProfessional(orgId, 'PHARMACIST');
  await prisma.professional.update({ where: { id: ph.id }, data: { userId: pharmacist.user.id, fullName: 'Priya Kulkarni' } });
  otherOwner = await makeUser(app);
  otherOrgId = (await makeVerifiedOrg(otherOwner.user.id, 'PHARMACY', { name: 'Other Pharmacy' })).id;
  await prisma.pharmacyProfile.create({ data: { orgId: otherOrgId, servicePincodes: [] } });
  member = await makeUser(app, { name: 'Kavya Rao' });
  member2 = await makeUser(app, { name: 'Second Member' });
  support = await makeUser(app, { role: 'SUPPORT_AGENT' });
  admin = await makeUser(app, { role: 'PLATFORM_ADMIN' });
  addressId = await address(member.user.id, '411045');
  farAddressId = await address(member.user.id, '560001');
  address2Id = await address(member2.user.id, '411001');
  await medicine('Paracetamol', 'OTC');
  await medicine('Feverfree', 'OTC', 'Pain & fever', 'Paracetamol', 8000);
  await medicine('Amoxicillin', 'H', 'Antibiotics');
  await medicine('Cefixime', 'H1', 'Antibiotics');
  await medicine('Methylphenidate', 'X');
  await medicine('Vitamin C', 'OTC', 'Vitamins & supplements');
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

describe('catalogue and stock', () => {
  it('pharmacy admins list medicines within MRP; Schedule X is refused; staff cannot set prices', async () => {
    expect((await api().post(`/api/orgs/${orgId}/pharmacy/products`).set(owner.auth).send({ medicineId: med.Paracetamol, pricePaise: 12000, mrpPaise: 10000 })).status).toBe(400);
    expect((await api().post(`/api/orgs/${orgId}/pharmacy/products`).set(owner.auth).send({ medicineId: med.Methylphenidate, pricePaise: 9000, mrpPaise: 10000 })).status).toBe(400);
    expect((await api().post(`/api/orgs/${orgId}/pharmacy/products`).set(counter.auth).send({ medicineId: med.Paracetamol, pricePaise: 9000, mrpPaise: 10000 })).status).toBe(403);
    for (const n of ['Paracetamol', 'Feverfree', 'Amoxicillin', 'Cefixime', 'Vitamin C']) await addProduct(n, n === 'Feverfree' ? 7000 : 9000, n === 'Feverfree' ? 8000 : 10000);
    expect((await api().post(`/api/orgs/${orgId}/pharmacy/products`).set(owner.auth).send({ medicineId: med.Paracetamol, pricePaise: 9000, mrpPaise: 10000 })).status).toBe(409);
  });

  it('receives batches; expired batches are refused; short-dated stock is not sellable', async () => {
    const bad = await api().post(`/api/orgs/${orgId}/pharmacy/batches`).set(counter.auth).send({ productId: prod.Paracetamol, batchNo: 'OLD1', expiresOn: '2020-01-01', qty: 5 });
    expect(bad.status).toBe(400);
    await stock('Paracetamol', 5, 10, 'SHORT1');
    await stock('Paracetamol', 30);
    await stock('Feverfree', 20);
    await stock('Amoxicillin', 20);
    await stock('Cefixime', 10);
    await stock('Vitamin C', 3);
    const list = await api().get(`/api/orgs/${orgId}/pharmacy/products`).set(counter.auth);
    const p = list.body.find((x: { id: string }) => x.id === prod.Paracetamol);
    expect(p.onHand).toBe(35);
    expect(p.stock).toBe(30);
    expect(p.batches.find((b: { batchNo: string }) => b.batchNo === 'SHORT1').shortDated).toBe(true);
    expect((await api().get(`/api/orgs/${orgId}/pharmacy/products`).set(otherOwner.auth)).status).toBe(404);
  });

  it('public search shows the lowest in-stock price, prescription flags and brand alternatives', async () => {
    const s = await api().get('/api/pharmacy/medicines?q=parac');
    expect(s.status).toBe(200);
    const para = s.body.items.find((m: { id: string }) => m.id === med.Paracetamol);
    expect(para.fromPaise).toBe(9000);
    expect(para.rxRequired).toBe(false);
    const amox = (await api().get(`/api/pharmacy/medicines/${med.Amoxicillin}`)).body;
    expect(amox.rxRequired).toBe(true);
    expect(amox.offers[0].org.id).toBe(orgId);
    const g = await api().get(`/api/pharmacy/medicines/${med.Paracetamol}/generics`);
    expect(g.body.items.map((x: { name: string }) => x.name)).toEqual(['Feverfree', 'Paracetamol']);
    const stores = await api().get('/api/pharmacy/stores?pincode=411045');
    expect(stores.body.find((x: { id: string }) => x.id === orgId).deliversHere).toBe(true);
  });
});

describe('cart and checkout', () => {
  it('a cart holds one pharmacy; another pharmacy asks before replacing', async () => {
    await prisma.pharmacyProduct.create({ data: { orgId: otherOrgId, medicineId: med['Vitamin C'], pricePaise: 5000, mrpPaise: 10000 } });
    const other = await prisma.pharmacyProduct.findFirstOrThrow({ where: { orgId: otherOrgId } });
    await prisma.stockBatch.create({ data: { productId: other.id, batchNo: 'O1', expiresOn: new Date(Date.now() + 300 * DAY), qtyOnHand: 10 } });
    expect((await api().post('/api/pharmacy/cart').set(member.auth).send({ productId: prod.Paracetamol, qty: 1 })).status).toBe(200);
    const clash = await api().post('/api/pharmacy/cart').set(member.auth).send({ productId: other.id, qty: 1 });
    expect(clash.status).toBe(409);
    expect(clash.body.code).toBe('DIFFERENT_PHARMACY');
    const replaced = await api().post('/api/pharmacy/cart').set(member.auth).send({ productId: other.id, qty: 1, replaceCart: true });
    expect(replaced.body.lines).toHaveLength(1);
    expect(replaced.body.org.id).toBe(otherOrgId);
    await api().delete('/api/pharmacy/cart').set(member.auth);
  });

  it('OTC order: delivery area checked, stock taken first-expiry-first-out from sellable batches, money held', async () => {
    await api().post('/api/pharmacy/cart').set(member.auth).send({ productId: prod.Paracetamol, qty: 2 });
    const far = await api().post('/api/pharmacy/orders').set(member.auth).send({ mode: 'HOME_DELIVERY', addressId: farAddressId, patientName: 'Kavya Rao', phone: '9876543210', idempotencyKey: idem() });
    expect(far.status).toBe(400);
    expect(far.body.message).toMatch(/does not deliver to 560001/);
    const before = await onHand('Paracetamol');
    const r = await order(member, [['Paracetamol', 2]]);
    expect(r.status).toBe(201);
    expect(r.body.status).toBe('PLACED');
    expect(r.body.rxStatus).toBe('NOT_REQUIRED');
    expect(await onHand('Paracetamol')).toBe(before - 2);
    const short = await prisma.stockBatch.findFirstOrThrow({ where: { productId: prod.Paracetamol, batchNo: 'SHORT1' } });
    expect(short.qtyOnHand).toBe(5);
    expect((await api().get('/api/pharmacy/cart').set(member.auth)).body.lines).toHaveLength(0);
    const held = await prisma.ledgerEntry.aggregate({ where: { account: ACCOUNTS.CUSTOMER_FUNDS_HELD, orgId }, _sum: { creditPaise: true } });
    expect(held._sum.creditPaise).toBe(r.body.totalPaise);
    await balanced();
  });

  it('prescription medicines need a prescription and the member’s consent to share it', async () => {
    const none = await order(member, [['Amoxicillin', 1]]);
    expect(none.status).toBe(400);
    expect(none.body.code).toBe('RX_REQUIRED');
    const rxId = await uploadRx(member);
    const noConsent = await api().post('/api/pharmacy/orders').set(member.auth).send({ mode: 'HOME_DELIVERY', addressId, patientName: 'Kavya Rao', phone: '9876543210', rxId, idempotencyKey: idem() });
    expect(noConsent.status).toBe(400);
    const other = await order(member2, [['Amoxicillin', 1]], { rxId, rxConsent: true });
    expect(other.status).toBe(400);
  });

  it('two members racing for the last units: one gets them, the other is told it sold out', async () => {
    const before = await onHand('Vitamin C');
    expect(before).toBe(3);
    await api().delete('/api/pharmacy/cart').set(member.auth);
    await api().delete('/api/pharmacy/cart').set(member2.auth);
    await api().post('/api/pharmacy/cart').set(member.auth).send({ productId: prod['Vitamin C'], qty: 2 });
    await api().post('/api/pharmacy/cart').set(member2.auth).send({ productId: prod['Vitamin C'], qty: 2 });
    const body = (a: string) => ({ mode: 'HOME_DELIVERY', addressId: a, patientName: 'X Y', phone: '9876543210', idempotencyKey: idem() });
    const [a, b] = await Promise.all([api().post('/api/pharmacy/orders').set(member.auth).send(body(addressId)), api().post('/api/pharmacy/orders').set(member2.auth).send(body(address2Id))]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect(await onHand('Vitamin C')).toBe(1);
    await api().delete('/api/pharmacy/cart').set(member.auth);
    await api().delete('/api/pharmacy/cart').set(member2.auth);
    await balanced();
  });

  it('paused sales stop checkout; only administrators change the settings', async () => {
    const s = { defaultCommissionBps: 800, deliveryFeePaise: 0, freeDeliveryAbovePaise: 0, salesEnabled: false };
    expect((await api().put('/api/admin/pharmacy/settings').set(support.auth).send(s)).status).toBe(403);
    expect((await api().put('/api/admin/pharmacy/settings').set(admin.auth).send(s)).status).toBe(200);
    expect((await order(member, [['Paracetamol', 1]])).status).toBe(403);
    expect((await api().put('/api/admin/pharmacy/settings').set(admin.auth).send({ ...s, salesEnabled: true })).status).toBe(200);
    await api().delete('/api/pharmacy/cart').set(member.auth);
  });
});

describe('pharmacist check, fulfilment and hand-over', () => {
  let orderId: string;
  let total: number;
  it('only the registered pharmacist approves a prescription; staff cannot accept before it is checked', async () => {
    const rxId = await uploadRx(member);
    const r = await order(member, [['Cefixime', 1], ['Paracetamol', 1]], { rxId, rxConsent: true });
    expect(r.status).toBe(201);
    expect(r.body.rxStatus).toBe('PENDING');
    orderId = r.body.id;
    total = r.body.totalPaise;
    expect((await api().post(`/api/pharmacy/staff/orders/${orderId}/accept`).set(counter.auth)).status).toBe(400);
    expect((await api().post(`/api/pharmacy/staff/orders/${orderId}/rx-review`).set(counter.auth).send({ decision: 'APPROVED', attest: true })).status).toBe(403);
    expect((await api().post(`/api/pharmacy/staff/orders/${orderId}/rx-review`).set(pharmacist.auth).send({ decision: 'APPROVED' })).status).toBe(400);
    const ok = await api().post(`/api/pharmacy/staff/orders/${orderId}/rx-review`).set(pharmacist.auth).send({ decision: 'APPROVED', attest: true });
    expect(ok.status).toBe(200);
    expect((await prisma.pharmacyOrder.findUniqueOrThrow({ where: { id: orderId } })).status).toBe('CONFIRMED');
    // The pharmacy can open the prescription file; the access is logged.
    const file = await api().get(`/api/pharmacy/rx/${rxId}/file`).set(pharmacist.auth);
    expect(file.status).toBe(200);
    expect(await prisma.auditEvent.count({ where: { action: 'pharmacy.rx_viewed', orgId } })).toBe(1);
    expect((await api().get(`/api/pharmacy/rx/${rxId}/file`).set(otherOwner.auth)).status).toBe(404);
  });

  it('packs, dispatches with a rider and hands over only with the member’s code; the pharmacy is then paid net of 8%', async () => {
    expect((await api().post(`/api/pharmacy/staff/orders/${orderId}/pack`).set(counter.auth)).status).toBe(200);
    expect((await api().post(`/api/pharmacy/staff/orders/${orderId}/dispatch`).set(counter.auth).send({})).status).toBe(400);
    expect((await api().post(`/api/pharmacy/staff/orders/${orderId}/dispatch`).set(counter.auth).send({ riderName: 'Ravi', riderPhone: '9822012345' })).status).toBe(200);
    const mine = await api().get(`/api/pharmacy/orders/${orderId}`).set(member.auth);
    expect(mine.body.otp).toMatch(/^\d{4}$/);
    expect(mine.body.rider.name).toBe('Ravi');
    const staffView = await api().get(`/api/pharmacy/staff/orders/${orderId}`).set(counter.auth);
    expect(staffView.body.otp).toBeNull();
    const wrong = mine.body.otp === '0000' ? '1111' : '0000';
    expect((await api().post(`/api/pharmacy/staff/orders/${orderId}/handover`).set(counter.auth).send({ otp: wrong })).status).toBe(400);
    expect((await api().post(`/api/pharmacy/staff/orders/${orderId}/handover`).set(counter.auth).send({ otp: mine.body.otp })).status).toBe(200);
    const payable = await prisma.ledgerEntry.aggregate({ where: { account: ACCOUNTS.PROVIDER_PAYABLE, orgId }, _sum: { creditPaise: true } });
    const fee = Math.round(total * 0.08);
    expect(payable._sum.creditPaise).toBe(total - fee - Math.round(fee * 0.18));
    await balanced();
  });

  it('keeps the Schedule H1 register for the pharmacy only, and logs who viewed it', async () => {
    const rep = await api().get(`/api/orgs/${orgId}/pharmacy/reports`).set(owner.auth);
    expect(rep.status).toBe(200);
    expect(rep.body.h1Register).toHaveLength(1);
    expect(rep.body.h1Register[0]).toMatchObject({ patient: 'Kavya Rao', prescriber: 'Dr Sunita Rao (MMC-123)', qty: 1 });
    expect(await prisma.auditEvent.count({ where: { action: 'pharmacy.h1_register_viewed', orgId } })).toBe(1);
    expect((await api().get(`/api/orgs/${orgId}/pharmacy/reports`).set(counter.auth)).status).toBe(403);
    const sup = await api().get(`/api/orgs/${orgId}/pharmacy/reports`).set(support.auth);
    expect(sup.body.h1Register).toEqual([]);
  });

  it('a rejected prescription refunds in full and puts the stock back', async () => {
    const rxId = await uploadRx(member);
    const before = await onHand('Amoxicillin');
    const r = await order(member, [['Amoxicillin', 2]], { rxId, rxConsent: true });
    expect(await onHand('Amoxicillin')).toBe(before - 2);
    const rej = await api().post(`/api/pharmacy/staff/orders/${r.body.id}/rx-review`).set(pharmacist.auth).send({ decision: 'REJECTED', note: 'Prescription is for a different patient', attest: true });
    expect(rej.status).toBe(200);
    const o = await prisma.pharmacyOrder.findUniqueOrThrow({ where: { id: r.body.id } });
    expect(o.status).toBe('REJECTED');
    expect(o.refundedPaise).toBe(o.totalPaise);
    expect(await onHand('Amoxicillin')).toBe(before);
    await balanced();
  });

  it('members cancel until packing; after that only the pharmacy can stop it', async () => {
    const a = await order(member, [['Paracetamol', 1]]);
    expect((await api().post(`/api/pharmacy/orders/${a.body.id}/cancel`).set(member2.auth).send({ reason: 'Not mine' })).status).toBe(404);
    expect((await api().post(`/api/pharmacy/orders/${a.body.id}/cancel`).set(member.auth).send({ reason: 'Ordered by mistake' })).status).toBe(200);
    const b = await order(member, [['Paracetamol', 1]]);
    await api().post(`/api/pharmacy/staff/orders/${b.body.id}/accept`).set(counter.auth);
    await api().post(`/api/pharmacy/staff/orders/${b.body.id}/pack`).set(counter.auth);
    expect((await api().post(`/api/pharmacy/orders/${b.body.id}/cancel`).set(member.auth).send({ reason: 'Too late' })).status).toBe(400);
    expect((await api().post(`/api/pharmacy/staff/orders/${b.body.id}/reject`).set(counter.auth).send({ reason: 'Customer phoned to cancel' })).status).toBe(200);
    await balanced();
  });

  it('a recalled batch is never sold and blocks packing of orders that hold it', async () => {
    const r = await order(member, [['Feverfree', 1]]);
    const batch = await prisma.stockBatch.findFirstOrThrow({ where: { productId: prod.Feverfree } });
    const rec = await api().post(`/api/pharmacy/batches/${batch.id}/recall`).set(counter.auth).send({ reason: 'Manufacturer recall notice' });
    expect(rec.body.openOrdersWithBatch).toContain(r.body.code);
    await api().post(`/api/pharmacy/staff/orders/${r.body.id}/accept`).set(counter.auth);
    expect((await api().post(`/api/pharmacy/staff/orders/${r.body.id}/pack`).set(counter.auth)).status).toBe(400);
    await api().delete('/api/pharmacy/cart').set(member.auth);
    expect((await api().post('/api/pharmacy/cart').set(member.auth).send({ productId: prod.Feverfree, qty: 1 })).status).toBe(409);
  });
});

describe('returns, isolation, questions and admin', () => {
  let delivered: { id: string; items: Array<{ id: string; name: string }> };
  beforeAll(async () => {
    const rxId = await uploadRx(member);
    const r = await order(member, [['Paracetamol', 3], ['Amoxicillin', 1]], { rxId, rxConsent: true });
    const id = r.body.id;
    await api().post(`/api/pharmacy/staff/orders/${id}/rx-review`).set(pharmacist.auth).send({ decision: 'APPROVED', attest: true });
    await api().post(`/api/pharmacy/staff/orders/${id}/pack`).set(counter.auth);
    await api().post(`/api/pharmacy/staff/orders/${id}/dispatch`).set(counter.auth).send({ riderName: 'Ravi', riderPhone: '9822012345' });
    const otp = (await api().get(`/api/pharmacy/orders/${id}`).set(member.auth)).body.otp;
    await api().post(`/api/pharmacy/staff/orders/${id}/handover`).set(counter.auth).send({ otp });
    delivered = (await api().get(`/api/pharmacy/orders/${id}`).set(member.auth)).body;
  });

  it('prescription medicines come back only for a pharmacy fault; approved returns refund and restock unopened items', async () => {
    const amox = delivered.items.find((i) => i.name === 'Amoxicillin')!;
    const para = delivered.items.find((i) => i.name === 'Paracetamol')!;
    expect((await api().post(`/api/pharmacy/orders/${delivered.id}/returns`).set(member.auth).send({ items: [{ itemId: amox.id, qty: 1 }], reason: 'NOT_NEEDED' })).status).toBe(400);
    expect((await api().post(`/api/pharmacy/orders/${delivered.id}/returns`).set(member.auth).send({ items: [{ itemId: para.id, qty: 4 }], reason: 'NOT_NEEDED' })).status).toBe(400);
    const ret = await api().post(`/api/pharmacy/orders/${delivered.id}/returns`).set(member.auth).send({ items: [{ itemId: para.id, qty: 2 }], reason: 'NOT_NEEDED' });
    expect(ret.status).toBe(201);
    expect((await api().post(`/api/pharmacy/orders/${delivered.id}/returns`).set(member.auth).send({ items: [{ itemId: para.id, qty: 2 }], reason: 'NOT_NEEDED' })).status).toBe(400);
    const before = await onHand('Paracetamol');
    expect((await api().post(`/api/pharmacy/staff/returns/${ret.body.id}/decide`).set(counter.auth).send({ decision: 'APPROVED', restock: true })).status).toBe(200);
    expect(await onHand('Paracetamol')).toBe(before + 2);
    const o = await prisma.pharmacyOrder.findUniqueOrThrow({ where: { id: delivered.id } });
    expect(o.refundedPaise).toBe(ret.body.amountPaise);
    await balanced();
  });

  it('other pharmacies cannot open an order; HNW support sees progress but not the patient', async () => {
    expect((await api().get(`/api/pharmacy/staff/orders/${delivered.id}`).set(otherOwner.auth)).status).toBe(404);
    expect((await api().get(`/api/pharmacy/orders/${delivered.id}`).set(member2.auth)).status).toBe(404);
    const s = await api().get(`/api/pharmacy/staff/orders/${delivered.id}`).set(support.auth);
    expect(s.status).toBe(200);
    expect(s.body.delivery).toBeNull();
    expect(s.body.rx.patientName).toBe('Restricted');
    await api().get(`/api/pharmacy/staff/orders/${delivered.id}`).set(counter.auth);
    const log = await api().get(`/api/orgs/${orgId}/patient-access?days=30`).set(owner.auth);
    expect(log.body.events.some((e: { action: string; ref: string }) => e.action === 'pharmacy.order_viewed' && /^HNW-PO-/.test(e.ref))).toBe(true);
    expect(JSON.stringify(log.body)).not.toContain('Kavya');
  });

  it('only the pharmacist answers medicine questions', async () => {
    expect((await api().post('/api/pharmacy/questions').set(member.auth).send({ orgId, medicineId: med.Paracetamol, question: 'Can I take this with my blood pressure tablets?' })).status).toBe(201);
    const q = (await api().get(`/api/orgs/${orgId}/pharmacy/questions`).set(counter.auth)).body[0];
    expect(q.member).not.toBe('Kavya Rao');
    expect((await api().post(`/api/pharmacy/staff/questions/${q.id}/answer`).set(counter.auth).send({ answer: 'Yes, that is fine.' })).status).toBe(403);
    expect((await api().post(`/api/pharmacy/staff/questions/${q.id}/answer`).set(pharmacist.auth).send({ answer: 'Usually yes; check with your doctor.' })).status).toBe(200);
    const mine = await api().get('/api/pharmacy/questions').set(member.auth);
    expect(mine.body[0].answer.by).toBe('Priya Kulkarni');
    const enc = await prisma.pharmacistQuery.findFirstOrThrow({ where: { userId: member.user.id } });
    expect(enc.questionCipher).not.toContain('blood pressure');
  });

  it('refill reminders become due and notify once', async () => {
    const r = await api().post('/api/pharmacy/refills').set(member.auth).send({ medicineId: med.Paracetamol, everyDays: 30, startOn: new Date(Date.now() - DAY).toISOString() });
    expect(r.status).toBe(201);
    const list = await api().get('/api/pharmacy/refills').set(member.auth);
    expect(list.body[0].due).toBe(true);
    await api().get('/api/pharmacy/refills').set(member.auth);
    expect(await prisma.notification.count({ where: { userId: member.user.id, title: 'Time to refill' } })).toBe(1);
    await api().patch(`/api/pharmacy/refills/${r.body.id}`).set(member.auth).send({ action: 'refilled' });
    expect((await api().get('/api/pharmacy/refills').set(member.auth)).body[0].due).toBe(false);
  });

  it('administrators set each pharmacy’s commission; new orders use it, old ones keep theirs', async () => {
    expect((await api().patch(`/api/admin/pharmacies/${orgId}/commission`).set(support.auth).send({ commissionBps: 500, reason: 'Pilot rate' })).status).toBe(403);
    expect((await api().patch(`/api/admin/pharmacies/${orgId}/commission`).set(admin.auth).send({ commissionBps: 500, reason: 'Pilot rate' })).status).toBe(200);
    const r = await order(member, [['Paracetamol', 1]]);
    expect((await prisma.pharmacyOrder.findUniqueOrThrow({ where: { id: r.body.id } })).commissionBps).toBe(500);
    expect((await prisma.pharmacyOrder.findUniqueOrThrow({ where: { id: delivered.id } })).commissionBps).toBe(800);
    const list = await api().get('/api/admin/pharmacies').set(support.auth);
    expect(list.body.find((p: { id: string }) => p.id === orgId).commissionBps).toBe(500);
    expect(await prisma.auditEvent.count({ where: { action: 'pharmacy.commission_changed' } })).toBe(1);
  });

  it('any pharmacy can register: it starts on the default commission, and lists pharmacists linked to staff accounts', async () => {
    const u = await makeUser(app, { name: 'New Chemist' });
    const reg = await api().post('/api/providers').set(u.auth).send({ type: 'PHARMACY', legalName: 'New Chemist LLP', displayName: 'New Chemist', contactEmail: 'chemist@example.test', contactPhone: '9876543210', addressLine: '5 Market Road', city: 'Pune', state: 'Maharashtra', pincode: '411002' });
    expect(reg.status).toBe(201);
    const org = await prisma.organization.findUniqueOrThrow({ where: { id: reg.body.id }, include: { pharmacyProfile: true } });
    expect(org.platformFeeBps).toBe(800);
    expect(org.pharmacyProfile?.servicePincodes).toEqual(['411002']);
    expect((await api().post(`/api/orgs/${org.id}/professionals`).set(u.auth).send({ fullName: 'Some Nurse', role: 'NURSE' })).status).toBe(400);
    expect((await api().post(`/api/orgs/${org.id}/professionals`).set(u.auth).send({ fullName: 'Asha Pharmacist', role: 'PHARMACIST', accountEmail: member2.user.email })).status).toBe(400);
    const ok = await api().post(`/api/orgs/${org.id}/professionals`).set(u.auth).send({ fullName: 'New Chemist', role: 'PHARMACIST', registrationNumber: 'MSPC-1', accountEmail: u.user.email });
    expect(ok.status).toBe(201);
    expect(ok.body.userId).toBe(u.user.id);
    // Not verified yet, so no orders can be placed with it.
    expect((await api().get(`/api/pharmacy/stores/${org.id}`)).status).toBe(404);
  });
});
