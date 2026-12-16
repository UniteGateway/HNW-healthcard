import { z } from 'zod';

/**
 * Blood bank rules (Module 09 member screens, Module 20 blood bank dashboard).
 *
 * Grounded in the Drugs and Cosmetics Rules 1945 (Part XII-B; blood centre licence) and the National Blood
 * Transfusion Council (NBTC) guidelines for blood donor selection and referral (2017):
 * - Blood can't be sold. Blood centres may recover only the processing charge NBTC allows; HNW takes nothing
 *   and handles no payment for blood.
 * - Voluntary, unpaid donation only. No money or gifts of value to donors, and no demand that a patient's family
 *   "replace" units as a condition of issue.
 * - The online eligibility questions are guidance only; a blood centre's medical officer decides on the day
 *   (haemoglobin, blood pressure, pulse, temperature and history).
 * - A unit is released for issue only after mandatory testing (HIV 1 and 2, hepatitis B, hepatitis C, syphilis,
 *   malaria) is non-reactive and the blood group is confirmed.
 * - Reactive results are confidential: the donor is asked to contact the blood centre for counselling and
 *   referral; the result itself is never shown in the app or to anyone outside that blood centre.
 * - Availability shown here is a snapshot and is never guaranteed. Emergencies: 112 / 108.
 */

export const BLOOD_GROUPS = ['A_POS', 'A_NEG', 'B_POS', 'B_NEG', 'AB_POS', 'AB_NEG', 'O_POS', 'O_NEG'] as const;
export type BloodGroup = (typeof BLOOD_GROUPS)[number];
export const BLOOD_GROUP_LABEL: Record<BloodGroup, string> = { A_POS: 'A+', A_NEG: 'A−', B_POS: 'B+', B_NEG: 'B−', AB_POS: 'AB+', AB_NEG: 'AB−', O_POS: 'O+', O_NEG: 'O−' };

export const BLOOD_COMPONENTS = ['WHOLE_BLOOD', 'PRBC', 'FFP', 'PLATELETS', 'CRYO'] as const;
export type BloodComponent = (typeof BLOOD_COMPONENTS)[number];
export const BLOOD_COMPONENT_LABEL: Record<BloodComponent, string> = {
  WHOLE_BLOOD: 'Whole blood', PRBC: 'Packed red cells', FFP: 'Fresh frozen plasma', PLATELETS: 'Platelets', CRYO: 'Cryoprecipitate',
};
/** Shelf life from collection, in days (CPDA-1 whole blood, SAGM red cells, plasma and cryo at −30 °C, platelets at 22 °C with agitation). */
export const SHELF_LIFE_DAYS: Record<BloodComponent, number> = { WHOLE_BLOOD: 35, PRBC: 42, FFP: 365, PLATELETS: 5, CRYO: 365 };

export function unitExpiry(component: BloodComponent, collectedAt: Date): Date {
  return new Date(collectedAt.getTime() + SHELF_LIFE_DAYS[component] * 86_400_000);
}

const abo = (g: BloodGroup) => g.replace(/_(POS|NEG)$/, '') as 'A' | 'B' | 'AB' | 'O';
const rhPos = (g: BloodGroup) => g.endsWith('_POS');

/** Red-cell compatibility: can a recipient of `recipient` receive red cells from `donor`? */
export function redCellCompatible(donor: BloodGroup, recipient: BloodGroup): boolean {
  const d = abo(donor), r = abo(recipient);
  const aboOk = d === 'O' || r === 'AB' || d === r;
  const rhOk = rhPos(recipient) || !rhPos(donor);
  return aboOk && rhOk;
}

/** Plasma compatibility is the reverse of red cells for ABO; Rh doesn't apply to plasma. */
export function plasmaCompatible(donor: BloodGroup, recipient: BloodGroup): boolean {
  const d = abo(donor), r = abo(recipient);
  return d === 'AB' || r === 'O' || d === r;
}

/**
 * Units of `donor` group that may be offered for a request of `component` for a `recipient`. Whole blood needs an
 * identical group; red cells follow red-cell rules; plasma and cryo follow plasma rules; platelets may be any ABO
 * group but Rh-negative patients get Rh-negative platelets. The blood centre still cross-matches before issue.
 */
