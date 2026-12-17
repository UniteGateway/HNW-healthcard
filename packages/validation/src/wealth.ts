import { z } from 'zod';

/**
 * Module 12 — Wealth & finance, and Module 22 — financial partner portal.
 *
 * HNW is a marketplace and education layer only. Regulated work — lending decisions, KYC, insurance
 * underwriting, policy issue, claim decisions, investment advice — is done by the licensed partner.
 * HNW never holds loan money, premiums or investments, never runs a wallet, and never promises an outcome.
 */

export const WEALTH_LIMITS = {
  minAge: 18,
  maxOpenApplications: 5,
  maxFoirPct: 50,
  leadDays: 30,
  offerDays: 7,
  claimDecisionDays: 30,
  coolingOffDays: 3,
  maxGoals: 10,
  compareMax: 3,
} as const;
const DAY = 86_400_000;

/* ------------------------------------------------------------------ partners */

export const PARTNER_KINDS = ['BANK', 'NBFC', 'INSURER', 'INSURANCE_BROKER', 'INVESTMENT_ADVISER', 'MF_DISTRIBUTOR'] as const;
export type PartnerKind = (typeof PARTNER_KINDS)[number];
export const PARTNER_KIND_LABEL: Record<PartnerKind, string> = {
  BANK: 'Bank', NBFC: 'NBFC (non-bank lender)', INSURER: 'Insurance company', INSURANCE_BROKER: 'Insurance broker',
  INVESTMENT_ADVISER: 'SEBI-registered investment adviser', MF_DISTRIBUTOR: 'Mutual fund distributor',
};
export const PARTNER_REGULATOR: Record<PartnerKind, string> = {
  BANK: 'RBI', NBFC: 'RBI', INSURER: 'IRDAI', INSURANCE_BROKER: 'IRDAI', INVESTMENT_ADVISER: 'SEBI', MF_DISTRIBUTOR: 'AMFI / SEBI',
};

export const PRODUCT_CATEGORIES = ['LOAN', 'CARD', 'INSURANCE', 'INVESTMENT', 'ADVISORY'] as const;
export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];
export const PRODUCT_CATEGORY_LABEL: Record<ProductCategory, string> = {
  LOAN: 'Loans', CARD: 'Bank cards', INSURANCE: 'Insurance', INVESTMENT: 'Savings & investments', ADVISORY: 'Advice sessions',
};

/** What each kind of licensed partner may offer on HNW. */
export const KIND_CATEGORIES: Record<PartnerKind, ProductCategory[]> = {
  BANK: ['LOAN', 'CARD', 'INVESTMENT'],
  NBFC: ['LOAN'],
  INSURER: ['INSURANCE'],
  INSURANCE_BROKER: ['INSURANCE'],
  INVESTMENT_ADVISER: ['ADVISORY'],
  MF_DISTRIBUTOR: ['INVESTMENT'],
};

export const PRODUCT_SUBTYPES = {
  LOAN: ['PERSONAL', 'MEDICAL', 'SECURED_GOLD', 'SECURED_PROPERTY'],
  CARD: ['CREDIT_CARD', 'DEBIT_CARD'],
  INSURANCE: ['HEALTH', 'TERM_LIFE', 'PERSONAL_ACCIDENT', 'CRITICAL_ILLNESS'],
  INVESTMENT: ['FIXED_DEPOSIT', 'RECURRING_DEPOSIT', 'MUTUAL_FUND'],
  ADVISORY: ['FINANCIAL_PLANNING', 'RETIREMENT', 'TAX_PLANNING'],
} as const satisfies Record<ProductCategory, readonly string[]>;
export type ProductSubtype = (typeof PRODUCT_SUBTYPES)[ProductCategory][number];
export const ALL_SUBTYPES = Object.values(PRODUCT_SUBTYPES).flat() as ProductSubtype[];
export const SUBTYPE_LABEL: Record<ProductSubtype, string> = {
  PERSONAL: 'Personal loan', MEDICAL: 'Medical loan', SECURED_GOLD: 'Gold loan', SECURED_PROPERTY: 'Loan against property',
  CREDIT_CARD: 'Credit card', DEBIT_CARD: 'Debit card',
  HEALTH: 'Health insurance', TERM_LIFE: 'Term life insurance', PERSONAL_ACCIDENT: 'Personal accident cover', CRITICAL_ILLNESS: 'Critical illness cover',
  FIXED_DEPOSIT: 'Fixed deposit', RECURRING_DEPOSIT: 'Recurring deposit', MUTUAL_FUND: 'Mutual fund (SIP)',
  FINANCIAL_PLANNING: 'Financial planning session', RETIREMENT: 'Retirement planning session', TAX_PLANNING: 'Tax planning session',
};
export const subtypeCategory = (s: ProductSubtype): ProductCategory =>
  (Object.keys(PRODUCT_SUBTYPES) as ProductCategory[]).find((c) => (PRODUCT_SUBTYPES[c] as readonly string[]).includes(s))!;

