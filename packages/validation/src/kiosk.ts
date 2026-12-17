import { z } from 'zod';
import { zIndianMobile } from './schemas';
import type { Specialty } from './opd';

/**
 * Health kiosks (Module 25).
 *
 * A verified kiosk operator (franchise partner) runs one or more approved kiosks. A member identifies
 * themselves with their HNW card and consents; the operator then takes screening readings on devices
 * that passed today's check and are within calibration. Readings are saved to the member's record,
 * flagged against published screening ranges and never presented as a diagnosis. The operator can
 * suggest a doctor but cannot book, prescribe or diagnose, and earns a flat fee per screening visit and
 * a commission on membership sales — never anything tied to referrals.
 */

export const KIOSK_STATUSES = ['PENDING', 'ACTIVE', 'SUSPENDED', 'CLOSED'] as const;
export type KioskStatus = (typeof KIOSK_STATUSES)[number];
export const KIOSK_STATUS_LABELS: Record<KioskStatus, string> = {
  PENDING: 'Waiting for HNW approval',
  ACTIVE: 'Live',
  SUSPENDED: 'Suspended',
  CLOSED: 'Closed',
};

export const KIOSK_DEVICE_TYPES = ['BP_MONITOR', 'PULSE_OXIMETER', 'GLUCOMETER', 'THERMOMETER', 'WEIGHING_SCALE', 'STADIOMETER'] as const;
export type KioskDeviceType = (typeof KIOSK_DEVICE_TYPES)[number];
export const KIOSK_DEVICE_LABELS: Record<KioskDeviceType, string> = {
  BP_MONITOR: 'Blood pressure monitor',
  PULSE_OXIMETER: 'Pulse oximeter',
  GLUCOMETER: 'Glucometer',
  THERMOMETER: 'Thermometer',
  WEIGHING_SCALE: 'Weighing scale',
  STADIOMETER: 'Height measure',
};

export const DEVICE_STATUSES = ['ACTIVE', 'OUT_OF_SERVICE', 'RETIRED'] as const;
export type DeviceStatus = (typeof DEVICE_STATUSES)[number];

export const MEASUREMENT_TYPES = ['BLOOD_PRESSURE', 'SPO2', 'GLUCOSE', 'TEMPERATURE', 'WEIGHT', 'HEIGHT'] as const;
export type MeasurementType = (typeof MEASUREMENT_TYPES)[number];
export const MEASUREMENT_LABELS: Record<MeasurementType, string> = {
  BLOOD_PRESSURE: 'Blood pressure',
  SPO2: 'Oxygen level (SpO₂)',
  GLUCOSE: 'Blood sugar',
  TEMPERATURE: 'Temperature',
  WEIGHT: 'Weight',
  HEIGHT: 'Height',
};
/** Which device takes which measurement. */
export const MEASUREMENT_DEVICE: Record<MeasurementType, KioskDeviceType> = {
  BLOOD_PRESSURE: 'BP_MONITOR',
  SPO2: 'PULSE_OXIMETER',
  GLUCOSE: 'GLUCOMETER',
  TEMPERATURE: 'THERMOMETER',
  WEIGHT: 'WEIGHING_SCALE',
  HEIGHT: 'STADIOMETER',
};

export const READING_FLAGS = ['NORMAL', 'ATTENTION', 'URGENT'] as const;
export type ReadingFlag = (typeof READING_FLAGS)[number];
export const READING_FLAG_LABELS: Record<ReadingFlag, string> = {
  NORMAL: 'Within the usual range',
  ATTENTION: 'Outside the usual range',
  URGENT: 'Needs urgent attention',
};

export const SCREENING_NOTE =
  'Kiosk readings are screening measurements, not a diagnosis. Only a doctor can interpret them with your history. If you feel unwell, see a doctor; in an emergency call 112 or 108.';

/* -------------------------------------------------------------------------------- measurement input */

const num = (min: number, max: number, label: string) =>
  z.coerce.number({ invalid_type_error: `Enter ${label}` }).min(min, `${label} looks too low to be a real reading — please re-measure`).max(max, `${label} looks too high to be a real reading — please re-measure`);

