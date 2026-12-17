import { z } from 'zod';
import { UPLOAD_MIME } from './labs';

/**
 * Pharmacy (MEDIPAX) domain rules shared by the API and the web app.
 *
 * Indian law in short, as applied here:
 * - Schedule H and H1 medicines are dispensed only against a valid prescription, checked by a registered pharmacist.
 * - Schedule H1 sales go into the pharmacy's H1 register (patient, prescriber, medicine, quantity).
 * - Schedule X (and narcotic/psychotropic) medicines are never sold online on HNW.
 * - A prescription can come from an HNW teleconsultation or be uploaded by the member from any registered doctor.
 */

export const DRUG_SCHEDULES = ['OTC', 'G', 'H', 'H1', 'X'] as const;
export type DrugSchedule = (typeof DRUG_SCHEDULES)[number];
export const DRUG_SCHEDULE_LABEL: Record<DrugSchedule, string> = {
  OTC: 'Over the counter',
  G: 'Schedule G — use under medical supervision',
  H: 'Schedule H — prescription only',
  H1: 'Schedule H1 — prescription only, recorded in the H1 register',
  X: 'Schedule X — not sold online',
};
export const medicineNeedsRx = (s: DrugSchedule) => s === 'H' || s === 'H1' || s === 'X';
export const sellableOnline = (s: DrugSchedule) => s !== 'X';

export const MEDICINE_FORMS = ['TABLET', 'CAPSULE', 'SYRUP', 'SUSPENSION', 'DROPS', 'INJECTION', 'CREAM', 'OINTMENT', 'GEL', 'INHALER', 'SPRAY', 'POWDER', 'SACHET', 'DEVICE', 'OTHER'] as const;
export type MedicineForm = (typeof MEDICINE_FORMS)[number];
export const MEDICINE_FORM_LABEL: Record<MedicineForm, string> = {
  TABLET: 'Tablet', CAPSULE: 'Capsule', SYRUP: 'Syrup', SUSPENSION: 'Suspension', DROPS: 'Drops', INJECTION: 'Injection', CREAM: 'Cream', OINTMENT: 'Ointment',
  GEL: 'Gel', INHALER: 'Inhaler', SPRAY: 'Spray', POWDER: 'Powder', SACHET: 'Sachet', DEVICE: 'Device', OTHER: 'Other',
};
export const MEDICINE_CATEGORIES = ['Pain & fever', 'Cold & allergy', 'Diabetes', 'Heart & blood pressure', 'Stomach & digestion', 'Antibiotics', 'Vitamins & supplements', 'Skin care', 'Respiratory', 'Thyroid', 'First aid', 'Health devices'] as const;

/** A batch must have at least this much shelf life left to be sent to a member. */
export const PHARMACY_MIN_SHELF_DAYS = 30;
/** Stock this close to expiry shows as "expiring soon" on the inventory screen. */
export const PHARMACY_EXPIRY_WARN_DAYS = 90;
export const PHARMACY_MAX_QTY = 10;
export const PHARMACY_MAX_LINES = 20;
export const PHARMACY_RETURN_DAYS = 7;
export const PHARMACY_ORDER_PREFIX = 'HNW-PO-';
export const PHARMACY_RETURN_PREFIX = 'HNW-PR-';
export const PHARMACY_RX_PREFIX = 'HNW-PX-';
/** Defaults an administrator can change in the admin console. */
export const PHARMACY_DEFAULTS = { defaultCommissionBps: 800, deliveryFeePaise: 0, freeDeliveryAbovePaise: 0, salesEnabled: true } as const;

