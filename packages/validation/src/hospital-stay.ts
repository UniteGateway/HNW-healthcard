import { z } from 'zod';

/**
 * Hospital stays (Module 05: bed request, admission assistance, discharge summary, billing, insurance coordination;
 * Module 16: admission requests).
 *
 * An admission starts either from a member's hospital-bed booking that the hospital confirmed (after verifying
 * the bed) or from a member's request for help with a planned admission. Admission is never for emergencies:
 * the member is pointed to 112/108. The hospital — not HNW — admits, treats, writes the discharge summary
 * (signed by a verified doctor) and bills. HNW does not collect hospital bills: the hospital records what it
 * received, and the bed charges booked through HNW stay on that booking. Insurance is coordinated by the
 * hospital's insurance desk with the member's insurer; HNW only tracks it, and files a claim through HNW
 * only for insurers that are on HNW and only when the member asks.
 */

export const ADMISSION_STATUSES = ['REQUESTED', 'PRE_ADMISSION', 'ADMITTED', 'DISCHARGED', 'CLOSED', 'DECLINED', 'CANCELLED'] as const;
export type AdmissionStatus = (typeof ADMISSION_STATUSES)[number];
export const ADMISSION_STATUS_LABELS: Record<AdmissionStatus, string> = {
  REQUESTED: 'Waiting for the hospital',
  PRE_ADMISSION: 'Getting ready for admission',
  ADMITTED: 'Admitted',
  DISCHARGED: 'Discharged — bill being settled',
  CLOSED: 'Closed',
  DECLINED: 'Declined by the hospital',
  CANCELLED: 'Cancelled',
};
export const OPEN_ADMISSION: AdmissionStatus[] = ['REQUESTED', 'PRE_ADMISSION', 'ADMITTED', 'DISCHARGED'];

export const ADMISSION_ACTIONS = ['ACCEPT', 'DECLINE', 'ADMIT', 'DISCHARGE', 'CLOSE', 'CANCEL'] as const;
export type AdmissionAction = (typeof ADMISSION_ACTIONS)[number];
const MOVES: Record<AdmissionAction, { from: AdmissionStatus[]; to: AdmissionStatus }> = {
  ACCEPT: { from: ['REQUESTED'], to: 'PRE_ADMISSION' },
  DECLINE: { from: ['REQUESTED'], to: 'DECLINED' },
  ADMIT: { from: ['PRE_ADMISSION'], to: 'ADMITTED' },
  DISCHARGE: { from: ['ADMITTED'], to: 'DISCHARGED' },
  CLOSE: { from: ['DISCHARGED'], to: 'CLOSED' },
  CANCEL: { from: ['REQUESTED', 'PRE_ADMISSION'], to: 'CANCELLED' },
};
export function nextAdmissionStatus(from: AdmissionStatus, action: AdmissionAction): AdmissionStatus | null {
  const m = MOVES[action];
  return m.from.includes(from) ? m.to : null;
}

export const PAYMENT_MODES = ['SELF_PAY', 'CASHLESS', 'REIMBURSEMENT'] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];
export const PAYMENT_MODE_LABELS: Record<PaymentMode, string> = {
  SELF_PAY: 'I’ll pay the hospital myself',
  CASHLESS: 'Cashless insurance (hospital claims from my insurer)',
  REIMBURSEMENT: 'Reimbursement (I pay, then claim from my insurer)',
};

/* ------------------------------ pre-admission checklist ------------------------------ */

