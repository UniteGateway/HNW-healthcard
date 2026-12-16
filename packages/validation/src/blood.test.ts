import { describe, expect, it } from 'vitest';
import { compatibleGroups, donorBadges, donorCanHelp, nextEligibleDate, plasmaCompatible, redCellCompatible, screenDonor, testsClear, unitCompatible, unitExpiry } from './blood';

const on = new Date('2026-12-16T10:00:00Z');
const base = { dateOfBirth: new Date('1995-05-01'), sex: 'MALE', weightKg: 70, lastWholeBloodAt: null, lastApheresisAt: null, donatedBefore: false, deferredUntil: null };

describe('blood compatibility', () => {
  it('follows red cell and plasma rules', () => {
    expect(redCellCompatible('O_NEG', 'AB_POS')).toBe(true);
    expect(redCellCompatible('A_POS', 'A_NEG')).toBe(false);
    expect(redCellCompatible('B_NEG', 'A_POS')).toBe(false);
    expect(plasmaCompatible('AB_NEG', 'O_POS')).toBe(true);
    expect(plasmaCompatible('O_POS', 'A_POS')).toBe(false);
    expect(unitCompatible('WHOLE_BLOOD', 'O_NEG', 'A_POS')).toBe(false);
    expect(unitCompatible('PLATELETS', 'A_POS', 'O_NEG')).toBe(false);
    expect(compatibleGroups('PRBC', 'A_NEG')).toEqual(['A_NEG', 'O_NEG']);
    expect(compatibleGroups('PRBC', 'AB_POS')[0]).toBe('AB_POS');
    expect(donorCanHelp('O_NEG', 'PRBC', 'B_POS')).toBe(true);
    expect(donorCanHelp('O_NEG', 'FFP', 'B_POS')).toBe(false);
  });
  it('works out expiry from shelf life', () => {
    expect(unitExpiry('PLATELETS', on).toISOString()).toBe('2026-12-21T10:00:00.000Z');
    expect(unitExpiry('PRBC', on).getTime() - on.getTime()).toBe(42 * 86_400_000);
  });
});

describe('donor screening (guidance only)', () => {
  it('passes a healthy adult', () => {
    expect(screenDonor(base, {}, on).outcome).toBe('ELIGIBLE');
  });
  it('applies age, weight and first-time limits', () => {
    expect(screenDonor({ ...base, dateOfBirth: new Date('2010-01-01') }, {}, on).outcome).toBe('DEFER');
    expect(screenDonor({ ...base, dateOfBirth: new Date('1960-01-01') }, {}, on).outcome).toBe('NOT_ELIGIBLE');
    expect(screenDonor({ ...base, dateOfBirth: new Date('1964-01-01'), donatedBefore: true }, {}, on).outcome).toBe('ELIGIBLE');
    expect(screenDonor({ ...base, weightKg: 42 }, {}, on).outcome).toBe('NOT_ELIGIBLE');
    expect(screenDonor({ ...base, weightKg: null }, {}, on).outcome).toBe('DEFER');
  });
  it('applies donation intervals by sex and kind', () => {
    const last = new Date('2026-10-01T10:00:00Z');
    expect(screenDonor({ ...base, lastWholeBloodAt: last }, {}, on).outcome).toBe('DEFER');
    expect(nextEligibleDate({ ...base, lastWholeBloodAt: last })!.toISOString().slice(0, 10)).toBe('2026-12-30');
    expect(nextEligibleDate({ ...base, sex: 'FEMALE', lastWholeBloodAt: last })!.toISOString().slice(0, 10)).toBe('2027-01-29');
    expect(screenDonor({ ...base, lastWholeBloodAt: new Date('2026-09-01') }, {}, on).outcome).toBe('ELIGIBLE');
    expect(screenDonor({ ...base, lastApheresisAt: new Date('2026-12-15T09:00:00Z') }, {}, on, 'APHERESIS').outcome).toBe('DEFER');
    expect(screenDonor({ ...base, lastApheresisAt: new Date('2026-12-13T09:00:00Z') }, {}, on, 'APHERESIS').outcome).toBe('ELIGIBLE');
  });
  it('defers or excludes on answers', () => {
    const t = screenDonor(base, { tattoo: true }, on);
    expect(t.outcome).toBe('DEFER');
    expect(t.until!.toISOString().slice(0, 10)).toBe('2027-12-16');
    expect(screenDonor(base, { infection: true }, on).outcome).toBe('NOT_ELIGIBLE');
    expect(screenDonor(base, { pregnancy: true }, on).outcome).toBe('ELIGIBLE');
    expect(screenDonor({ ...base, sex: 'FEMALE' }, { pregnancy: true }, on).outcome).toBe('DEFER');
    expect(screenDonor(base, { unwell: true, alcohol: true }, on).until!.toISOString().slice(0, 10)).toBe('2026-12-23');
  });
});

describe('testing and recognition', () => {
  it('releases only when every marker is non-reactive', () => {
    const all = { HIV: 'NON_REACTIVE', HBV: 'NON_REACTIVE', HCV: 'NON_REACTIVE', SYPHILIS: 'NON_REACTIVE', MALARIA: 'NON_REACTIVE' } as const;
    expect(testsClear(all)).toBe('CLEAR');
    expect(testsClear({ ...all, HCV: 'REACTIVE' })).toBe('REACTIVE');
    expect(testsClear({ HIV: 'NON_REACTIVE' })).toBe('INCOMPLETE');
  });
  it('awards badges by count', () => {
    expect(donorBadges(5).filter((b) => b.earned).map((b) => b.count)).toEqual([1, 3, 5]);
  });
});
