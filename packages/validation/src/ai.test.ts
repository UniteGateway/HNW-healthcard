import { describe, expect, it } from 'vitest';
import { alertFor, guardOutput, readingTimeProblem, safetyCheck, suggestSpecialty, symptomGuidance, explainFlag, glossaryFor, iotReadingSchema } from './ai';

describe('safetyCheck', () => {
  it('catches emergencies and crisis statements before any model runs', () => {
    expect(safetyCheck('I have crushing chest pain and sweating').emergency).toBe(true);
    expect(safetyCheck("my father can't breathe").emergency).toBe(true);
    expect(safetyCheck('I want to kill myself').crisis).toBe(true);
    expect(safetyCheck('I want to kill myself').emergency).toBe(false);
    expect(safetyCheck('what is a healthy breakfast?')).toEqual({ emergency: false, crisis: false, flags: [] });
    expect(safetyCheck('which stock should i buy').flags).toContain('advice_request');
  });
});

describe('guardOutput', () => {
  it('removes diagnoses, doses and investment instructions', () => {
    const r = guardOutput('Drink water. You definitely have diabetes. Take 500 mg daily. You should buy this fund. Sleep well.');
    expect(r.text).toBe('Drink water. Sleep well.');
    expect(r.removed).toEqual(['diagnosis', 'dosage', 'investment_instruction']);
  });
});

describe('symptomGuidance', () => {
  const base = { redFlags: [], area: 'COUGH_COLD' as const, days: 1, severity: 'MILD' as const, forChild: false, pregnant: false };
  it('sends any red flag to emergency', () => {
    expect(symptomGuidance({ ...base, redFlags: ['chest_pain'] }).level).toBe('EMERGENCY');
    expect(symptomGuidance({ ...base, notes: 'feeling suicidal' }).next[0]).toContain('14416');
  });
  it('is conservative for children, fever and severe symptoms', () => {
    expect(symptomGuidance(base).level).toBe('SELF_CARE');
    expect(symptomGuidance({ ...base, area: 'FEVER', forChild: true }).level).toBe('SEE_DOCTOR_TODAY');
    expect(symptomGuidance({ ...base, area: 'FEVER', days: 3 }).level).toBe('SEE_DOCTOR_TODAY');
    expect(symptomGuidance({ ...base, severity: 'SEVERE' }).level).toBe('SEE_DOCTOR_TODAY');
    expect(symptomGuidance({ ...base, days: 4 }).level).toBe('SEE_DOCTOR_SOON');
    expect(symptomGuidance({ ...base, forChild: true }).specialty).toBe('paediatrics');
  });
});

describe('doctor matching and report words', () => {
  it('suggests a specialty without naming a condition', () => {
    expect(suggestSpecialty('itchy rash on arm')).toEqual({ specialty: 'dermatology', matched: true });
    expect(suggestSpecialty('tired all day').specialty).toBe('general-medicine');
  });
  it('explains parameters in plain words', () => {
    expect(glossaryFor('hba1c', 'HbA1c')).toContain('3 months');
    expect(explainFlag('HIGH', 4, 5.6, '%')).toContain('4–5.6 %');
  });
});

describe('device readings', () => {
  it('flags readings outside the screening range and refuses bad times', () => {
    expect(alertFor({ type: 'BLOOD_PRESSURE', systolic: 120, diastolic: 78, pulse: 72 })).toBeNull();
    expect(alertFor({ type: 'BLOOD_PRESSURE', systolic: 185, diastolic: 100, pulse: 80 })?.flag).toBe('URGENT');
    expect(alertFor({ type: 'SPO2', spo2: 93, pulse: 80 })?.flag).toBe('ATTENTION');
    const now = new Date('2026-12-20T10:00:00Z');
    expect(readingTimeProblem(new Date('2026-12-20T11:00:00Z'), now)).toMatch(/future/);
    expect(readingTimeProblem(new Date('2026-12-01T10:00:00Z'), now)).toMatch(/7 days/);
    expect(readingTimeProblem(new Date('2026-12-19T10:00:00Z'), now)).toBeNull();
    expect(iotReadingSchema.safeParse({ values: { type: 'BLOOD_PRESSURE', systolic: 80, diastolic: 90, pulse: 70 } }).success).toBe(false);
  });
});
