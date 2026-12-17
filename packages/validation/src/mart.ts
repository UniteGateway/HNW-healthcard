import { z } from 'zod';

/**
 * HNWmart (Module 10) and the seller dashboard (Module 21): marketplace rules shared by the API and the web app.
 *
 * Rules applied, in short:
 * - HNWmart sells wellness, organic, nutrition, fitness and everyday products. Medicines and medical devices are
 *   sold only through the Pharmacy section, under pharmacy rules. Tobacco, alcohol and e-cigarettes are never listed.
 * - Sellers go live only with a verified business registration and GST registration. Food products (organic,
 *   nutrition) also need the seller's verified FSSAI licence.
 * - Product text may not claim to cure, treat or prevent a disease (Drugs and Magic Remedies Act, FSSAI advertising
 *   rules). The checker below blocks the common phrasings; HNW admins can still take a product down.
 * - One cart can hold products from several sellers; checkout pays once and creates one order per seller.
 * - Money is held until delivery and the return window has closed; then the seller is paid, net of HNW's
 *   commission (plus GST on it), GST TCS (section 52 CGST Act) and income-tax TDS (section 194-O).
 *   The TCS and TDS rates are settings and must be confirmed by a chartered accountant.
 * - Subscribe & save is a reminder with a saved discount. Nothing is charged automatically (that needs an
 *   RBI e-mandate through the payment provider).
 * - Recommendations use only shopping activity (wishlist, orders, views of categories), never health records.
 */

export const MART_STORES = ['ORGANIC', 'NUTRITION', 'FITNESS', 'EVERYDAY'] as const;
export type MartStore = (typeof MART_STORES)[number];
export const MART_STORE_LABEL: Record<MartStore, string> = { ORGANIC: 'Organic store', NUTRITION: 'Nutrition store', FITNESS: 'Fitness store', EVERYDAY: 'Everyday wellness' };
export const MART_STORE_SLUG: Record<MartStore, string> = { ORGANIC: 'organic-store', NUTRITION: 'nutrition-store', FITNESS: 'fitness-store', EVERYDAY: 'everyday' };

export interface MartCategoryDef { name: string; store: MartStore; food: boolean; gstRateBps: number; returnDays: number }
/** Categories HNWmart accepts. `food` products need a verified FSSAI licence and are returnable only when damaged, wrong or expired. */
export const MART_CATEGORIES: MartCategoryDef[] = [
  { name: 'Organic staples', store: 'ORGANIC', food: true, gstRateBps: 500, returnDays: 0 },
  { name: 'Organic snacks & drinks', store: 'ORGANIC', food: true, gstRateBps: 1200, returnDays: 0 },
  { name: 'Natural personal care', store: 'ORGANIC', food: false, gstRateBps: 1800, returnDays: 7 },
  { name: 'Protein & sports nutrition', store: 'NUTRITION', food: true, gstRateBps: 1800, returnDays: 0 },
  { name: 'Healthy snacks', store: 'NUTRITION', food: true, gstRateBps: 1200, returnDays: 0 },
  { name: 'Teas & superfoods', store: 'NUTRITION', food: true, gstRateBps: 500, returnDays: 0 },
  { name: 'Fitness equipment', store: 'FITNESS', food: false, gstRateBps: 1800, returnDays: 10 },
  { name: 'Yoga & recovery', store: 'FITNESS', food: false, gstRateBps: 1200, returnDays: 10 },
  { name: 'Activewear', store: 'FITNESS', food: false, gstRateBps: 1200, returnDays: 10 },
  { name: 'Home & hygiene', store: 'EVERYDAY', food: false, gstRateBps: 1800, returnDays: 7 },
  { name: 'Baby & mother care', store: 'EVERYDAY', food: false, gstRateBps: 1200, returnDays: 7 },
];
export const MART_CATEGORY_NAMES = MART_CATEGORIES.map((c) => c.name) as [string, ...string[]];
export const martCategory = (name: string) => MART_CATEGORIES.find((c) => c.name === name);
export const categoriesOf = (store: MartStore) => MART_CATEGORIES.filter((c) => c.store === store);