/** SEBI riskometer levels, used for investment products. */
export const RISK_LEVELS = ['LOW', 'LOW_TO_MODERATE', 'MODERATE', 'MODERATELY_HIGH', 'HIGH', 'VERY_HIGH'] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];
export const RISK_LABEL: Record<RiskLevel, string> = {
  LOW: 'Low', LOW_TO_MODERATE: 'Low to moderate', MODERATE: 'Moderate', MODERATELY_HIGH: 'Moderately high', HIGH: 'High', VERY_HIGH: 'Very high',
};

export const WORK_TYPES = ['SALARIED', 'SELF_EMPLOYED', 'BUSINESS', 'RETIRED', 'STUDENT', 'HOMEMAKER', 'OTHER'] as const;
export type WorkType = (typeof WORK_TYPES)[number];
export const WORK_LABEL: Record<WorkType, string> = {
  SALARIED: 'Salaried', SELF_EMPLOYED: 'Self-employed professional', BUSINESS: 'Business owner', RETIRED: 'Retired', STUDENT: 'Student', HOMEMAKER: 'Homemaker', OTHER: 'Other',
};

export const partnerProfileSchema = z.object({
  kind: z.enum(PARTNER_KINDS),
  registrationNo: z.string().trim().min(3).max(60),
  grievanceOfficer: z.string().trim().min(3).max(80),
  grievanceEmail: z.string().trim().email().max(120),
  grievancePhone: z.string().trim().min(6).max(20),
  website: z.string().trim().url().max(200).optional().or(z.literal('')),
  about: z.string().trim().max(600).optional().or(z.literal('')),
});

const GUARANTEE_RE = /\b(guarantee[sd]?|assured returns?|risk[- ]free|double your money|sure[- ]shot|100% safe)\b/i;

/** Product details a partner publishes. Amounts in paise, rates in basis points (1% = 100 bps). */
export const productSchema = z.object({
  subtype: z.enum(ALL_SUBTYPES as [ProductSubtype, ...ProductSubtype[]]),
  name: z.string().trim().min(3).max(100),
  summary: z.string().trim().min(10).max(400),
  features: z.array(z.string().trim().min(2).max(140)).max(8).default([]),
  minAmountPaise: z.number().int().min(0).max(1e12).optional(),
  maxAmountPaise: z.number().int().min(0).max(1e12).optional(),
  minRateBps: z.number().int().min(0).max(6000).optional(),
  maxRateBps: z.number().int().min(0).max(6000).optional(),
  minTenureMonths: z.number().int().min(1).max(480).optional(),
  maxTenureMonths: z.number().int().min(1).max(480).optional(),
  processingFeeBps: z.number().int().min(0).max(1000).optional(),
  minAge: z.number().int().min(18).max(80).default(21),
  maxAge: z.number().int().min(18).max(99).default(65),
  minMonthlyIncomePaise: z.number().int().min(0).max(1e10).optional(),
  employmentTypes: z.array(z.enum(WORK_TYPES)).max(WORK_TYPES.length).default([]),
  /** Insurance: indicative starting premium per year and sum-insured options. */
  premiumFromPaise: z.number().int().min(0).max(1e10).optional(),
  sumInsuredOptionsPaise: z.array(z.number().int().min(0).max(1e12)).max(8).default([]),
  waitingPeriodMonths: z.number().int().min(0).max(60).optional(),
  exclusions: z.array(z.string().trim().min(2).max(140)).max(8).default([]),
  /** Investments. */
  riskLevel: z.enum(RISK_LEVELS).optional(),
  lockInMonths: z.number().int().min(0).max(240).optional(),
  /** Advice sessions. */
  sessionFeePaise: z.number().int().min(0).max(1e8).optional(),
  sessionMinutes: z.number().int().min(15).max(180).optional(),
});
export type ProductInput = z.infer<typeof productSchema>;

/**
 * Checks a product before HNW reviews it. Returns plain-language problems; an empty list means it can be
 * submitted. Loans must disclose the APR range, fees and tenure (RBI key fact statement); investments must
 * carry a riskometer level and may never promise returns.
 */
