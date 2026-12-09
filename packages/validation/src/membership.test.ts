import { describe, expect, it } from 'vitest';
import { benefitAvailability, canRenew, maskName, membershipPrice, remainingUses, upgradeCredit, usageWindowStart, normalizeIndianMobile } from './membership';

const now = new Date('2026-12-09T10:00:00Z');
const agreement = { status: 'ACTIVE', startsAt: '2026-01-01', endsAt: '2027-12-31', cities: ['Pune'] };

describe('benefit availability', () => {
  it('self-provided benefits are live everywhere', () => {
    expect(benefitAvailability({ selfProvided: true, cities: [], agreement: null }, null, now)).toEqual({ live: true });
  });
  it('partner benefits need an agreement', () => {
    expect(benefitAvailability({ selfProvided: false, cities: [], agreement: null }, 'Pune', now)).toEqual({ live: false, reason: 'NO_AGREEMENT' });
  });
  it('requires the agreement to be active and in force', () => {
    expect(benefitAvailability({ selfProvided: false, cities: [], agreement: { ...agreement, status: 'DRAFT' } }, 'Pune', now).reason).toBe('AGREEMENT_NOT_ACTIVE');
    expect(benefitAvailability({ selfProvided: false, cities: [], agreement: { ...agreement, endsAt: '2026-06-30' } }, 'Pune', now).reason).toBe('AGREEMENT_NOT_IN_FORCE');
  });
  it('is location specific', () => {
    expect(benefitAvailability({ selfProvided: false, cities: [], agreement }, 'pune', now).live).toBe(true);
    expect(benefitAvailability({ selfProvided: false, cities: [], agreement }, 'Mumbai', now).reason).toBe('NOT_IN_YOUR_CITY');
    expect(benefitAvailability({ selfProvided: true, cities: ['Chennai'], agreement: null }, 'Pune', now).reason).toBe('NOT_IN_YOUR_CITY');
  });
});

describe('usage limits', () => {
  it('yearly windows count from the term start', () => {
    expect(usageWindowStart('YEAR', new Date('2025-03-15T00:00:00Z'), now).toISOString()).toBe('2026-03-15T00:00:00.000Z');
    expect(usageWindowStart('MONTH', new Date('2025-03-15T00:00:00Z'), now).toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(usageWindowStart('TERM', new Date('2025-03-15T00:00:00Z'), now).toISOString()).toBe('2025-03-15T00:00:00.000Z');
  });
  it('remaining never goes below zero; null means unlimited', () => {
    expect(remainingUses(2, 5)).toBe(0);
    expect(remainingUses(null, 5)).toBeNull();
  });
});

describe('pricing', () => {
  it('adds GST on the net amount after credit', () => {
    expect(membershipPrice(1_000_000, 1800)).toEqual({ basePaise: 1_000_000, creditPaise: 0, netPaise: 1_000_000, gstPaise: 180_000, totalPaise: 1_180_000 });
    expect(membershipPrice(1_000_000, 1800, 400_000).totalPaise).toBe(708_000);
    expect(membershipPrice(100, 1800, 500).totalPaise).toBe(0);
  });
  it('upgrade credit is pro-rata for the unused term', () => {
    expect(upgradeCredit(1_200_000, new Date('2026-01-01'), new Date('2027-01-01'), new Date('2026-07-02T12:00:00Z'))).toBeGreaterThan(590_000);
    expect(upgradeCredit(1_200_000, new Date('2025-01-01'), new Date('2026-01-01'), now)).toBe(0);
  });
  it('renewal opens 30 days before expiry', () => {
    expect(canRenew(new Date('2027-01-05'), now)).toBe(true);
    expect(canRenew(new Date('2027-06-01'), now)).toBe(false);
  });
});

describe('privacy helpers', () => {
  it('masks names and normalises mobiles', () => {
    expect(maskName('Aarav Sharma (Sample)')).toBe('A•••• S••••');
    expect(normalizeIndianMobile('+91 98765 43210')).toBe('9876543210');
  });
});
