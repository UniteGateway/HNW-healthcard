import { z } from 'zod';

/* ============================== Membership tiers & benefit engine ============================== */

export const MembershipTier = { OXYGEN: 'OXYGEN', SILVER: 'SILVER', GOLD: 'GOLD', PLATINUM: 'PLATINUM', ELITE: 'ELITE' } as const;
export type MembershipTier = keyof typeof MembershipTier;
export const TIER_ORDER: MembershipTier[] = ['OXYGEN', 'SILVER', 'GOLD', 'PLATINUM', 'ELITE'];
export const TIER_LABELS: Record<MembershipTier, string> = { OXYGEN: 'Oxygen', SILVER: 'Silver', GOLD: 'Gold', PLATINUM: 'Platinum', ELITE: 'Elite' };

export const PlanStatus = { ACTIVE: 'ACTIVE', PROPOSED: 'PROPOSED', RETIRED: 'RETIRED' } as const;
export type PlanStatus = keyof typeof PlanStatus;

export const BenefitCategory = {
  OPD: 'OPD',
  TELEMEDICINE: 'TELEMEDICINE',
  DIAGNOSTICS: 'DIAGNOSTICS',
  PHARMACY: 'PHARMACY',
  HOSPITAL: 'HOSPITAL',
  WELLNESS: 'WELLNESS',
  FINANCE: 'FINANCE',
  MARKETPLACE: 'MARKETPLACE',
  SUPPORT: 'SUPPORT',
} as const;
export type BenefitCategory = keyof typeof BenefitCategory;
export const BENEFIT_CATEGORY_LABELS: Record<BenefitCategory, string> = {
  OPD: 'Hospital OPD',
  TELEMEDICINE: 'Telemedicine',
  DIAGNOSTICS: 'Diagnostics',
  PHARMACY: 'Pharmacy',
  HOSPITAL: 'Hospitalisation',
  WELLNESS: 'Wellness',
  FINANCE: 'Wealth & finance',
  MARKETPLACE: 'HNWmart',
  SUPPORT: 'Member support',
};

export const AgreementStatus = { DRAFT: 'DRAFT', ACTIVE: 'ACTIVE', SUSPENDED: 'SUSPENDED', EXPIRED: 'EXPIRED' } as const;
export type AgreementStatus = keyof typeof AgreementStatus;

export const MembershipStatus = { PENDING_PAYMENT: 'PENDING_PAYMENT', PAID: 'PAID', ACTIVE: 'ACTIVE', EXPIRED: 'EXPIRED', CANCELLED: 'CANCELLED' } as const;
export type MembershipStatus = keyof typeof MembershipStatus;

export type BenefitPeriod = 'YEAR' | 'MONTH' | 'TERM';

export interface AgreementLike {
  status: AgreementStatus | string;
  startsAt: Date | string;
  endsAt: Date | string;
  cities: string[];
}
export interface BenefitLike {
  selfProvided: boolean;
  cities: string[];
  agreement: AgreementLike | null;
}

export type BenefitUnavailableReason = 'NO_AGREEMENT' | 'AGREEMENT_NOT_ACTIVE' | 'AGREEMENT_NOT_IN_FORCE' | 'NOT_IN_YOUR_CITY';

const inCity = (cities: string[], city: string | null | undefined) => cities.length === 0 || (!!city && cities.some((c) => c.toLowerCase() === city.toLowerCase()));

/**
 * A benefit is shown to members only when it is live: either HNW provides it itself, or an ACTIVE partner agreement
 * that is in force today covers it in the member's city. Proposed benefits are never presented as available.
 */
export function benefitAvailability(b: BenefitLike, city: string | null | undefined, now: Date = new Date()): { live: boolean; reason?: BenefitUnavailableReason } {
  if (!inCity(b.cities, city)) return { live: false, reason: 'NOT_IN_YOUR_CITY' };
  if (b.selfProvided) return { live: true };
  const a = b.agreement;
  if (!a) return { live: false, reason: 'NO_AGREEMENT' };
  if (a.status !== 'ACTIVE') return { live: false, reason: 'AGREEMENT_NOT_ACTIVE' };
  if (new Date(a.startsAt) > now || new Date(a.endsAt) < now) return { live: false, reason: 'AGREEMENT_NOT_IN_FORCE' };
  if (!inCity(a.cities, city)) return { live: false, reason: 'NOT_IN_YOUR_CITY' };
  return { live: true };
}

/** Start of the usage window that a benefit limit applies to. */
export function usageWindowStart(period: BenefitPeriod, termStart: Date, now: Date = new Date()): Date {
  if (period === 'TERM') return termStart;
  if (period === 'MONTH') return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  // YEAR: membership years counted from the term start.
  const start = new Date(termStart);
  while (true) {
    const next = new Date(start);
    next.setUTCFullYear(next.getUTCFullYear() + 1);
    if (next > now) return start;
    start.setUTCFullYear(start.getUTCFullYear() + 1);
  }
}

export function remainingUses(limit: number | null, used: number): number | null {
  return limit == null ? null : Math.max(0, limit - used);
}

/** Membership price with GST, after an optional upgrade credit. All amounts in paise. */
export function membershipPrice(basePaise: number, gstRateBps: number, creditPaise = 0) {
  const net = Math.max(0, basePaise - Math.max(0, creditPaise));
  const gst = Math.round((net * gstRateBps) / 10_000);
  return { basePaise, creditPaise: basePaise - net, netPaise: net, gstPaise: gst, totalPaise: net + gst };
}