export function productProblems(p: ProductInput, kind: PartnerKind): string[] {
  const out: string[] = [];
  const cat = subtypeCategory(p.subtype);
  if (!KIND_CATEGORIES[kind].includes(cat)) out.push(`A ${PARTNER_KIND_LABEL[kind].toLowerCase()} can’t offer ${PRODUCT_CATEGORY_LABEL[cat].toLowerCase()} on HNW.`);
  const range = (a?: number, b?: number, what?: string) => {
    if (a == null || b == null) out.push(`Give the ${what} range.`);
    else if (a > b) out.push(`The lowest ${what} is higher than the highest.`);
  };
  if (cat === 'LOAN') {
    range(p.minRateBps, p.maxRateBps, 'annual interest rate (APR)');
    range(p.minAmountPaise, p.maxAmountPaise, 'loan amount');
    range(p.minTenureMonths, p.maxTenureMonths, 'tenure');
    if (p.processingFeeBps == null) out.push('State the processing fee (0 if none).');
  }
  if (cat === 'CARD' && p.subtype === 'CREDIT_CARD' && (p.minRateBps == null || p.maxRateBps == null)) out.push('State the card’s interest rate range on unpaid balances.');
  if (cat === 'INSURANCE') {
    if (p.premiumFromPaise == null) out.push('Give an indicative starting premium.');
    if (!p.sumInsuredOptionsPaise.length) out.push('List at least one sum-insured option.');
    if (p.subtype === 'HEALTH' && p.waitingPeriodMonths == null) out.push('State the waiting period for pre-existing conditions.');
    if (!p.exclusions.length) out.push('List the main exclusions.');
  }
  if (cat === 'INVESTMENT') {
    if (!p.riskLevel) out.push('Choose a riskometer level.');
    if (p.subtype === 'FIXED_DEPOSIT' || p.subtype === 'RECURRING_DEPOSIT') range(p.minRateBps, p.maxRateBps, 'interest rate');
  }
  if (cat === 'ADVISORY' && (p.sessionFeePaise == null || !p.sessionMinutes)) out.push('Give the session fee and length.');
  if (p.minAge > p.maxAge) out.push('The minimum age is higher than the maximum.');
  const text = [p.name, p.summary, ...p.features].join(' ');
  if (GUARANTEE_RE.test(text)) out.push('Remove words that promise guaranteed or risk-free results.');
  return out;
}

/* ------------------------------------------------------------------ calculators */

/** Monthly instalment (reducing balance). Amount in paise, rate in basis points a year. */
export function emi(principalPaise: number, annualRateBps: number, months: number): number {
  if (principalPaise <= 0 || months <= 0) return 0;
  const r = annualRateBps / 10_000 / 12;
  if (r === 0) return Math.round(principalPaise / months);
  const f = Math.pow(1 + r, months);
  return Math.round((principalPaise * r * f) / (f - 1));
}

export function loanTotals(principalPaise: number, annualRateBps: number, months: number, feeBps = 0) {
  const m = emi(principalPaise, annualRateBps, months);
  const total = m * months;
  const fee = Math.round((principalPaise * feeBps) / 10_000);
  return { emiPaise: m, totalPaise: total, interestPaise: Math.max(0, total - principalPaise), feePaise: fee };
}

/** Future value of a monthly SIP at an assumed yearly return (illustration only). */
export function sipFutureValue(monthlyPaise: number, annualReturnBps: number, months: number): number {
  const r = annualReturnBps / 10_000 / 12;
  if (r === 0) return monthlyPaise * months;
  return Math.round(monthlyPaise * ((Math.pow(1 + r, months) - 1) / r) * (1 + r));
}

/** Fixed deposit maturity with quarterly compounding, as most Indian banks quote. */
export function fdMaturity(principalPaise: number, annualRateBps: number, months: number): number {
  const q = months / 3;
  return Math.round(principalPaise * Math.pow(1 + annualRateBps / 10_000 / 4, q));
}

/** Rough life cover need: 10× yearly income plus loans, less savings. A rule of thumb, not advice. */
export function lifeCoverNeed(annualIncomePaise: number, loansPaise: number, savingsPaise: number): number {
  return Math.max(0, annualIncomePaise * 10 + loansPaise - savingsPaise);
}

/** Monthly amount needed to reach a goal by a date, with no growth assumed. */
export function monthlyToGoal(targetPaise: number, savedPaise: number, targetDate: Date, now = new Date()): number {
  const months = Math.max(1, Math.ceil((targetDate.getTime() - now.getTime()) / (30.44 * DAY)));
  return Math.max(0, Math.ceil((targetPaise - savedPaise) / months));
}

export const calcSchema = z.object({
  kind: z.enum(['EMI', 'SIP', 'FD', 'COVER']),
  amountPaise: z.number().int().min(0).max(1e12),
  rateBps: z.number().int().min(0).max(6000).default(0),
  months: z.number().int().min(1).max(480).default(12),
  loansPaise: z.number().int().min(0).max(1e12).default(0),
  savingsPaise: z.number().int().min(0).max(1e12).default(0),
});

/* ------------------------------------------------------------------ profile & eligibility */

