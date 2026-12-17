import { describe, it, expect } from 'vitest';
import { grantableReward, cashbackBase, referralDecision, unlockProgress, campaignOpen, campaignLaunchProblems, campaignHeadline, shortName, rewardWithdrawSchema, rewardCampaignSchema, registerSchema, bpsOf, REWARD_LIMITS } from './index';

describe('rewards rules', () => {
  it('caps a reward by member cap and budget', () => {
    expect(grantableReward({ formulaPaise: 500_00, memberCapPaise: 1000_00, memberUsedPaise: 0, budgetPaise: 10_000_00, committedPaise: 0 })).toMatchObject({ amountPaise: 500_00, limitedBy: 'NONE' });
    expect(grantableReward({ formulaPaise: 500_00, memberCapPaise: 1000_00, memberUsedPaise: 800_00, budgetPaise: 10_000_00, committedPaise: 0 })).toMatchObject({ amountPaise: 200_00, limitedBy: 'MEMBER_CAP' });
    expect(grantableReward({ formulaPaise: 500_00, memberCapPaise: 1000_00, memberUsedPaise: 0, budgetPaise: 10_000_00, committedPaise: 9_900_00 })).toMatchObject({ amountPaise: 100_00, limitedBy: 'BUDGET' });
    expect(grantableReward({ formulaPaise: 500_00, memberCapPaise: 1000_00, memberUsedPaise: 0, budgetPaise: 100, committedPaise: 500 }).amountPaise).toBe(0);
  });
  it('computes cashback on goods after coupons and refunds, never shipping', () => {
    expect(cashbackBase({ goodsPaise: 1000_00, sellerCouponPaise: 100_00, platformCouponPaise: 50_00, refundedPaise: 200_00 })).toBe(650_00);
    expect(cashbackBase({ goodsPaise: 100, sellerCouponPaise: 0, platformCouponPaise: 0, refundedPaise: 500 })).toBe(0);
    expect(bpsOf(650_00, 500)).toBe(32_50);
    expect(bpsOf(999, 10_000)).toBe(999);
  });
  it('rejects self-referral and shared phones, holds bursts', () => {
    const base = { referrerId: 'a', refereeId: 'b', referrerActive: true, referralsToday: 0 };
    expect(referralDecision({ ...base, refereeId: 'a' }).status).toBe('REJECTED');
    expect(referralDecision({ ...base, referrerPhone: '+91 98765 43210', refereePhone: '9876543210' }).status).toBe('REJECTED');
    expect(referralDecision({ ...base, referrerActive: false }).status).toBe('REJECTED');
    expect(referralDecision({ ...base, referralsToday: REWARD_LIMITS.referralsPerDayBeforeHold }).status).toBe('HELD');
    expect(referralDecision(base)).toEqual({ status: 'JOINED', reason: null });
  });
  it('tracks unlock progress', () => {
    expect(unlockProgress(1, 3)).toMatchObject({ done: 1, remaining: 2, percent: 33, met: false });
    expect(unlockProgress(5, 3)).toMatchObject({ done: 3, remaining: 0, percent: 100, met: true });
  });
  it('closes campaigns that are paused, out of dates or out of budget', () => {
    const c = { status: 'ACTIVE', startsAt: '2026-01-01', endsAt: '2027-01-01', budgetPaise: 100, committedPaise: 0 };
    const now = new Date('2026-06-01');
    expect(campaignOpen(c, now).open).toBe(true);
    expect(campaignOpen({ ...c, committedPaise: 100 }, now).reason).toMatch(/budget/);
    expect(campaignOpen({ ...c, status: 'PAUSED' }, now).open).toBe(false);
    expect(campaignOpen(c, new Date('2027-02-01')).open).toBe(false);
  });
  it('needs terms, budget and the right fields before launch', () => {
    const ok = { kind: 'REFERRAL_UNLOCK', budgetPaise: 1000_00, perMemberCapPaise: 100_00, termsText: 'x'.repeat(50), startsAt: '2026-01-01', endsAt: '2026-02-01', cashbackBps: 10000, requiredReferrals: 3, windowDays: 30 };
    expect(campaignLaunchProblems(ok)).toEqual([]);
    expect(campaignLaunchProblems({ ...ok, requiredReferrals: null, termsText: 'short' })).toHaveLength(2);
    expect(campaignLaunchProblems({ ...ok, perMemberCapPaise: 2000_00 })[0]).toMatch(/cap/);
    expect(campaignHeadline({ ...ok })).toContain('100%');
  });
  it('validates withdrawals and campaigns', () => {
    expect(rewardWithdrawSchema.safeParse({ method: 'UPI', amountPaise: 99_00, upiId: 'a@okbank', holderName: 'A B' }).success).toBe(false);
    expect(rewardWithdrawSchema.safeParse({ method: 'UPI', amountPaise: 150_00, upiId: 'aarav.s@okhdfc', holderName: 'Aarav' }).success).toBe(true);
    expect(rewardWithdrawSchema.safeParse({ method: 'BANK', amountPaise: 150_00, accountNumber: '123', ifsc: 'HDFC0001234', holderName: 'Aarav' }).success).toBe(false);
    expect(rewardCampaignSchema.safeParse({ name: 'Test camp', kind: 'CASHBACK', summary: 'Five percent back', termsText: 'x'.repeat(50), startsAt: '2026-02-01', endsAt: '2026-01-01', budgetPaise: 100, perMemberCapPaise: 50, cashbackBps: 500 }).success).toBe(false);
    expect(registerSchema.safeParse({ name: 'Ab Cd', email: 'a@b.co', password: 'abcdefghij1', acceptTerms: true, referralCode: 'HNWAB2CD' }).success).toBe(true);
    expect(registerSchema.safeParse({ name: 'Ab Cd', email: 'a@b.co', password: 'abcdefghij1', acceptTerms: true, referralCode: 'nope' }).success).toBe(false);
    expect(shortName('Priya Raghavan Nair')).toBe('Priya N.');
    expect(shortName('Aarav Sharma (Sample)')).toBe('Aarav S.');
    expect(shortName('  (Sample) ')).toBe('Member');
  });
});