export const GST_RATES_BPS = [0, 500, 1200, 1800, 2800] as const;
export const MART_RETURN_DAYS = [0, 7, 10] as const;
export const MART_MAX_QTY = 10;
export const MART_MAX_LINES = 30;
export const MART_COMPARE_MAX = 4;
export const MART_MAX_SUBSCRIBE_BPS = 1500;
export const MART_LOW_STOCK = 5;
export const MART_ORDER_PREFIX = 'HNW-MO-';
export const MART_CHECKOUT_PREFIX = 'HNW-MC-';
export const MART_RETURN_PREFIX = 'HNW-MR-';

export const MART_DEFAULTS = { defaultCommissionBps: 1000, shippingFeePaise: 0, freeShippingAbovePaise: 0, tcsBps: 50, tdsBps: 10, salesEnabled: true } as const;

/* ------------------------------------------------------------------------------------------------
 * Listing rules
 * ---------------------------------------------------------------------------------------------- */

/** Phrases that make a disease or medical claim. Wellness products may describe ingredients and use, not cures. */
const CLAIM_PATTERNS: Array<[RegExp, string]> = [
  [/\bcures?\b|\bcured\b|\bcuring\b/i, '"cure"'],
  [/\btreats?\b|\btreating\b|\btreatment (?:of|for)\b/i, '"treat"'],
  [/\bheals?\b|\bhealing\b/i, '"heal"'],
  [/\bprevents?\s+(?:cancer|diabetes|covid|corona|heart (?:attack|disease)|stroke|disease|infection|hair ?loss|obesity)/i, '"prevents" a disease'],
  [/\b(?:reverses?|eliminates?|fights?)\s+(?:cancer|diabetes|covid|tumou?rs?|disease|infection)/i, 'a disease claim'],
  [/\bguaranteed\b|\b100\s?%\s+(?:results?|effective|safe)\b/i, '"guaranteed" results'],
  [/\bmiracle\b|\bmagic(?:al)? (?:remedy|cure|pill)\b/i, '"miracle"'],
  [/\blose\s+\d+\s?(?:kg|kilo|pounds?|lbs?)\b/i, 'a weight-loss promise'],
  [/\b(?:no|without) side[- ]effects?\b/i, '"no side effects"'],
  [/\breplaces? (?:your )?medicines?\b|\binstead of (?:your )?medicines?\b|\bstop (?:taking )?(?:your )?medicines?\b/i, 'advice to replace medicines'],
];
export function claimIssues(...texts: Array<string | null | undefined>): string[] {
  const t = texts.filter(Boolean).join(' \n ');
  const out: string[] = [];
  for (const [re, label] of CLAIM_PATTERNS) if (re.test(t) && !out.includes(label)) out.push(label);
  return out;
}

/** Words that mean the product belongs in the Pharmacy section or is not allowed on HNW at all. */
const PROHIBITED = /\b(?:tablets? ip|capsules? ip|injection|schedule h1?|prescription (?:drug|medicine)|antibiotic|tobacco|cigarettes?|e-?cig(?:arette)?s?|vape|gutkha|alcohol|whisk(?:e)?y|vodka|beer|wine|steroid|anabolic|sildenafil|tadalafil)\b/i;
export const prohibitedProduct = (name: string, description = '') => PROHIBITED.test(`${name} ${description}`);

/* ------------------------------------------------------------------------------------------------
 * Orders
 * ---------------------------------------------------------------------------------------------- */

export const MART_ORDER_STATUSES = ['PLACED', 'ACCEPTED', 'PACKED', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'REJECTED'] as const;
export type MartOrderStatus = (typeof MART_ORDER_STATUSES)[number];
export const MART_ORDER_STATUS_LABEL: Record<MartOrderStatus, string> = {
  PLACED: 'Placed',
  ACCEPTED: 'Accepted',
  PACKED: 'Packed',
  SHIPPED: 'Shipped',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
  REJECTED: 'Not accepted',
};
export const MART_ACTIVE: MartOrderStatus[] = ['PLACED', 'ACCEPTED', 'PACKED', 'SHIPPED'];
const NEXT: Record<MartOrderStatus, MartOrderStatus[]> = {
  PLACED: ['ACCEPTED', 'REJECTED', 'CANCELLED'],
  ACCEPTED: ['PACKED', 'CANCELLED'],
  PACKED: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
  REJECTED: [],
};
export const canMartTransition = (from: MartOrderStatus, to: MartOrderStatus) => NEXT[from].includes(to);
/** Members can cancel until the parcel is shipped. */
export const canMemberCancelMart = (s: MartOrderStatus) => s === 'PLACED' || s === 'ACCEPTED' || s === 'PACKED';

