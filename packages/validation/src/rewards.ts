import { z } from 'zod';

/* ============================== Referral & cashback (Module 11) ==============================
 * Design rules, from the master brief: "100% cashback campaigns must have transparent eligibility,
 * funding limits and fraud prevention. Do not create misleading guaranteed rewards or
 * recruitment-driven pyramid schemes."
 *
 *  - Single level only: a member is rewarded for people they refer directly, never for referrals
 *    made by those people. There is no joining fee, and rewards are paid from HNW's own campaign
 *    budget, never from the referred person's money.
 *  - A referral counts only once the referred person buys a paid membership themselves.
 *  - Every campaign has a published budget, a per-member cap, dates and terms. When the budget is
 *    used up, the campaign stops; the member always sees "budget left".
 *  - Rewards are held while a refund or return is still possible, and reversed if it happens.
 *  - The reward balance is not a stored-value wallet: it can't be spent, topped up or transferred.
 *    It can only be withdrawn to the member's own bank account or UPI ID.
 */

export const REWARD_CAMPAIGN_KINDS = ['REFERRAL_BONUS', 'CASHBACK', 'REFERRAL_UNLOCK'] as const;
export type RewardCampaignKind = (typeof REWARD_CAMPAIGN_KINDS)[number];
export const REWARD_CAMPAIGN_KIND_LABEL: Record<RewardCampaignKind, string> = {
  REFERRAL_BONUS: 'Referral bonus',
  CASHBACK: 'HNWmart cashback',
  REFERRAL_UNLOCK: 'Cashback unlocked by referrals',
};
export const REWARD_CAMPAIGN_STATUSES = ['DRAFT', 'ACTIVE', 'PAUSED', 'ENDED'] as const;
export type RewardCampaignStatus = (typeof REWARD_CAMPAIGN_STATUSES)[number];
export const REWARD_ENTRY_STATUSES = ['PENDING', 'AVAILABLE', 'REVERSED'] as const;
export const REWARD_ENTRY_KINDS = ['REFERRAL_BONUS', 'WELCOME_BONUS', 'CASHBACK', 'UNLOCK_CASHBACK', 'ADJUSTMENT'] as const;
export type RewardEntryKind = (typeof REWARD_ENTRY_KINDS)[number];
export const REWARD_ENTRY_KIND_LABEL: Record<RewardEntryKind, string> = {
  REFERRAL_BONUS: 'Referral bonus',
  WELCOME_BONUS: 'Welcome bonus (you were referred)',
  CASHBACK: 'HNWmart cashback',
  UNLOCK_CASHBACK: 'Referral-unlocked cashback',
  ADJUSTMENT: 'Adjustment by HNW',
};
export const REFERRAL_STATUSES = ['JOINED', 'QUALIFIED', 'HELD', 'REJECTED'] as const;
export type ReferralStatus = (typeof REFERRAL_STATUSES)[number];
export const REFERRAL_STATUS_LABEL: Record<ReferralStatus, string> = {
  JOINED: 'Signed up — not yet a paying member',
  QUALIFIED: 'Qualified — bought a membership',
  HELD: 'On hold for a check by HNW',
  REJECTED: 'Not eligible',
};
export const ENROLLMENT_STATUSES = ['ACTIVE', 'MET', 'EXPIRED'] as const;
export const PAYOUT_STATUSES = ['REQUESTED', 'PAID', 'REJECTED'] as const;
export const PAYOUT_METHODS = ['UPI', 'BANK'] as const;
export const DISPUTE_STATUSES = ['OPEN', 'RESOLVED', 'REJECTED'] as const;
export const DISPUTE_TOPICS = ['MISSING_REFERRAL', 'MISSING_CASHBACK', 'WRONG_AMOUNT', 'PAYOUT', 'OTHER'] as const;
export const DISPUTE_TOPIC_LABEL: Record<(typeof DISPUTE_TOPICS)[number], string> = {
  MISSING_REFERRAL: 'A referral isn’t showing',
  MISSING_CASHBACK: 'Cashback is missing',
  WRONG_AMOUNT: 'The amount looks wrong',
  PAYOUT: 'A withdrawal problem',
  OTHER: 'Something else',
};