export function unitCompatible(component: BloodComponent, donor: BloodGroup, recipient: BloodGroup): boolean {
  switch (component) {
    case 'WHOLE_BLOOD': return donor === recipient;
    case 'PRBC': return redCellCompatible(donor, recipient);
    case 'FFP':
    case 'CRYO': return plasmaCompatible(donor, recipient);
    case 'PLATELETS': return rhPos(recipient) || !rhPos(donor);
  }
}

/** Groups to offer for a request, identical group first. */
export function compatibleGroups(component: BloodComponent, recipient: BloodGroup): BloodGroup[] {
  const list = BLOOD_GROUPS.filter((g) => unitCompatible(component, g, recipient));
  return [recipient, ...list.filter((g) => g !== recipient)].filter((g) => list.includes(g));
}

/** Which donors could give whole blood that helps this request (red-cell rules; plasma-only requests: plasma rules). */
export function donorCanHelp(donor: BloodGroup, component: BloodComponent, recipient: BloodGroup): boolean {
  if (component === 'FFP' || component === 'CRYO') return plasmaCompatible(donor, recipient);
  if (component === 'PLATELETS') return unitCompatible('PLATELETS', donor, recipient);
  return redCellCompatible(donor, recipient);
}

/* ------------------------------------------------------------------ donor eligibility */

export const DONATION_KINDS = ['WHOLE_BLOOD', 'APHERESIS'] as const;
export type DonationKind = (typeof DONATION_KINDS)[number];

export const DONOR_RULES = {
  minAge: 18, maxAge: 65, maxFirstTimeAge: 60, minWeightKg: 45, minWeight450Kg: 55,
  wholeBloodIntervalDaysMale: 90, wholeBloodIntervalDaysFemale: 120,
  apheresisIntervalHours: 48, apheresisAfterWholeBloodDays: 28,
  maxAlerts: 25, maxOpenRequests: 3,
} as const;

/** Screening questions. `defer` gives the temporary deferral in days when answered yes; `permanent` means not eligible. */
export const SCREENING_QUESTIONS = [
  { key: 'unwell', text: 'Are you unwell today, or do you have a fever, cold or sore throat?', defer: 7 },
  { key: 'alcohol', text: 'Have you had alcohol in the last 24 hours?', defer: 1 },
  { key: 'antibiotics', text: 'Have you taken antibiotics or other medicines for an infection in the last 7 days?', defer: 7 },
  { key: 'tattoo', text: 'Have you had a tattoo, piercing or acupuncture in the last 12 months?', defer: 365 },
  { key: 'surgery', text: 'Have you had major surgery or a blood transfusion in the last 12 months?', defer: 365 },
  { key: 'malaria', text: 'Have you had malaria or typhoid in the last 3 months?', defer: 90 },
  { key: 'vaccine', text: 'Have you had a live vaccine (for example MMR, yellow fever, oral polio) in the last 28 days?', defer: 28 },
  { key: 'dental', text: 'Have you had a tooth extraction or dental surgery in the last 72 hours?', defer: 3 },
  { key: 'pregnancy', text: 'Are you pregnant or breastfeeding, or have you given birth or had a miscarriage in the last 12 months?', defer: 365, femaleOnly: true },
  { key: 'chronic', text: 'Do you have heart disease, cancer, a bleeding disorder, epilepsy on treatment, or diabetes treated with insulin?', permanent: true },
  { key: 'infection', text: 'Have you ever tested positive for HIV, hepatitis B or C, or syphilis?', permanent: true },
] as const satisfies ReadonlyArray<{ key: string; text: string; defer?: number; permanent?: boolean; femaleOnly?: boolean }>;
export type ScreeningKey = (typeof SCREENING_QUESTIONS)[number]['key'];

export type ScreeningOutcome = 'ELIGIBLE' | 'DEFER' | 'NOT_ELIGIBLE';
export interface ScreeningResult { outcome: ScreeningOutcome; until: Date | null; reasons: string[] }

export interface DonorFacts {
  dateOfBirth: Date | null;
  sex: string | null; // 'MALE' | 'FEMALE' | other
  weightKg: number | null;
  lastWholeBloodAt: Date | null;
  lastApheresisAt: Date | null;
  donatedBefore: boolean;
  deferredUntil: Date | null;
}

function donorAge(dob: Date, on: Date): number {
  let a = on.getUTCFullYear() - dob.getUTCFullYear();
  const m = on.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && on.getUTCDate() < dob.getUTCDate())) a--;
  return a;
}