export const PHARMACY_ORDER_STATUSES = ['PLACED', 'CONFIRMED', 'PACKED', 'OUT_FOR_DELIVERY', 'READY_FOR_PICKUP', 'DELIVERED', 'CANCELLED', 'REJECTED'] as const;
export type PharmacyOrderStatus = (typeof PHARMACY_ORDER_STATUSES)[number];
export const PHARMACY_ORDER_STATUS_LABEL: Record<PharmacyOrderStatus, string> = {
  PLACED: 'Placed', CONFIRMED: 'Confirmed', PACKED: 'Packed', OUT_FOR_DELIVERY: 'Out for delivery', READY_FOR_PICKUP: 'Ready for pickup',
  DELIVERED: 'Delivered', CANCELLED: 'Cancelled', REJECTED: 'Not accepted',
};
export const PHARMACY_ACTIVE: PharmacyOrderStatus[] = ['PLACED', 'CONFIRMED', 'PACKED', 'OUT_FOR_DELIVERY', 'READY_FOR_PICKUP'];
const NEXT: Record<PharmacyOrderStatus, PharmacyOrderStatus[]> = {
  PLACED: ['CONFIRMED', 'CANCELLED', 'REJECTED'],
  CONFIRMED: ['PACKED', 'CANCELLED', 'REJECTED'],
  PACKED: ['OUT_FOR_DELIVERY', 'READY_FOR_PICKUP', 'REJECTED'],
  OUT_FOR_DELIVERY: ['DELIVERED'],
  READY_FOR_PICKUP: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
  REJECTED: [],
};
export const canPharmacyTransition = (from: PharmacyOrderStatus, to: PharmacyOrderStatus) => NEXT[from].includes(to);
/** Members can cancel until the order is packed. */
export const canMemberCancelPharmacy = (s: PharmacyOrderStatus) => s === 'PLACED' || s === 'CONFIRMED';

export const RX_REVIEW_STATUSES = ['NOT_REQUIRED', 'PENDING', 'APPROVED', 'REJECTED'] as const;
export type RxReviewStatus = (typeof RX_REVIEW_STATUSES)[number];

export const DELIVERY_MODES = ['HOME_DELIVERY', 'STORE_PICKUP'] as const;
export type DeliveryMode = (typeof DELIVERY_MODES)[number];

export const RETURN_REASONS = ['DAMAGED', 'WRONG_ITEM', 'NEAR_EXPIRY', 'NOT_NEEDED'] as const;
export type ReturnReason = (typeof RETURN_REASONS)[number];
export const RETURN_REASON_LABEL: Record<ReturnReason, string> = {
  DAMAGED: 'Damaged or leaking', WRONG_ITEM: 'Wrong medicine or strength', NEAR_EXPIRY: 'Expired or close to expiry', NOT_NEEDED: 'No longer needed (unopened)',
};
/** Prescription medicines can only come back for a pharmacy-side fault, never "no longer needed". */
export const returnAllowed = (schedule: DrugSchedule, reason: ReturnReason) => reason !== 'NOT_NEEDED' || !medicineNeedsRx(schedule);
export const withinReturnWindow = (deliveredAt: Date, now = new Date()) => now.getTime() - deliveredAt.getTime() <= PHARMACY_RETURN_DAYS * 86_400_000;

/* ------------------------------- pricing ------------------------------- */

export interface DiscountRuleLike { id: string; name: string; percentBps: number; appliesTo: string; category?: string | null; minOrderPaise: number; active: boolean; startsAt?: Date | string | null; endsAt?: Date | string | null }
export interface LineLike { productId: string; pricePaise: number; qty: number; schedule: DrugSchedule; category: string }

const ruleLive = (r: DiscountRuleLike, now: Date) => r.active && (!r.startsAt || new Date(r.startsAt) <= now) && (!r.endsAt || new Date(r.endsAt) >= now);
const ruleFits = (r: DiscountRuleLike, l: LineLike) => r.appliesTo === 'ALL' || (r.appliesTo === 'OTC' && !medicineNeedsRx(l.schedule)) || (r.appliesTo === 'CATEGORY' && r.category === l.category);

/** Applies the single best live pharmacy offer to each line. Offers never stack. */
export function priceCart(lines: LineLike[], rules: DiscountRuleLike[], fees: { deliveryFeePaise: number; freeDeliveryAbovePaise: number }, mode: DeliveryMode, now = new Date()) {
  const gross = lines.reduce((s, l) => s + l.pricePaise * l.qty, 0);
  const live = rules.filter((r) => ruleLive(r, now) && gross >= r.minOrderPaise);
  const priced = lines.map((l) => {
    const best = live.filter((r) => ruleFits(r, l)).sort((a, b) => b.percentBps - a.percentBps)[0];
    const lineGross = l.pricePaise * l.qty;
    const discountPaise = best ? Math.floor((lineGross * best.percentBps) / 10_000) : 0;
    return { ...l, lineGross, discountPaise, offer: best ? { id: best.id, name: best.name, percentBps: best.percentBps } : null, lineTotal: lineGross - discountPaise };
  });
  const discount = priced.reduce((s, l) => s + l.discountPaise, 0);
  const goods = gross - discount;
  const deliveryFeePaise = mode === 'STORE_PICKUP' || fees.deliveryFeePaise === 0 || (fees.freeDeliveryAbovePaise > 0 && goods >= fees.freeDeliveryAbovePaise) ? 0 : fees.deliveryFeePaise;
  return { lines: priced, grossPaise: gross, discountPaise: discount, goodsPaise: goods, deliveryFeePaise, totalPaise: goods + deliveryFeePaise };
}