export const financialProfileSchema = z.object({
  employmentType: z.enum(WORK_TYPES),
  employer: z.string().trim().max(100).optional().or(z.literal('')),
  monthlyIncomePaise: z.number().int().min(0).max(1e10),
  existingEmiPaise: z.number().int().min(0).max(1e10).default(0),
  dependants: z.number().int().min(0).max(15).default(0),
  creditScore: z.number().int().min(300).max(900).optional(),
  city: z.string().trim().min(2).max(60),
  goals: z.array(z.enum(['HEALTH_COVER', 'LIFE_COVER', 'EMERGENCY_FUND', 'HOME', 'EDUCATION', 'RETIREMENT', 'DEBT_FREE'])).max(7).default([]),
});
export type FinancialProfile = z.infer<typeof financialProfileSchema>;

export interface EligibilityProduct {
  subtype: ProductSubtype; minAge: number; maxAge: number; minMonthlyIncomePaise?: number | null; employmentTypes: string[];
  minAmountPaise?: number | null; maxAmountPaise?: number | null; minTenureMonths?: number | null; maxTenureMonths?: number | null; maxRateBps?: number | null;
}
export type EligibilityStatus = 'LIKELY' | 'UNLIKELY' | 'INCOMPLETE';

/**
 * An indicative check only — never a credit decision. The lender alone decides, after its own KYC,
 * bureau check and underwriting. Uses the fixed obligation-to-income ratio (FOIR) most lenders apply.
 */
export function indicativeEligibility(p: EligibilityProduct, profile: FinancialProfile | null, age: number | null, amountPaise?: number, tenureMonths?: number) {
  const reasons: string[] = [];
  if (!profile || age == null) return { status: 'INCOMPLETE' as EligibilityStatus, reasons: ['Complete your financial profile and date of birth first.'], emiPaise: 0, foirPct: 0 };
  if (age < p.minAge || age > p.maxAge) reasons.push(`Applicants must be ${p.minAge}–${p.maxAge} years old.`);
  if (p.employmentTypes.length && !p.employmentTypes.includes(profile.employmentType)) reasons.push(`This product is for ${p.employmentTypes.map((e) => WORK_LABEL[e as WorkType]?.toLowerCase() ?? e).join(', ')} applicants.`);
  if (p.minMonthlyIncomePaise && profile.monthlyIncomePaise < p.minMonthlyIncomePaise) reasons.push('Your monthly income is below the lender’s minimum.');
  let emiPaise = 0;
  let foirPct = profile.monthlyIncomePaise ? Math.round((profile.existingEmiPaise / profile.monthlyIncomePaise) * 100) : 100;
  const cat = subtypeCategory(p.subtype);
  if (cat === 'LOAN' && amountPaise && tenureMonths) {
    if (p.minAmountPaise != null && amountPaise < p.minAmountPaise) reasons.push('The amount is below this loan’s minimum.');
    if (p.maxAmountPaise != null && amountPaise > p.maxAmountPaise) reasons.push('The amount is above this loan’s maximum.');
    if (p.minTenureMonths != null && tenureMonths < p.minTenureMonths) reasons.push('The tenure is shorter than this loan allows.');
    if (p.maxTenureMonths != null && tenureMonths > p.maxTenureMonths) reasons.push('The tenure is longer than this loan allows.');
    emiPaise = emi(amountPaise, p.maxRateBps ?? 1800, tenureMonths);
    foirPct = profile.monthlyIncomePaise ? Math.round(((profile.existingEmiPaise + emiPaise) / profile.monthlyIncomePaise) * 100) : 100;
    if (foirPct > WEALTH_LIMITS.maxFoirPct) reasons.push(`All your EMIs would take ${foirPct}% of your income; most lenders stop at ${WEALTH_LIMITS.maxFoirPct}%.`);
  }
  return { status: (reasons.length ? 'UNLIKELY' : 'LIKELY') as EligibilityStatus, reasons, emiPaise, foirPct };
}

export const ageFrom = (dob: Date | null | undefined, now = new Date()) => {
  if (!dob) return null;
  let a = now.getUTCFullYear() - dob.getUTCFullYear();
  const m = now.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < dob.getUTCDate())) a--;
  return a;
};

/* ------------------------------------------------------------------ applications */

export const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const maskPan = (pan: string) => `${pan.slice(0, 2)}XXX${pan.slice(5, 6)}XXX${pan.slice(9)}`;

export const HEALTH_DECLARATION = [
  { key: 'tobacco', text: 'Have you used tobacco or nicotine in the last 12 months?' },
  { key: 'hospitalised', text: 'Have you been admitted to hospital in the last 5 years?' },
  { key: 'chronic', text: 'Are you being treated for a long-term condition (for example diabetes, high blood pressure, heart, kidney or thyroid disease)?' },
  { key: 'surgery', text: 'Has a doctor advised surgery or further tests that haven’t happened yet?' },
] as const;