export type StayParty = 'MEMBER' | 'HOSPITAL';
export interface StayChecklistDef {
  key: string;
  label: string;
  party: StayParty;
  /** Only when the stay uses insurance. */
  insuredOnly?: boolean;
  /** Only for cashless stays. */
  cashlessOnly?: boolean;
  /** The hospital can't admit until this is done. */
  requiredToAdmit: boolean;
}
export const ADMISSION_CHECKLIST: StayChecklistDef[] = [
  { key: 'ID_PROOF', label: 'Carry a photo ID for the patient', party: 'MEMBER', requiredToAdmit: false },
  { key: 'INSURANCE_CARD', label: 'Carry the insurance card or policy copy', party: 'MEMBER', insuredOnly: true, requiredToAdmit: false },
  { key: 'PRIOR_REPORTS', label: 'Gather earlier reports and prescriptions', party: 'MEMBER', requiredToAdmit: false },
  { key: 'MEDICATION_LIST', label: 'List the medicines the patient takes now', party: 'MEMBER', requiredToAdmit: false },
  { key: 'ATTENDANT', label: 'Arrange an attendant to stay with the patient', party: 'MEMBER', requiredToAdmit: false },
  { key: 'INSTRUCTIONS_READ', label: 'Read the hospital’s pre-admission instructions', party: 'MEMBER', requiredToAdmit: false },
  { key: 'ADMITTING_DOCTOR', label: 'Admitting doctor assigned', party: 'HOSPITAL', requiredToAdmit: true },
  { key: 'BED_ASSIGNED', label: 'Ward and bed assigned', party: 'HOSPITAL', requiredToAdmit: true },
  { key: 'CONSENT_FORMS', label: 'Admission and treatment consent signed at the desk', party: 'HOSPITAL', requiredToAdmit: true },
  { key: 'PREAUTH', label: 'Insurer’s pre-authorisation decided', party: 'HOSPITAL', cashlessOnly: true, requiredToAdmit: true },
];

export interface StayChecklistState {
  key: string;
  done: boolean;
  at?: string;
  by?: StayParty;
}
export function checklistFor(mode: PaymentMode): StayChecklistDef[] {
  return ADMISSION_CHECKLIST.filter((c) => (!c.insuredOnly || mode !== 'SELF_PAY') && (!c.cashlessOnly || mode === 'CASHLESS'));
}
/** Items still blocking admission, in checklist order. */
export function admitBlockers(mode: PaymentMode, state: StayChecklistState[]): StayChecklistDef[] {
  const done = new Set(state.filter((s) => s.done).map((s) => s.key));
  return checklistFor(mode).filter((c) => c.requiredToAdmit && !done.has(c.key));
}

/* ------------------------------ billing ------------------------------ */

export const BILL_CATEGORIES = ['ROOM', 'NURSING', 'DOCTOR', 'PROCEDURE', 'OT', 'MEDICINE', 'CONSUMABLES', 'INVESTIGATION', 'OTHER'] as const;
export type BillCategory = (typeof BILL_CATEGORIES)[number];
export const BILL_CATEGORY_LABELS: Record<BillCategory, string> = {
  ROOM: 'Room and boarding',
  NURSING: 'Nursing care',
  DOCTOR: 'Doctor visits and consultations',
  PROCEDURE: 'Procedures',
  OT: 'Operation theatre',
  MEDICINE: 'Medicines',
  CONSUMABLES: 'Consumables',
  INVESTIGATION: 'Tests and scans',
  OTHER: 'Other charges',
};
/**
 * Most healthcare services by a clinical establishment are GST-exempt; some items (for example non-ICU rooms above
 * ₹5,000 a day) are taxed. The hospital picks the rate per line; a chartered accountant should confirm.
 */
export const BILL_TAX_RATES_BPS = [0, 500, 1200, 1800] as const;

export const PAYMENT_SOURCES = ['PATIENT', 'INSURER'] as const;
export type PaymentSource = (typeof PAYMENT_SOURCES)[number];
export const BILL_PAYMENT_METHODS = ['UPI', 'CARD', 'CASH', 'BANK_TRANSFER', 'INSURER_SETTLEMENT'] as const;
export type BillPaymentMethod = (typeof BILL_PAYMENT_METHODS)[number];
export const BILL_PAYMENT_METHOD_LABELS: Record<BillPaymentMethod, string> = {
  UPI: 'UPI',
  CARD: 'Card',
  CASH: 'Cash',
  BANK_TRANSFER: 'Bank transfer',
  INSURER_SETTLEMENT: 'Insurer settlement',
};

