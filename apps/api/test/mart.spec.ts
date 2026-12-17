import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { addMember, createApp, makeUser, makeVerifiedOrg, prisma, resetDb } from './helpers';
import { encryptJson } from '../src/common/crypto';
import { ACCOUNTS } from '../src/finance/ledger.service';

let app: INestApplication;
const api = () => request(app.getHttpServer());
type U = Awaited<ReturnType<typeof makeUser>>;
const DAY = 86_400_000;
let k = 0;
const idem = () => `mart-${Date.now()}-${++k}`;

let owner: U, staff: U, owner2: U, member: U, member2: U, support: U, admin: U;
let orgId: string, org2Id: string;
let addr: string, addr2: string, farAddr: string;
const P: Record<string, string> = {};

const base = (over: Record<string, unknown> = {}) => ({
  name: 'Bamboo Yoga Mat', brand: 'Test Brand', category: 'Yoga & recovery', description: 'A non-slip yoga mat with a carry strap. Good for daily practice.', unit: '1 unit',
  mrpPaise: 100000, pricePaise: 80000, gstRateBps: 1200, hsnCode: '9506', returnDays: 10, stock: 10, ...over,
});
async function product(org: string, u: U, key: string, over: Record<string, unknown> = {}) {
  const r = await api().post(`/api/orgs/${org}/mart/products`).set(u.auth).send(base(over));
  expect(r.status).toBe(201);
  P[key] = r.body.id;
  return r.body;
}
async function address(userId: string, state = 'Maharashtra', pincode = '411001') {
  return (await prisma.address.create({ data: { userId, label: 'Home', linesCipher: encryptJson({ line1: '1 Test Lane' }), city: 'Pune', state, pincode } })).id;
}
async function buy(u: U, lines: Array<[string, number]>, extra: Record<string, unknown> = {}) {
  await api().delete('/api/mart/cart').set(u.auth);
  for (const [key, qty] of lines) expect((await api().post('/api/mart/cart').set(u.auth).send({ productId: P[key], qty })).status).toBe(200);
  return api().post('/api/mart/checkout').set(u.auth).send({ addressId: u === member ? addr : addr2, idempotencyKey: idem(), ...extra });
}
async function balanced() {
  const t = await prisma.ledgerEntry.aggregate({ _sum: { debitPaise: true, creditPaise: true } });
  expect(t._sum.debitPaise).toBe(t._sum.creditPaise);
}
const held = async (org: string) => {
  const a = await prisma.ledgerEntry.aggregate({ where: { account: ACCOUNTS.CUSTOMER_FUNDS_HELD, orgId: org }, _sum: { creditPaise: true, debitPaise: true } });
  return (a._sum.creditPaise ?? 0) - (a._sum.debitPaise ?? 0);
};
async function ship(id: string, u: U = staff) {
  for (const step of ['accept', 'pack']) expect((await api().post(`/api/mart/seller/orders/${id}/${step}`).set(u.auth)).status).toBe(200);
  expect((await api().post(`/api/mart/seller/orders/${id}/ship`).set(u.auth).send({ courier: 'Test Couriers', trackingNo: 'TC123456' })).status).toBe(200);
}

beforeAll(async () => {
  app = await createApp();
  await resetDb();
  owner = await makeUser(app, { name: 'Seller Owner' });
  orgId = (await makeVerifiedOrg(owner.user.id, 'SELLER', { name: 'Test Wellness Store' })).id;
  await prisma.sellerProfile.create({ data: { orgId } });
  staff = await makeUser(app, { name: 'Seller Staff' });
  await addMember(orgId, staff.user.id, 'STAFF');
  owner2 = await makeUser(app);
  org2Id = (await makeVerifiedOrg(owner2.user.id, 'SELLER', { name: 'Second Store' })).id;
  await prisma.sellerProfile.create({ data: { orgId: org2Id, shipsTo: 'LISTED_STATES', states: ['Maharashtra'] } });
  member = await makeUser(app, { name: 'Kavya Rao' });
  member2 = await makeUser(app, { name: 'Second Member' });
  support = await makeUser(app, { role: 'SUPPORT_AGENT' });
  admin = await makeUser(app, { role: 'PLATFORM_ADMIN' });
  addr = await address(member.user.id);
  addr2 = await address(member2.user.id);
  farAddr = await address(member2.user.id, 'Kerala', '682016');
});
afterAll(async () => app.close());

