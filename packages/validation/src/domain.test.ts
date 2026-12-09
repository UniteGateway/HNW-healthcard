import { describe, expect, it } from 'vitest';
import {
  computeQuote,
  durationUnits,
  computeCancellationRefund,
  DEFAULT_CANCELLATION_POLICIES,
  evaluateCredentials,
  buildChecklist,
  checklistGaps,
  isBedVerificationFresh,
  checkBookingEligibility,
  canEnableB2C,
  nextStatus,
  InvalidTransitionError,
  buildScreenInventory,
  MASTER_MODULES,
  bookingRequestSchema,
  resourceSchema,
  professionalRequiredCredentials,
  resourceRequiredCredentials,
} from './index';

const d = (s: string) => new Date(s);

describe('pricing', () => {
  const plan = { unit: 'HOUR' as const, ratePaise: 1_500_000, minUnits: 2, gstRateBps: 0 };
  it('rounds partial hours up and applies minimum units', () => {
    expect(durationUnits('HOUR', d('2026-01-01T10:00:00Z'), d('2026-01-01T11:10:00Z'))).toBe(2);
    const q = computeQuote({ plan, startsAt: d('2026-01-01T10:00:00Z'), endsAt: d('2026-01-01T10:30:00Z'), quantity: 1, platformFeeBps: 1000, advanceBps: 3000, intraState: true });
    expect(q.billableUnits).toBe(2);
    expect(q.subtotalPaise).toBe(3_000_000);
    expect(q.totalPaise).toBe(3_000_000);
    expect(q.advancePaise).toBe(900_000);
    expect(q.balancePaise).toBe(2_100_000);
    expect(q.platformFeePaise).toBe(300_000);
    expect(q.platformFeeGstPaise).toBe(54_000);
    expect(q.providerNetPaise).toBe(3_000_000 - 300_000 - 54_000);
  });
  it('splits GST intra-state and uses IGST inter-state', () => {
    const p = { unit: 'DAY' as const, ratePaise: 100_001, minUnits: 1, gstRateBps: 1800 };
    const a = computeQuote({ plan: p, startsAt: d('2026-01-01T00:00:00Z'), endsAt: d('2026-01-03T00:00:00Z'), quantity: 1, platformFeeBps: 0, advanceBps: 10000, intraState: true });
    expect(a.billableUnits).toBe(2);
    expect(a.cgstPaise + a.sgstPaise).toBe(a.taxPaise);
    expect(a.igstPaise).toBe(0);
    const b = computeQuote({ plan: p, startsAt: d('2026-01-01T00:00:00Z'), endsAt: d('2026-01-03T00:00:00Z'), quantity: 1, platformFeeBps: 0, advanceBps: 10000, intraState: false });
    expect(b.igstPaise).toBe(b.taxPaise);
    expect(b.advancePaise).toBe(b.totalPaise);
  });
  it('prices procedures by count and multiplies quantity', () => {
    const q = computeQuote({ plan: { unit: 'PROCEDURE', ratePaise: 500_000, minUnits: 1, gstRateBps: 0 }, startsAt: d('2026-01-01T00:00:00Z'), endsAt: d('2026-01-01T01:00:00Z'), quantity: 2, procedureCount: 3, platformFeeBps: 800, advanceBps: 0, intraState: true });
    expect(q.subtotalPaise).toBe(3_000_000);
    expect(q.advancePaise).toBe(0);
  });
  it('rejects invalid ranges and quantities', () => {
    expect(() => durationUnits('DAY', d('2026-01-02'), d('2026-01-01'))).toThrow();
    expect(() => computeQuote({ plan, startsAt: d('2026-01-01T10:00:00Z'), endsAt: d('2026-01-01T12:00:00Z'), quantity: 0, platformFeeBps: 0, advanceBps: 0, intraState: true })).toThrow();
  });
  it('months are 30-day blocks', () => {
    expect(durationUnits('MONTH', d('2026-01-01T00:00:00Z'), d('2026-02-15T00:00:00Z'))).toBe(2);
  });
});