/** Pro-rata credit for the unused part of the current term, used when upgrading to a higher tier. */
export function upgradeCredit(paidBasePaise: number, termStart: Date, termEnd: Date, now: Date = new Date()): number {
  const total = termEnd.getTime() - termStart.getTime();
  if (total <= 0) return 0;
  const left = Math.min(total, Math.max(0, termEnd.getTime() - now.getTime()));
  return Math.floor((paidBasePaise * left) / total);
}

export const RENEWAL_WINDOW_DAYS = 30;
export function canRenew(endsAt: Date | null, now: Date = new Date()): boolean {
  if (!endsAt) return false;
  return endsAt.getTime() - now.getTime() <= RENEWAL_WINDOW_DAYS * 86_400_000;
}

export function addMonths(d: Date, months: number): Date {
  const x = new Date(d);
  x.setUTCMonth(x.getUTCMonth() + months);
  return x;
}

/** Shows only initials and last name letter — used when a provider scans a card. */
export function maskName(name: string): string {
  return name
    .replace(/\s*\(.*\)\s*/, ' ')
    .trim()
    .split(/\s+/)
    .map((w) => w[0] + '••••') // fixed length: does not reveal how long the name is
    .join(' ');
}

/* ============================== Consent (DPDP Act, 2023) ============================== */

export const CONSENT_VERSION = '2026-12';
export const CONSENT_PURPOSES = [
  { code: 'TERMS_OF_USE', title: 'Terms of use', description: 'The rules for using HNW services.', required: true },
  { code: 'PRIVACY_NOTICE', title: 'Privacy notice & data processing', description: 'Processing your personal data to provide HNW services, as described in the privacy notice.', required: true },
  { code: 'MARKETING_COMMUNICATIONS', title: 'Offers and updates', description: 'Emails and messages about HNW offers, events and health camps.', required: false },
  { code: 'PERSONALISED_RECOMMENDATIONS', title: 'Personalised recommendations', description: 'Using your activity on HNW (never medical records) to suggest relevant services.', required: false },
  { code: 'ANONYMISED_RESEARCH', title: 'Anonymised research', description: 'Including your de-identified usage data in aggregate service-improvement research.', required: false },
] as const;
export type ConsentPurpose = (typeof CONSENT_PURPOSES)[number]['code'];
export const CONSENT_CODES = CONSENT_PURPOSES.map((p) => p.code) as [ConsentPurpose, ...ConsentPurpose[]];

/* ============================== OTP ============================== */
export const OTP_TTL_MS = 5 * 60_000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_MAX_REQUESTS_PER_10_MIN = 3;

/** Normalises an Indian mobile to its 10-digit form. */
export function normalizeIndianMobile(phone: string): string {
  return phone.replace(/\D/g, '').slice(-10);
}

/* ============================== Schemas ============================== */
const mobile = z
  .string()
  .transform((v) => v.replace(/[\s-]/g, ''))
  .pipe(z.string().regex(/^(?:\+?91)?[6-9]\d{9}$/, 'Enter a valid Indian mobile number'))
  .transform(normalizeIndianMobile);

export const otpRequestSchema = z.object({ phone: mobile, purpose: z.enum(['LOGIN', 'VERIFY_PHONE', 'RESET_PASSWORD']) });
export type OtpRequestInput = z.infer<typeof otpRequestSchema>;
export const otpVerifySchema = z.object({ phone: mobile, purpose: z.enum(['LOGIN', 'VERIFY_PHONE', 'RESET_PASSWORD']), code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code') });
export type OtpVerifyInput = z.infer<typeof otpVerifySchema>;

export const consentUpdateSchema = z.object({ purpose: z.enum(CONSENT_CODES), granted: z.boolean() });
export type ConsentUpdateInput = z.infer<typeof consentUpdateSchema>;

export const profileUpdateSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  city: z.string().trim().min(2).max(80).optional(),
});
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;

export const zMembershipTier = z.enum(['OXYGEN', 'SILVER', 'GOLD', 'PLATINUM', 'ELITE']);
export const membershipCheckoutSchema = z.object({
  tier: zMembershipTier,
  holderName: z.string().trim().min(2).max(120),
  city: z.string().trim().min(2).max(80),
  idempotencyKey: z.string().min(8).max(100),
  /** Sales partner code from their link or typed at checkout (optional; never changes the price). */
  agentCode: z.string().trim().max(20).optional(),
});
export type MembershipCheckoutInput = z.infer<typeof membershipCheckoutSchema>;
export const membershipPaySchema = z.object({ simulateFailure: z.boolean().optional() });
export const membershipUpgradeSchema = z.object({ tier: zMembershipTier, idempotencyKey: z.string().min(8).max(100), agentCode: z.string().trim().max(20).optional() });
export const membershipRenewSchema = z.object({ idempotencyKey: z.string().min(8).max(100), agentCode: z.string().trim().max(20).optional() });
export const cardVerifySchema = z.object({ token: z.string().min(16).max(200), orgId: z.string().min(1) });
export const benefitRedeemSchema = z.object({ token: z.string().min(16).max(200), orgId: z.string().min(1), benefitId: z.string().min(1), note: z.string().trim().max(300).optional() });
export type BenefitRedeemInput = z.infer<typeof benefitRedeemSchema>;

export const planUpdateSchema = z.object({
  pricePaise: z.number().int().min(0).max(100_000_000).optional(),
  status: z.enum(['ACTIVE', 'PROPOSED', 'RETIRED']).optional(),
  priceApproved: z.boolean().optional(),
});
export const agreementStatusSchema = z.object({ status: z.enum(['DRAFT', 'ACTIVE', 'SUSPENDED', 'EXPIRED']) });