export const MART_RETURN_REASONS = ['DAMAGED', 'WRONG_ITEM', 'EXPIRED', 'SIZE_FIT', 'NOT_NEEDED'] as const;
export type MartReturnReason = (typeof MART_RETURN_REASONS)[number];
export const MART_RETURN_REASON_LABEL: Record<MartReturnReason, string> = {
  DAMAGED: 'Arrived damaged',
  WRONG_ITEM: 'Wrong item sent',
  EXPIRED: 'Expired or close to expiry',
  SIZE_FIT: 'Size or fit',
  NOT_NEEDED: 'No longer needed',
};
const DAY = 86_400_000;
/** Damaged, wrong or expired items can always be returned within 7 days. Other reasons only for returnable products, within their window. */
export function martReturnAllowed(item: { returnDays: number; food: boolean }, reason: MartReturnReason, deliveredAt: Date, now = new Date()) {
  const age = now.getTime() - deliveredAt.getTime();
  const fault = reason === 'DAMAGED' || reason === 'WRONG_ITEM' || reason === 'EXPIRED';
  if (fault) return age <= Math.max(7, item.returnDays) * DAY;
  if (item.food || item.returnDays === 0) return false;
  if (reason === 'SIZE_FIT' && item.returnDays === 0) return false;
  return age <= item.returnDays * DAY;
}
/** The seller is paid once every item's return window has closed (at least 7 days after delivery, for faulty-item claims). */
export const settleAfter = (deliveredAt: Date, itemReturnDays: number[]) => new Date(deliveredAt.getTime() + Math.max(7, ...itemReturnDays) * DAY);

/* ------------------------------------------------------------------------------------------------
 * Pricing
 * ---------------------------------------------------------------------------------------------- */

export interface CouponLike {
  id: string;
  code: string;
  orgId?: string | null;
  kind: 'PERCENT' | 'FLAT';
  value: number; // bps for PERCENT, paise for FLAT
  minOrderPaise: number;
  maxDiscountPaise?: number | null;
  startsAt?: Date | string | null;
  endsAt?: Date | string | null;
  usageLimit?: number | null;
  usedCount?: number;
  active: boolean;
}
export function couponProblem(c: CouponLike, eligiblePaise: number, now = new Date(), usedByMember = 0, perUserLimit = 1): string | null {
  if (!c.active) return 'This coupon is no longer active';
  if (c.startsAt && new Date(c.startsAt) > now) return 'This coupon has not started yet';
  if (c.endsAt && new Date(c.endsAt) < now) return 'This coupon has expired';
  if (c.usageLimit != null && (c.usedCount ?? 0) >= c.usageLimit) return 'This coupon has been fully used';
  if (usedByMember >= perUserLimit) return 'You have already used this coupon';
  if (eligiblePaise <= 0) return c.orgId ? 'This coupon is for a seller not in your cart' : 'Nothing in your cart qualifies';
  if (eligiblePaise < c.minOrderPaise) return `Add ₹${Math.ceil((c.minOrderPaise - eligiblePaise) / 100)} more to use this coupon`;
  return null;
}
export function couponAmount(c: Pick<CouponLike, 'kind' | 'value' | 'maxDiscountPaise'>, eligiblePaise: number) {
  const raw = c.kind === 'PERCENT' ? Math.floor((eligiblePaise * c.value) / 10_000) : c.value;
  return Math.max(0, Math.min(raw, c.maxDiscountPaise ?? Number.MAX_SAFE_INTEGER, eligiblePaise));
}

export interface MartLineLike { productId: string; orgId: string; pricePaise: number; qty: number; subscribeBps?: number }
export interface MartFees { shippingFeePaise: number; freeShippingAbovePaise: number }

