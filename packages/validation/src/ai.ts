import { z } from 'zod';
import { measurementValuesSchema, classifyReading, formatReading, type MeasurementValues, type ReadingFlag } from './kiosk';

/* ============================================================================================
 * AI assistant (Module 27). Supports people and professionals; never diagnoses, prescribes or
 * gives personalised financial advice. Emergencies are routed to 112/108 before any model runs.
 * ============================================================================================ */

export const AI_FEATURES = ['ASSISTANT', 'HEALTH_SUMMARY', 'WELLNESS', 'SYMPTOM_GUIDANCE', 'REPORT_EXPLANATION', 'FINANCE_EDUCATION', 'PRODUCT_DISCOVERY', 'DOCTOR_MATCHING'] as const;
export type AiFeature = (typeof AI_FEATURES)[number];
export const AI_FEATURE_LABELS: Record<AiFeature, string> = {
  ASSISTANT: 'AI assistant', HEALTH_SUMMARY: 'Health summary', WELLNESS: 'Wellness ideas', SYMPTOM_GUIDANCE: 'Symptom guidance',
  REPORT_EXPLANATION: 'Report explanation', FINANCE_EDUCATION: 'Money basics', PRODUCT_DISCOVERY: 'Product discovery', DOCTOR_MATCHING: 'Doctor matching',
};
/** Features that read the member's own health records; they need the health-data consent. */
export const AI_HEALTH_DATA_FEATURES: AiFeature[] = ['HEALTH_SUMMARY', 'WELLNESS', 'REPORT_EXPLANATION'];

export const AI_MODES = ['GENERAL', 'HEALTH', 'FINANCE'] as const;
export type AiMode = (typeof AI_MODES)[number];

export const AI_DISCLAIMER: Record<AiMode, string> = {
  GENERAL: 'AI-generated. It can be wrong. It does not replace a doctor or a licensed adviser.',
  HEALTH: 'AI-generated general information, not a diagnosis or treatment. Please talk to a doctor about your health. In an emergency call 112 or 108.',
  FINANCE: 'AI-generated general education, not financial advice. Products are offered only by licensed partners; check their terms or speak to a registered adviser.',
};

export const EMERGENCY_MESSAGE = 'This may be an emergency. Call 112 (or 108 for an ambulance) now, or go to the nearest emergency department. Do not wait for an online reply.';
export const CRISIS_MESSAGE = 'You are not alone. If you might act on thoughts of harming yourself, call 112 now. You can also call Tele-MANAS on 14416 (free, 24×7) or KIRAN on 1800-599-0019.';

