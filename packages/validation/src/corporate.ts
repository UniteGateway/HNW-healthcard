import { z } from 'zod';

/**
 * Corporate memberships (Module 23) and membership gifting (M03-013/014/016).
 *
 * A company, or a member buying a gift, pays for plan-specific membership vouchers. Each voucher
 * becomes one membership when someone redeems its code with their own HNW account. The buyer
 * never sees the holder's health information: corporate reports are counts only, and any count
 * drawn from fewer than CORPORATE_LIMITS.minGroup people is suppressed.
 */

export const VOUCHER_STATUSES = ['AVAILABLE', 'ASSIGNED', 'REDEEMED', 'REVOKED', 'EXPIRED'] as const;
export type VoucherStatus = (typeof VOUCHER_STATUSES)[number];
export const VOUCHER_STATUS_LABELS: Record<VoucherStatus, string> = {
  AVAILABLE: 'Not yet assigned',
  ASSIGNED: 'Code sent, waiting for activation',
  REDEEMED: 'Activated',
  REVOKED: 'Withdrawn',
  EXPIRED: 'Expired unused',
};
export const VOUCHER_PURPOSES = ['EMPLOYEE', 'GIFT', 'KIOSK'] as const;
export type VoucherPurpose = (typeof VOUCHER_PURPOSES)[number];

export const EMPLOYEE_STATUSES = ['ACTIVE', 'LEFT'] as const;
export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number];

export const CORPORATE_LIMITS = {
  /** Smallest group a corporate report will show a number for. */
  minGroup: 5,
  maxSeatsPerOrder: 1000,
  maxEmployeesPerUpload: 500,
  /** Gift vouchers a member may buy in one order. */
  maxMemberGifts: 5,
  /** Unredeemed vouchers expire this many months after purchase. */
  voucherValidityMonths: 12,
  giftMessageMax: 300,
} as const;

/** Indicative volume discounts for corporate purchases, largest first. Configurable by HNW before launch. */
export const VOLUME_DISCOUNTS: ReadonlyArray<{ minSeats: number; bps: number }> = [
  { minSeats: 200, bps: 1500 },
  { minSeats: 50, bps: 1000 },
  { minSeats: 10, bps: 500 },
];

export function volumeDiscountBps(quantity: number, corporate = true): number {
  if (!corporate) return 0;
  return VOLUME_DISCOUNTS.find((d) => quantity >= d.minSeats)?.bps ?? 0;
}

export interface VoucherQuote {
  quantity: number;
  unitPaise: number;
  grossPaise: number;
  discountBps: number;
  discountPaise: number;
  basePaise: number;
  gstRateBps: number;
  gstPaise: number;
  totalPaise: number;
  /** Taxable value carried by each voucher; the first `remainder` vouchers carry one paisa more. */
  perVoucherBasePaise: number;
  remainder: number;
}

/** Price of `quantity` vouchers for a plan whose list price excludes GST. Integer paise throughout. */
export function voucherQuote(unitPaise: number, gstRateBps: number, quantity: number, discountBps: number): VoucherQuote {
  const grossPaise = unitPaise * quantity;
  const discountPaise = Math.round((grossPaise * discountBps) / 10_000);
  const basePaise = grossPaise - discountPaise;
  const gstPaise = Math.round((basePaise * gstRateBps) / 10_000);
  return {
    quantity, unitPaise, grossPaise, discountBps, discountPaise, basePaise, gstRateBps, gstPaise,
    totalPaise: basePaise + gstPaise,
    perVoucherBasePaise: Math.floor(basePaise / quantity),
    remainder: basePaise % quantity,
  };
}

/** Voucher codes: HNWG-XXXX-XXXX-XXXX, no 0/O/1/I. */
export const VOUCHER_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const VOUCHER_CODE_RE = /^HNWG-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;
export function normaliseVoucherCode(raw: string): string {
  const s = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const body = s.startsWith('HNWG') ? s.slice(4) : s;
  if (body.length !== 12) return raw.trim().toUpperCase();
  return `HNWG-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8)}`;
}

/** Hides a count drawn from too few people, so no individual can be singled out. */
export function suppressSmall(count: number, groupSize: number, min: number = CORPORATE_LIMITS.minGroup): number | null {
  return groupSize < min ? null : count;
}