export const REWARD_LIMITS = {
  /** Smallest withdrawal. */
  minWithdrawPaise: 100_00,
  /** Largest single withdrawal. */
  maxWithdrawPaise: 50_000_00,
  /** More sign-ups than this on one code in 24 hours are held for a person to check. */
  referralsPerDayBeforeHold: 10,
  /** Longest window an unlock campaign may give members. */
  maxWindowDays: 90,
  /** Shortest hold before a referral bonus can be withdrawn (covers the membership refund period). */
  minHoldDays: 7,
} as const;

/* ---------- Pure rules ---------- */

/** Percentage (in basis points) of an amount, rounded down to whole paise. */
export const bpsOf = (amountPaise: number, bps: number) => Math.floor((Math.max(0, amountPaise) * Math.max(0, bps)) / 10_000);

/**
 * How much reward can be granted right now: the formula amount, limited by the member's remaining
 * cap in this campaign and by the campaign's remaining budget. Never negative.
 */
export function grantableReward(input: { formulaPaise: number; memberCapPaise: number; memberUsedPaise: number; budgetPaise: number; committedPaise: number }) {
  const memberLeft = Math.max(0, input.memberCapPaise - input.memberUsedPaise);
  const budgetLeft = Math.max(0, input.budgetPaise - input.committedPaise);
  const amount = Math.max(0, Math.min(input.formulaPaise, memberLeft, budgetLeft));
  const limitedBy: 'NONE' | 'MEMBER_CAP' | 'BUDGET' = amount === input.formulaPaise ? 'NONE' : memberLeft <= budgetLeft ? 'MEMBER_CAP' : 'BUDGET';
  return { amountPaise: amount, limitedBy, memberLeftPaise: memberLeft, budgetLeftPaise: budgetLeft };
}

/** Value an HNWmart order earns cashback on: goods after coupons and refunds. Shipping is excluded. */
export const cashbackBase = (o: { goodsPaise: number; sellerCouponPaise: number; platformCouponPaise: number; refundedPaise: number }) =>
  Math.max(0, o.goodsPaise - o.sellerCouponPaise - o.platformCouponPaise - o.refundedPaise);

/** Normalise an Indian mobile number to its last 10 digits for comparisons. */
export const normalisePhone = (p?: string | null) => (p ? p.replace(/\D/g, '').slice(-10) : '');

/**
 * What to do with a new sign-up that used a referral code. Rejected sign-ups still create the
 * account; they just earn no referral reward.
 */
export function referralDecision(input: {
  referrerId: string; refereeId: string;
  referrerPhone?: string | null; refereePhone?: string | null;
  referrerActive: boolean; referralsToday: number;
}): { status: ReferralStatus; reason: string | null } {
  if (input.referrerId === input.refereeId) return { status: 'REJECTED', reason: 'You can’t refer yourself' };
  if (!input.referrerActive) return { status: 'REJECTED', reason: 'The referring account isn’t active' };
  const a = normalisePhone(input.referrerPhone), b = normalisePhone(input.refereePhone);
  if (a && b && a === b) return { status: 'REJECTED', reason: 'Both accounts use the same mobile number' };
  if (input.referralsToday >= REWARD_LIMITS.referralsPerDayBeforeHold) return { status: 'HELD', reason: `More than ${REWARD_LIMITS.referralsPerDayBeforeHold} sign-ups on this code in 24 hours — held for a check` };
  return { status: 'JOINED', reason: null };
}

/** Progress towards a referral-unlock target, for the progress meter. */
export function unlockProgress(qualified: number, required: number) {
  const done = Math.min(qualified, required);
  return { done, required, remaining: Math.max(0, required - qualified), percent: required > 0 ? Math.round((done / required) * 100) : 100, met: qualified >= required };
}