export const applicationSchema = z.object({
  productId: z.string().min(1),
  amountPaise: z.number().int().min(0).max(1e12).optional(),
  tenureMonths: z.number().int().min(1).max(480).optional(),
  sumInsuredPaise: z.number().int().min(0).max(1e12).optional(),
  fullName: z.string().trim().min(3).max(80),
  pan: z.string().trim().toUpperCase().regex(PAN_RE, 'Enter a valid PAN, like ABCDE1234F'),
  /** Only the last four digits — HNW never stores a full Aadhaar number. */
  aadhaarLast4: z.string().trim().regex(/^\d{4}$/, 'Enter only the last 4 digits').optional().or(z.literal('')),
  addressLine: z.string().trim().min(5).max(200),
  pincode: z.string().trim().regex(/^[1-9]\d{5}$/, 'Enter a 6-digit PIN code'),
  purpose: z.string().trim().max(200).optional().or(z.literal('')),
  /** Medical loans: the hospital and its estimate only — never a diagnosis. */
  hospitalName: z.string().trim().max(120).optional().or(z.literal('')),
  nominee: z.string().trim().max(80).optional().or(z.literal('')),
  healthDeclaration: z.record(z.string(), z.boolean()).optional(),
  healthDetails: z.string().trim().max(600).optional().or(z.literal('')),
  shareHealthDeclaration: z.boolean().default(false),
  consent: z.literal(true, { errorMap: () => ({ message: 'You must agree to share these details with the partner' }) }),
});
export type ApplicationInput = z.infer<typeof applicationSchema>;

export const APP_STATUSES = ['SUBMITTED', 'INFO_REQUESTED', 'KYC_VERIFIED', 'OFFERED', 'ACCEPTED', 'COMPLETED', 'REJECTED', 'DECLINED', 'WITHDRAWN', 'EXPIRED'] as const;
export type AppStatus = (typeof APP_STATUSES)[number];
export const APP_OPEN: AppStatus[] = ['SUBMITTED', 'INFO_REQUESTED', 'KYC_VERIFIED', 'OFFERED', 'ACCEPTED'];
export const APP_STATUS_LABEL: Record<AppStatus, string> = {
  SUBMITTED: 'Submitted', INFO_REQUESTED: 'More information needed', KYC_VERIFIED: 'KYC verified — under review', OFFERED: 'Offer ready',
  ACCEPTED: 'Offer accepted', COMPLETED: 'Completed', REJECTED: 'Not approved', DECLINED: 'Offer declined', WITHDRAWN: 'Withdrawn', EXPIRED: 'Offer expired',
};
export const completedLabel = (cat: ProductCategory) => (cat === 'LOAN' ? 'Disbursed' : cat === 'INSURANCE' ? 'Policy issued' : cat === 'CARD' ? 'Card issued' : 'Completed');

type Actor = 'MEMBER' | 'PARTNER';
const MOVES: Record<Actor, Partial<Record<AppStatus, AppStatus[]>>> = {
  PARTNER: {
    SUBMITTED: ['KYC_VERIFIED', 'INFO_REQUESTED', 'REJECTED'],
    INFO_REQUESTED: ['REJECTED'],
    KYC_VERIFIED: ['OFFERED', 'INFO_REQUESTED', 'REJECTED'],
    ACCEPTED: ['COMPLETED'],
  },
  MEMBER: {
    SUBMITTED: ['WITHDRAWN'],
    INFO_REQUESTED: ['SUBMITTED', 'WITHDRAWN'],
    KYC_VERIFIED: ['WITHDRAWN'],
    OFFERED: ['ACCEPTED', 'DECLINED', 'WITHDRAWN'],
    ACCEPTED: ['WITHDRAWN'],
  },
};
export const canMove = (actor: Actor, from: AppStatus, to: AppStatus) => (MOVES[actor][from] ?? []).includes(to);

export const kycSchema = z.object({
  decision: z.enum(['VERIFIED', 'INFO_REQUESTED', 'REJECTED']),
  note: z.string().trim().max(500).optional().or(z.literal('')),
}).refine((v) => v.decision === 'VERIFIED' || (v.note && v.note.length >= 5), { message: 'Tell the applicant what is needed or why', path: ['note'] });

/** The partner's underwriting decision. Loans carry a key fact statement the member sees before accepting. */
export const offerSchema = z.object({
  decision: z.enum(['OFFER', 'REJECT']),
  amountPaise: z.number().int().min(0).max(1e12).optional(),
  rateBps: z.number().int().min(0).max(6000).optional(),
  tenureMonths: z.number().int().min(1).max(480).optional(),
  feePaise: z.number().int().min(0).max(1e10).optional(),
  premiumPaise: z.number().int().min(0).max(1e10).optional(),
  sumInsuredPaise: z.number().int().min(0).max(1e12).optional(),
  conditions: z.string().trim().max(600).optional().or(z.literal('')),
  reason: z.string().trim().max(500).optional().or(z.literal('')),
}).superRefine((v, ctx) => {
  if (v.decision === 'REJECT' && (!v.reason || v.reason.length < 5)) ctx.addIssue({ code: 'custom', path: ['reason'], message: 'Give the applicant a reason' });
});