const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);

/** Earliest date the donor may give again, from donation intervals and deferral alone. */
export function nextEligibleDate(f: DonorFacts, kind: DonationKind = 'WHOLE_BLOOD'): Date | null {
  const dates: Date[] = [];
  if (f.deferredUntil) dates.push(f.deferredUntil);
  if (kind === 'WHOLE_BLOOD' && f.lastWholeBloodAt) dates.push(addDays(f.lastWholeBloodAt, f.sex === 'FEMALE' ? DONOR_RULES.wholeBloodIntervalDaysFemale : DONOR_RULES.wholeBloodIntervalDaysMale));
  if (kind === 'WHOLE_BLOOD' && f.lastApheresisAt) dates.push(addDays(f.lastApheresisAt, 2));
  if (kind === 'APHERESIS' && f.lastApheresisAt) dates.push(new Date(f.lastApheresisAt.getTime() + DONOR_RULES.apheresisIntervalHours * 3_600_000));
  if (kind === 'APHERESIS' && f.lastWholeBloodAt) dates.push(addDays(f.lastWholeBloodAt, DONOR_RULES.apheresisAfterWholeBloodDays));
  if (!dates.length) return null;
  return new Date(Math.max(...dates.map((d) => d.getTime())));
}

/**
 * Guidance only. Combines age, weight, donation interval, any deferral and the answers given. The blood centre's
 * medical officer makes the decision on the day.
 */
export function screenDonor(f: DonorFacts, answers: Partial<Record<ScreeningKey, boolean>>, on: Date, kind: DonationKind = 'WHOLE_BLOOD'): ScreeningResult {
  const reasons: string[] = [];
  let permanent = false;
  let until: Date | null = null;
  const later = (d: Date) => { if (!until || d > until) until = d; };
  if (!f.dateOfBirth) reasons.push('Add your date of birth');
  else {
    const age = donorAge(f.dateOfBirth, on);
    if (age < DONOR_RULES.minAge) { reasons.push(`You can donate from age ${DONOR_RULES.minAge}`); const d = new Date(f.dateOfBirth); d.setUTCFullYear(d.getUTCFullYear() + DONOR_RULES.minAge); later(d); }
    else if (age > DONOR_RULES.maxAge) { reasons.push(`The upper age limit is ${DONOR_RULES.maxAge}`); permanent = true; }
    else if (!f.donatedBefore && age > DONOR_RULES.maxFirstTimeAge) { reasons.push(`First-time donors must be ${DONOR_RULES.maxFirstTimeAge} or younger`); permanent = true; }
  }
  if (f.weightKg == null) reasons.push('Add your weight');
  else if (f.weightKg < DONOR_RULES.minWeightKg) { reasons.push(`You need to weigh at least ${DONOR_RULES.minWeightKg} kg`); permanent = true; }
  const next = nextEligibleDate(f, kind);
  if (next && next > on) { reasons.push(f.deferredUntil && next.getTime() === f.deferredUntil.getTime() ? 'The blood centre has asked you to wait before donating again' : 'You need a gap since your last donation'); later(next); }
  for (const q of SCREENING_QUESTIONS) {
    if (!answers[q.key]) continue;
    if ('femaleOnly' in q && q.femaleOnly && f.sex !== 'FEMALE') continue;
    if ('permanent' in q && q.permanent) { permanent = true; reasons.push(q.text.replace(/\?$/, '')); }
    else if ('defer' in q && q.defer) { later(addDays(on, q.defer)); reasons.push(q.text.replace(/\?$/, '')); }
  }
  const missing = !f.dateOfBirth || f.weightKg == null;
  if (permanent) return { outcome: 'NOT_ELIGIBLE', until: null, reasons };
  if (until || missing) return { outcome: 'DEFER', until, reasons };
  return { outcome: 'ELIGIBLE', until: null, reasons: [] };
}

/* ------------------------------------------------------------------ testing */

export const TTI_MARKERS = ['HIV', 'HBV', 'HCV', 'SYPHILIS', 'MALARIA'] as const;
export type TtiMarker = (typeof TTI_MARKERS)[number];
export const TTI_LABEL: Record<TtiMarker, string> = { HIV: 'HIV 1 and 2', HBV: 'Hepatitis B (HBsAg)', HCV: 'Hepatitis C', SYPHILIS: 'Syphilis', MALARIA: 'Malaria' };