describe('listing rules', () => {
  it('refuses health claims, medicines and food without FSSAI', async () => {
    const claim = await api().post(`/api/orgs/${orgId}/mart/products`).set(owner.auth).send(base({ description: 'This mat cures back pain and heals your spine within weeks.' }));
    expect(claim.status).toBe(400);
    expect(JSON.stringify(claim.body)).toMatch(/health claims/);
    expect((await api().post(`/api/orgs/${orgId}/mart/products`).set(owner.auth).send(base({ name: 'Paracetamol Tablets IP 500' }))).status).toBe(400);
    expect((await api().post(`/api/orgs/${orgId}/mart/products`).set(owner.auth).send(base({ pricePaise: 120000 }))).status).toBe(400);
    const food = base({ name: 'Roasted Makhana', category: 'Organic snacks & drinks', gstRateBps: 1200, hsnCode: '2008', returnDays: 0, shelfLifeMonths: 6, description: 'Slow-roasted fox nuts with Himalayan salt. A light tea-time snack.' });
    const r = await api().post(`/api/orgs/${orgId}/mart/products`).set(owner.auth).send(food);
    expect(r.status).toBe(400);
    expect(r.body.code).toBe('FSSAI_REQUIRED');
    await prisma.credential.create({ data: { orgId, type: 'FSSAI_LICENCE', number: 'FSSAI-1', issuingAuthority: 'FSSAI', status: 'VERIFIED', expiresAt: new Date(Date.now() + 400 * DAY) } });
    const ok = await api().post(`/api/orgs/${orgId}/mart/products`).set(owner.auth).send(food);
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({ store: 'ORGANIC', food: true });
    P.snack = ok.body.id;
  });

  it('only the seller’s own team can manage its catalogue', async () => {
    await product(orgId, staff, 'mat');
    await product(orgId, owner, 'roller', { name: 'Foam Roller', pricePaise: 50000, mrpPaise: 60000, stock: 1 });
    await product(org2Id, owner2, 'band', { name: 'Resistance Band Set', category: 'Fitness equipment', pricePaise: 70000, mrpPaise: 90000, hsnCode: '9506', gstRateBps: 1800 });
    expect((await api().post(`/api/orgs/${orgId}/mart/products`).set(owner2.auth).send(base())).status).toBe(404);
    expect((await api().put(`/api/orgs/${org2Id}/mart/products/${P.band}`).set(owner.auth).send(base())).status).toBe(404);
    expect((await api().post(`/api/orgs/${orgId}/mart/products`).set(support.auth).send(base())).status).toBe(404);
  });

  it('lists only live sellers’ products and supports search, filters and comparison', async () => {
    const pending = await makeUser(app);
    const pOrg = (await makeVerifiedOrg(pending.user.id, 'SELLER', { name: 'Unverified', verify: false })).id;
    await prisma.martProduct.create({ data: { orgId: pOrg, slug: 'hidden-x', name: 'Hidden Mat', brand: 'X', category: 'Yoga & recovery', store: 'FITNESS', description: 'x', unit: '1', mrpPaise: 100, pricePaise: 100, gstRateBps: 0, hsnCode: '9506', stock: 5 } });
    const all = await api().get('/api/mart/products?store=FITNESS');
    expect(all.body.items.map((i: { name: string }) => i.name)).not.toContain('Hidden Mat');
    expect(all.body.items.length).toBeGreaterThanOrEqual(3);
    const q = await api().get('/api/mart/products?q=roller');
    expect(q.body.items).toHaveLength(1);
    const cheap = await api().get('/api/mart/products?sort=price_asc');
    expect(cheap.body.items[0].pricePaise).toBeLessThanOrEqual(cheap.body.items[1].pricePaise);
    const cmp = await api().get(`/api/mart/compare?ids=${P.mat},${P.band},${P.roller},${P.snack},extra`);
    expect(cmp.body).toHaveLength(4);
    const d = await api().get(`/api/mart/products/${P.mat}`);
    expect(d.body).toMatchObject({ offPct: 20, inStock: true, seller: { displayName: 'Test Wellness Store' } });
    expect(d.body.returnPolicy).toMatch(/10 days/);
  });
});