export function offerProblems(cat: ProductCategory, o: z.infer<typeof offerSchema>): string[] {
  if (o.decision === 'REJECT') return [];
  const out: string[] = [];
  if (cat === 'LOAN') {
    if (!o.amountPaise) out.push('Enter the approved amount.');
    if (o.rateBps == null) out.push('Enter the annual interest rate (APR).');
    if (!o.tenureMonths) out.push('Enter the tenure.');
    if (o.feePaise == null) out.push('Enter all fees (0 if none).');
  }
  if (cat === 'INSURANCE') {
    if (!o.premiumPaise) out.push('Enter the yearly premium.');
    if (!o.sumInsuredPaise) out.push('Enter the sum insured.');
  }
  if (cat === 'CARD' && !o.amountPaise) out.push('Enter the credit limit.');
  return out;
}

export const completeSchema = z.object({
  reference: z.string().trim().min(3).max(60),
  amountPaise: z.number().int().min(0).max(1e12).optional(),
  policyNumber: z.string().trim().max(60).optional().or(z.literal('')),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
});

export const DOC_KINDS = ['PAN', 'ADDRESS_PROOF', 'INCOME_PROOF', 'BANK_STATEMENT', 'PHOTO', 'HOSPITAL_ESTIMATE', 'OTHER'] as const;
export type DocKind = (typeof DOC_KINDS)[number];
export const DOC_KIND_LABEL: Record<DocKind, string> = {
  PAN: 'PAN card', ADDRESS_PROOF: 'Address proof (masked Aadhaar, passport, utility bill)', INCOME_PROOF: 'Income proof (salary slips or ITR)',
  BANK_STATEMENT: 'Bank statement', PHOTO: 'Photograph', HOSPITAL_ESTIMATE: 'Hospital cost estimate', OTHER: 'Other document',
};
export const REQUIRED_DOCS: Record<ProductCategory, DocKind[]> = {
  LOAN: ['PAN', 'ADDRESS_PROOF', 'INCOME_PROOF', 'BANK_STATEMENT'],
  CARD: ['PAN', 'ADDRESS_PROOF', 'INCOME_PROOF'],
  INSURANCE: ['PAN', 'ADDRESS_PROOF'],
  INVESTMENT: ['PAN'],
  ADVISORY: [],
};
const FILE = z.object({ name: z.string().trim().min(1).max(120), mime: z.enum(['application/pdf', 'image/png', 'image/jpeg']), base64: z.string().min(10) });
export const financeDocSchema = z.object({ kind: z.enum(DOC_KINDS), file: FILE });
export const docReviewSchema = z.object({ status: z.enum(['ACCEPTED', 'REJECTED']), note: z.string().trim().max(300).optional().or(z.literal('')) });

/* ------------------------------------------------------------------ leads & advice */

export const leadSchema = z.object({
  productId: z.string().min(1),
  preferredTime: z.enum(['MORNING', 'AFTERNOON', 'EVENING']).default('MORNING'),
  message: z.string().trim().max(300).optional().or(z.literal('')),
  consent: z.literal(true, { errorMap: () => ({ message: 'You must agree to be contacted' }) }),
});
export const LEAD_STATUSES = ['NEW', 'CONTACTED', 'CONVERTED', 'CLOSED', 'WITHDRAWN', 'EXPIRED'] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export const leadUpdateSchema = z.object({ status: z.enum(['CONTACTED', 'CONVERTED', 'CLOSED']), note: z.string().trim().max(300).optional().or(z.literal('')) });

export const advisorBookingSchema = z.object({
  productId: z.string().min(1),
  topic: z.string().trim().min(5).max(300),
  preferredDate: z.coerce.date(),
  preferredSlot: z.enum(['MORNING', 'AFTERNOON', 'EVENING']),
  consent: z.literal(true, { errorMap: () => ({ message: 'You must agree to share your details with the adviser' }) }),
});
export const advisorUpdateSchema = z.object({
  status: z.enum(['CONFIRMED', 'COMPLETED', 'CANCELLED']),
  scheduledAt: z.coerce.date().optional(),
  note: z.string().trim().max(300).optional().or(z.literal('')),
});

/* ------------------------------------------------------------------ policies & claims */