/**
 * Prices a multi-seller cart. Each seller's part becomes its own order. A seller coupon reduces only that seller's
 * goods and is paid for by the seller. An HNW coupon is spread across sellers in proportion to their goods and is
 * paid for by HNW (sellers are still paid on the pre-coupon value).
 */
export function priceMartCart(lines: MartLineLike[], fees: MartFees, coupon?: CouponLike | null) {
  const orgIds = [...new Set(lines.map((l) => l.orgId))];
  const groups = orgIds.map((orgId) => {
    const ls = lines
      .filter((l) => l.orgId === orgId)
      .map((l) => {
        const gross = l.pricePaise * l.qty;
        const subscribeDiscount = Math.floor((gross * Math.min(l.subscribeBps ?? 0, MART_MAX_SUBSCRIBE_BPS)) / 10_000);
        return { ...l, gross, subscribeDiscount, total: gross - subscribeDiscount };
      });
    const goods = ls.reduce((s, l) => s + l.total, 0);
    return { orgId, lines: ls, goodsPaise: goods, sellerCouponPaise: 0, platformCouponPaise: 0, shippingPaise: 0, totalPaise: 0 };
  });
  if (coupon?.orgId) {
    const g = groups.find((x) => x.orgId === coupon.orgId);
    if (g) g.sellerCouponPaise = couponAmount(coupon, g.goodsPaise);
  } else if (coupon) {
    const all = groups.reduce((s, g) => s + g.goodsPaise, 0);
    const amount = couponAmount(coupon, all);
    let left = amount;
    groups.forEach((g, i) => {
      const share = i === groups.length - 1 ? left : Math.floor((amount * g.goodsPaise) / Math.max(1, all));
      g.platformCouponPaise = Math.min(share, g.goodsPaise);
      left -= g.platformCouponPaise;
    });
  }
  for (const g of groups) {
    const afterSeller = g.goodsPaise - g.sellerCouponPaise;
    g.shippingPaise = fees.shippingFeePaise === 0 || (fees.freeShippingAbovePaise > 0 && afterSeller >= fees.freeShippingAbovePaise) ? 0 : fees.shippingFeePaise;
    g.totalPaise = afterSeller - g.platformCouponPaise + g.shippingPaise;
  }
  const sum = (k: 'goodsPaise' | 'sellerCouponPaise' | 'platformCouponPaise' | 'shippingPaise' | 'totalPaise') => groups.reduce((s, g) => s + g[k], 0);
  return { groups, goodsPaise: sum('goodsPaise'), couponPaise: sum('sellerCouponPaise') + sum('platformCouponPaise'), shippingPaise: sum('shippingPaise'), totalPaise: sum('totalPaise') };
}

/** Taxable value inside a GST-inclusive price. */
export const taxableValue = (inclusivePaise: number, gstRateBps: number) => Math.round((inclusivePaise * 10_000) / (10_000 + gstRateBps));

/**
 * What the seller receives for a delivered order. `sellerValue` is the order value the seller earned: goods after the
 * seller's own coupon, before any HNW coupon. Commission is on goods; TCS is on the taxable value; TDS on the gross.
 */
export function martSettlement(o: { sellerValuePaise: number; shippingPaise: number; taxablePaise: number; commissionBps: number; tcsBps: number; tdsBps: number }) {
  const platformFee = Math.round((o.sellerValuePaise * o.commissionBps) / 10_000);
  const gst = Math.round(platformFee * 0.18);
  const tcs = Math.round((o.taxablePaise * o.tcsBps) / 10_000);
  const tds = Math.round(((o.sellerValuePaise + o.shippingPaise) * o.tdsBps) / 10_000);
  return { platformFee, gst, tcs, tds, sellerNet: o.sellerValuePaise + o.shippingPaise - platformFee - gst - tcs - tds };
}