/** HNW's commission on the goods value, with 18% GST on the commission. Delivery fees go to the pharmacy in full. */
export function pharmacySplit(goodsPaise: number, deliveryFeePaise: number, commissionBps: number) {
  const platformFee = Math.round((goodsPaise * commissionBps) / 10_000);
  const gst = Math.round(platformFee * 0.18);
  return { platformFee, gst, providerNet: goodsPaise + deliveryFeePaise - platformFee - gst };
}

/** First-expiry-first-out: picks batches for a quantity, skipping recalled stock and stock too close to expiry. */
export interface BatchLike { id: string; batchNo: string; expiresOn: Date | string; qtyOnHand: number; recalledAt?: Date | string | null }
export function allocateFefo(batches: BatchLike[], qty: number, now = new Date()) {
  const cutoff = now.getTime() + PHARMACY_MIN_SHELF_DAYS * 86_400_000;
  const usable = batches.filter((b) => !b.recalledAt && b.qtyOnHand > 0 && new Date(b.expiresOn).getTime() >= cutoff).sort((a, b) => new Date(a.expiresOn).getTime() - new Date(b.expiresOn).getTime());
  const picks: { batchId: string; batchNo: string; expiresOn: string; qty: number }[] = [];
  let left = qty;
  for (const b of usable) {
    if (left <= 0) break;
    const take = Math.min(left, b.qtyOnHand);
    picks.push({ batchId: b.id, batchNo: b.batchNo, expiresOn: new Date(b.expiresOn).toISOString().slice(0, 10), qty: take });
    left -= take;
  }
  return left > 0 ? null : picks;
}
export const sellableStock = (batches: BatchLike[], now = new Date()) => {
  const cutoff = now.getTime() + PHARMACY_MIN_SHELF_DAYS * 86_400_000;
  return batches.filter((b) => !b.recalledAt && new Date(b.expiresOn).getTime() >= cutoff).reduce((s, b) => s + b.qtyOnHand, 0);
};

/** Normalises a name for matching e-prescription lines to the catalogue ("Tab. Metformin 500mg" → "metformin 500mg"). */
export function normaliseMedicineName(s: string) {
  return s.toLowerCase().replace(/\b(tab|tabs|tablet|cap|caps|capsule|syp|syrup|inj)\.?\s*/g, '').replace(/\s+/g, ' ').replace(/[^a-z0-9 .%/]/g, '').trim();
}
/** True when a catalogue medicine plausibly matches a prescribed line. The pharmacist still confirms every match. */
export function matchesPrescribed(prescribed: { name: string; strength?: string | null }, med: { name: string; genericName: string; strength: string }) {
  const p = normaliseMedicineName(prescribed.name);
  const words = p.split(' ').filter((w) => w.length > 2 && !/^\d/.test(w));
  const target = `${normaliseMedicineName(med.name)} ${normaliseMedicineName(med.genericName)}`;
  if (!words.length || !words.some((w) => target.includes(w))) return false;
  const ps = (prescribed.strength ?? p.match(/\d+(\.\d+)?\s*(mg|mcg|g|ml|iu|%)/)?.[0] ?? '').replace(/\s/g, '');
  return !ps || med.strength.replace(/\s/g, '').toLowerCase() === ps.toLowerCase();
}
export const genericKey = (m: { genericName: string; strength: string; form: string }) => `${m.genericName.trim().toLowerCase()}|${m.strength.replace(/\s/g, '').toLowerCase()}|${m.form}`;

