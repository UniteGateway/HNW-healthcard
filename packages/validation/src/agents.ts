import { z } from 'zod';

/**
 * HNW sales partners: individual agents and marketing partner businesses earn a one-time commission
 * when a member buys a membership card through their code or link.
 *
 * Rules (deliberately simple and transparent):
 *  - Single level only. Commission is paid on card sales the partner makes directly; nothing is paid
 *    for signing up other partners or on their sales (no pyramid or multi-level structure).
 *  - Commission is a percentage of the card price before GST, shown up front per plan.
 *  - It is held for a cooling-off period, then released; a refunded or cancelled order earns nothing.
 *  - A partner never earns on their own purchase, and members are never charged more because a code was used.
 *  - Payouts deduct income-tax TDS under section 194H and go only to the partner's own bank account or UPI ID.
 *  - Partners see only the plan, date and initials of each sale: never contact details or health data.
 */

export const AGENT_KINDS = ['INDIVIDUAL', 'BUSINESS'] as const;
export type AgentKind = (typeof AGENT_KINDS)[number];
export const AGENT_KIND_LABELS: Record<AgentKind, string> = { INDIVIDUAL: 'Individual agent', BUSINESS: 'Marketing partner (business)' };
export const AGENT_STATUSES = ['PENDING', 'ACTIVE', 'SUSPENDED', 'REJECTED'] as const;
export type AgentStatus = (typeof AGENT_STATUSES)[number];
export const AGENT_STATUS_LABELS: Record<AgentStatus, string> = { PENDING: 'Waiting for review', ACTIVE: 'Active', SUSPENDED: 'Suspended', REJECTED: 'Not approved' };
export const COMMISSION_STATUSES = ['HELD', 'APPROVED', 'PAID', 'REVERSED'] as const;
export type CommissionStatus = (typeof COMMISSION_STATUSES)[number];
export const COMMISSION_STATUS_LABELS: Record<CommissionStatus, string> = { HELD: 'On hold (cooling-off)', APPROVED: 'Ready to pay', PAID: 'Paid', REVERSED: 'Reversed' };

export interface AgentSettings {
  /** Commission on the card price before GST, in basis points, per tier. */
  ratesBps: Record<string, number>;
  /** Days a commission is held before it can be paid (cooling-off and refund window). */
  holdDays: number;
  /** Income-tax TDS on commission (s.194H), basis points. */
  tdsBps: number;
  /** Smallest payout. */
  minPayoutPaise: number;
  /** How long a shared link keeps the partner's code on the buyer's device. */
  attributionDays: number;
}
export const DEFAULT_AGENT_SETTINGS: AgentSettings = {
  ratesBps: { OXYGEN: 1000, SILVER: 1000, GOLD: 1200, PLATINUM: 1500 },
  holdDays: 15,
  tdsBps: 200,
  minPayoutPaise: 500_00,
  attributionDays: 30,
};
export const MAX_COMMISSION_BPS = 3000;
export const agentSettingsSchema = z.object({
  ratesBps: z.record(z.coerce.number().int().min(0).max(MAX_COMMISSION_BPS, 'Commission can be at most 30%')),
  holdDays: z.coerce.number().int().min(7, 'Keep at least 7 days for refunds').max(90),
  tdsBps: z.coerce.number().int().min(0).max(2000),
  minPayoutPaise: z.coerce.number().int().min(100_00).max(100_000_00),
  attributionDays: z.coerce.number().int().min(1).max(90),
});