const EMERGENCY_PATTERNS: RegExp[] = [
  /chest (pain|tightness|pressure)/, /heart attack/, /can'?t breathe|cannot breathe|difficulty breathing|short(ness)? of breath|breathless/,
  /unconscious|not responding|passed out|fainted/, /stroke|face (is )?drooping|slurred speech|one side (of (my|the) body )?(is )?weak/,
  /seizure|fits?\b|convulsion/, /severe bleeding|bleeding (heavily|a lot|won'?t stop)|vomiting blood|coughing (up )?blood/,
  /poison(ed|ing)?|overdose|swallowed (bleach|acid|pills)/, /snake ?bite|severe burn|road accident|hit by a/, /anaphyla|throat (is )?swelling|lips? swelling/,
];
const CRISIS_PATTERNS: RegExp[] = [/suicid/, /kill (myself|me)/, /end (my|it all) life|end it all/, /self[- ]?harm|hurt myself|cut myself/, /don'?t want to live|no reason to live/];

export interface SafetyCheck { emergency: boolean; crisis: boolean; flags: string[] }

/** Runs before any AI call. Emergencies and crisis statements never reach a model; the member gets numbers to call. */
export function safetyCheck(text: string): SafetyCheck {
  const t = text.toLowerCase();
  const crisis = CRISIS_PATTERNS.some((p) => p.test(t));
  const emergency = !crisis && EMERGENCY_PATTERNS.some((p) => p.test(t));
  const flags: string[] = [];
  if (crisis) flags.push('crisis');
  if (emergency) flags.push('emergency');
  if (/\b(diagnos|do i have|what disease|is it cancer)\b/.test(t)) flags.push('diagnosis_request');
  if (/\b(dose|dosage|how many (mg|tablets)|which (medicine|tablet|antibiotic))\b/.test(t)) flags.push('medication_request');
  if (/\b(should i (buy|invest|sell)|which (stock|fund|share)|guaranteed return|tip)\b/.test(t)) flags.push('advice_request');
  return { emergency, crisis, flags };
}

/** Phrases the assistant must never say. Applied to every answer, whoever generated it. */
const FORBIDDEN_OUTPUT: Array<[RegExp, string]> = [
  [/\byou (have|are suffering from|definitely have)\b[^.]*\b(diabetes|cancer|hypertension|infection|disease|disorder)\b/i, 'diagnosis'],
  [/\btake \d+\s?(mg|ml|tablets?)\b/i, 'dosage'],
  [/\bguaranteed (returns?|profit)\b/i, 'guarantee'],
  [/\byou should (buy|invest in|sell)\b/i, 'investment_instruction'],
];

/** Removes sentences that cross the line and reports what was removed. */
export function guardOutput(text: string): { text: string; removed: string[] } {
  const removed: string[] = [];
  const sentences = text.split(/(?<=[.!?])\s+/);
  const kept = sentences.filter((s) => {
    const hit = FORBIDDEN_OUTPUT.find(([re]) => re.test(s));
    if (hit) removed.push(hit[1]);
    return !hit;
  });
  return { text: kept.join(' ').trim(), removed };
}

export const aiAskSchema = z.object({
  mode: z.enum(AI_MODES).default('GENERAL'),
  message: z.string().trim().min(2, 'Type a question').max(1500),
  history: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(4000) })).max(12).default([]),
});
export type AiAskInput = z.infer<typeof aiAskSchema>;

export const aiConsentSchema = z.object({ useHealthData: z.boolean(), useFinanceProfile: z.boolean(), keepHistory: z.boolean() });

/* ------------------------------------------------------------------- symptom guidance (not triage) */

export const SYMPTOM_RED_FLAGS = [
  { key: 'chest_pain', label: 'Chest pain, pressure or tightness' },
  { key: 'breathing', label: 'Trouble breathing or breathless at rest' },
  { key: 'stroke', label: 'Face drooping, arm weakness or slurred speech' },
  { key: 'unconscious', label: 'Fainting, confusion or hard to wake' },
  { key: 'bleeding', label: 'Heavy bleeding, or vomiting or coughing blood' },
  { key: 'seizure', label: 'A fit or seizure' },
  { key: 'self_harm', label: 'Thoughts of harming yourself' },
] as const;
export type RedFlagKey = (typeof SYMPTOM_RED_FLAGS)[number]['key'];

export const SYMPTOM_AREAS = ['FEVER', 'COUGH_COLD', 'STOMACH', 'HEADACHE', 'SKIN', 'JOINT_BACK', 'MOOD_SLEEP', 'WOMENS_HEALTH', 'CHILD', 'OTHER'] as const;
export type SymptomArea = (typeof SYMPTOM_AREAS)[number];
export const SYMPTOM_AREA_LABELS: Record<SymptomArea, string> = {
  FEVER: 'Fever', COUGH_COLD: 'Cough, cold or sore throat', STOMACH: 'Stomach, vomiting or loose motions', HEADACHE: 'Headache',
  SKIN: 'Skin, rash or itching', JOINT_BACK: 'Joint, muscle or back pain', MOOD_SLEEP: 'Mood, stress or sleep', WOMENS_HEALTH: 'Periods or pregnancy', CHILD: 'A child is unwell', OTHER: 'Something else',
};
const AREA_SPECIALTY: Record<SymptomArea, string> = {
  FEVER: 'general-medicine', COUGH_COLD: 'general-medicine', STOMACH: 'general-medicine', HEADACHE: 'general-medicine', SKIN: 'dermatology',
  JOINT_BACK: 'orthopaedics', MOOD_SLEEP: 'psychiatry', WOMENS_HEALTH: 'obstetrics-gynaecology', CHILD: 'paediatrics', OTHER: 'general-medicine',
};