export const isPharmacyOrderCode = (s: string) => /^HNW-PO-\d{6}$/i.test(s.trim());
export const deliveryOtp = () => String(Math.floor(1000 + Math.random() * 9000));

/* ------------------------------- schemas ------------------------------- */

const rupeesPaise = z.coerce.number().int().min(0).max(10_000_000);
const pincode = z.string().regex(/^[1-9]\d{5}$/, 'Enter a 6-digit PIN code');
const mobile = z.string().trim().regex(/^(?:\+?91[- ]?)?[6-9]\d{9}$/, 'Enter a valid Indian mobile number');
const fileSchema = z.object({ name: z.string().trim().min(1).max(120), mime: z.enum(UPLOAD_MIME), base64: z.string().min(10) });

export const medicineSchema = z.object({
  name: z.string().trim().min(2).max(120),
  genericName: z.string().trim().min(2).max(160),
  strength: z.string().trim().min(1).max(40),
  form: z.enum(MEDICINE_FORMS),
  packSize: z.string().trim().min(1).max(40),
  manufacturer: z.string().trim().min(2).max(120),
  schedule: z.enum(DRUG_SCHEDULES),
  category: z.enum(MEDICINE_CATEGORIES),
  mrpPaise: rupeesPaise.refine((v) => v > 0, 'Enter the MRP'),
  description: z.string().trim().max(1000).optional(),
  active: z.boolean().default(true),
});
export type MedicineInput = z.infer<typeof medicineSchema>;

export const pharmacyProductSchema = z
  .object({ medicineId: z.string().min(1), pricePaise: rupeesPaise, mrpPaise: rupeesPaise, active: z.boolean().default(true) })
  .refine((v) => v.pricePaise > 0 && v.pricePaise <= v.mrpPaise, { message: 'The selling price must be above zero and not more than the MRP', path: ['pricePaise'] });
export type PharmacyProductInput = z.infer<typeof pharmacyProductSchema>;

export const stockReceiveSchema = z.object({
  productId: z.string().min(1),
  batchNo: z.string().trim().min(2).max(40).regex(/^[A-Za-z0-9/-]+$/, 'Letters, numbers, / and - only'),
  expiresOn: z.coerce.date(),
  qty: z.coerce.number().int().min(1).max(100_000),
  purchasePricePaise: rupeesPaise.optional(),
}).refine((v) => v.expiresOn.getTime() > Date.now(), { message: 'This batch has already expired', path: ['expiresOn'] });
export type StockReceiveInput = z.infer<typeof stockReceiveSchema>;

export const stockAdjustSchema = z.object({
  delta: z.coerce.number().int().min(-100_000).max(100_000).refine((v) => v !== 0, 'Enter a change'),
  reason: z.string().trim().min(3).max(200),
});
export const batchRecallSchema = z.object({ reason: z.string().trim().min(3).max(200) });

export const discountRuleSchema = z
  .object({
    name: z.string().trim().min(3).max(80),
    percentBps: z.coerce.number().int().min(100).max(5000),
    appliesTo: z.enum(['ALL', 'OTC', 'CATEGORY']),
    category: z.enum(MEDICINE_CATEGORIES).optional(),
    minOrderPaise: rupeesPaise.default(0),
    startsAt: z.coerce.date().optional(),
    endsAt: z.coerce.date().optional(),
    active: z.boolean().default(true),
  })
  .refine((v) => v.appliesTo !== 'CATEGORY' || !!v.category, { message: 'Choose a category', path: ['category'] })
  .refine((v) => !v.startsAt || !v.endsAt || v.endsAt > v.startsAt, { message: 'The end must be after the start', path: ['endsAt'] });
export type DiscountRuleInput = z.infer<typeof discountRuleSchema>;

export const pharmacyProfileSchema = z.object({
  homeDelivery: z.boolean(),
  storePickup: z.boolean(),
  servicePincodes: z.array(pincode).max(60),
  openingHours: z.string().trim().min(3).max(120),
  deliveryEstimate: z.string().trim().max(60).optional(),
}).refine((v) => v.homeDelivery || v.storePickup, { message: 'Offer home delivery, store pickup or both', path: ['homeDelivery'] });
export type PharmacyProfileInput = z.infer<typeof pharmacyProfileSchema>;

