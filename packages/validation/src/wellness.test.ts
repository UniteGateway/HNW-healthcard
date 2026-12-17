import { describe, it, expect } from 'vitest';
import { readiness, bmiValue, bmiBand, waistFlag, weightGoalProblem, buildPlan, activeMinutes, nutritionTips, phq4Result, weekStart } from './wellness';
import { screenPost, anonymousAlias } from './community';

describe('wellness', () => {
  it('readiness flags any yes', () => {
    expect(readiness({}).status).toBe('CLEARED');
    expect(readiness({ chestPain: true })).toEqual({ status: 'DOCTOR_FIRST', flagged: ['chestPain'] });
  });
  it('BMI with Asian cut-offs', () => {
    expect(bmiValue(170, 70)).toBe(24.2);
    expect(bmiBand(18.4)).toBe('UNDER'); expect(bmiBand(22.9)).toBe('NORMAL'); expect(bmiBand(23)).toBe('OVER'); expect(bmiBand(25)).toBe('OBESE');
    expect(waistFlag(91, 'MALE')).toBe(true); expect(waistFlag(85, 'MALE')).toBe(false); expect(waistFlag(81, 'FEMALE')).toBe(true); expect(waistFlag(100, null)).toBe(false);
  });
  it('weight goal safety', () => {
    const now = new Date('2026-01-01');
    const in10w = new Date('2026-03-12');
    expect(weightGoalProblem(170, 80, 72, in10w, now)).toBeNull();
    expect(weightGoalProblem(170, 80, 65, in10w, now)).toMatch(/safe pace/);
    expect(weightGoalProblem(170, 60, 50, new Date('2027-01-01'), now)).toMatch(/below a healthy weight/);
    expect(weightGoalProblem(170, 80, 79, new Date('2026-01-05'), now)).toMatch(/two weeks/);
  });
  it('plan is light only when doctor first', () => {
    const p = buildPlan('ACTIVE', 'STAMINA', 'DOCTOR_FIRST');
    expect(p.days.every((d) => d.intensity !== 'VIGOROUS' && d.minutes <= 10)).toBe(true);
    const q = buildPlan('MODERATE', 'STRENGTH', 'CLEARED');
    expect(q.days).toHaveLength(7); expect(q.days[6]!.type).toBe('REST'); expect(q.weeklyMinutes).toBeGreaterThan(100);
  });
  it('active minutes count vigorous double', () => {
    expect(activeMinutes([{ minutes: 30, intensity: 'MODERATE' }, { minutes: 20, intensity: 'VIGOROUS' }, { minutes: 60, intensity: 'LIGHT' }])).toBe(70);
  });
  it('nutrition tips', () => {
    expect(nutritionTips({ fruitVeg: 5, wholeGrains: 2, protein: 2, sugaryDrinks: 0, friedSnacks: 0, water: 8, skipMeals: 0 })[0]).toMatch(/doing well/);
    expect(nutritionTips({ sugaryDrinks: 3 }).some((t) => /sugary/.test(t))).toBe(true);
  });
  it('PHQ-4 and crisis', () => {
    expect(phq4Result({ nervous: 0, worry: 0, interest: 0, down: 0 }, false)).toMatchObject({ band: 'NONE', followUp: false, crisis: false });
    expect(phq4Result({ nervous: 2, worry: 1, interest: 0, down: 0 }, false)).toMatchObject({ followUp: true, band: 'MILD' });
    const c = phq4Result({ nervous: 0, worry: 0, interest: 0, down: 0 }, true);
    expect(c.crisis).toBe(true); expect(c.message).toMatch(/14416/);
  });
  it('week starts Monday IST', () => {
    expect(weekStart(new Date('2026-12-17T10:00:00Z')).toISOString()).toBe('2026-12-13T18:30:00.000Z');
  });
});

describe('community screening', () => {
  it('blocks contact details and selling', () => {
    expect(screenPost('Call me on 98765 43210').blocked).toHaveLength(1);
    expect(screenPost('mail me at a.b@example.com').blocked).toHaveLength(1);
    expect(screenPost('Selling cheap tablets, DM me').blocked.length).toBeGreaterThan(0);
    expect(screenPost('Can I buy antibiotics without prescription?').blocked.length).toBe(1);
    expect(screenPost('I walked 5000 steps today and feel great').blocked).toHaveLength(0);
  });
  it('detects crisis and cure claims', () => {
    expect(screenPost('Some days I want to die').crisis).toBe(true);
    expect(screenPost('This oil cures diabetes').cureClaim).toBe(true);
    expect(screenPost('Morning walk club').crisis).toBe(false);
  });
  it('alias is stable', () => {
    expect(anonymousAlias('abc')).toBe(anonymousAlias('abc'));
  });
});
