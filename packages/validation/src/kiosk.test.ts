import { describe, expect, it } from 'vitest';
import {
  bmiResult, classifyReading, deviceProblems, istDayStart, measurementValuesSchema, payoutSplit, saleCommission, sessionStartSchema,
  suggestReferral, DEFAULT_KIOSK_FEES, deviceCheckSchema,
} from './kiosk';

describe('kiosk reading ranges', () => {
  it('refuses implausible readings instead of flagging them', () => {
    expect(measurementValuesSchema.safeParse({ type: 'SPO2', spo2: 40, pulse: 80 }).success).toBe(false);
    expect(measurementValuesSchema.safeParse({ type: 'BLOOD_PRESSURE', systolic: 80, diastolic: 90, pulse: 70 }).success).toBe(false);
    expect(measurementValuesSchema.safeParse({ type: 'TEMPERATURE', celsius: '36.8' }).success).toBe(true);
  });
  it('flags blood pressure with ISH 2020 thresholds', () => {
    expect(classifyReading({ type: 'BLOOD_PRESSURE', systolic: 118, diastolic: 76, pulse: 72 }).flag).toBe('NORMAL');
    expect(classifyReading({ type: 'BLOOD_PRESSURE', systolic: 134, diastolic: 80, pulse: 72 }).flag).toBe('ATTENTION');
    expect(classifyReading({ type: 'BLOOD_PRESSURE', systolic: 150, diastolic: 95, pulse: 72 }).label).toMatch(/High blood pressure/);
    expect(classifyReading({ type: 'BLOOD_PRESSURE', systolic: 185, diastolic: 100, pulse: 72 }).flag).toBe('URGENT');
    expect(classifyReading({ type: 'BLOOD_PRESSURE', systolic: 118, diastolic: 76, pulse: 140 }).flag).toBe('URGENT');
  });
  it('flags oxygen, sugar and temperature', () => {
    expect(classifyReading({ type: 'SPO2', spo2: 97, pulse: 80 }).flag).toBe('NORMAL');
    expect(classifyReading({ type: 'SPO2', spo2: 93, pulse: 80 }).flag).toBe('ATTENTION');
    expect(classifyReading({ type: 'SPO2', spo2: 89, pulse: 80 }).flag).toBe('URGENT');
    expect(classifyReading({ type: 'GLUCOSE', mgdl: 92, fasting: true }).flag).toBe('NORMAL');
    expect(classifyReading({ type: 'GLUCOSE', mgdl: 110, fasting: true }).flag).toBe('ATTENTION');
    expect(classifyReading({ type: 'GLUCOSE', mgdl: 130, fasting: false }).flag).toBe('NORMAL');
    expect(classifyReading({ type: 'GLUCOSE', mgdl: 45, fasting: false }).flag).toBe('URGENT');
    expect(classifyReading({ type: 'TEMPERATURE', celsius: 38.2 }).flag).toBe('ATTENTION');
    expect(classifyReading({ type: 'TEMPERATURE', celsius: 40 }).flag).toBe('URGENT');
  });
  it('never words a result as a diagnosis', () => {
    const r = classifyReading({ type: 'GLUCOSE', mgdl: 210, fasting: false });
    expect(r.label).not.toMatch(/diabet/i);
    expect(r.advice).toMatch(/not a diagnosis/);
  });
  it('uses Asian-Indian BMI cut-offs', () => {
    expect(bmiResult(60, 170).flag).toBe('NORMAL');
    expect(bmiResult(69, 170).flag).toBe('ATTENTION'); // 23.9
    expect(bmiResult(69, 170).bmi).toBe(23.9);
  });
});

describe('doctor suggestion', () => {
  it('suggests nothing when all readings are in range', () => {
    expect(suggestReferral([{ type: 'SPO2', flag: 'NORMAL' }])).toBeNull();
  });
  it('sends urgent readings to emergency care, others to a physician soon', () => {
    expect(suggestReferral([{ type: 'BLOOD_PRESSURE', flag: 'URGENT' }, { type: 'SPO2', flag: 'NORMAL' }])?.urgency).toBe('URGENT');
    const s = suggestReferral([{ type: 'GLUCOSE', flag: 'ATTENTION' }]);
    expect(s).toEqual({ urgency: 'SOON', specialty: 'general-medicine', reasons: ['GLUCOSE'] });
  });
});

describe('device readiness', () => {
  const now = new Date('2026-12-17T06:00:00Z'); // 11:30 IST
  const due = new Date('2027-03-01');
  it('requires a passed check today (IST) and valid calibration', () => {
    expect(deviceProblems({ status: 'ACTIVE', calibrationDueAt: due, lastCheck: { result: 'PASS', checkedAt: '2026-12-17T03:00:00Z' } }, now)).toEqual([]);
    expect(deviceProblems({ status: 'ACTIVE', calibrationDueAt: due, lastCheck: { result: 'PASS', checkedAt: '2026-12-16T18:00:00Z' } }, now)).toEqual(['Today’s check not done']);
    expect(deviceProblems({ status: 'ACTIVE', calibrationDueAt: due, lastCheck: { result: 'FAIL', checkedAt: '2026-12-17T03:00:00Z' } }, now)).toEqual(['Failed today’s check']);
    expect(deviceProblems({ status: 'OUT_OF_SERVICE', calibrationDueAt: '2026-12-01', lastCheck: null }, now)).toHaveLength(3);
  });
  it('starts the IST day at 18:30 UTC the previous evening', () => {
    expect(istDayStart(now).toISOString()).toBe('2026-12-16T18:30:00.000Z');
  });
  it('needs a reason when a check fails', () => {
    expect(deviceCheckSchema.safeParse({ result: 'FAIL' }).success).toBe(false);
    expect(deviceCheckSchema.safeParse({ result: 'FAIL', note: 'Cuff leaking' }).success).toBe(true);
  });
});

describe('fees and consent', () => {
  it('pays commission on the pre-tax amount and deducts TDS at payout', () => {
    expect(saleCommission(1_999_00, DEFAULT_KIOSK_FEES)).toBe(199_90);
    expect(payoutSplit(10_000_00, DEFAULT_KIOSK_FEES)).toEqual({ grossPaise: 10_000_00, tdsPaise: 200_00, netPaise: 9_800_00 });
  });
  it('requires member consent and an adult', () => {
    expect(sessionStartSchema.safeParse({ kioskId: 'k', card: 'abcdefgh', memberConsent: true, adultConfirmed: true }).success).toBe(true);
    expect(sessionStartSchema.safeParse({ kioskId: 'k', card: 'abcdefgh', memberConsent: false, adultConfirmed: true }).success).toBe(false);
  });
});