export interface BillLine {
  category: BillCategory;
  quantity: number;
  unitPaise: number;
  taxBps: number;
}
export interface BillTotals {
  subtotalPaise: number;
  taxPaise: number;
  totalPaise: number;
  byCategory: Array<{ category: BillCategory; label: string; totalPaise: number }>;
}
export function billTotals(lines: BillLine[]): BillTotals {
  let subtotal = 0;
  let tax = 0;
  const cat = new Map<BillCategory, number>();
  for (const l of lines) {
    const net = l.quantity * l.unitPaise;
    const t = Math.round((net * l.taxBps) / 10_000);
    subtotal += net;
    tax += t;
    cat.set(l.category, (cat.get(l.category) ?? 0) + net + t);
  }
  return {
    subtotalPaise: subtotal,
    taxPaise: tax,
    totalPaise: subtotal + tax,
    byCategory: BILL_CATEGORIES.filter((c) => cat.has(c)).map((c) => ({ category: c, label: BILL_CATEGORY_LABELS[c], totalPaise: cat.get(c)! })),
  };
}

export interface BillBalance {
  totalPaise: number;
  paidByPatientPaise: number;
  paidByInsurerPaise: number;
  /** Insurer amount approved but not yet received; reduces what the patient owes. */
  insurerPendingPaise: number;
  patientDuePaise: number;
  settled: boolean;
}
export function billBalance(totalPaise: number, payments: Array<{ source: PaymentSource; amountPaise: number }>, insurerApprovedPaise = 0): BillBalance {
  const patient = payments.filter((p) => p.source === 'PATIENT').reduce((a, p) => a + p.amountPaise, 0);
  const insurer = payments.filter((p) => p.source === 'INSURER').reduce((a, p) => a + p.amountPaise, 0);
  // The insurer covers up to its approval, but never more than what the patient hasn't already paid.
  const pending = Math.max(0, Math.min(insurerApprovedPaise, totalPaise - patient) - insurer);
  const due = Math.max(0, totalPaise - patient - insurer - pending);
  return { totalPaise, paidByPatientPaise: patient, paidByInsurerPaise: insurer, insurerPendingPaise: pending, patientDuePaise: due, settled: totalPaise > 0 && patient + insurer >= totalPaise };
}

/* ------------------------------ insurance coordination ------------------------------ */

export const PREAUTH_STATUSES = ['NOT_STARTED', 'REQUESTED', 'QUERY', 'APPROVED', 'PARTIAL', 'REJECTED', 'FINAL_APPROVED'] as const;
export type PreauthStatus = (typeof PREAUTH_STATUSES)[number];
export const PREAUTH_LABELS: Record<PreauthStatus, string> = {
  NOT_STARTED: 'Not sent yet',
  REQUESTED: 'Sent to the insurer',
  QUERY: 'Insurer asked a question',
  APPROVED: 'Pre-authorisation approved',
  PARTIAL: 'Partly approved',
  REJECTED: 'Not approved — pay yourself or claim reimbursement',
  FINAL_APPROVED: 'Final amount approved',
};
const PREAUTH_MOVES: Record<PreauthStatus, PreauthStatus[]> = {
  NOT_STARTED: ['REQUESTED'],
  REQUESTED: ['QUERY', 'APPROVED', 'PARTIAL', 'REJECTED'],
  QUERY: ['REQUESTED', 'APPROVED', 'PARTIAL', 'REJECTED'],
  APPROVED: ['FINAL_APPROVED', 'REQUESTED'],
  PARTIAL: ['FINAL_APPROVED', 'REQUESTED'],
  REJECTED: ['REQUESTED'],
  FINAL_APPROVED: [],
};
export function canMovePreauth(from: PreauthStatus, to: PreauthStatus): boolean {
  return PREAUTH_MOVES[from].includes(to);
}
/** A cashless pre-auth counts as decided (for admission) once the insurer has answered. */
export function preauthDecided(s: PreauthStatus): boolean {
  return ['APPROVED', 'PARTIAL', 'REJECTED', 'FINAL_APPROVED'].includes(s);
}
export const REIMBURSEMENT_DOCUMENTS = [
  'Claim form signed by the policyholder',
  'Discharge summary (from this page)',
  'Final itemised hospital bill (from this page)',
  'Payment receipts from the hospital',
  'Test reports and prescriptions from the stay',
  'Photo ID and the policy copy',
  'Cancelled cheque or bank details for the payout',
];

/* ------------------------------ schemas ------------------------------ */

const patientFields = {
  patientName: z.string().trim().min(2).max(80),
  patientAge: z.coerce.number().int().min(0).max(120),
  patientSex: z.enum(['FEMALE', 'MALE', 'OTHER']),
  guardianName: z.string().trim().max(80).optional().or(z.literal('')),
};

