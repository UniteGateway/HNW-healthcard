import { describe, expect, it } from 'vitest';
import { canMartTransition, canMemberCancelMart, claimIssues, couponAmount, couponProblem, martProductSchema, martReturnAllowed, martSettlement, priceMartCart, prohibitedProduct, recommend, settleAfter, taxableValue, type CouponLike } from './mart';

const base = { name: 'Cold-pressed Groundnut Oil (Sample)', brand: 'Sample Farms', category: 'Organic staples', description: 'Wood-pressed groundnut oil from a sample farm cooperative. Good for everyday Indian cooking.', unit: '1 litre', mrpPaise: 45000, pricePaise: 39900, gstRateBps: 500, hsnCode: '1508', returnDays: 0, stock: 20, shelfLifeMonths: 9 };

describe('listing rules', () => {
  it('flags disease and miracle claims but allows plain descriptions', () => {
    expect(claimIssues('Cures diabetes in 30 days')).toContain('"cure"');
    expect(claimIssues('Prevents cancer naturally')).toContain('"prevents" a disease');
    expect(claimIssues('Lose 10 kg guaranteed')).toEqual(expect.arrayContaining(['"guaranteed" results', 'a weight-loss promise']));
    expect(claimIssues('Stop taking your medicine and drink this')).toContain('advice to replace medicines');
    expect(claimIssues('Rich in protein. Mix one scoop with water after a workout.')).toEqual([]);
  });
  it('keeps medicines, tobacco and alcohol out', () => {
    expect(prohibitedProduct('Paracetamol Tablets IP 500 mg')).toBe(true);
    expect(prohibitedProduct('Herbal vape pen')).toBe(true);
    expect(prohibitedProduct('Organic green tea')).toBe(false);
  });
  it('validates products: price ≤ MRP, food needs shelf life and no returns, no claims', () => {
    expect(martProductSchema.safeParse(base).success).toBe(true);
    expect(martProductSchema.safeParse({ ...base, pricePaise: 50000 }).success).toBe(false);
    expect(martProductSchema.safeParse({ ...base, returnDays: 7 }).success).toBe(false);
    expect(martProductSchema.safeParse({ ...base, shelfLifeMonths: undefined }).success).toBe(false);
    expect(martProductSchema.safeParse({ ...base, description: 'This oil heals joint pain and treats arthritis completely.' }).success).toBe(false);
    expect(martProductSchema.safeParse({ ...base, category: 'Yoga & recovery', returnDays: 10, shelfLifeMonths: undefined }).success).toBe(true);
  });
});

describe('order flow', () => {
  it('allows only forward steps and member cancel before shipping', () => {
    expect(canMartTransition('PLACED', 'ACCEPTED')).toBe(true);
    expect(canMartTransition('SHIPPED', 'CANCELLED')).toBe(false);
    expect(canMartTransition('DELIVERED', 'SHIPPED')).toBe(false);
    expect(canMemberCancelMart('PACKED')).toBe(true);
    expect(canMemberCancelMart('SHIPPED')).toBe(false);
  });
  it('applies return windows by reason and product', () => {
    const d = new Date('2026-12-01T00:00:00Z');
    const day = (n: number) => new Date(d.getTime() + n * 86_400_000);
    expect(martReturnAllowed({ returnDays: 0, food: true }, 'DAMAGED', d, day(5))).toBe(true);
    expect(martReturnAllowed({ returnDays: 0, food: true }, 'NOT_NEEDED', d, day(1))).toBe(false);
    expect(martReturnAllowed({ returnDays: 10, food: false }, 'SIZE_FIT', d, day(9))).toBe(true);
    expect(martReturnAllowed({ returnDays: 10, food: false }, 'NOT_NEEDED', d, day(11))).toBe(false);
    expect(martReturnAllowed({ returnDays: 0, food: false }, 'DAMAGED', d, day(8))).toBe(false);
    expect(settleAfter(d, [0, 10]).toISOString()).toBe(day(10).toISOString());
    expect(settleAfter(d, [0]).toISOString()).toBe(day(7).toISOString());
  });
});