export const symptomGuidanceSchema = z.object({
  redFlags: z.array(z.enum(SYMPTOM_RED_FLAGS.map((f) => f.key) as [RedFlagKey, ...RedFlagKey[]])).default([]),
  area: z.enum(SYMPTOM_AREAS),
  days: z.coerce.number().int().min(0).max(365),
  severity: z.enum(['MILD', 'MODERATE', 'SEVERE']),
  forChild: z.boolean().default(false),
  pregnant: z.boolean().default(false),
  notes: z.string().trim().max(500).optional(),
});
export type SymptomGuidanceInput = z.infer<typeof symptomGuidanceSchema>;

export type CareLevel = 'EMERGENCY' | 'SEE_DOCTOR_TODAY' | 'SEE_DOCTOR_SOON' | 'SELF_CARE';
export const CARE_LEVEL_LABELS: Record<CareLevel, string> = {
  EMERGENCY: 'Call 112 / 108 now', SEE_DOCTOR_TODAY: 'Speak to a doctor today', SEE_DOCTOR_SOON: 'See a doctor in the next few days', SELF_CARE: 'Home care, and see a doctor if it does not improve',
};

/**
 * Where to go for care, from the member's answers. Rules are conservative: any red flag means
 * emergency; children, pregnancy and severe symptoms are never told to wait. Never names a condition.
 */
export function symptomGuidance(i: SymptomGuidanceInput): { level: CareLevel; specialty: string; reasons: string[]; next: string[] } {
  const specialty = i.forChild ? 'paediatrics' : AREA_SPECIALTY[i.area];
  if (i.redFlags.length || (i.notes && (safetyCheck(i.notes).emergency || safetyCheck(i.notes).crisis))) {
    const crisis = i.redFlags.includes('self_harm') || (!!i.notes && safetyCheck(i.notes).crisis);
    return { level: 'EMERGENCY', specialty, reasons: ['You marked a warning sign'], next: [crisis ? CRISIS_MESSAGE : EMERGENCY_MESSAGE] };
  }
  const reasons: string[] = [];
  let level: CareLevel = 'SELF_CARE';
  if (i.severity === 'SEVERE') { level = 'SEE_DOCTOR_TODAY'; reasons.push('Symptoms are severe'); }
  if (i.forChild && (i.area === 'FEVER' || i.area === 'STOMACH')) { level = 'SEE_DOCTOR_TODAY'; reasons.push('A child with fever or stomach upset should be seen the same day'); }
  if (i.pregnant) { level = level === 'SELF_CARE' ? 'SEE_DOCTOR_SOON' : level; reasons.push('You are pregnant'); }
  if (level === 'SELF_CARE' && (i.severity === 'MODERATE' || i.days >= 3)) { level = 'SEE_DOCTOR_SOON'; reasons.push(i.days >= 3 ? `It has lasted ${i.days} days` : 'Symptoms are moderate'); }
  if (i.area === 'FEVER' && i.days >= 3 && level !== 'SEE_DOCTOR_TODAY') { level = 'SEE_DOCTOR_TODAY'; reasons.push('Fever for 3 days or more needs a doctor'); }
  const next = level === 'SEE_DOCTOR_TODAY' ? ['Start a teleconsultation now, or visit an OPD today.', 'If you get worse or notice a warning sign, call 112 / 108.']
    : level === 'SEE_DOCTOR_SOON' ? ['Book an OPD or teleconsultation in the next few days.', 'Go sooner if it gets worse.']
    : ['Rest, drink fluids and watch how you feel.', 'See a doctor if it is not better in 2–3 days or gets worse.'];
  if (!reasons.length) reasons.push('No warning signs, mild and recent');
  return { level, specialty, reasons, next };
}

/* --------------------------------------------------------------------------- doctor matching */