/** Whether a campaign accepts new rewards at a moment. */
export function campaignOpen(c: { status: string; startsAt: Date | string; endsAt: Date | string; budgetPaise: number; committedPaise: number }, now = new Date()) {
  if (c.status !== 'ACTIVE') return { open: false, reason: c.status === 'PAUSED' ? 'Paused by HNW' : c.status === 'ENDED' ? 'This campaign has ended' : 'Not launched yet' };
  if (now < new Date(c.startsAt)) return { open: false, reason: 'Starts soon' };
  if (now > new Date(c.endsAt)) return { open: false, reason: 'This campaign has ended' };
  if (c.committedPaise >= c.budgetPaise) return { open: false, reason: 'The campaign budget has been used up' };
  return { open: true, reason: null as string | null };
}

/** Problems that stop a campaign being launched, or [] when it can go live. */
export function campaignLaunchProblems(c: { kind: string; budgetPaise: number; perMemberCapPaise: number; termsText: string; startsAt: Date | string; endsAt: Date | string; cashbackBps?: number | null; referrerBonusPaise?: number | null; requiredReferrals?: number | null; windowDays?: number | null }) {
  const p: string[] = [];
  if (c.budgetPaise <= 0) p.push('Set a total budget');
  if (c.perMemberCapPaise <= 0) p.push('Set a cap per member');
  if (c.perMemberCapPaise > c.budgetPaise) p.push('The cap per member can’t be more than the budget');
  if (new Date(c.endsAt) <= new Date(c.startsAt)) p.push('The end date must be after the start date');
  if (c.termsText.trim().length < 40) p.push('Write the full terms members will read (at least 40 characters)');
  if (c.kind === 'REFERRAL_BONUS' && !(c.referrerBonusPaise && c.referrerBonusPaise > 0)) p.push('Set the bonus for the member who refers');
  if ((c.kind === 'CASHBACK' || c.kind === 'REFERRAL_UNLOCK') && !(c.cashbackBps && c.cashbackBps > 0)) p.push('Set the cashback percentage');
  if (c.kind === 'REFERRAL_UNLOCK' && !(c.requiredReferrals && c.requiredReferrals > 0)) p.push('Set how many qualified referrals unlock the cashback');
  if (c.kind === 'REFERRAL_UNLOCK' && !(c.windowDays && c.windowDays > 0)) p.push('Set how many days members have to refer');
  return p;
}

/** Short, plain description of what a campaign pays, for cards and the reward-calculation screen. */
export function campaignHeadline(c: { kind: string; cashbackBps?: number | null; referrerBonusPaise?: number | null; refereeBonusPaise?: number | null; requiredReferrals?: number | null; windowDays?: number | null; perMemberCapPaise: number }) {
  const rupees = (p: number) => `₹${Math.round(p / 100).toLocaleString('en-IN')}`;
  const pct = (b?: number | null) => `${((b ?? 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}%`;
  if (c.kind === 'REFERRAL_BONUS') return `${rupees(c.referrerBonusPaise ?? 0)} for each friend who buys a paid membership${c.refereeBonusPaise ? `, and ${rupees(c.refereeBonusPaise)} for your friend` : ''} — up to ${rupees(c.perMemberCapPaise)}`;
  if (c.kind === 'CASHBACK') return `${pct(c.cashbackBps)} back on delivered HNWmart orders — up to ${rupees(c.perMemberCapPaise)}`;
  return `${pct(c.cashbackBps)} back on HNWmart orders, up to ${rupees(c.perMemberCapPaise)}, once ${c.requiredReferrals} friends buy a paid membership within ${c.windowDays} days`;
}

/** Mask a person's name for a referrer's network list: "Priya Nair" → "Priya N." */
export const shortName = (name: string) => {
  // Ignore bracketed notes such as "(Sample)" and stray punctuation.
  const [first, ...rest] = name.replace(/\([^)]*\)/g, ' ').trim().split(/\s+/).filter((w) => /\p{L}/u.test(w));
  if (!first) return 'Member';
  return rest.length ? `${first} ${rest[rest.length - 1][0]}.` : first;
};

/** A referral code: 8 characters, no look-alike letters. */
export const REFERRAL_CODE_RE = /^HNW[A-HJ-NP-Z2-9]{5}$/;

