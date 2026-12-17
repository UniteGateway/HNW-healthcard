import { describe, expect, it } from 'vitest';
import { normaliseVoucherCode, suppressSmall, voucherQuote, voucherRedeemable, voucherRedeemSchema, volumeDiscountBps, voucherExpiry, VOUCHER_CODE_RE } from './corporate';

describe('corporate vouchers', () => {
  it('applies volume discounts only to corporate orders', () => {
    expect(volumeDiscountBps(5)).toBe(0);
    expect(volumeDiscountBps(10)).toBe(500);
    expect(volumeDiscountBps(49)).toBe(500);
    expect(volumeDiscountBps(50)).toBe(1000);
    expect(volumeDiscountBps(250)).toBe(1500);
    expect(volumeDiscountBps(250, false)).toBe(0);
  });
  it('prices in whole paise and splits the taxable value across vouchers exactly', () => {
    const q = voucherQuote(499_900, 1800, 12, 500);
    expect(q.grossPaise).toBe(5_998_800);
    expect(q.discountPaise).toBe(299_940);
    expect(q.basePaise).toBe(5_698_860);
    expect(q.gstPaise).toBe(1_025_795);
    expect(q.totalPaise).toBe(q.basePaise + q.gstPaise);
    expect(q.perVoucherBasePaise * q.quantity + q.remainder).toBe(q.basePaise);
  });
  it('normalises codes typed loosely', () => {
    expect(normaliseVoucherCode('hnwg abcd efgh jkmn')).toBe('HNWG-ABCD-EFGH-JKMN');
    expect(normaliseVoucherCode('ABCDEFGHJKMN')).toBe('HNWG-ABCD-EFGH-JKMN');
    expect(VOUCHER_CODE_RE.test('HNWG-ABCD-EFGH-JKMN')).toBe(true);
    expect(VOUCHER_CODE_RE.test('HNWG-ABCD-EFGH-JK0N')).toBe(false);
    expect(voucherRedeemSchema.safeParse({ code: 'hnwg-abcd-efgh-jkmn', holderName: 'Asha', city: 'Pune' }).success).toBe(true);
    expect(voucherRedeemSchema.safeParse({ code: 'not-a-code-at-all', holderName: 'Asha', city: 'Pune' }).success).toBe(false);
  });
  it('suppresses small groups', () => {
    expect(suppressSmall(3, 4)).toBeNull();
    expect(suppressSmall(3, 5)).toBe(3);
  });
  it('expires vouchers after twelve months', () => {
    const exp = voucherExpiry(new Date('2026-01-15T00:00:00Z'));
    expect(exp.toISOString().slice(0, 10)).toBe('2027-01-15');
    expect(voucherRedeemable({ status: 'ASSIGNED', expiresAt: exp }, new Date('2026-06-01'))).toBe(true);
    expect(voucherRedeemable({ status: 'ASSIGNED', expiresAt: exp }, new Date('2027-02-01'))).toBe(false);
    expect(voucherRedeemable({ status: 'REDEEMED', expiresAt: exp }, new Date('2026-06-01'))).toBe(false);
  });
});