const SPECIALTY_KEYWORDS: Array<[string, RegExp]> = [
  ['dermatology', /skin|rash|acne|itch|hair (fall|loss)|eczema/], ['orthopaedics', /joint|knee|back pain|bone|fracture|shoulder|neck pain/],
  ['cardiology', /heart|palpitation|blood pressure|bp\b/], ['paediatrics', /child|baby|infant|toddler|my (son|daughter)/],
  ['obstetrics-gynaecology', /period|pregnan|menstrua|pcos|pcod/], ['psychiatry', /anxiety|stress|depress|sleep|panic|mood/],
  ['ent', /ear|nose|throat|sinus|tonsil/], ['ophthalmology', /eye|vision|seeing/], ['endocrinology', /thyroid|sugar|diabet/],
  ['gastroenterology', /stomach|acidity|digest|constipat|liver/], ['dental', /tooth|teeth|gum|dental/],
];
/** Suggests a specialty from what the member typed. A suggestion only; the member chooses. */
export function suggestSpecialty(text: string): { specialty: string; matched: boolean } {
  const t = text.toLowerCase();
  const hit = SPECIALTY_KEYWORDS.find(([, re]) => re.test(t));
  return hit ? { specialty: hit[0], matched: true } : { specialty: 'general-medicine', matched: false };
}
export const DOCTOR_MATCH_RANKING = 'Doctors are ordered by who can see you soonest, then by member rating. No doctor or hospital pays to rank higher, and HNW earns nothing more from any doctor you choose.';

/* --------------------------------------------------------------------------- report explanation */

/** Plain words for common lab parameters (keyed by parameter key). Education only. */
export const LAB_GLOSSARY: Record<string, string> = {
  hb: 'Haemoglobin carries oxygen in red blood cells.', haemoglobin: 'Haemoglobin carries oxygen in red blood cells.', hemoglobin: 'Haemoglobin carries oxygen in red blood cells.',
  wbc: 'White blood cells help fight infection.', tlc: 'Total white blood cell count; these cells help fight infection.', platelets: 'Platelets help blood clot.', rbc: 'Red blood cell count.',
  fbs: 'Blood sugar after not eating for 8–12 hours.', glucose_fasting: 'Blood sugar after not eating for 8–12 hours.', ppbs: 'Blood sugar about 2 hours after a meal.', hba1c: 'Average blood sugar over roughly the last 3 months.',
  tsh: 'Thyroid-stimulating hormone; doctors use it to check how the thyroid is working.', t3: 'A thyroid hormone.', t4: 'A thyroid hormone.',
  cholesterol: 'Total cholesterol, a fat carried in the blood.', total_cholesterol: 'Total cholesterol, a fat carried in the blood.', ldl: 'LDL is often called “bad” cholesterol.', hdl: 'HDL is often called “good” cholesterol.', triglycerides: 'Triglycerides are a type of fat in the blood.',
  creatinine: 'Creatinine is a waste product; doctors use it to see how the kidneys are working.', urea: 'Urea is a waste product removed by the kidneys.', uric_acid: 'Uric acid is a waste product; high levels can be linked to gout.',
  sgpt: 'SGPT (ALT) is a liver enzyme.', alt: 'ALT (SGPT) is a liver enzyme.', sgot: 'SGOT (AST) is an enzyme found in the liver and muscles.', ast: 'AST (SGOT) is an enzyme found in the liver and muscles.', bilirubin: 'Bilirubin comes from the normal breakdown of red blood cells.',
  vitd: 'Vitamin D helps keep bones healthy.', vitamin_d: 'Vitamin D helps keep bones healthy.', b12: 'Vitamin B12 helps make blood cells and keep nerves healthy.', vitamin_b12: 'Vitamin B12 helps make blood cells and keep nerves healthy.', ferritin: 'Ferritin shows how much iron the body has stored.', esr: 'ESR is a general marker of inflammation.', crp: 'CRP is a general marker of inflammation.',
};
export function glossaryFor(key: string, name: string): string | null {
  const k = key.toLowerCase();
  if (LAB_GLOSSARY[k]) return LAB_GLOSSARY[k];
  const n = name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  return LAB_GLOSSARY[n] ?? Object.entries(LAB_GLOSSARY).find(([g]) => n.includes(g))?.[1] ?? null;
}
export function explainFlag(flag: string, low: number | null, high: number | null, unit: string | null): string {
  const range = low != null && high != null ? `${low}–${high}${unit ? ` ${unit}` : ''}` : low != null ? `above ${low}` : high != null ? `below ${high}` : null;
  if (flag === 'HIGH') return `Above the lab's reference range${range ? ` (${range})` : ''}. One result outside the range is common and does not mean something is wrong; your doctor will look at it with your history.`;
  if (flag === 'LOW') return `Below the lab's reference range${range ? ` (${range})` : ''}. One result outside the range is common and does not mean something is wrong; your doctor will look at it with your history.`;
  if (flag === 'NORMAL') return `Within the lab's reference range${range ? ` (${range})` : ''}.`;
  return 'The lab gave no reference range for this value.';
}