/** A donation's units can be released only when every mandatory marker is non-reactive and the group is confirmed. */
export function testsClear(results: Partial<Record<TtiMarker, 'NON_REACTIVE' | 'REACTIVE'>>): 'CLEAR' | 'REACTIVE' | 'INCOMPLETE' {
  if (TTI_MARKERS.some((m) => results[m] === 'REACTIVE')) return 'REACTIVE';
  if (TTI_MARKERS.every((m) => results[m] === 'NON_REACTIVE')) return 'CLEAR';
  return 'INCOMPLETE';
}

/* ------------------------------------------------------------------ recognition */

export const DONOR_BADGES = [
  { count: 1, name: 'First drop', text: 'Your first donation' },
  { count: 3, name: 'Regular giver', text: '3 donations' },
  { count: 5, name: 'Lifeline', text: '5 donations' },
  { count: 10, name: 'Silver heart', text: '10 donations' },
  { count: 25, name: 'Gold heart', text: '25 donations' },
  { count: 50, name: 'Platinum heart', text: '50 donations' },
] as const;
export function donorBadges(donations: number) {
  return DONOR_BADGES.map((b) => ({ ...b, earned: donations >= b.count }));
}

/* ------------------------------------------------------------------ schemas */

export const BLOOD_BANK_CATEGORIES = ['GOVERNMENT', 'RED_CROSS', 'CHARITABLE', 'PRIVATE'] as const;
export const BLOOD_BANK_CATEGORY_LABEL: Record<(typeof BLOOD_BANK_CATEGORIES)[number], string> = { GOVERNMENT: 'Government', RED_CROSS: 'Indian Red Cross', CHARITABLE: 'Charitable / trust', PRIVATE: 'Private' };

export const REQUEST_STATUSES = ['SUBMITTED', 'ACCEPTED', 'ISSUED', 'DECLINED', 'CANCELLED', 'EXPIRED'] as const;
export type BloodRequestStatus = (typeof REQUEST_STATUSES)[number];
export const REQUEST_STATUS_LABEL: Record<BloodRequestStatus, string> = {
  SUBMITTED: 'Sent to blood centre', ACCEPTED: 'Units reserved', ISSUED: 'Issued', DECLINED: 'Declined', CANCELLED: 'Cancelled', EXPIRED: 'Expired',
};
export const UNIT_STATUSES = ['QUARANTINE', 'AVAILABLE', 'RESERVED', 'ISSUED', 'DISCARDED', 'EXPIRED'] as const;
export type BloodUnitStatus = (typeof UNIT_STATUSES)[number];
export const UNIT_STATUS_LABEL: Record<BloodUnitStatus, string> = { QUARANTINE: 'Awaiting tests', AVAILABLE: 'Available', RESERVED: 'Reserved', ISSUED: 'Issued', DISCARDED: 'Discarded', EXPIRED: 'Expired' };
export const APPOINTMENT_STATUSES = ['BOOKED', 'CANCELLED', 'DONATED', 'DEFERRED', 'NO_SHOW'] as const;
export type BloodAppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];
export const APPOINTMENT_STATUS_LABEL: Record<BloodAppointmentStatus, string> = { BOOKED: 'Booked', CANCELLED: 'Cancelled', DONATED: 'Donated', DEFERRED: 'Deferred on the day', NO_SHOW: 'Missed' };

const groupE = z.enum(BLOOD_GROUPS);
const componentE = z.enum(BLOOD_COMPONENTS);

export const donorRegistrationSchema = z.object({
  bloodGroup: groupE.nullable(),
  weightKg: z.number().int().min(30).max(250),
  dateOfBirth: z.coerce.date(),
  sex: z.enum(['MALE', 'FEMALE', 'OTHER']),
  city: z.string().trim().min(2).max(60),
  availableForAlerts: z.boolean(),
  consent: z.literal(true, { errorMap: () => ({ message: 'Please confirm you agree' }) }),
});
export type DonorRegistrationInput = z.infer<typeof donorRegistrationSchema>;

export const screeningSchema = z.object({
  kind: z.enum(DONATION_KINDS).default('WHOLE_BLOOD'),
  answers: z.record(z.boolean()),
});