/* ---------- Schemas ---------- */
const paise = z.coerce.number().int().min(0).max(100_00_00_000);
export const rewardCampaignSchema = z.object({
  name: z.string().trim().min(4).max(80),
  kind: z.enum(REWARD_CAMPAIGN_KINDS),
  summary: z.string().trim().min(10).max(200),
  termsText: z.string().trim().min(40, 'Write the full terms (at least 40 characters)').max(4000),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
  budgetPaise: paise.refine((v) => v > 0, 'Set a budget'),
  perMemberCapPaise: paise.refine((v) => v > 0, 'Set a cap per member'),
  referrerBonusPaise: paise.optional().nullable(),
  refereeBonusPaise: paise.optional().nullable(),
  cashbackBps: z.coerce.number().int().min(0).max(10_000).optional().nullable(),
  requiredReferrals: z.coerce.number().int().min(1).max(20).optional().nullable(),
  windowDays: z.coerce.number().int().min(1).max(REWARD_LIMITS.maxWindowDays).optional().nullable(),
  holdDays: z.coerce.number().int().min(REWARD_LIMITS.minHoldDays).max(60).default(14),
  category: z.string().trim().max(60).optional().nullable(),
}).refine((c) => c.endsAt > c.startsAt, { message: 'The end date must be after the start date', path: ['endsAt'] })
  .refine((c) => c.perMemberCapPaise <= c.budgetPaise, { message: 'The cap per member can’t be more than the budget', path: ['perMemberCapPaise'] });
export type RewardCampaignInput = z.infer<typeof rewardCampaignSchema>;

export const rewardCampaignStatusSchema = z.object({ status: z.enum(['ACTIVE', 'PAUSED', 'ENDED']), reason: z.string().trim().max(300).optional() });

export const rewardWithdrawSchema = z.discriminatedUnion('method', [
  z.object({ method: z.literal('UPI'), amountPaise: z.coerce.number().int().min(REWARD_LIMITS.minWithdrawPaise, 'The smallest withdrawal is ₹100').max(REWARD_LIMITS.maxWithdrawPaise), upiId: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{2,64}@[a-z][a-z0-9]{1,30}$/, 'Enter a valid UPI ID, like name@bank'), holderName: z.string().trim().min(2).max(120) }),
  z.object({ method: z.literal('BANK'), amountPaise: z.coerce.number().int().min(REWARD_LIMITS.minWithdrawPaise, 'The smallest withdrawal is ₹100').max(REWARD_LIMITS.maxWithdrawPaise), accountNumber: z.string().trim().regex(/^\d{9,18}$/, 'Enter 9 to 18 digits'), ifsc: z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Enter a valid IFSC, like HDFC0001234'), holderName: z.string().trim().min(2).max(120) }),
]);
export type RewardWithdrawInput = z.infer<typeof rewardWithdrawSchema>;

export const rewardDisputeSchema = z.object({
  topic: z.enum(DISPUTE_TOPICS),
  reference: z.string().trim().max(60).optional(),
  details: z.string().trim().min(10, 'Tell us a little more (at least 10 characters)').max(1000),
});
export const rewardDisputeDecisionSchema = z.object({
  outcome: z.enum(['RESOLVED', 'REJECTED']),
  note: z.string().trim().min(5, 'Add a short note for the member').max(500),
  adjustmentPaise: z.coerce.number().int().min(-50_000_00).max(50_000_00).optional(),
});
export const rewardPayoutDecisionSchema = z.object({ action: z.enum(['PAY', 'REJECT']), note: z.string().trim().max(300).optional() })
  .refine((d) => d.action === 'PAY' || (d.note && d.note.length >= 5), { message: 'Give the member a reason (at least 5 characters)', path: ['note'] });
export const referralReviewSchema = z.object({ action: z.enum(['APPROVE', 'REJECT']), note: z.string().trim().min(5, 'Add a short note').max(300) });
export const rewardReverseSchema = z.object({ reason: z.string().trim().min(5, 'Give a reason').max(300) });
export const referralCodeField = z.string().trim().toUpperCase().regex(REFERRAL_CODE_RE, 'That referral code doesn’t look right');