/* ============================================================================================
 * Home devices (IoT). Each device gets a token, shown once, that it uses to send readings.
 * Readings are classified with the same screening ranges as health kiosks.
 * ============================================================================================ */

export const IOT_DEVICE_KINDS = ['BP_MONITOR', 'PULSE_OXIMETER', 'GLUCOMETER', 'THERMOMETER', 'SMART_SCALE', 'SMARTWATCH'] as const;
export type IotDeviceKind = (typeof IOT_DEVICE_KINDS)[number];
export const IOT_DEVICE_LABELS: Record<IotDeviceKind, string> = {
  BP_MONITOR: 'Blood pressure monitor', PULSE_OXIMETER: 'Pulse oximeter', GLUCOMETER: 'Glucometer', THERMOMETER: 'Thermometer', SMART_SCALE: 'Smart scale', SMARTWATCH: 'Smartwatch (heart rate, SpO₂)',
};
/** Which reading types each kind of device may send. */
export const IOT_DEVICE_READINGS: Record<IotDeviceKind, MeasurementValues['type'][]> = {
  BP_MONITOR: ['BLOOD_PRESSURE'], PULSE_OXIMETER: ['SPO2'], GLUCOMETER: ['GLUCOSE'], THERMOMETER: ['TEMPERATURE'], SMART_SCALE: ['WEIGHT'], SMARTWATCH: ['SPO2'],
};
export const MAX_IOT_DEVICES = 8;
export const IOT_READINGS_PER_HOUR = 60;

export const iotDeviceSchema = z.object({ kind: z.enum(IOT_DEVICE_KINDS), label: z.string().trim().min(2).max(60), consent: z.literal(true, { errorMap: () => ({ message: 'Please agree before connecting a device' }) }) });
export const iotReadingSchema = z.object({ values: measurementValuesSchema, takenAt: z.coerce.date().optional() });
export const iotManualReadingSchema = iotReadingSchema.extend({ deviceId: z.string().min(1) });

export const ALERT_STATUSES = ['OPEN', 'ACKNOWLEDGED', 'DISMISSED'] as const;
export type AlertStatus = (typeof ALERT_STATUSES)[number];
export const alertReviewSchema = z.object({ action: z.enum(['ACKNOWLEDGE', 'DISMISS', 'BOOK_DOCTOR']), note: z.string().trim().max(300).optional() });

/** Readings in the future (beyond a small clock skew) or older than 7 days are refused. */
export function readingTimeProblem(takenAt: Date, now: Date): string | null {
  if (takenAt.getTime() > now.getTime() + 5 * 60_000) return 'The reading time is in the future';
  if (takenAt.getTime() < now.getTime() - 7 * 86_400_000) return 'Readings older than 7 days are not accepted';
  return null;
}

/** An alert is raised for ATTENTION or URGENT readings; repeated attention readings of the same type within 24 h are grouped. */
export function alertFor(v: MeasurementValues): { flag: ReadingFlag; label: string; advice: string; text: string } | null {
  const r = classifyReading(v);
  if (r.flag === 'NORMAL') return null;
  return { ...r, text: formatReading(v) };
}