export const bloodRequestSchema = z.object({
  bloodBankId: z.string().min(1),
  patientName: z.string().trim().min(2).max(80),
  patientAge: z.number().int().min(0).max(120),
  bloodGroup: groupE,
  component: componentE,
  units: z.number().int().min(1).max(10),
  hospitalName: z.string().trim().min(2).max(120),
  doctorName: z.string().trim().min(2).max(80),
  requisitionRef: z.string().trim().min(2).max(40),
  neededBy: z.coerce.date(),
  urgency: z.enum(['ROUTINE', 'URGENT']),
  contactPhone: z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a 10-digit Indian mobile number'),
  askDonors: z.boolean().default(false),
  onBehalfOfOrgId: z.string().optional(),
  acknowledged: z.literal(true, { errorMap: () => ({ message: 'Please confirm you have read this' }) }),
});
export type BloodRequestInput = z.infer<typeof bloodRequestSchema>;

export const appointmentSchema = z.object({
  bloodBankId: z.string().min(1).optional(),
  driveId: z.string().min(1).optional(),
  startsAt: z.coerce.date(),
  kind: z.enum(DONATION_KINDS).default('WHOLE_BLOOD'),
  requestCode: z.string().max(30).optional(),
}).refine((a) => !!a.bloodBankId !== !!a.driveId, { message: 'Choose a blood centre or a blood drive' });

export const bloodBankProfileSchema = z.object({
  category: z.enum(BLOOD_BANK_CATEGORIES),
  open24x7: z.boolean(),
  hours: z.string().trim().max(120).nullable(),
  helpline: z.string().trim().regex(/^[0-9+\-\s]{8,16}$/, 'Enter a phone number').nullable(),
  componentSeparation: z.boolean(),
  apheresis: z.boolean(),
  slotMinutes: z.number().int().min(15).max(120),
  donorsPerSlot: z.number().int().min(1).max(20),
  openHour: z.number().int().min(0).max(23),
  closeHour: z.number().int().min(1).max(24),
  processingChargesPaise: z.record(componentE, z.number().int().min(0).max(5_000_00)),
}).refine((p) => p.closeHour > p.openHour, { message: 'Closing time must be after opening time', path: ['closeHour'] });

export const donationRecordSchema = z.object({
  outcome: z.enum(['DONATED', 'DEFERRED', 'NO_SHOW']),
  bagNumber: z.string().trim().regex(/^[A-Z0-9-]{4,20}$/i, 'Use letters, numbers and dashes').optional(),
  volumeMl: z.union([z.literal(350), z.literal(450)]).optional(),
  components: z.array(componentE).optional(),
  deferDays: z.number().int().min(1).max(3650).optional(),
  deferReason: z.string().trim().max(200).optional(),
}).superRefine((d, ctx) => {
  if (d.outcome === 'DONATED') {
    if (!d.bagNumber) ctx.addIssue({ code: 'custom', message: 'Enter the bag number', path: ['bagNumber'] });
    if (!d.volumeMl) ctx.addIssue({ code: 'custom', message: 'Choose the volume', path: ['volumeMl'] });
    if (!d.components?.length) ctx.addIssue({ code: 'custom', message: 'Choose at least one component', path: ['components'] });
  }
  if (d.outcome === 'DEFERRED' && !d.deferDays) ctx.addIssue({ code: 'custom', message: 'Enter how long to defer', path: ['deferDays'] });
});

const marker = z.enum(['NON_REACTIVE', 'REACTIVE']);
export const testResultSchema = z.object({
  bloodGroup: groupE,
  results: z.object({ HIV: marker, HBV: marker, HCV: marker, SYPHILIS: marker, MALARIA: marker }),
  note: z.string().trim().max(300).optional(),
});

export const bloodDriveSchema = z.object({
  title: z.string().trim().min(4).max(100),
  venue: z.string().trim().min(4).max(160),
  city: z.string().trim().min(2).max(60),
  organiser: z.string().trim().max(100).optional(),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
  capacity: z.number().int().min(5).max(1000),
  campApprovalRef: z.string().trim().min(3).max(60),
}).refine((d) => d.endsAt > d.startsAt, { message: 'End must be after start', path: ['endsAt'] });

export const requestDecisionSchema = z.object({
  action: z.enum(['ACCEPT', 'DECLINE', 'ISSUE']),
  units: z.number().int().min(1).max(10).optional(),
  reason: z.string().trim().max(300).optional(),
});

export const discardSchema = z.object({ reason: z.string().trim().min(3).max(200) });