describe('cancellation', () => {
  const policy = DEFAULT_CANCELLATION_POLICIES.MODERATE;
  const startsAt = d('2026-03-10T10:00:00Z');
  it('applies tiers for requester cancellations', () => {
    expect(computeCancellationRefund({ policy, paidPaise: 10000, startsAt, cancelledAt: d('2026-03-06T10:00:00Z'), cancelledBy: 'REQUESTER' }).refundPaise).toBe(10000);
    expect(computeCancellationRefund({ policy, paidPaise: 10000, startsAt, cancelledAt: d('2026-03-09T09:00:00Z'), cancelledBy: 'REQUESTER' }).refundPaise).toBe(5000);
    expect(computeCancellationRefund({ policy, paidPaise: 10000, startsAt, cancelledAt: d('2026-03-10T08:00:00Z'), cancelledBy: 'REQUESTER' }).refundPaise).toBe(0);
    expect(computeCancellationRefund({ policy, paidPaise: 10000, startsAt, cancelledAt: d('2026-03-10T12:00:00Z'), cancelledBy: 'REQUESTER' }).refundPaise).toBe(0);
  });
  it('refunds in full when provider cancels', () => {
    const r = computeCancellationRefund({ policy, paidPaise: 12345, startsAt, cancelledAt: d('2026-03-10T09:59:00Z'), cancelledBy: 'PROVIDER' });
    expect(r.refundPaise).toBe(12345);
    expect(r.retainedPaise).toBe(0);
  });
});

describe('compliance', () => {
  it('requires verified, unexpired credentials', () => {
    const at = d('2026-06-01');
    const r = evaluateCredentials(
      ['CLINICAL_ESTABLISHMENT_REGISTRATION', 'FIRE_NOC', 'BIOMEDICAL_WASTE_AUTHORIZATION'],
      [
        { type: 'CLINICAL_ESTABLISHMENT_REGISTRATION', status: 'VERIFIED', expiresAt: '2027-01-01' },
        { type: 'FIRE_NOC', status: 'VERIFIED', expiresAt: '2026-05-01' },
        { type: 'BIOMEDICAL_WASTE_AUTHORIZATION', status: 'PENDING' },
      ],
      at,
    );
    expect(r.ok).toBe(false);
    expect(r.expired).toEqual(['FIRE_NOC']);
    expect(r.pending).toEqual(['BIOMEDICAL_WASTE_AUTHORIZATION']);
  });
  it('specialists need qualification and indemnity; radiation equipment needs AERB', () => {
    expect(professionalRequiredCredentials('SURGEON')).toEqual(expect.arrayContaining(['MEDICAL_REGISTRATION', 'SPECIALIST_QUALIFICATION', 'PROFESSIONAL_INDEMNITY']));
    expect(professionalRequiredCredentials('NURSE')).toEqual(['NURSING_REGISTRATION']);
    expect(resourceRequiredCredentials('EQUIPMENT_TIME', { equipmentClass: 'IMAGING_RADIATION' })).toContain('AERB_LICENSE');
    expect(resourceRequiredCredentials('EQUIPMENT_RENTAL', { equipmentClass: 'ULTRASOUND' })).toContain('PCPNDT_REGISTRATION');
  });
  it('OT checklist covers every mandated governance category', () => {
    const items = buildChecklist({ kind: 'OT_SUITE', requesterType: 'ORGANIZATION', attributes: {} });
    const cats = new Set(items.map((i) => i.category));
    for (const c of ['PROFESSIONAL_CREDENTIALS', 'FACILITY_LICENSING', 'CLINICAL_GOVERNANCE', 'STAFFING', 'EQUIPMENT_READINESS', 'INFECTION_CONTROL', 'REGULATORY_APPROVAL'] as const) {
      expect(cats.has(c)).toBe(true);
    }
    expect(items.some((i) => i.party === 'PROVIDER')).toBe(true);
    expect(items.some((i) => i.party === 'REQUESTER')).toBe(true);
  });
  it('bed checklist includes hospital verification and gaps are reported', () => {
    const items = buildChecklist({ kind: 'BED_POOL', requesterType: 'MEMBER', attributes: { bedType: 'ICU' } });
    expect(items.map((i) => i.code)).toContain('BED_VERIFIED_BY_HOSPITAL');
    const state = items.map((i) => ({ code: i.code, party: i.party, required: i.required, satisfied: i.party !== 'PROVIDER' }));
    expect(checklistGaps(state, 'PROVIDER')).toEqual(['ADMITTING_CONSULTANT', 'BED_STAFFING']);
  });
  it('bed verification expires after the validity window', () => {
    const now = d('2026-01-01T12:00:00Z');
    expect(isBedVerificationFresh(d('2026-01-01T11:00:00Z'), now)).toBe(true);
    expect(isBedVerificationFresh(d('2026-01-01T09:59:00Z'), now)).toBe(false);
    expect(isBedVerificationFresh(null, now)).toBe(false);
  });
});