/** Plausible ranges a device can report. Anything outside is treated as a mis-measurement and refused. */
export const measurementValuesSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('BLOOD_PRESSURE'), systolic: num(60, 260, 'Systolic'), diastolic: num(30, 160, 'Diastolic'), pulse: num(30, 220, 'Pulse') }),
  z.object({ type: z.literal('SPO2'), spo2: num(70, 100, 'SpO₂'), pulse: num(30, 220, 'Pulse') }),
  z.object({ type: z.literal('GLUCOSE'), mgdl: num(20, 600, 'Blood sugar'), fasting: z.boolean() }),
  z.object({ type: z.literal('TEMPERATURE'), celsius: num(33, 43, 'Temperature') }),
  z.object({ type: z.literal('WEIGHT'), kg: num(2, 300, 'Weight') }),
  z.object({ type: z.literal('HEIGHT'), cm: num(45, 230, 'Height') }),
]).superRefine((v, ctx) => {
  if (v.type === 'BLOOD_PRESSURE' && v.systolic <= v.diastolic) ctx.addIssue({ code: 'custom', message: 'Systolic must be higher than diastolic — please re-measure', path: ['diastolic'] });
});
export type MeasurementValues = z.infer<typeof measurementValuesSchema>;

export const kioskMeasurementSchema = z.object({ deviceId: z.string().min(1), values: measurementValuesSchema });

export interface ReadingResult {
  flag: ReadingFlag;
  /** Short plain-language description of the reading against the usual range. */
  label: string;
  /** What to do next. Never a diagnosis. */
  advice: string;
}

const worst = (...f: ReadingFlag[]): ReadingFlag => (f.includes('URGENT') ? 'URGENT' : f.includes('ATTENTION') ? 'ATTENTION' : 'NORMAL');

function pulseFlag(p: number): ReadingFlag {
  if (p < 40 || p > 130) return 'URGENT';
  if (p < 50 || p > 100) return 'ATTENTION';
  return 'NORMAL';
}

/**
 * Screening flag for one reading, using widely published adult reference ranges
 * (BP: ISH 2020; SpO₂; ADA glucose thresholds; Asian BMI cut-offs). Adults only.
 */