export const assistanceRequestSchema = z
  .object({
    hospitalOrgId: z.string().min(1),
    ...patientFields,
    reason: z.string().trim().min(5).max(1000),
    plannedFor: z.coerce.date(),
    paymentMode: z.enum(PAYMENT_MODES),
    policyId: z.string().optional().or(z.literal('')),
    notEmergency: z.literal(true, { errorMap: () => ({ message: 'Admission help is for planned stays. In an emergency call 112 or 108 now.' }) }),
    consent: z.literal(true, { errorMap: () => ({ message: 'Consent is needed to share the patient’s details with the hospital' }) }),
  })
  .refine((v) => v.patientAge >= 18 || (v.guardianName ?? '').length >= 2, { message: 'Name a parent or guardian for a patient under 18', path: ['guardianName'] });
export type AssistanceRequestInput = z.infer<typeof assistanceRequestSchema>;

export const admissionAcceptSchema = z.object({
  plannedFor: z.coerce.date(),
  instructions: z.string().trim().min(5).max(2000),
  estimatePaise: z.coerce.number().int().min(0).max(1_000_000_000).optional(),
});
export const admissionDeclineSchema = z.object({ reason: z.string().trim().min(5).max(500) });
export const admissionCancelSchema = z.object({ reason: z.string().trim().min(3).max(500) });
export const admissionChecklistSchema = z.object({ key: z.string().min(2).max(40), done: z.boolean() });
export const admissionAdmitSchema = z.object({ ward: z.string().trim().min(1).max(60), admittingProfessionalId: z.string().min(1) });
export const admissionPaymentModeSchema = z.object({
  paymentMode: z.enum(PAYMENT_MODES),
  policyId: z.string().optional().or(z.literal('')),
  insurerName: z.string().trim().max(120).optional().or(z.literal('')),
  policyLast4: z.string().trim().regex(/^[A-Za-z0-9]{4}$/).optional().or(z.literal('')),
});

const medicineLine = z.object({
  name: z.string().trim().min(2).max(120),
  dose: z.string().trim().min(1).max(60),
  frequency: z.string().trim().min(1).max(60),
  days: z.coerce.number().int().min(1).max(365),
});
export const dischargeSummarySchema = z.object({
  signingProfessionalId: z.string().min(1),
  admissionDiagnosis: z.string().trim().min(2).max(500),
  finalDiagnosis: z.string().trim().min(2).max(500),
  procedures: z.string().trim().max(1000).optional().or(z.literal('')),
  hospitalCourse: z.string().trim().min(5).max(4000),
  conditionAtDischarge: z.string().trim().min(2).max(500),
  medicines: z.array(medicineLine).max(20),
  followUp: z.string().trim().min(2).max(500),
  instructions: z.string().trim().min(2).max(2000),
  warningSigns: z.string().trim().min(2).max(1000),
});
export type DischargeSummaryInput = z.infer<typeof dischargeSummarySchema>;

export const billItemSchema = z.object({
  category: z.enum(BILL_CATEGORIES),
  description: z.string().trim().min(2).max(160),
  quantity: z.coerce.number().int().min(1).max(1000),
  unitPaise: z.coerce.number().int().min(1).max(100_000_000),
  taxBps: z.coerce.number().int().refine((v) => (BILL_TAX_RATES_BPS as readonly number[]).includes(v), 'Choose 0%, 5%, 12% or 18%'),
});
export const billPaymentSchema = z.object({
  source: z.enum(PAYMENT_SOURCES),
  method: z.enum(BILL_PAYMENT_METHODS),
  amountPaise: z.coerce.number().int().min(1).max(1_000_000_000),
  reference: z.string().trim().max(60).optional().or(z.literal('')),
});
export const preauthUpdateSchema = z.object({
  status: z.enum(PREAUTH_STATUSES),
  approvedPaise: z.coerce.number().int().min(0).max(1_000_000_000).optional(),
  note: z.string().trim().max(500).optional().or(z.literal('')),
});

export const ADMISSION_NOT_EMERGENCY =
  'Admission help is for planned hospital stays. In a medical emergency call 112 (or 108 for an ambulance) and go to the nearest emergency department — don’t wait for a booking.';