describe('eligibility', () => {
  it('never allows B2C OT bookings', () => {
    const r = checkBookingEligibility({ kind: 'OT_SUITE', b2cEnabled: true, attributes: {}, requesterType: 'MEMBER' });
    expect(r.eligible).toBe(false);
    expect(canEnableB2C('OT_SUITE', {})).toBe(false);
  });
  it('allows B2C home nursing but not doctor hiring', () => {
    expect(checkBookingEligibility({ kind: 'STAFF_PROFESSIONAL', b2cEnabled: true, attributes: { staffRole: 'NURSE' }, requesterType: 'MEMBER' }).eligible).toBe(true);
    expect(checkBookingEligibility({ kind: 'STAFF_PROFESSIONAL', b2cEnabled: true, attributes: { staffRole: 'SURGEON' }, requesterType: 'MEMBER' }).eligible).toBe(false);
  });
  it('B2B always allowed and beds always carry the non-guarantee notice', () => {
    const r = checkBookingEligibility({ kind: 'BED_POOL', b2cEnabled: false, attributes: { bedType: 'ICU' }, requesterType: 'ORGANIZATION', urgency: 'EMERGENCY' });
    expect(r.eligible).toBe(true);
    expect(r.notices.join(' ')).toMatch(/never guaranteed/);
  });
});

describe('booking state machine', () => {
  it('beds wait for admission confirmation after payment', () => {
    expect(nextStatus('PAYMENT_PENDING', 'PAY_ADVANCE', 'BED_POOL')).toBe('AWAITING_ADMISSION_CONFIRMATION');
    expect(nextStatus('PAYMENT_PENDING', 'PAY_ADVANCE', 'OT_SUITE')).toBe('CONFIRMED');
  });
  it('rejects invalid transitions', () => {
    expect(() => nextStatus('COMPLETED', 'CANCEL')).toThrow(InvalidTransitionError);
    expect(() => nextStatus('REQUESTED', 'START')).toThrow(InvalidTransitionError);
  });
});

describe('schemas', () => {
  it('accepts Indian mobile numbers with or without country code', async () => {
    const { zIndianMobile } = await import('./schemas');
    for (const ok of ['9876543210', '6123456789', '+919876543210', '+91 9876543210', '919876543210']) expect(zIndianMobile.safeParse(ok).success).toBe(true);
    for (const bad of ['5876543210', '98765', '+1 9876543210', '98765432100']) expect(zIndianMobile.safeParse(bad).success).toBe(false);
  });
  it('booking request requires acknowledgement and org for B2B', () => {
    const base = { resourceId: 'r', pricingPlanId: 'p', startsAt: '2026-01-01T10:00:00Z', endsAt: '2026-01-01T12:00:00Z', purpose: 'Elective surgery', acknowledgedNotices: true };
    expect(bookingRequestSchema.safeParse({ ...base, requesterType: 'MEMBER' }).success).toBe(true);
    expect(bookingRequestSchema.safeParse({ ...base, requesterType: 'ORGANIZATION' }).success).toBe(false);
    expect(bookingRequestSchema.safeParse({ ...base, requesterType: 'MEMBER', acknowledgedNotices: false }).success).toBe(false);
  });
  it('resource schema enforces kind-specific attributes', () => {
    const pricing = [{ unit: 'DAY', ratePaise: 100 }];
    expect(resourceSchema.safeParse({ kind: 'BED_POOL', title: 'ICU beds', pricing }).success).toBe(false);
    expect(resourceSchema.safeParse({ kind: 'BED_POOL', title: 'ICU beds', capacity: 10, attributes: { bedType: 'ICU' }, pricing }).success).toBe(true);
    expect(resourceSchema.safeParse({ kind: 'OT_SUITE', title: 'OT 1', capacity: 2, pricing }).success).toBe(false);
  });
});

describe('screen inventory', () => {
  it('tracks every master screen (spec lists 434 although it states 420) plus Module 29', () => {
    const inv = buildScreenInventory();
    const master = inv.filter((s) => s.module !== 'M29');
    expect(master).toHaveLength(434);
    expect(MASTER_MODULES).toHaveLength(28);
    expect(new Set(inv.map((s) => s.id)).size).toBe(inv.length);
    expect(inv.filter((s) => s.module === 'M29').length).toBeGreaterThan(30);
  });
});