export function classifyReading(v: MeasurementValues): ReadingResult {
  const URGENT = 'Seek medical help now. If there is chest pain, breathlessness, confusion or fainting, call 108.';
  switch (v.type) {
    case 'BLOOD_PRESSURE': {
      const bp: ReadingFlag = v.systolic >= 180 || v.diastolic >= 110 ? 'URGENT' : v.systolic >= 130 || v.diastolic >= 85 || v.systolic < 90 || v.diastolic < 60 ? 'ATTENTION' : 'NORMAL';
      const flag = worst(bp, pulseFlag(v.pulse));
      const label = v.systolic >= 180 || v.diastolic >= 110 ? 'Very high blood pressure' : v.systolic >= 140 || v.diastolic >= 90 ? 'High blood pressure reading' : v.systolic >= 130 || v.diastolic >= 85 ? 'Slightly raised blood pressure' : v.systolic < 90 || v.diastolic < 60 ? 'Low blood pressure reading' : 'Blood pressure in the usual range';
      return { flag, label: pulseFlag(v.pulse) !== 'NORMAL' ? `${label}; pulse ${v.pulse} is outside 50–100` : label, advice: flag === 'URGENT' ? URGENT : flag === 'ATTENTION' ? 'Rest 5 minutes and re-check. If it stays outside the range, see a doctor within a few days.' : 'Keep checking from time to time.' };
    }
    case 'SPO2': {
      const s: ReadingFlag = v.spo2 < 92 ? 'URGENT' : v.spo2 < 95 ? 'ATTENTION' : 'NORMAL';
      const flag = worst(s, pulseFlag(v.pulse));
      return { flag, label: v.spo2 < 92 ? 'Low oxygen level' : v.spo2 < 95 ? 'Oxygen level slightly low' : 'Oxygen level in the usual range', advice: flag === 'URGENT' ? URGENT : flag === 'ATTENTION' ? 'Warm your hands and re-check. If it stays below 95%, see a doctor soon.' : 'No action needed.' };
    }
    case 'GLUCOSE': {
      const g = v.mgdl;
      if (g < 54 || g > 300) return { flag: 'URGENT', label: g < 54 ? 'Very low blood sugar' : 'Very high blood sugar', advice: g < 54 ? 'Take sugar or a sweet drink now and seek medical help. Call 108 if drowsy or confused.' : URGENT };
      if (v.fasting) {
        if (g < 70) return { flag: 'ATTENTION', label: 'Low fasting blood sugar', advice: 'Eat something now and see a doctor if it happens again.' };
        if (g >= 100) return { flag: 'ATTENTION', label: g >= 126 ? 'High fasting blood sugar reading' : 'Fasting blood sugar slightly raised', advice: 'A doctor can confirm with a lab test (fasting glucose or HbA1c). A finger-prick reading alone is not a diagnosis.' };
        return { flag: 'NORMAL', label: 'Fasting blood sugar in the usual range', advice: 'No action needed.' };
      }
      if (g < 70) return { flag: 'ATTENTION', label: 'Low blood sugar', advice: 'Eat something now and see a doctor if it happens again.' };
      if (g >= 140) return { flag: 'ATTENTION', label: g >= 200 ? 'High blood sugar reading' : 'Blood sugar slightly raised after eating', advice: 'A doctor can confirm with a lab test (fasting glucose or HbA1c). A finger-prick reading alone is not a diagnosis.' };
      return { flag: 'NORMAL', label: 'Blood sugar in the usual range', advice: 'No action needed.' };
    }
    case 'TEMPERATURE': {
      const t = v.celsius;
      if (t >= 39.5 || t < 35) return { flag: 'URGENT', label: t < 35 ? 'Very low body temperature' : 'High fever', advice: URGENT };
      if (t > 37.5 || t < 36) return { flag: 'ATTENTION', label: t > 37.5 ? 'Raised temperature' : 'Slightly low temperature', advice: 'Rest, drink fluids and re-check. See a doctor if it lasts more than two days or you feel unwell.' };
      return { flag: 'NORMAL', label: 'Temperature in the usual range', advice: 'No action needed.' };
    }
    case 'WEIGHT':
      return { flag: 'NORMAL', label: `Weight ${v.kg} kg`, advice: 'Weight is compared with your height as BMI.' };
    case 'HEIGHT':
      return { flag: 'NORMAL', label: `Height ${v.cm} cm`, advice: 'Height is used to work out your BMI.' };
    default:
      return { flag: 'NORMAL', label: 'Reading saved', advice: SCREENING_NOTE };
  }
}

/** BMI with Asian-Indian cut-offs (WHO expert consultation 2004; ICMR). */
export function bmiResult(kg: number, cm: number): ReadingResult & { bmi: number } {
  const bmi = Math.round((kg / (cm / 100) ** 2) * 10) / 10;
  if (bmi < 18.5) return { bmi, flag: 'ATTENTION', label: `BMI ${bmi} — below the healthy range`, advice: 'A doctor or dietitian can check if you need to gain weight.' };
  if (bmi < 23) return { bmi, flag: 'NORMAL', label: `BMI ${bmi} — in the healthy range`, advice: 'No action needed.' };
  if (bmi < 25) return { bmi, flag: 'ATTENTION', label: `BMI ${bmi} — above the healthy range for Indian adults`, advice: 'Regular activity and a balanced diet help. A dietitian can make a plan with you.' };
  return { bmi, flag: 'ATTENTION', label: `BMI ${bmi} — well above the healthy range for Indian adults`, advice: 'See a doctor or dietitian for a check-up and a plan.' };
}

/** Human-readable reading, e.g. "128/82 mmHg · pulse 74". */
export function formatReading(v: MeasurementValues): string {
  switch (v.type) {
    case 'BLOOD_PRESSURE': return `${v.systolic}/${v.diastolic} mmHg · pulse ${v.pulse}`;
    case 'SPO2': return `${v.spo2}% · pulse ${v.pulse}`;
    case 'GLUCOSE': return `${v.mgdl} mg/dL (${v.fasting ? 'fasting' : 'not fasting'})`;
    case 'TEMPERATURE': return `${v.celsius} °C`;
    case 'WEIGHT': return `${v.kg} kg`;
    case 'HEIGHT': return `${v.cm} cm`;
    default: return '';
  }
}