describe('pricing', () => {
  const lines = [
    { productId: 'a', orgId: 's1', pricePaise: 50000, qty: 2 },
    { productId: 'b', orgId: 's2', pricePaise: 30000, qty: 1, subscribeBps: 1000 },
  ];
  const free = { shippingFeePaise: 0, freeShippingAbovePaise: 0 };
  const c = (over: Partial<CouponLike>): CouponLike => ({ id: 'c', code: 'X', kind: 'PERCENT', value: 1000, minOrderPaise: 0, active: true, ...over });
  it('splits the cart into one order per seller with subscribe & save', () => {
    const p = priceMartCart(lines, free);
    expect(p.groups).toHaveLength(2);
    expect(p.groups[1].goodsPaise).toBe(27000);
    expect(p.totalPaise).toBe(127000);
  });
  it('charges a seller coupon only to that seller', () => {
    const p = priceMartCart(lines, free, c({ orgId: 's1' }));
    expect(p.groups[0].sellerCouponPaise).toBe(10000);
    expect(p.groups[1].sellerCouponPaise).toBe(0);
    expect(p.totalPaise).toBe(117000);
  });
  it('spreads an HNW coupon across sellers and never exceeds the cap', () => {
    const p = priceMartCart(lines, free, c({ kind: 'FLAT', value: 20000 }));
    expect(p.groups[0].platformCouponPaise + p.groups[1].platformCouponPaise).toBe(20000);
    expect(p.totalPaise).toBe(107000);
    expect(couponAmount({ kind: 'PERCENT', value: 5000, maxDiscountPaise: 15000 }, 100000)).toBe(15000);
    expect(couponAmount({ kind: 'FLAT', value: 99999 }, 5000)).toBe(5000);
  });
  it('charges shipping per seller below the free threshold', () => {
    const p = priceMartCart(lines, { shippingFeePaise: 4900, freeShippingAbovePaise: 50000 });
    expect(p.groups[0].shippingPaise).toBe(0);
    expect(p.groups[1].shippingPaise).toBe(4900);
  });
  it('explains why a coupon does not apply', () => {
    const now = new Date('2026-12-10');
    expect(couponProblem(c({ minOrderPaise: 100000 }), 50000, now)).toMatch(/Add ₹500 more/);
    expect(couponProblem(c({ endsAt: '2026-12-01' }), 50000, now)).toMatch(/expired/);
    expect(couponProblem(c({}), 50000, now, 1, 1)).toMatch(/already used/);
    expect(couponProblem(c({ usageLimit: 5, usedCount: 5 }), 50000, now)).toMatch(/fully used/);
    expect(couponProblem(c({}), 50000, now)).toBeNull();
  });
  it('pays the seller net of commission, GST on it, TCS and TDS', () => {
    expect(taxableValue(10500, 500)).toBe(10000);
    const s = martSettlement({ sellerValuePaise: 100000, shippingPaise: 0, taxablePaise: 84746, commissionBps: 1000, tcsBps: 50, tdsBps: 10 });
    expect(s).toEqual({ platformFee: 10000, gst: 1800, tcs: 424, tds: 100, sellerNet: 87676 });
  });
});

describe('recommendations', () => {
  it('ranks by shopping signals and skips excluded products', () => {
    const ps = [
      { id: '1', category: 'Healthy snacks', store: 'NUTRITION', ratingAvg: 4, ratingCount: 10 },
      { id: '2', category: 'Activewear', store: 'FITNESS', ratingAvg: 5, ratingCount: 10 },
      { id: '3', category: 'Healthy snacks', store: 'NUTRITION', ratingAvg: 5, ratingCount: 10 },
    ];
    expect(recommend(ps, { categories: ['Healthy snacks'], stores: ['NUTRITION'], exclude: ['3'] }).map((p) => p.id)).toEqual(['1', '2']);
  });
});