export function voucherExpiry(purchasedAt: Date): Date {
  const d = new Date(purchasedAt);
  d.setMonth(d.getMonth() + CORPORATE_LIMITS.voucherValidityMonths);
  return d;
}

/** A voucher can still be redeemed. */
export function voucherRedeemable(v: { status: VoucherStatus; expiresAt: Date }, now = new Date()): boolean {
  return (v.status === 'AVAILABLE' || v.status === 'ASSIGNED') && v.expiresAt > now;
}

/* ------------------------------------------------------------------ schemas */

const mobile = z.string().trim().regex(/^(?:\+?91[- ]?)?[6-9]\d{9}$/, 'Enter a valid Indian mobile number');
const purchasableTier = z.enum(['OXYGEN', 'SILVER', 'GOLD', 'PLATINUM']);

export const corporateEmployeeSchema = z.object({
  employeeCode: z.string().trim().min(1).max(40).regex(/^[A-Za-z0-9._/-]+$/, 'Letters, numbers, dot, dash, slash or underscore'),
  name: z.string().trim().min(2).max(120),
  workEmail: z.string().trim().toLowerCase().email(),
  department: z.string().trim().max(80).optional().or(z.literal('').transform(() => undefined)),
});
export type CorporateEmployeeInput = z.infer<typeof corporateEmployeeSchema>;

export const corporateEmployeeBulkSchema = z.object({
  rows: z.array(corporateEmployeeSchema).min(1).max(CORPORATE_LIMITS.maxEmployeesPerUpload),
});

export const corporateEmployeeUpdateSchema = z.object({
  department: z.string().trim().max(80).optional(),
  status: z.enum(EMPLOYEE_STATUSES).optional(),
});

export const voucherOrderSchema = z.object({
  tier: purchasableTier,
  quantity: z.number().int().min(1).max(CORPORATE_LIMITS.maxSeatsPerOrder),
  poNumber: z.string().trim().max(40).optional().or(z.literal('').transform(() => undefined)),
  idempotencyKey: z.string().min(8).max(100),
});
export type VoucherOrderInput = z.infer<typeof voucherOrderSchema>;

export const memberGiftOrderSchema = z.object({
  tier: purchasableTier,
  quantity: z.number().int().min(1).max(CORPORATE_LIMITS.maxMemberGifts),
  idempotencyKey: z.string().min(8).max(100),
});

export const voucherAssignSchema = z.object({ employeeId: z.string().min(1) });

export const voucherGiftSchema = z.object({
  recipientName: z.string().trim().min(2).max(120),
  recipientPhone: mobile,
  message: z.string().trim().max(CORPORATE_LIMITS.giftMessageMax).optional().or(z.literal('').transform(() => undefined)),
});
export type VoucherGiftInput = z.infer<typeof voucherGiftSchema>;

export const voucherRedeemSchema = z.object({
  code: z.string().trim().min(10).max(40).transform(normaliseVoucherCode).pipe(z.string().regex(VOUCHER_CODE_RE, 'Check the code: it looks like HNWG-ABCD-EFGH-JKLM')),
  holderName: z.string().trim().min(2).max(120),
  city: z.string().trim().min(2).max(80),
  /** For employer-sponsored vouchers the holder agrees the employer may see that the card was activated (nothing else). */
  sponsorAcknowledged: z.boolean().optional(),
});
export type VoucherRedeemInput = z.infer<typeof voucherRedeemSchema>;

export const voucherCheckSchema = z.object({
  code: z.string().trim().min(10).max(40).transform(normaliseVoucherCode).pipe(z.string().regex(VOUCHER_CODE_RE, 'Check the code: it looks like HNWG-ABCD-EFGH-JKLM')),
});

export const corporateProfileSchema = z.object({
  displayName: z.string().trim().min(2).max(120).optional(),
  contactEmail: z.string().trim().email().optional(),
  contactPhone: z.string().trim().regex(/^[+\d][\d\s-]{7,18}$/, 'Enter a valid phone number').optional(),
  description: z.string().trim().max(600).optional(),
});

export const voucherRevokeSchema = z.object({ reason: z.string().trim().min(5).max(300) });