/* -------------------------------------------------------------------------------- doctor suggestion */

export const REFERRAL_URGENCIES = ['URGENT', 'SOON', 'ROUTINE'] as const;
export type ReferralUrgency = (typeof REFERRAL_URGENCIES)[number];
export const REFERRAL_URGENCY_LABELS: Record<ReferralUrgency, string> = {
  URGENT: 'Now — emergency care',
  SOON: 'Within a few days',
  ROUTINE: 'At the next routine visit',
};

/**
 * Suggests a follow-up from a session's flags. A general physician is the first stop for any flagged screening reading. Urgent readings never get a booking suggestion: the
 * member is sent to emergency care. Nothing is suggested when everything is in range.
 */
export function suggestReferral(readings: Array<{ type: MeasurementType; flag: ReadingFlag }>): { urgency: ReferralUrgency; specialty: Specialty; reasons: MeasurementType[] } | null {
  const flagged = readings.filter((r) => r.flag !== 'NORMAL');
  if (!flagged.length) return null;
  const urgent = flagged.some((r) => r.flag === 'URGENT');
  return { urgency: urgent ? 'URGENT' : 'SOON', specialty: 'general-medicine', reasons: [...new Set(flagged.map((r) => r.type))] };
}

export const referralSchema = z.object({
  specialty: z.string().trim().min(2).max(60),
  urgency: z.enum(REFERRAL_URGENCIES),
  note: z.string().trim().max(500).optional(),
});

/* -------------------------------------------------------------------------------- device readiness */

export interface DeviceLike {
  status: DeviceStatus;
  calibrationDueAt: Date | string;
  lastCheck?: { result: 'PASS' | 'FAIL'; checkedAt: Date | string } | null;
}

/** Start of "today" in India (IST, UTC+5:30), as a UTC instant. */
export function istDayStart(now: Date): Date {
  const ist = new Date(now.getTime() + 330 * 60_000);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - 330 * 60_000);
}

/** Why a device can't be used right now. Empty means ready. */
export function deviceProblems(d: DeviceLike, now: Date): string[] {
  const p: string[] = [];
  if (d.status !== 'ACTIVE') p.push(d.status === 'OUT_OF_SERVICE' ? 'Marked out of service' : 'Retired');
  if (new Date(d.calibrationDueAt) <= now) p.push('Calibration overdue');
  if (!d.lastCheck || new Date(d.lastCheck.checkedAt) < istDayStart(now)) p.push('Today’s check not done');
  else if (d.lastCheck.result === 'FAIL') p.push('Failed today’s check');
  return p;
}

/** Days until calibration is due; negative when overdue. */
export const calibrationDays = (due: Date | string, now: Date) => Math.floor((new Date(due).getTime() - now.getTime()) / 86_400_000);

/* -------------------------------------------------------------------------------- fees */

export interface KioskFees {
  /** Flat fee HNW pays per completed screening visit (one per member per kiosk per day). */
  sessionFeePaise: number;
  /** Commission on the pre-tax value of a membership sold at the kiosk. */
  saleCommissionBps: number;
  /** Income-tax TDS deducted from commission payouts (s.194H). */
  tdsBps: number;
}
export const DEFAULT_KIOSK_FEES: KioskFees = { sessionFeePaise: 20_00, saleCommissionBps: 1000, tdsBps: 200 };

export const kioskFeesSchema = z.object({
  sessionFeePaise: z.coerce.number().int().min(0).max(500_00),
  saleCommissionBps: z.coerce.number().int().min(0).max(3000),
  tdsBps: z.coerce.number().int().min(0).max(1000),
});

export function saleCommission(basePaise: number, fees: KioskFees) {
  return Math.round((basePaise * fees.saleCommissionBps) / 10_000);
}

export function payoutSplit(grossPaise: number, fees: KioskFees) {
  const tds = Math.round((grossPaise * fees.tdsBps) / 10_000);
  return { grossPaise, tdsPaise: tds, netPaise: grossPaise - tds };
}

/* -------------------------------------------------------------------------------- forms */