/** Recommendations from shopping activity only. Scores products by category and store affinity, then rating. */
export function recommend<T extends { id: string; category: string; store: string; ratingAvg: number; ratingCount: number }>(products: T[], signals: { categories: string[]; stores: string[]; exclude: string[] }, n = 12): T[] {
  const cat = new Map<string, number>();
  signals.categories.forEach((c) => cat.set(c, (cat.get(c) ?? 0) + 1));
  const store = new Map<string, number>();
  signals.stores.forEach((s) => store.set(s, (store.get(s) ?? 0) + 1));
  return products
    .filter((p) => !signals.exclude.includes(p.id))
    .map((p) => ({ p, score: (cat.get(p.category) ?? 0) * 3 + (store.get(p.store) ?? 0) + p.ratingAvg * Math.min(1, p.ratingCount / 5) * 0.5 }))
    .sort((a, b) => b.score - a.score || b.p.ratingCount - a.p.ratingCount)
    .slice(0, n)
    .map((x) => x.p);
}

export const isMartOrderCode = (s: string) => /^HNW-MO-\d{6}$/i.test(s.trim());
export const SUBSCRIBE_EVERY_DAYS = [15, 30, 45, 60, 90] as const;

/* ------------------------------------------------------------------------------------------------
 * Input schemas
 * ---------------------------------------------------------------------------------------------- */

const rupeesPaise = z.coerce.number().int().min(0).max(10_000_000);

export const martProductSchema = z
  .object({
    name: z.string().trim().min(3).max(120),
    brand: z.string().trim().min(2).max(60),
    category: z.enum(MART_CATEGORY_NAMES),
    description: z.string().trim().min(20).max(2000),
    highlights: z.array(z.string().trim().min(2).max(120)).max(6).default([]),
    attributes: z.array(z.object({ key: z.string().trim().min(1).max(40), value: z.string().trim().min(1).max(120) })).max(10).default([]),
    unit: z.string().trim().min(1).max(40),
    mrpPaise: z.coerce.number().int().min(100).max(10_000_000),
    pricePaise: z.coerce.number().int().min(100).max(10_000_000),
    gstRateBps: z.coerce.number().int().refine((v) => (GST_RATES_BPS as readonly number[]).includes(v), 'Choose a GST rate'),
    hsnCode: z.string().trim().regex(/^\d{4,8}$/, 'HSN code is 4 to 8 digits'),
    returnDays: z.coerce.number().int().refine((v) => (MART_RETURN_DAYS as readonly number[]).includes(v), 'Choose 0, 7 or 10 days'),
    subscribeBps: z.coerce.number().int().min(0).max(MART_MAX_SUBSCRIBE_BPS).default(0),
    stock: z.coerce.number().int().min(0).max(100_000),
    shelfLifeMonths: z.coerce.number().int().min(1).max(60).optional(),
    imageFileId: z.string().optional().nullable(),
    active: z.boolean().default(true),
  })
  .refine((v) => v.pricePaise <= v.mrpPaise, { path: ['pricePaise'], message: 'Price cannot be above MRP' })
  .superRefine((v, ctx) => {
    const issues = claimIssues(v.name, v.description, ...v.highlights);
    if (issues.length) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['description'], message: `Remove health claims: ${issues.join(', ')}. Describe ingredients and use instead.` });
    if (prohibitedProduct(v.name, v.description)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['name'], message: 'Medicines are sold in the Pharmacy section; tobacco, alcohol and similar products are not allowed on HNW' });
    const c = martCategory(v.category);
    if (c?.food && v.returnDays !== 0) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['returnDays'], message: 'Food products can be returned only if damaged, wrong or expired. Set 0 days.' });
    if (c?.food && !v.shelfLifeMonths) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['shelfLifeMonths'], message: 'Enter the shelf life for food products' });
  });
export type MartProductInput = z.infer<typeof martProductSchema>;

export const martStockSchema = z.object({ delta: z.coerce.number().int().min(-100_000).max(100_000).refine((v) => v !== 0, 'Enter a change'), reason: z.string().trim().min(3).max(200) });

