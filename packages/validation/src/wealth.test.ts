import { describe, expect, it } from 'vitest';
import { loanTotals,
  canMove, canMoveClaim, claimOverdue, emi, fdMaturity, indicativeEligibility, lifeCoverNeed, maskPan, monthlyToGoal,
  offerProblems, productProblems, sipFutureValue, applicationSchema, type ProductInput,
} from './wealth';

const loan: ProductInput = {
  subtype: 'MEDICAL', name: 'Care loan', summary: 'For planned treatment at any hospital.', features: [], minAmountPaise: 50_000_00, maxAmountPaise: 10_00_000_00,
  minRateBps: 1100, maxRateBps: 1800, minTenureMonths: 6, maxTenureMonths: 48, processingFeeBps: 150, minAge: 21, maxAge: 60,
  minMonthlyIncomePaise: 25_000_00, employmentTypes: ['SALARIED'], sumInsuredOptionsPaise: [], exclusions: [],
};

describe('wealth calculators', () => {
  it('computes EMI on a reducing balance', () => {
    expect(Math.round(emi(1_00_000_00, 1200, 12) / 100)).toBe(8885);
    expect(emi(12_000_00, 0, 12)).toBe(1_000_00);
  });
  it('computes SIP, FD and cover', () => {
    expect(sipFutureValue(1_000_00, 0, 12)).toBe(12_000_00);
    expect(fdMaturity(1_00_000_00, 700, 12)).toBeGreaterThan(1_07_100_00);
    expect(lifeCoverNeed(10_00_000_00, 20_00_000_00, 5_00_000_00)).toBe(1_15_00_000_00);
    expect(monthlyToGoal(1_20_000_00, 0, new Date(Date.now() + 365 * 86_400_000))).toBeGreaterThan(9_000_00);
  });
});

describe('products', () => {
  it('requires loan disclosures and the right partner kind', () => {
    expect(productProblems(loan, 'NBFC')).toEqual([]);
    expect(productProblems(loan, 'INSURER')[0]).toMatch(/can’t offer loans/);
    expect(productProblems({ ...loan, processingFeeBps: undefined, minRateBps: undefined }, 'BANK').length).toBe(2);
  });
  it('refuses promises of guaranteed returns', () => {
    const fund: ProductInput = { ...loan, subtype: 'MUTUAL_FUND', name: 'Growth fund', summary: 'Assured returns every year for you.', riskLevel: 'HIGH' };
    expect(productProblems(fund, 'MF_DISTRIBUTOR')).toContain('Remove words that promise guaranteed or risk-free results.');
  });
});

describe('eligibility is indicative only', () => {
  const profile = { employmentType: 'SALARIED' as const, monthlyIncomePaise: 60_000_00, existingEmiPaise: 20_000_00, dependants: 1, city: 'Pune', goals: [], employer: '' };
  it('passes a reasonable request and flags a high FOIR', () => {
    expect(indicativeEligibility(loan, profile, 34, 2_00_000_00, 24).status).toBe('LIKELY');
    const r = indicativeEligibility(loan, profile, 34, 10_00_000_00, 12);
    expect(r.status).toBe('UNLIKELY');
    expect(r.reasons.join(' ')).toMatch(/most lenders stop at 50%/);
  });
  it('asks for a profile first and checks age and employment', () => {
    expect(indicativeEligibility(loan, null, null).status).toBe('INCOMPLETE');
    expect(indicativeEligibility(loan, { ...profile, employmentType: 'BUSINESS' }, 70, 1_00_000_00, 12).reasons.length).toBe(2);
  });
});

describe('applications and claims', () => {
  it('lets only the right side move each step', () => {
    expect(canMove('PARTNER', 'SUBMITTED', 'KYC_VERIFIED')).toBe(true);
    expect(canMove('MEMBER', 'SUBMITTED', 'KYC_VERIFIED')).toBe(false);
    expect(canMove('MEMBER', 'OFFERED', 'ACCEPTED')).toBe(true);
    expect(canMove('PARTNER', 'OFFERED', 'COMPLETED')).toBe(false);
    expect(canMove('MEMBER', 'COMPLETED', 'WITHDRAWN')).toBe(false);
  });
  it('needs a full key fact statement for loan offers', () => {
    expect(offerProblems('LOAN', { decision: 'OFFER', amountPaise: 1, rateBps: 1200, tenureMonths: 12 })).toEqual(['Enter all fees (0 if none).']);
    expect(offerProblems('LOAN', { decision: 'REJECT', reason: 'Income too low' })).toEqual([]);
  });
  it('never accepts a full Aadhaar and masks PAN', () => {
    const base = { productId: 'p', fullName: 'Test Person', pan: 'abcde1234f', addressLine: '12 MG Road', pincode: '411001', consent: true };
    expect(applicationSchema.safeParse({ ...base, aadhaarLast4: '123456789012' }).success).toBe(false);
    expect(applicationSchema.parse({ ...base, aadhaarLast4: '9012' }).pan).toBe('ABCDE1234F');
    expect(maskPan('ABCDE1234F')).toBe('ABXXX1XXXF');
  });
  it('tracks claim moves and the 30-day decision clock', () => {
    expect(canMoveClaim('UNDER_REVIEW', 'APPROVED')).toBe(true);
    expect(canMoveClaim('INTIMATED', 'SETTLED')).toBe(false);
    expect(claimOverdue('UNDER_REVIEW', new Date(Date.now() - 31 * 86_400_000))).toBe(true);
    expect(claimOverdue('SETTLED', new Date(Date.now() - 31 * 86_400_000))).toBe(false);
  });
});

describe('loanTotals at 0% interest', () => {
  it('never reports negative interest from EMI rounding', () => {
    expect(loanTotals(300_000_00, 0, 36).interestPaise).toBe(0);
  });
});