export const kioskCreateSchema = z.object({
  name: z.string().trim().min(3).max(80),
  addressLine: z.string().trim().min(5).max(200),
  city: z.string().trim().min(2).max(60),
  state: z.string().trim().min(2).max(60),
  pincode: z.string().trim().regex(/^[1-9]\d{5}$/, 'Enter a 6-digit PIN code'),
  hours: z.string().trim().max(80).optional(),
});

export const deviceCreateSchema = z.object({
  type: z.enum(KIOSK_DEVICE_TYPES),
  make: z.string().trim().min(2).max(60),
  model: z.string().trim().min(1).max(60),
  serialNumber: z.string().trim().min(3).max(60),
  calibratedAt: z.coerce.date(),
  calibrationDueAt: z.coerce.date(),
  certificateRef: z.string().trim().min(3).max(80),
}).refine((d) => d.calibrationDueAt > d.calibratedAt, { message: 'Due date must be after the calibration date', path: ['calibrationDueAt'] });

export const deviceCheckSchema = z.object({
  result: z.enum(['PASS', 'FAIL']),
  note: z.string().trim().max(300).optional(),
}).refine((d) => d.result === 'PASS' || (d.note && d.note.length >= 5), { message: 'Say what went wrong', path: ['note'] });

export const calibrationSchema = z.object({
  calibratedAt: z.coerce.date(),
  calibrationDueAt: z.coerce.date(),
  certificateRef: z.string().trim().min(3).max(80),
}).refine((d) => d.calibrationDueAt > d.calibratedAt, { message: 'Due date must be after the calibration date', path: ['calibrationDueAt'] });

export const sessionStartSchema = z.object({
  kioskId: z.string().min(1),
  /** The token from the member's card QR, or the card number. */
  card: z.string().trim().min(6).max(200),
  /** The member read and agreed, at the kiosk, to readings being saved to their HNW record. */
  memberConsent: z.literal(true, { errorMap: () => ({ message: 'The member must agree before any reading is taken' }) }),
  /** Operator confirms the person is an adult; children are screened only through BSquare. */
  adultConfirmed: z.literal(true, { errorMap: () => ({ message: 'Kiosk screening is for adults only' }) }),
});

export const kioskSaleSchema = z.object({
  kioskId: z.string().min(1),
  tier: z.enum(['OXYGEN', 'SILVER', 'GOLD', 'PLATINUM']),
  buyerName: z.string().trim().min(2).max(80),
  buyerPhone: zIndianMobile,
  idempotencyKey: z.string().min(8).max(80),
  buyerConsent: z.literal(true, { errorMap: () => ({ message: 'The buyer must agree to the membership terms' }) }),
  simulateFailure: z.boolean().optional(),
});

export const KIOSK_TICKET_CATEGORIES = ['DEVICE_FAULT', 'CALIBRATION', 'SUPPLIES', 'CONNECTIVITY', 'OTHER'] as const;
export type KioskTicketCategory = (typeof KIOSK_TICKET_CATEGORIES)[number];
export const KIOSK_TICKET_CATEGORY_LABELS: Record<KioskTicketCategory, string> = {
  DEVICE_FAULT: 'Device fault',
  CALIBRATION: 'Calibration due',
  SUPPLIES: 'Supplies (strips, cuffs, covers)',
  CONNECTIVITY: 'Internet or tablet',
  OTHER: 'Other',
};
export const KIOSK_TICKET_STATUSES = ['OPEN', 'IN_PROGRESS', 'RESOLVED'] as const;
export type KioskTicketStatus = (typeof KIOSK_TICKET_STATUSES)[number];

export const kioskTicketCreateSchema = z.object({
  kioskId: z.string().min(1),
  deviceId: z.string().optional(),
  category: z.enum(KIOSK_TICKET_CATEGORIES),
  description: z.string().trim().min(10).max(1000),
  takeOutOfService: z.boolean().optional(),
});
export const kioskTicketUpdateSchema = z.object({
  status: z.enum(KIOSK_TICKET_STATUSES),
  resolution: z.string().trim().max(500).optional(),
}).refine((d) => d.status !== 'RESOLVED' || (d.resolution && d.resolution.length >= 5), { message: 'Say how it was resolved', path: ['resolution'] });
