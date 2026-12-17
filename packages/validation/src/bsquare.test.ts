import { describe, expect, it } from 'vitest';
import {
  MILESTONES, ageBand, ageInMonths, bmi, checklistFollowUps, childRegistrationSchema, childConsentSchema, growthEntrySchema,
  implausibleChange, parseStudentRows, schoolSuppress, wellnessFeedback, campSchema, safeguardingSchema,
} from './bsquare';

describe('BSquare ages', () => {
  it('counts whole months', () => {
    expect(ageInMonths(new Date('2020-05-20'), new Date('2021-05-19'))).toBe(11);
    expect(ageInMonths(new Date('2020-05-20'), new Date('2021-05-20'))).toBe(12);
  });
  it('places children in bands', () => {
    expect(ageBand(5)).toBe('INFANT');
    expect(ageBand(30)).toBe('TODDLER');
    expect(ageBand(60)).toBe('PRESCHOOL');
    expect(ageBand(100)).toBe('SCHOOL');
    expect(ageBand(200)).toBe('TEEN');
  });
  it('accepts only children under 18 with a past date of birth', () => {
    const base = { name: 'Asha', sex: 'FEMALE' as const };
    expect(childRegistrationSchema.safeParse({ ...base, dateOfBirth: '2018-01-01' }).success).toBe(true);
    expect(childRegistrationSchema.safeParse({ ...base, dateOfBirth: '2000-01-01' }).success).toBe(false);
    expect(childRegistrationSchema.safeParse({ ...base, dateOfBirth: new Date(Date.now() + 86_400_000 * 3) }).success).toBe(false);
  });
});

describe('BSquare consent', () => {
  it('needs the guardian declaration', () => {
    expect(childConsentSchema.safeParse({ purposes: ['PROFILE'], relationship: 'MOTHER', declaration: true }).success).toBe(true);
    expect(childConsentSchema.safeParse({ purposes: ['PROFILE'], relationship: 'MOTHER', declaration: false }).success).toBe(false);
    expect(childConsentSchema.safeParse({ purposes: [], relationship: 'MOTHER', declaration: true }).success).toBe(false);
  });
});

describe('BSquare growth', () => {
  it('computes BMI to one decimal', () => {
    expect(bmi(120, 24)).toBe(16.7);
    expect(bmi(null, 24)).toBeNull();
  });
  it('needs at least one plausible measurement', () => {
    expect(growthEntrySchema.safeParse({ measuredOn: '2026-01-01' }).success).toBe(false);
    expect(growthEntrySchema.safeParse({ measuredOn: '2026-01-01', heightCm: 300 }).success).toBe(false);
    expect(growthEntrySchema.safeParse({ measuredOn: '2026-01-01', weightKg: 20 }).success).toBe(true);
  });
  it('flags a height lower than before as a likely typo', () => {
    expect(implausibleChange({ heightCm: 120, measuredOn: new Date('2026-01-01') }, { heightCm: 110, measuredOn: new Date('2026-03-01') })).toMatch(/check/);
    expect(implausibleChange({ heightCm: 120, measuredOn: new Date('2026-01-01') }, { heightCm: 121, measuredOn: new Date('2026-03-01') })).toBeNull();
  });
});

describe('BSquare development checklist', () => {
  it('lists items to discuss without any score', () => {
    const [a, b] = MILESTONES.SCHOOL;
    const r = checklistFollowUps('SCHOOL', { [a!.key]: 'YES', [b!.key]: 'NOT_YET' });
    expect(r.discuss.map((d) => d.key)).toEqual([b!.key]);
    expect(Object.keys(r)).not.toContain('score');
    expect(r.message).toMatch(/different paces/);
  });
});

describe('BSquare wellness', () => {
  it('compares a day with general guidance', () => {
    expect(wellnessFeedback('SCHOOL', { sleepHours: 7, activeMinutes: 90, screenMinutes: 200 })).toEqual({ sleep: 'BELOW', active: 'WITHIN', screen: 'ABOVE' });
  });
});

describe('Schools', () => {
  it('parses pasted student rows and reports bad lines', () => {
    const r = parseStudentRows('Student ID,Name,Class,Mobile\nS1,Asha Rao,5-A,9876543210\nS2,Bad,5-A,123');
    expect(r.ok).toHaveLength(1);
    expect(r.errors[0]!.line).toBe(3);
  });
  it('hides counts from fewer than 5 children', () => {
    expect(schoolSuppress(2, 4)).toBeNull();
    expect(schoolSuppress(2, 5)).toBe(2);
  });
  it('requires camps to be scheduled at least a day ahead', () => {
    const base = { title: 'Eye camp', kinds: ['VISION'], classes: ['5-A'], providerOrgId: 'x' };
    expect(campSchema.safeParse({ ...base, date: new Date(Date.now() + 3600_000) }).success).toBe(false);
    expect(campSchema.safeParse({ ...base, date: new Date(Date.now() + 3 * 86_400_000) }).success).toBe(true);
  });
  it('needs a real description for safeguarding concerns', () => {
    expect(safeguardingSchema.safeParse({ category: 'BULLYING', description: 'short' }).success).toBe(false);
  });
});
