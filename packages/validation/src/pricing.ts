import type { PricingUnit } from './enums';

/** All money is integer paise (1 INR = 100 paise). Rates in basis points (1% = 100 bps). */
export interface PricingPlanLike {
  unit: PricingUnit;
  ratePaise: number;
  minUnits: number;
  gstRateBps: number;
  procedureName?: string | null;
}

export interface QuoteInput {
  plan: PricingPlanLike;
  startsAt: Date;
  endsAt: Date;
  /** Number of identical units (beds, staff members, equipment pieces). */
  quantity: number;
  /** For PROCEDURE pricing: number of procedures / tests. */
  procedureCount?: number;
  /** Platform commission charged to the provider, in bps of the service subtotal. */
  platformFeeBps: number;
  /** Advance payable at confirmation, bps of the customer total. */
  advanceBps: number;
  /** Supplier and recipient in the same state → CGST + SGST, otherwise IGST. */
  intraState: boolean;
}

export interface Quote {
  unit: PricingUnit;
  billableUnits: number;
  quantity: number;
  ratePaise: number;
  subtotalPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  taxPaise: number;
  totalPaise: number;
  advancePaise: number;
  balancePaise: number;
  platformFeePaise: number;
  platformFeeGstPaise: number;
  providerNetPaise: number;
}

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
export const PLATFORM_FEE_GST_BPS = 1800; // GST on HNW's commission (service to provider)

export function durationUnits(unit: PricingUnit, startsAt: Date, endsAt: Date, procedureCount = 1): number {
  const ms = endsAt.getTime() - startsAt.getTime();
  if (unit === 'PROCEDURE') return Math.max(1, Math.floor(procedureCount));
  if (!(ms > 0)) throw new Error('End time must be after start time');
  switch (unit) {
    case 'HOUR':
      return Math.ceil(ms / HOUR_MS);
    case 'DAY':
      return Math.ceil(ms / DAY_MS);
    case 'MONTH':
      return Math.ceil(ms / (30 * DAY_MS));
    default:
      throw new Error(`Unknown pricing unit ${unit as string}`);
  }
}

const bps = (amount: number, rateBps: number) => Math.round((amount * rateBps) / 10_000);

export function computeQuote(input: QuoteInput): Quote {
  const { plan, quantity } = input;
  if (!Number.isInteger(quantity) || quantity < 1) throw new Error('Quantity must be a positive integer');
  if (!Number.isInteger(plan.ratePaise) || plan.ratePaise < 0) throw new Error('Invalid rate');
  const rawUnits = durationUnits(plan.unit, input.startsAt, input.endsAt, input.procedureCount);
  const billableUnits = Math.max(rawUnits, plan.minUnits || 1);
  const subtotalPaise = plan.ratePaise * billableUnits * quantity;
  const taxPaise = bps(subtotalPaise, plan.gstRateBps);
  let cgstPaise = 0;
  let sgstPaise = 0;
  let igstPaise = 0;
  if (input.intraState) {
    cgstPaise = Math.floor(taxPaise / 2);
    sgstPaise = taxPaise - cgstPaise;
  } else {
    igstPaise = taxPaise;
  }
  const totalPaise = subtotalPaise + taxPaise;
  const advancePaise = Math.min(totalPaise, bps(totalPaise, input.advanceBps));
  const platformFeePaise = bps(subtotalPaise, input.platformFeeBps);
  const platformFeeGstPaise = bps(platformFeePaise, PLATFORM_FEE_GST_BPS);
  return {
    unit: plan.unit,
    billableUnits,
    quantity,
    ratePaise: plan.ratePaise,
    subtotalPaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
    taxPaise,
    totalPaise,
    advancePaise,
    balancePaise: totalPaise - advancePaise,
    platformFeePaise,
    platformFeeGstPaise,
    providerNetPaise: totalPaise - platformFeePaise - platformFeeGstPaise,
  };
}

export function formatINR(paise: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(
    paise / 100,
  );
}

export const UNIT_LABELS: Record<PricingUnit, string> = {
  HOUR: 'per hour',
  DAY: 'per day',
  MONTH: 'per month',
  PROCEDURE: 'per procedure',
};