export const cartAddSchema = z.object({ productId: z.string().min(1), qty: z.coerce.number().int().min(1).max(PHARMACY_MAX_QTY), replaceCart: z.boolean().optional() });
export const cartQtySchema = z.object({ qty: z.coerce.number().int().min(0).max(PHARMACY_MAX_QTY) });

export const pharmacyCheckoutSchema = z
  .object({
    mode: z.enum(DELIVERY_MODES),
    addressId: z.string().optional(),
    patientName: z.string().trim().min(2).max(120),
    phone: mobile,
    rxId: z.string().optional(),
    rxConsent: z.boolean().optional(),
    notes: z.string().trim().max(300).optional(),
    idempotencyKey: z.string().min(8).max(80),
    simulateFailure: z.boolean().optional(),
  })
  .refine((v) => v.mode === 'STORE_PICKUP' || !!v.addressId, { message: 'Choose a delivery address', path: ['addressId'] })
  .refine((v) => !v.rxId || v.rxConsent === true, { message: 'Agree to share the prescription with this pharmacy', path: ['rxConsent'] });
export type PharmacyCheckoutInput = z.infer<typeof pharmacyCheckoutSchema>;

export const rxUploadSchema = z.object({
  doctorName: z.string().trim().min(3).max(120),
  doctorRegNo: z.string().trim().max(40).optional(),
  issuedOn: z.coerce.date(),
  patientName: z.string().trim().min(2).max(120),
  file: fileSchema,
}).refine((v) => v.issuedOn.getTime() <= Date.now() + 86_400_000, { message: 'The date cannot be in the future', path: ['issuedOn'] });
export type RxUploadInput = z.infer<typeof rxUploadSchema>;
export const rxFromErxSchema = z.object({ code: z.string().trim().min(5).max(30) });

export const rxReviewSchema = z
  .object({ decision: z.enum(['APPROVED', 'REJECTED']), note: z.string().trim().max(300).optional(), attest: z.literal(true, { errorMap: () => ({ message: 'Confirm you checked the prescription as the registered pharmacist' }) }) })
  .refine((v) => v.decision === 'APPROVED' || (v.note ?? '').length >= 3, { message: 'Say why the prescription was not accepted', path: ['note'] });

export const pharmacyRejectSchema = z.object({ reason: z.string().trim().min(3).max(300) });
export const assignRiderSchema = z.object({ riderName: z.string().trim().min(2).max(80), riderPhone: mobile });
export const handoverSchema = z.object({ otp: z.string().trim().regex(/^\d{4}$/, 'Enter the 4-digit code') });

export const returnRequestSchema = z.object({
  items: z.array(z.object({ itemId: z.string().min(1), qty: z.coerce.number().int().min(1).max(PHARMACY_MAX_QTY) })).min(1),
  reason: z.enum(RETURN_REASONS),
  note: z.string().trim().max(500).optional(),
});
export type ReturnRequestInput = z.infer<typeof returnRequestSchema>;
export const returnDecisionSchema = z
  .object({ decision: z.enum(['APPROVED', 'REJECTED']), restock: z.boolean().default(false), note: z.string().trim().max(300).optional() })
  .refine((v) => v.decision === 'APPROVED' || (v.note ?? '').length >= 3, { message: 'Say why the return was declined', path: ['note'] });

export const pharmacistQuestionSchema = z.object({ orgId: z.string().min(1), medicineId: z.string().optional(), question: z.string().trim().min(10).max(1000) });
export const pharmacistAnswerSchema = z.object({ answer: z.string().trim().min(5).max(2000) });

export const refillSchema = z.object({ medicineId: z.string().min(1), orgId: z.string().optional(), everyDays: z.coerce.number().int().min(7).max(180), startOn: z.coerce.date().optional() });

export const pharmacySettingsSchema = z.object({
  defaultCommissionBps: z.coerce.number().int().min(0).max(3000),
  deliveryFeePaise: rupeesPaise,
  freeDeliveryAbovePaise: rupeesPaise,
  salesEnabled: z.boolean(),
});
export type PharmacySettings = z.infer<typeof pharmacySettingsSchema>;
export const commissionSchema = z.object({ commissionBps: z.coerce.number().int().min(0).max(3000), reason: z.string().trim().min(3).max(200) });