export const POLICY_KINDS = ['HEALTH', 'TERM_LIFE', 'PERSONAL_ACCIDENT', 'CRITICAL_ILLNESS', 'MOTOR', 'HOME', 'OTHER'] as const;
export const POLICY_KIND_LABEL: Record<(typeof POLICY_KINDS)[number], string> = {
  HEALTH: 'Health', TERM_LIFE: 'Term life', PERSONAL_ACCIDENT: 'Personal accident', CRITICAL_ILLNESS: 'Critical illness', MOTOR: 'Motor', HOME: 'Home', OTHER: 'Other',
};
export const externalPolicySchema = z.object({
  kind: z.enum(POLICY_KINDS),
  insurerName: z.string().trim().min(2).max(100),
  policyNumber: z.string().trim().min(3).max(60),
  planName: z.string().trim().max(100).optional().or(z.literal('')),
  sumInsuredPaise: z.number().int().min(0).max(1e12),
  premiumPaise: z.number().int().min(0).max(1e10),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  nominee: z.string().trim().max(80).optional().or(z.literal('')),
}).refine((v) => v.endDate > v.startDate, { message: 'The end date must be after the start date', path: ['endDate'] });

export const renewalDue = (endDate: Date, now = new Date()) => {
  const days = Math.ceil((endDate.getTime() - now.getTime()) / DAY);
  return { days, due: days >= 0 && days <= 30, lapsed: days < 0 };
};

export const CLAIM_TYPES = ['CASHLESS', 'REIMBURSEMENT'] as const;
export const claimSchema = z.object({
  policyId: z.string().min(1),
  type: z.enum(CLAIM_TYPES),
  hospitalName: z.string().trim().min(3).max(120),
  admissionDate: z.coerce.date(),
  dischargeDate: z.coerce.date().optional(),
  amountPaise: z.number().int().min(1).max(1e11),
  /** Shared only with the insurer handling this claim. */
  reason: z.string().trim().min(3).max(500),
  consent: z.literal(true, { errorMap: () => ({ message: 'You must agree to share these details with your insurer' }) }),
});
export const CLAIM_STATUSES = ['INTIMATED', 'DOCS_REQUESTED', 'UNDER_REVIEW', 'APPROVED', 'PARTIALLY_APPROVED', 'REJECTED', 'SETTLED', 'WITHDRAWN'] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];
export const CLAIM_STATUS_LABEL: Record<ClaimStatus, string> = {
  INTIMATED: 'Reported to insurer', DOCS_REQUESTED: 'Documents requested', UNDER_REVIEW: 'Under review', APPROVED: 'Approved',
  PARTIALLY_APPROVED: 'Partly approved', REJECTED: 'Rejected', SETTLED: 'Paid', WITHDRAWN: 'Withdrawn',
};
const CLAIM_MOVES: Partial<Record<ClaimStatus, ClaimStatus[]>> = {
  INTIMATED: ['DOCS_REQUESTED', 'UNDER_REVIEW', 'REJECTED'],
  DOCS_REQUESTED: ['UNDER_REVIEW', 'REJECTED'],
  UNDER_REVIEW: ['DOCS_REQUESTED', 'APPROVED', 'PARTIALLY_APPROVED', 'REJECTED'],
  APPROVED: ['SETTLED'],
  PARTIALLY_APPROVED: ['SETTLED'],
};
export const canMoveClaim = (from: ClaimStatus, to: ClaimStatus) => (CLAIM_MOVES[from] ?? []).includes(to);
export const claimUpdateSchema = z.object({
  status: z.enum(['DOCS_REQUESTED', 'UNDER_REVIEW', 'APPROVED', 'PARTIALLY_APPROVED', 'REJECTED', 'SETTLED']),
  approvedPaise: z.number().int().min(0).max(1e11).optional(),
  reference: z.string().trim().max(60).optional().or(z.literal('')),
  note: z.string().trim().max(500).optional().or(z.literal('')),
}).superRefine((v, ctx) => {
  if ((v.status === 'REJECTED' || v.status === 'PARTIALLY_APPROVED' || v.status === 'DOCS_REQUESTED') && (!v.note || v.note.length < 5)) ctx.addIssue({ code: 'custom', path: ['note'], message: 'Explain this to the policyholder' });
  if ((v.status === 'APPROVED' || v.status === 'PARTIALLY_APPROVED') && v.approvedPaise == null) ctx.addIssue({ code: 'custom', path: ['approvedPaise'], message: 'Enter the approved amount' });
  if (v.status === 'SETTLED' && !v.reference) ctx.addIssue({ code: 'custom', path: ['reference'], message: 'Enter the payment reference' });
});
/** IRDAI expects a claim decision within 30 days of the last document; past that it is flagged overdue. */
export const claimOverdue = (status: ClaimStatus, clockFrom: Date, now = new Date()) =>
  ['INTIMATED', 'UNDER_REVIEW'].includes(status) && now.getTime() - clockFrom.getTime() > WEALTH_LIMITS.claimDecisionDays * DAY;

/* ------------------------------------------------------------------ goals & events */