/** Commission on a card sale; based on the price before GST and credits. */
export function agentCommission(basePaise: number, rateBps: number): number {
  if (basePaise <= 0 || rateBps <= 0) return 0;
  return Math.round((basePaise * Math.min(rateBps, MAX_COMMISSION_BPS)) / 10_000);
}
/** The rate that applies: a partner's own agreed rate if set, otherwise the plan rate. */
export function effectiveRateBps(settings: AgentSettings, tier: string, overrideBps?: number | null): number {
  if (overrideBps !== null && overrideBps !== undefined) return Math.min(overrideBps, MAX_COMMISSION_BPS);
  return settings.ratesBps[tier] ?? 0;
}
export function agentPayoutSplit(grossPaise: number, tdsBps: number) {
  const tds = Math.round((grossPaise * tdsBps) / 10_000);
  return { grossPaise, tdsPaise: tds, netPaise: grossPaise - tds };
}
export function releaseDate(paidAt: Date, holdDays: number): Date {
  return new Date(paidAt.getTime() + holdDays * 86_400_000);
}

/** Partner codes: HNWA- plus 6 letters/digits without look-alikes (0/O, 1/I/L). */
export const AGENT_CODE_RE = /^HNWA-[A-HJ-KM-NP-Z2-9]{6}$/;
export const normaliseAgentCode = (v: string) => v.trim().toUpperCase().replace(/\s+/g, '');
export const isAgentCode = (v: string) => AGENT_CODE_RE.test(normaliseAgentCode(v));

const pan = z.string().trim().toUpperCase().regex(/^[A-Z]{5}\d{4}[A-Z]$/, 'Enter a valid PAN, like ABCDE1234F');
export const agentApplySchema = z.object({
  kind: z.enum(AGENT_KINDS),
  displayName: z.string().trim().min(2).max(80),
  businessName: z.string().trim().max(120).optional(),
  gstin: z.string().trim().toUpperCase().regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'Enter a valid 15-character GSTIN').optional().or(z.literal('')),
  pan,
  city: z.string().trim().min(2).max(60),
  channel: z.string().trim().max(200).optional(),
  acceptCode: z.literal(true, { errorMap: () => ({ message: 'Please accept the sales partner code of conduct' }) }),
}).superRefine((v, ctx) => {
  if (v.kind === 'BUSINESS' && !v.businessName) ctx.addIssue({ code: 'custom', path: ['businessName'], message: 'Enter the business name' });
});
export type AgentApplyInput = z.infer<typeof agentApplySchema>;

export const agentPayoutDetailsSchema = z.discriminatedUnion('method', [
  z.object({ method: z.literal('UPI'), upiId: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{2,64}@[a-z][a-z0-9]{1,30}$/, 'Enter a valid UPI ID, like name@bank'), holderName: z.string().trim().min(2).max(120) }),
  z.object({ method: z.literal('BANK'), accountNumber: z.string().trim().regex(/^\d{9,18}$/, 'Enter 9 to 18 digits'), ifsc: z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Enter a valid IFSC, like HDFC0001234'), holderName: z.string().trim().min(2).max(120) }),
]);
export type AgentPayoutDetails = z.infer<typeof agentPayoutDetailsSchema>;

export const agentReviewSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT', 'SUSPEND', 'REINSTATE']),
  note: z.string().trim().min(3).max(300),
  commissionBps: z.coerce.number().int().min(0).max(MAX_COMMISSION_BPS).nullable().optional(),
});

/** Things a sales partner must not do; shown on the application form and the dashboard. */
export const AGENT_CODE_OF_CONDUCT = [
  'Explain benefits exactly as shown on hnw.one. Never promise free treatment, guaranteed cashback, insurance cover or anything not listed for the buyer’s city.',
  'Never take cash or payment yourself. Members always pay HNW directly at checkout.',
  'Never ask for OTPs, passwords, card or bank details, or health information.',
  'Do not recruit other agents for money. HNW pays only for cards you sell yourself, at one level.',
  'Do not message people who have not agreed to hear from you, and stop when asked.',
  'Say clearly that you earn a commission from HNW when someone buys through your link.',
];

export const maskInitials = (name: string) => name.replace(/\s*\(.*\)/, '').split(/\s+/).filter(Boolean).map((w) => `${w[0]!.toUpperCase()}.`).join(' ') || '—';
