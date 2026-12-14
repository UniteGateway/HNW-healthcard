import { describe, expect, it } from 'vitest';
import {
  allocateFefo, canMemberCancelPharmacy, canPharmacyTransition, matchesPrescribed, medicineNeedsRx, pharmacyCheckoutSchema,
  pharmacyProductSchema, pharmacySplit, priceCart, returnAllowed, sellableOnline, sellableStock, stockReceiveSchema, withinReturnWindow,
} from './pharmacy';

const now = new Date('2026-12-14T06:00:00Z');
const day = 86_400_000;

describe('pharmacy rules', () => {
  it('schedules: H and H1 need a prescription, X is never sold online', () => {
    expect(medicineNeedsRx('OTC')).toBe(false);
    expect(medicineNeedsRx('G')).toBe(false);
    expect(medicineNeedsRx('H')).toBe(true);
    expect(medicineNeedsRx('H1')).toBe(true);
    expect(sellableOnline('X')).toBe(false);
    expect(sellableOnline('H1')).toBe(true);
  });

  it('order transitions and member cancellation', () => {
    expect(canPharmacyTransition('PLACED', 'CONFIRMED')).toBe(true);
    expect(canPharmacyTransition('PACKED', 'CANCELLED')).toBe(false);
    expect(canPharmacyTransition('OUT_FOR_DELIVERY', 'DELIVERED')).toBe(true);
    expect(canPharmacyTransition('DELIVERED', 'REJECTED')).toBe(false);
    expect(canMemberCancelPharmacy('CONFIRMED')).toBe(true);
    expect(canMemberCancelPharmacy('PACKED')).toBe(false);
  });

  it('FEFO skips recalled and short-dated stock and picks the earliest expiry first', () => {
    const batches = [
      { id: 'a', batchNo: 'A', expiresOn: new Date(now.getTime() + 400 * day), qtyOnHand: 5 },
      { id: 'b', batchNo: 'B', expiresOn: new Date(now.getTime() + 100 * day), qtyOnHand: 2 },
      { id: 'c', batchNo: 'C', expiresOn: new Date(now.getTime() + 10 * day), qtyOnHand: 50 },
      { id: 'd', batchNo: 'D', expiresOn: new Date(now.getTime() + 50 * day), qtyOnHand: 50, recalledAt: now },
    ];
    expect(allocateFefo(batches, 4, now)).toEqual([
      { batchId: 'b', batchNo: 'B', expiresOn: expect.any(String), qty: 2 },
      { batchId: 'a', batchNo: 'A', expiresOn: expect.any(String), qty: 2 },
    ]);
    expect(allocateFefo(batches, 8, now)).toBeNull();
    expect(sellableStock(batches, now)).toBe(7);
  });

  it('prices with the single best offer, never stacked, and free delivery by default', () => {
    const lines = [
      { productId: 'p1', pricePaise: 10000, qty: 2, schedule: 'OTC' as const, category: 'Vitamins & supplements' },
      { productId: 'p2', pricePaise: 5000, qty: 1, schedule: 'H' as const, category: 'Diabetes' },
    ];
    const rules = [
      { id: 'r1', name: 'OTC 10%', percentBps: 1000, appliesTo: 'OTC' as const, minOrderPaise: 0, active: true },
      { id: 'r2', name: 'Vitamins 15%', percentBps: 1500, appliesTo: 'CATEGORY' as const, category: 'Vitamins & supplements', minOrderPaise: 0, active: true },
      { id: 'r3', name: 'Big order', percentBps: 4000, appliesTo: 'ALL' as const, minOrderPaise: 1_000_000, active: true },
    ];
    const p = priceCart(lines, rules, { deliveryFeePaise: 0, freeDeliveryAbovePaise: 0 }, 'HOME_DELIVERY', now);
    expect(p.lines[0].discountPaise).toBe(3000);
    expect(p.lines[1].discountPaise).toBe(0);
    expect(p.totalPaise).toBe(22000);
    expect(p.deliveryFeePaise).toBe(0);
    const paid = priceCart(lines, [], { deliveryFeePaise: 4900, freeDeliveryAbovePaise: 50000 }, 'HOME_DELIVERY', now);
    expect(paid.deliveryFeePaise).toBe(4900);
    expect(priceCart(lines, [], { deliveryFeePaise: 4900, freeDeliveryAbovePaise: 50000 }, 'STORE_PICKUP', now).deliveryFeePaise).toBe(0);
  });

  it('commission is on goods only and the split balances', () => {
    const s = pharmacySplit(100000, 4900, 800);
    expect(s).toEqual({ platformFee: 8000, gst: 1440, providerNet: 95460 });
    expect(s.platformFee + s.gst + s.providerNet).toBe(104900);
  });

  it('returns: prescription medicines only for a pharmacy-side fault, within 7 days', () => {
    expect(returnAllowed('H', 'NOT_NEEDED')).toBe(false);
    expect(returnAllowed('H', 'DAMAGED')).toBe(true);
    expect(returnAllowed('OTC', 'NOT_NEEDED')).toBe(true);
    expect(withinReturnWindow(new Date(now.getTime() - 6 * day), now)).toBe(true);
    expect(withinReturnWindow(new Date(now.getTime() - 8 * day), now)).toBe(false);
  });

  it('matches prescribed lines to the catalogue by name and strength', () => {
    const met = { name: 'Glycomet 500', genericName: 'Metformin', strength: '500 mg' };
    expect(matchesPrescribed({ name: 'Tab. Metformin', strength: '500mg' }, met)).toBe(true);
    expect(matchesPrescribed({ name: 'Metformin 1000mg' }, met)).toBe(false);
    expect(matchesPrescribed({ name: 'Cetirizine 10 mg' }, met)).toBe(false);
  });

  it('schemas: price within MRP, unexpired batches, address for delivery, consent for prescriptions', () => {
    expect(pharmacyProductSchema.safeParse({ medicineId: 'm', pricePaise: 12000, mrpPaise: 10000 }).success).toBe(false);
    expect(pharmacyProductSchema.safeParse({ medicineId: 'm', pricePaise: 9000, mrpPaise: 10000 }).success).toBe(true);
    expect(stockReceiveSchema.safeParse({ productId: 'p', batchNo: 'B1', expiresOn: '2020-01-01', qty: 5 }).success).toBe(false);
    const base = { mode: 'HOME_DELIVERY', patientName: 'Asha', phone: '9876543210', idempotencyKey: 'abcdefgh12' };
    expect(pharmacyCheckoutSchema.safeParse(base).success).toBe(false);
    expect(pharmacyCheckoutSchema.safeParse({ ...base, addressId: 'a' }).success).toBe(true);
    expect(pharmacyCheckoutSchema.safeParse({ ...base, addressId: 'a', rxId: 'r' }).success).toBe(false);
    expect(pharmacyCheckoutSchema.safeParse({ ...base, addressId: 'a', rxId: 'r', rxConsent: true }).success).toBe(true);
  });
});