export const martCouponSchema = z
  .object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{4,16}$/, '4 to 16 letters or digits'),
    title: z.string().trim().min(3).max(80),
    kind: z.enum(['PERCENT', 'FLAT']),
    value: z.coerce.number().int().min(1),
    minOrderPaise: rupeesPaise.default(0),
    maxDiscountPaise: rupeesPaise.optional().nullable(),
    startsAt: z.coerce.date().optional().nullable(),
    endsAt: z.coerce.date().optional().nullable(),
    usageLimit: z.coerce.number().int().min(1).max(1_000_000).optional().nullable(),
    perUserLimit: z.coerce.number().int().min(1).max(10).default(1),
    active: z.boolean().default(true),
  })
  .refine((v) => v.kind === 'FLAT' || v.value <= 5000, { path: ['value'], message: 'A percentage coupon can be at most 50%' })
  .refine((v) => !v.startsAt || !v.endsAt || v.endsAt > v.startsAt, { path: ['endsAt'], message: 'End must be after start' });
export type MartCouponInput = z.infer<typeof martCouponSchema>;

export const martCartAddSchema = z.object({ productId: z.string().min(1), qty: z.coerce.number().int().min(1).max(MART_MAX_QTY), subscribe: z.boolean().optional() });
export const martCartQtySchema = z.object({ qty: z.coerce.number().int().min(0).max(MART_MAX_QTY), subscribe: z.boolean().optional() });
export const martCheckoutSchema = z.object({
  addressId: z.string().min(1, 'Choose a delivery address'),
  couponCode: z.string().trim().toUpperCase().max(16).optional().nullable(),
  idempotencyKey: z.string().min(8).max(80),
  simulateFailure: z.boolean().optional(),
});
export type MartCheckoutInput = z.infer<typeof martCheckoutSchema>;
export const martShipSchema = z.object({ courier: z.string().trim().min(2).max(60), trackingNo: z.string().trim().min(4).max(40), expectedOn: z.coerce.date().optional().nullable() });
export const martRejectSchema = z.object({ reason: z.string().trim().min(3).max(300) });
export const martReturnSchema = z.object({ itemId: z.string().min(1), qty: z.coerce.number().int().min(1).max(MART_MAX_QTY), reason: z.enum(MART_RETURN_REASONS), details: z.string().trim().max(500).optional() });
export type MartReturnInput = z.infer<typeof martReturnSchema>;
export const martReturnDecisionSchema = z
  .object({ decision: z.enum(['APPROVED', 'REJECTED']), restock: z.boolean().default(false), note: z.string().trim().max(300).optional() })
  .refine((v) => v.decision === 'APPROVED' || (v.note ?? '').length >= 3, { path: ['note'], message: 'Tell the member why' });
export const martReviewSchema = z.object({ itemId: z.string().min(1), rating: z.coerce.number().int().min(1).max(5), title: z.string().trim().min(3).max(80), body: z.string().trim().min(10).max(1500) });
export const martReplySchema = z.object({ reply: z.string().trim().min(3).max(800) });
export const martSubscriptionSchema = z.object({ productId: z.string().min(1), qty: z.coerce.number().int().min(1).max(MART_MAX_QTY), everyDays: z.coerce.number().int().refine((v) => (SUBSCRIBE_EVERY_DAYS as readonly number[]).includes(v), 'Choose how often') });
export const martSettingsSchema = z.object({
  defaultCommissionBps: z.coerce.number().int().min(0).max(3000),
  shippingFeePaise: rupeesPaise,
  freeShippingAbovePaise: rupeesPaise,
  tcsBps: z.coerce.number().int().min(0).max(200),
  tdsBps: z.coerce.number().int().min(0).max(200),
  salesEnabled: z.boolean(),
});
export type MartSettings = z.infer<typeof martSettingsSchema>;
export const martTakedownSchema = z.object({ reason: z.string().trim().min(3).max(300) });
export const martStoreProfileSchema = z.object({
  tagline: z.string().trim().max(120).optional().nullable(),
  about: z.string().trim().max(1500).optional().nullable(),
  dispatchDays: z.coerce.number().int().min(1).max(7),
  shipsTo: z.enum(['ALL_INDIA', 'LISTED_STATES']),
  states: z.array(z.string().trim().min(2).max(40)).max(36).default([]),
  returnAddress: z.string().trim().max(300).optional().nullable(),
});
export type MartStoreProfileInput = z.infer<typeof martStoreProfileSchema>;