describe('cart, coupons and checkout', () => {
  it('splits a multi-seller cart into one order per seller with one payment and a balanced ledger', async () => {
    const r = await buy(member, [['mat', 1], ['band', 2]]);
    expect(r.status).toBe(201);
    expect(r.body.orders).toHaveLength(2);
    expect(r.body.totalPaise).toBe(80000 + 140000);
    const orders = await prisma.martOrder.findMany({ where: { checkoutId: r.body.id } });
    expect(orders.map((o) => o.orgId).sort()).toEqual([orgId, org2Id].sort());
    expect(orders.every((o) => o.commissionBps === 1000 && o.tcsBps === 50 && o.tdsBps === 10)).toBe(true);
    expect((await prisma.martProduct.findUniqueOrThrow({ where: { id: P.band } })).stock).toBe(8);
    expect(await prisma.martCartItem.count({ where: { userId: member.user.id } })).toBe(0);
    expect(await held(orgId)).toBe(80000);
    await balanced();
    // Same idempotency key: no double charge.
    const again = await api().post('/api/mart/checkout').set(member.auth).send({ addressId: addr, idempotencyKey: 'fixed-key-1' });
    expect(again.status).toBe(400); // empty cart, nothing charged
  });

  it('applies seller and HNW coupons with the right funding and limits', async () => {
    await prisma.martCoupon.create({ data: { code: 'HNW10', title: 'HNW 10%', kind: 'PERCENT', value: 1000, minOrderPaise: 50000, maxDiscountPaise: 15000, perUserLimit: 1 } });
    const sc = await api().post(`/api/orgs/${orgId}/mart/coupons`).set(owner.auth).send({ code: 'MAT50', title: '₹50 off', kind: 'FLAT', value: 5000, minOrderPaise: 50000 });
    expect(sc.status).toBe(201);
    expect((await api().post(`/api/orgs/${orgId}/mart/coupons`).set(staff.auth).send({ code: 'STAFF1', title: 'Staff coupon', kind: 'FLAT', value: 100 })).status).toBe(403);
    await api().delete('/api/mart/cart').set(member2.auth);
    await api().post('/api/mart/cart').set(member2.auth).send({ productId: P.mat, qty: 1 });
    await api().post('/api/mart/cart').set(member2.auth).send({ productId: P.band, qty: 1 });
    const preview = await api().get('/api/mart/cart?coupon=hnw10').set(member2.auth);
    expect(preview.body.coupon).toEqual({ code: 'HNW10', fundedBy: 'HNW' });
    expect(preview.body.couponPaise).toBe(15000);
    const bad = await api().get('/api/mart/cart?coupon=NOPE').set(member2.auth);
    expect(bad.body.couponMessage).toMatch(/could not find/);
    const r = await api().post('/api/mart/checkout').set(member2.auth).send({ addressId: addr2, couponCode: 'HNW10', idempotencyKey: idem() });
    expect(r.status).toBe(201);
    expect(r.body.totalPaise).toBe(150000 - 15000);
    const os = await prisma.martOrder.findMany({ where: { checkoutId: r.body.id } });
    expect(os.reduce((s, o) => s + o.platformCouponPaise, 0)).toBe(15000);
    // Sellers are held their full value; HNW pays the coupon as a promotion expense.
    const promo = await prisma.ledgerEntry.aggregate({ where: { account: ACCOUNTS.PROMOTION_EXPENSE }, _sum: { debitPaise: true } });
    expect(promo._sum.debitPaise).toBe(15000);
    await balanced();
    // Per-member limit.
    await api().post('/api/mart/cart').set(member2.auth).send({ productId: P.mat, qty: 1 });
    expect((await api().post('/api/mart/checkout').set(member2.auth).send({ addressId: addr2, couponCode: 'HNW10', idempotencyKey: idem() })).body.message).toMatch(/already used/);
    // A seller coupon reduces only that seller's order.
    const s = await api().post('/api/mart/checkout').set(member2.auth).send({ addressId: addr2, couponCode: 'MAT50', idempotencyKey: idem() });
    expect(s.status).toBe(201);
    const so = await prisma.martOrder.findFirstOrThrow({ where: { checkoutId: s.body.id } });
    expect(so).toMatchObject({ sellerCouponPaise: 5000, platformCouponPaise: 0, totalPaise: 75000 });
    await balanced();
  });

  it('only one member gets the last unit when two check out at once', async () => {
    const r = await product(orgId, owner, 'last', { name: 'Yoga Strap', pricePaise: 30000, mrpPaise: 30000, stock: 1 });
    void r;
    await api().delete('/api/mart/cart').set(member.auth);
    await api().delete('/api/mart/cart').set(member2.auth);
    await api().post('/api/mart/cart').set(member.auth).send({ productId: P.last, qty: 1 });
    await api().post('/api/mart/cart').set(member2.auth).send({ productId: P.last, qty: 1 });
    const [a, b] = await Promise.all([
      api().post('/api/mart/checkout').set(member.auth).send({ addressId: addr, idempotencyKey: idem() }),
      api().post('/api/mart/checkout').set(member2.auth).send({ addressId: addr2, idempotencyKey: idem() }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect((await prisma.martProduct.findUniqueOrThrow({ where: { id: P.last } })).stock).toBe(0);
    await balanced();
    await api().delete('/api/mart/cart').set(member.auth);
    await api().delete('/api/mart/cart').set(member2.auth);
  });

  it('respects seller shipping states, paused sales and failed payments', async () => {
    await api().post('/api/mart/cart').set(member2.auth).send({ productId: P.band, qty: 1 });
    const far = await api().post('/api/mart/checkout').set(member2.auth).send({ addressId: farAddr, idempotencyKey: idem() });
    expect(far.status).toBe(400);
    expect(far.body.message).toMatch(/does not ship to Kerala/);
    const fail = await api().post('/api/mart/checkout').set(member2.auth).send({ addressId: addr2, idempotencyKey: idem(), simulateFailure: true });
    expect(fail.status).toBe(400);
    expect(await prisma.martCartItem.count({ where: { userId: member2.user.id } })).toBe(1);
    expect((await api().put('/api/admin/mart/settings').set(support.auth).send({ defaultCommissionBps: 1000, shippingFeePaise: 0, freeShippingAbovePaise: 0, tcsBps: 50, tdsBps: 10, salesEnabled: false })).status).toBe(403);
    expect((await api().put('/api/admin/mart/settings').set(admin.auth).send({ defaultCommissionBps: 1000, shippingFeePaise: 4900, freeShippingAbovePaise: 100000, tcsBps: 50, tdsBps: 10, salesEnabled: false })).status).toBe(200);
    expect((await api().post('/api/mart/checkout').set(member2.auth).send({ addressId: addr2, idempotencyKey: idem() })).status).toBe(403);
    await api().put('/api/admin/mart/settings').set(admin.auth).send({ defaultCommissionBps: 1000, shippingFeePaise: 4900, freeShippingAbovePaise: 100000, tcsBps: 50, tdsBps: 10, salesEnabled: true });
    const cart = await api().get('/api/mart/cart').set(member2.auth);
    expect(cart.body.shippingPaise).toBe(4900); // ₹700 band is under the ₹1,000 free-shipping threshold
    await api().put('/api/admin/mart/settings').set(admin.auth).send({ defaultCommissionBps: 1000, shippingFeePaise: 0, freeShippingAbovePaise: 0, tcsBps: 50, tdsBps: 10, salesEnabled: true });
    await api().delete('/api/mart/cart').set(member2.auth);
  });
});

describe('fulfilment, returns and settlement', () => {
  let orderId: string;
  it('moves an order through accept, pack and ship; members cannot cancel once shipped', async () => {
    const r = await buy(member, [['mat', 2]]);
    orderId = r.body.orders[0].id;
    expect((await api().post(`/api/mart/seller/orders/${orderId}/ship`).set(staff.auth).send({ courier: 'X', trackingNo: 'ABCD1' })).status).toBe(400);
    expect((await api().post(`/api/mart/seller/orders/${orderId}/accept`).set(owner2.auth)).status).toBe(404);
    await ship(orderId);
    const o = await api().get(`/api/mart/orders/${orderId}`).set(member.auth);
    expect(o.body).toMatchObject({ status: 'SHIPPED', courier: 'Test Couriers', trackingNo: 'TC123456', canCancel: false });
    expect((await api().post(`/api/mart/orders/${orderId}/cancel`).set(member.auth).send({ reason: 'Changed mind' })).status).toBe(400);
    expect((await api().get(`/api/mart/orders/${orderId}`).set(member2.auth)).status).toBe(404);
  });

  it('confirms delivery, takes a partial return and refunds exactly what was paid', async () => {
    expect((await api().post(`/api/mart/orders/${orderId}/received`).set(member.auth)).status).toBe(200);
    const o = await prisma.martOrder.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
    expect(o.status).toBe('DELIVERED');
    expect(o.settleAfter!.getTime() - o.deliveredAt!.getTime()).toBe(10 * DAY);
    const item = o.items[0];
    expect((await api().post(`/api/mart/orders/${orderId}/returns`).set(member.auth).send({ itemId: item.id, qty: 3, reason: 'NOT_NEEDED' })).status).toBe(400);
    const rr = await api().post(`/api/mart/orders/${orderId}/returns`).set(member.auth).send({ itemId: item.id, qty: 1, reason: 'SIZE_FIT' });
    expect(rr.status).toBe(201);
    expect(rr.body.amountPaise).toBe(80000);
    // Settlement waits for open returns and the window.
    expect((await api().post('/api/admin/mart/settle-due').set(admin.auth)).body.settled).toBe(0);
    expect((await api().post(`/api/mart/seller/returns/${rr.body.id}/decide`).set(staff.auth).send({ decision: 'APPROVED', restock: true })).status).toBe(200);
    const after = await prisma.martOrder.findUniqueOrThrow({ where: { id: orderId } });
    expect(after.refundedPaise).toBe(80000);
    await balanced();
    // Move the window into the past and settle.
    await prisma.martOrder.update({ where: { id: orderId }, data: { settleAfter: new Date(Date.now() - DAY) } });
    const s = await api().post('/api/admin/mart/settle-due').set(admin.auth);
    expect(s.body.settled).toBeGreaterThanOrEqual(1);
    const settled = await prisma.martOrder.findUniqueOrThrow({ where: { id: orderId } });
    // ₹800 kept: commission ₹80 + GST ₹14.40 + TCS 0.5% of taxable (₹714.29) ₹3.57 + TDS 0.1% ₹0.80.
    expect(settled.sellerNetPaise).toBe(80000 - 8000 - 1440 - 357 - 80);
    const tcs = await prisma.ledgerEntry.aggregate({ where: { account: ACCOUNTS.GST_TCS_PAYABLE }, _sum: { creditPaise: true } });
    expect(tcs._sum.creditPaise).toBeGreaterThanOrEqual(357);
    await balanced();
    expect((await api().post(`/api/mart/orders/${orderId}/returns`).set(member.auth).send({ itemId: item.id, qty: 1, reason: 'DAMAGED' })).status).toBe(400);
  });

  it('food can be returned only when damaged, wrong or expired, and never restocked', async () => {
    const r = await buy(member, [['snack', 1]]);
    const id = r.body.orders[0].id;
    await ship(id);
    await api().post(`/api/mart/seller/orders/${id}/delivered`).set(staff.auth);
    const it = (await prisma.martOrderItem.findFirstOrThrow({ where: { orderId: id } })).id;
    expect((await api().post(`/api/mart/orders/${id}/returns`).set(member.auth).send({ itemId: it, qty: 1, reason: 'NOT_NEEDED' })).status).toBe(400);
    const rr = await api().post(`/api/mart/orders/${id}/returns`).set(member.auth).send({ itemId: it, qty: 1, reason: 'DAMAGED', details: 'Pack torn' });
    expect(rr.status).toBe(201);
    expect((await api().post(`/api/mart/seller/returns/${rr.body.id}/decide`).set(staff.auth).send({ decision: 'APPROVED', restock: true })).status).toBe(400);
    expect((await api().post(`/api/mart/seller/returns/${rr.body.id}/decide`).set(staff.auth).send({ decision: 'REJECTED' })).status).toBe(400);
    expect((await api().post(`/api/mart/seller/returns/${rr.body.id}/decide`).set(staff.auth).send({ decision: 'APPROVED', restock: false })).status).toBe(200);
    await balanced();
  });

  it('cancels before shipping with stock back and a full refund; sellers can decline', async () => {
    const before = (await prisma.martProduct.findUniqueOrThrow({ where: { id: P.band } })).stock;
    const r = await buy(member2, [['band', 1]]);
    const id = r.body.orders[0].id;
    const c = await api().post(`/api/mart/orders/${id}/cancel`).set(member2.auth).send({ reason: 'Ordered by mistake' });
    expect(c.status).toBe(200);
    expect((await prisma.martProduct.findUniqueOrThrow({ where: { id: P.band } })).stock).toBe(before);
    const r2 = await buy(member, [['mat', 1]]);
    const id2 = r2.body.orders[0].id;
    expect((await api().post(`/api/mart/seller/orders/${id2}/reject`).set(staff.auth).send({ reason: 'Damaged in our warehouse' })).status).toBe(200);
    expect((await prisma.martOrder.findUniqueOrThrow({ where: { id: id2 } })).status).toBe('REJECTED');
    await balanced();
  });
});

describe('reviews, subscriptions, recommendations', () => {
  it('only buyers of delivered items can review, once; sellers reply; admins hide', async () => {
    const it = await prisma.martOrderItem.findFirstOrThrow({ where: { order: { userId: member.user.id, status: 'DELIVERED' }, productId: P.mat } });
    const other = await prisma.martOrderItem.findFirstOrThrow({ where: { order: { userId: member2.user.id } } });
    expect((await api().post('/api/mart/reviews').set(member.auth).send({ itemId: other.id, rating: 5, title: 'Great', body: 'Not my order at all.' })).status).toBe(404);
    const rv = await api().post('/api/mart/reviews').set(member.auth).send({ itemId: it.id, rating: 4, title: 'Good mat', body: 'Grippy and thick enough.' });
    expect(rv.status).toBe(201);
    expect((await api().post('/api/mart/reviews').set(member.auth).send({ itemId: it.id, rating: 1, title: 'Again', body: 'Second review try.' })).status).toBe(409);
    expect((await prisma.martProduct.findUniqueOrThrow({ where: { id: P.mat } })).ratingAvg).toBe(4);
    expect((await api().post(`/api/mart/seller/reviews/${rv.body.id}/reply`).set(owner2.auth).send({ reply: 'Thanks!' })).status).toBe(404);
    expect((await api().post(`/api/mart/seller/reviews/${rv.body.id}/reply`).set(staff.auth).send({ reply: 'Thank you for the review' })).status).toBe(200);
    const pub = await api().get(`/api/mart/products/${P.mat}/reviews`);
    expect(pub.body.items[0]).toMatchObject({ sellerReply: 'Thank you for the review', author: 'Kavya R.', verifiedBuyer: true });
    expect(JSON.stringify(pub.body)).not.toContain(member.user.id);
    expect((await api().post(`/api/admin/mart/reviews/${rv.body.id}/hide`).set(admin.auth).send({ reason: 'Test hide' })).status).toBe(200);
    expect((await prisma.martProduct.findUniqueOrThrow({ where: { id: P.mat } })).ratingCount).toBe(0);
  });

  it('subscribe & save keeps a reminder and never charges on its own', async () => {
    await prisma.martProduct.update({ where: { id: P.snack }, data: { subscribeBps: 1000 } });
    const s = await api().post('/api/mart/subscriptions').set(member.auth).send({ productId: P.snack, qty: 2, everyDays: 30 });
    expect(s.status).toBe(201);
    expect((await api().post('/api/mart/subscriptions').set(member.auth).send({ productId: P.mat, qty: 1, everyDays: 30 })).status).toBe(400);
    const before = await prisma.martCheckout.count();
    const o = await api().patch(`/api/mart/subscriptions/${s.body.id}`).set(member.auth).send({ action: 'order' });
    expect(o.body.goTo).toBe('/mart/cart');
    expect(await prisma.martCheckout.count()).toBe(before);
    const cart = await api().get('/api/mart/cart').set(member.auth);
    const line = cart.body.items.find((i: { productId: string }) => i.productId === P.snack);
    expect(line.subscribe).toBe(true);
    expect(cart.body.sellers[0].lines[0].subscribeDiscount).toBeGreaterThan(0);
    expect((await api().patch(`/api/mart/subscriptions/${s.body.id}`).set(member2.auth).send({ action: 'cancel' })).status).toBe(404);
    await api().delete('/api/mart/cart').set(member.auth);
  });

  it('recommends from shopping activity only and excludes wishlisted items', async () => {
    await api().post('/api/mart/wishlist').set(member.auth).send({ productId: P.roller });
    const r = await api().get('/api/mart/recommendations').set(member.auth);
    expect(r.status).toBe(200);
    expect(r.body.items.map((i: { id: string }) => i.id)).not.toContain(P.roller);
    expect(r.body.note).toMatch(/never uses your health records/);
    const w = await api().get('/api/mart/wishlist').set(member.auth);
    expect(w.body[0].product.id).toBe(P.roller);
  });
});

describe('seller workspace and admin', () => {
  it('isolates sellers, hides addresses from support, and reports settlements', async () => {
    expect((await api().get(`/api/orgs/${orgId}/mart/overview`).set(owner2.auth)).status).toBe(404);
    const ov = await api().get(`/api/orgs/${orgId}/mart/overview`).set(staff.auth);
    expect(ov.body.live).toBe(true);
    expect(ov.body.fssai).toBe(true);
    const asSupport = await api().get(`/api/orgs/${orgId}/mart/orders`).set(support.auth);
    expect(asSupport.status).toBe(200);
    expect(asSupport.body.every((o: { delivery: unknown }) => o.delivery === null)).toBe(true);
    const mine = await api().get(`/api/orgs/${orgId}/mart/orders`).set(staff.auth);
    expect(mine.body[0].delivery.line1).toBe('1 Test Lane');
    expect((await api().get(`/api/orgs/${orgId}/mart/settlements`).set(staff.auth)).status).toBe(403);
    const st = await api().get(`/api/orgs/${orgId}/mart/settlements`).set(owner.auth);
    expect(st.body.totals.settledPaise).toBeGreaterThan(0);
    expect(st.body.rates).toMatchObject({ commissionBps: 1000, tcsBps: 50, tdsBps: 10 });
    const an = await api().get(`/api/orgs/${orgId}/mart/analytics`).set(staff.auth);
    expect(an.body.monthly).toHaveLength(6);
    expect(an.body.topProducts.length).toBeGreaterThan(0);
  });

  it('lets admins change commission with a reason and take products down', async () => {
    expect((await api().patch(`/api/admin/sellers/${orgId}/commission`).set(support.auth).send({ commissionBps: 1200, reason: 'Test' })).status).toBe(403);
    expect((await api().patch(`/api/admin/sellers/${orgId}/commission`).set(admin.auth).send({ commissionBps: 1200, reason: 'Category review' })).status).toBe(200);
    const list = await api().get('/api/admin/sellers').set(support.auth);
    expect(list.body.find((s: { id: string }) => s.id === orgId).commissionBps).toBe(1200);
    await api().post('/api/mart/cart').set(member2.auth).send({ productId: P.roller, qty: 1 });
    expect((await api().post(`/api/admin/mart/products/${P.roller}/takedown`).set(admin.auth).send({ reason: 'Misleading photo' })).status).toBe(200);
    expect((await api().get(`/api/mart/products/${P.roller}`)).status).toBe(404);
    expect(await prisma.martCartItem.count({ where: { productId: P.roller } })).toBe(0);
    const edit = await api().put(`/api/orgs/${orgId}/mart/products/${P.roller}`).set(owner.auth).send(base({ name: 'Foam Roller', pricePaise: 50000, mrpPaise: 60000, stock: 1 }));
    expect(edit.status).toBe(403);
    const orders = await api().get('/api/admin/mart/orders').set(admin.auth);
    expect(orders.status).toBe(200);
    expect(JSON.stringify(orders.body)).not.toContain('1 Test Lane');
    await balanced();
  });

  it('registers a new seller on the admin default commission with a storefront profile', async () => {
    const u = await makeUser(app);
    await api().put('/api/admin/mart/settings').set(admin.auth).send({ defaultCommissionBps: 900, shippingFeePaise: 0, freeShippingAbovePaise: 0, tcsBps: 50, tdsBps: 10, salesEnabled: true });
    const r = await api().post('/api/providers').set(u.auth).send({ type: 'SELLER', legalName: 'New Seller LLP', displayName: 'New Seller', contactEmail: 'new@seller.test', contactPhone: '9876543210', addressLine: '1 Road', city: 'Pune', state: 'Maharashtra', pincode: '411001' });
    expect(r.status).toBe(201);
    const org = await prisma.organization.findUniqueOrThrow({ where: { id: r.body.id }, include: { sellerProfile: true } });
    expect(org.platformFeeBps).toBe(900);
    expect(org.sellerProfile).not.toBeNull();
    // Not verified: its products are not shown.
    const p = await api().post(`/api/orgs/${org.id}/mart/products`).set(u.auth).send(base({ name: 'New Mat' }));
    expect(p.status).toBe(201);
    expect((await api().get(`/api/mart/products/${p.body.id}`)).status).toBe(404);
  });
});