export const GOAL_KINDS = ['EMERGENCY_FUND', 'HEALTH', 'EDUCATION', 'HOME', 'TRAVEL', 'RETIREMENT', 'OTHER'] as const;
export const GOAL_KIND_LABEL: Record<(typeof GOAL_KINDS)[number], string> = {
  EMERGENCY_FUND: 'Emergency fund', HEALTH: 'Health expenses', EDUCATION: 'Education', HOME: 'Home', TRAVEL: 'Travel', RETIREMENT: 'Retirement', OTHER: 'Other',
};
export const goalSchema = z.object({
  name: z.string().trim().min(2).max(60),
  kind: z.enum(GOAL_KINDS),
  targetPaise: z.number().int().min(100_00).max(1e12),
  savedPaise: z.number().int().min(0).max(1e12).default(0),
  targetDate: z.coerce.date(),
}).refine((v) => v.targetDate.getTime() > Date.now(), { message: 'Pick a date in the future', path: ['targetDate'] });
export const goalUpdateSchema = z.object({ savedPaise: z.number().int().min(0).max(1e12) });

export const EVENT_KINDS = ['DISBURSED', 'PREMIUM_PAID', 'CLAIM_SETTLED', 'CARD_ISSUED', 'ADVICE_FEE'] as const;
export const EVENT_KIND_LABEL: Record<(typeof EVENT_KINDS)[number], string> = {
  DISBURSED: 'Loan disbursed by lender', PREMIUM_PAID: 'Premium paid to insurer', CLAIM_SETTLED: 'Claim paid by insurer', CARD_ISSUED: 'Card issued by bank', ADVICE_FEE: 'Advice fee',
};

/* ------------------------------------------------------------------ education */

export const LEARN_TOPICS = [
  { slug: 'emergency-fund', title: 'Build an emergency fund first', minutes: 3, body: ['Keep 3 to 6 months of essential expenses somewhere you can reach quickly, such as a savings account or a sweep-in fixed deposit.', 'Medical emergencies are the most common reason Indian families borrow. Health insurance plus an emergency fund keeps you out of high-interest debt.', 'Top it up after you use it, before starting new investments.'] },
  { slug: 'health-insurance', title: 'Choosing health insurance', minutes: 4, body: ['Look at the sum insured, room-rent limits, co-payment, waiting periods for pre-existing conditions, and the network of cashless hospitals near you.', 'A family floater shares one sum insured across everyone. A super top-up adds cover above a deductible at a low premium.', 'Always disclose existing conditions truthfully. Non-disclosure is the most common reason claims are rejected.'] },
  { slug: 'term-insurance', title: 'Term life insurance in plain words', minutes: 3, body: ['Term insurance pays your family a lump sum if you die during the term. It has no maturity value, which is why premiums are low.', 'A common rule of thumb is cover of about 10 times your yearly income plus your loans. Your needs may differ.', 'Avoid mixing insurance and investment unless you understand the costs.'] },
  { slug: 'loans-and-emi', title: 'Loans, EMIs and the real cost of borrowing', minutes: 4, body: ['Compare the annual percentage rate (APR), which includes fees, not just the headline interest rate. RBI requires lenders to give you a key fact statement before you sign.', 'Lenders usually want all your EMIs to stay under about half your take-home income.', 'Never pay anyone to “guarantee” a loan approval, and never share OTPs or your full Aadhaar with unknown callers.'] },
  { slug: 'sip-and-mutual-funds', title: 'SIPs and mutual funds', minutes: 4, body: ['A SIP invests a fixed amount every month. Over long periods it smooths out market ups and downs, but returns are never guaranteed.', 'Every fund carries a riskometer from Low to Very high. Match it to how long you can stay invested.', 'Mutual fund investments are subject to market risks. Read all scheme-related documents carefully.'] },
  { slug: 'credit-score', title: 'Your credit score', minutes: 3, body: ['Credit bureaus score you from 300 to 900. Paying every EMI and card bill on time matters most.', 'Use less than about a third of your credit card limit, and avoid many loan applications in a short time.', 'You can get a free credit report from each bureau once a year.'] },
  { slug: 'avoid-fraud', title: 'Spot financial fraud', minutes: 3, body: ['Banks and HNW will never ask for your OTP, PIN, CVV or full card number.', 'Be wary of “guaranteed returns”, pressure to act now, or requests to install screen-sharing apps.', 'Report fraud on 1930 or cybercrime.gov.in, and tell your bank straight away.'] },
] as const;

export const GRIEVANCE_ESCALATION = {
  RBI: 'If your lender or bank doesn’t resolve a complaint within 30 days, you can complain to the RBI Ombudsman at cms.rbi.org.in.',
  IRDAI: 'If your insurer doesn’t resolve a complaint within 14 days, you can escalate through Bima Bharosa (bimabharosa.irdai.gov.in) or the Insurance Ombudsman.',
  SEBI: 'If your adviser doesn’t resolve a complaint, you can use SEBI SCORES (scores.sebi.gov.in).',
  'AMFI / SEBI': 'If your distributor doesn’t resolve a complaint, you can use SEBI SCORES (scores.sebi.gov.in).',
} as const;
