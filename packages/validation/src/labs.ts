import { z } from 'zod';

/**
 * Diagnostics, lab bookings and the member's medical records vault.
 *
 * Defaults (need clinical and legal review before going live):
 * - Imaging that carries risk or needs a clinical indication (MRI, CT, X-ray, contrast studies) is performed only
 *   against a doctor's prescription or referral, which the lab verifies before the test.
 * - Reports are released by the lab only after its authorised signatory has verified them.
 * - Medical records belong to the member. Doctors see a record only while the member's share is active; each view
 *   is logged and shown to the member.
 */

export const LAB_CATEGORIES = ['PATHOLOGY', 'IMAGING', 'CARDIAC', 'PACKAGE'] as const;
export type LabCategory = (typeof LAB_CATEGORIES)[number];
export const LAB_CATEGORY_LABEL: Record<LabCategory, string> = { PATHOLOGY: 'Blood & urine tests', IMAGING: 'Imaging & scans', CARDIAC: 'Heart tests', PACKAGE: 'Health check packages' };

export const SAMPLE_TYPES = ['BLOOD', 'URINE', 'STOOL', 'SWAB', 'NONE'] as const;
export type SampleType = (typeof SAMPLE_TYPES)[number];

export const IMAGING_MODALITIES = ['MRI', 'CT', 'XRAY', 'ULTRASOUND', 'MAMMOGRAPHY'] as const;
export type ImagingModality = (typeof IMAGING_MODALITIES)[number];
export const MODALITY_LABEL: Record<ImagingModality, string> = { MRI: 'MRI', CT: 'CT scan', XRAY: 'X-ray', ULTRASOUND: 'Ultrasound', MAMMOGRAPHY: 'Mammography' };
/** Modalities that always need a doctor's prescription or referral. */
export const RX_REQUIRED_MODALITIES: ImagingModality[] = ['MRI', 'CT', 'XRAY', 'MAMMOGRAPHY'];

export const LAB_SLOT_KINDS = ['HOME_COLLECTION', 'LAB_VISIT', 'IMAGING'] as const;
export type LabSlotKind = (typeof LAB_SLOT_KINDS)[number];
export const LAB_SLOT_LABEL: Record<LabSlotKind, string> = { HOME_COLLECTION: 'Home sample collection', LAB_VISIT: 'Visit the lab', IMAGING: 'Imaging appointment' };

export type LabBookingStatus = 'BOOKED' | 'COLLECTED' | 'PROCESSING' | 'REPORT_READY' | 'CANCELLED' | 'NO_SHOW';
export const LAB_ACTIVE: LabBookingStatus[] = ['BOOKED', 'COLLECTED', 'PROCESSING'];
export const LAB_TRANSITIONS: Record<LabBookingStatus, LabBookingStatus[]> = {
  BOOKED: ['COLLECTED', 'CANCELLED', 'NO_SHOW'],
  COLLECTED: ['PROCESSING', 'REPORT_READY'],
  PROCESSING: ['REPORT_READY'],
  REPORT_READY: [],
  CANCELLED: [],
  NO_SHOW: [],
};
export const canLabTransition = (from: LabBookingStatus, to: LabBookingStatus) => LAB_TRANSITIONS[from].includes(to);
export const LAB_STATUS_LABEL: Record<LabBookingStatus, string> = {
  BOOKED: 'Booked',
  COLLECTED: 'Sample collected',
  PROCESSING: 'Processing',
  REPORT_READY: 'Report ready',
  CANCELLED: 'Cancelled',
  NO_SHOW: 'Missed',
};

export type RxStatus = 'NOT_REQUIRED' | 'PENDING' | 'VERIFIED' | 'REJECTED';
export const RX_STATUS_LABEL: Record<RxStatus, string> = { NOT_REQUIRED: 'Not required', PENDING: 'Awaiting lab check', VERIFIED: 'Prescription verified', REJECTED: 'Prescription not accepted' };

/** Member may cancel for a full refund up to this many hours before the slot. */
export const LAB_CANCEL_HOURS = 2;
/** The lab may mark a no-show this long after the slot starts. */
export const LAB_NO_SHOW_AFTER_MIN = 60;
export const LAB_BOOKING_HORIZON_DAYS = 14;
export const LAB_PLATFORM_FEE_BPS = 1000;
export const MAX_TESTS_PER_BOOKING = 10;
export const MAX_SHARE_DAYS = 90;
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const UPLOAD_MIME = ['application/pdf', 'image/png', 'image/jpeg'] as const;

export interface LabTestLike { category: LabCategory; modality?: ImagingModality | null; requiresPrescription: boolean; homeCollection: boolean; sampleType: SampleType }

/** Whether a test needs a prescription: the lab's flag, or any imaging modality that always does. */
export const needsPrescription = (t: Pick<LabTestLike, 'requiresPrescription' | 'modality'>) =>
  t.requiresPrescription || (!!t.modality && RX_REQUIRED_MODALITIES.includes(t.modality));

/** Which slot kind a set of tests needs, or an error when they can't share one visit. */
export function slotKindFor(tests: LabTestLike[], wantHome: boolean): { kind: LabSlotKind } | { error: string } {
  if (!tests.length) return { error: 'Choose at least one test' };
  const imaging = tests.filter((t) => t.category === 'IMAGING' || !!t.modality);
  if (imaging.length && imaging.length !== tests.length) return { error: 'Book scans separately from blood and urine tests' };
  if (imaging.length) {
    if (wantHome) return { error: 'Scans are done at the centre, not at home' };
    return { kind: 'IMAGING' };
  }
  if (wantHome) {
    const notHome = tests.find((t) => !t.homeCollection);
    if (notHome) return { error: 'One or more tests cannot be collected at home' };
    return { kind: 'HOME_COLLECTION' };
  }
  return { kind: 'LAB_VISIT' };
}

export function labSplit(amountPaise: number, feeBps = LAB_PLATFORM_FEE_BPS) {
  const platformFee = Math.round((amountPaise * feeBps) / 10_000);
  const gst = Math.round(platformFee * 0.18);
  return { platformFee, gst, providerNet: amountPaise - platformFee - gst };
}

export const canMemberCancelLab = (slotStart: Date, now = new Date()) => slotStart.getTime() - now.getTime() >= LAB_CANCEL_HOURS * 3_600_000;
export const canMarkLabNoShow = (slotStart: Date, now = new Date()) => now.getTime() >= slotStart.getTime() + LAB_NO_SHOW_AFTER_MIN * 60_000;

/* ------------------------------ results ------------------------------ */

export interface LabParameter { key: string; name: string; unit?: string; low?: number; high?: number }
export type ResultFlag = 'LOW' | 'NORMAL' | 'HIGH' | 'NA';
export function resultFlag(p: Pick<LabParameter, 'low' | 'high'>, value: string | number | null | undefined): ResultFlag {
  const n = typeof value === 'number' ? value : Number(String(value ?? '').replace(/,/g, ''));
  if (value === null || value === undefined || value === '' || !Number.isFinite(n)) return 'NA';
  if (p.low !== undefined && n < p.low) return 'LOW';
  if (p.high !== undefined && n > p.high) return 'HIGH';
  return 'NORMAL';
}
export const RESULT_FLAG_LABEL: Record<ResultFlag, string> = { LOW: 'Below range', NORMAL: 'In range', HIGH: 'Above range', NA: '—' };

/* ------------------------------ records ------------------------------ */

export const RECORD_KINDS = ['LAB_REPORT', 'IMAGING', 'PRESCRIPTION', 'DISCHARGE_SUMMARY', 'CONSULTATION', 'VACCINATION', 'OTHER'] as const;
export type RecordKind = (typeof RECORD_KINDS)[number];
export const RECORD_KIND_LABEL: Record<RecordKind, string> = {
  LAB_REPORT: 'Lab report',
  IMAGING: 'Scan / imaging',
  PRESCRIPTION: 'Prescription',
  DISCHARGE_SUMMARY: 'Discharge summary',
  CONSULTATION: 'Consultation note',
  VACCINATION: 'Vaccination',
  OTHER: 'Other',
};

/** Checks the first bytes of an upload against its declared type, so a renamed file is refused. */
export function sniffMime(bytes: Uint8Array): (typeof UPLOAD_MIME)[number] | null {
  if (bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d) return 'application/pdf';
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  return null;
}

/* ------------------------------ schemas ------------------------------ */

export const labSearchSchema = z.object({
  q: z.string().trim().max(80).optional(),
  city: z.string().trim().max(60).optional(),
  category: z.enum(LAB_CATEGORIES).optional(),
  modality: z.enum(IMAGING_MODALITIES).optional(),
  home: z.coerce.boolean().optional(),
});
export type LabSearchInput = z.infer<typeof labSearchSchema>;

const parameterSchema = z.object({
  key: z.string().trim().regex(/^[a-z0-9_]{1,40}$/, 'Use lowercase letters, numbers and _'),
  name: z.string().trim().min(1).max(80),
  unit: z.string().trim().max(20).optional(),
  low: z.number().optional(),
  high: z.number().optional(),
});

export const labTestSchema = z
  .object({
    code: z.string().trim().regex(/^[A-Z0-9_-]{2,30}$/, 'Use capitals, numbers, - or _'),
    name: z.string().trim().min(2).max(120),
    category: z.enum(LAB_CATEGORIES),
    modality: z.enum(IMAGING_MODALITIES).nullable().optional(),
    sampleType: z.enum(SAMPLE_TYPES),
    requiresPrescription: z.boolean().default(false),
    homeCollection: z.boolean().default(false),
    fastingHours: z.coerce.number().int().min(0).max(16).default(0),
    preparation: z.string().trim().max(1000).optional(),
    turnaroundHours: z.coerce.number().int().min(1).max(720),
    pricePaise: z.coerce.number().int().min(0).max(100_000_00),
    benefitCode: z.string().trim().max(40).nullable().optional(),
    parameters: z.array(parameterSchema).max(40).default([]),
    active: z.boolean().default(true),
  })
  .refine((v) => !(v.category === 'IMAGING' || v.modality) || !v.homeCollection, { message: 'Scans cannot be collected at home', path: ['homeCollection'] })
  .refine((v) => !v.modality || v.sampleType === 'NONE', { message: 'Scans have no sample', path: ['sampleType'] });
export type LabTestInput = z.infer<typeof labTestSchema>;

export const labSlotsCreateSchema = z
  .object({
    kind: z.enum(LAB_SLOT_KINDS),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    startTime: z.string().regex(/^\d{2}:\d{2}$/),
    endTime: z.string().regex(/^\d{2}:\d{2}$/),
    slotMinutes: z.coerce.number().int().min(10).max(120),
    capacity: z.coerce.number().int().min(1).max(50),
    memberFree: z.coerce.number().int().min(0).max(50).default(0),
  })
  .refine((v) => v.endTime > v.startTime, { message: 'End must be after start', path: ['endTime'] })
  .refine((v) => v.memberFree <= v.capacity, { message: 'Free places cannot exceed capacity', path: ['memberFree'] });
export type LabSlotsCreateInput = z.infer<typeof labSlotsCreateSchema>;

export const labBookingSchema = z
  .object({
    labId: z.string().min(1),
    testIds: z.array(z.string().min(1)).min(1).max(MAX_TESTS_PER_BOOKING),
    slotId: z.string().min(1),
    home: z.boolean().default(false),
    patientName: z.string().trim().min(2).max(80),
    patientAge: z.coerce.number().int().min(0).max(120),
    patientSex: z.enum(['FEMALE', 'MALE', 'OTHER']),
    guardianName: z.string().trim().max(80).optional(),
    phone: z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a 10-digit mobile number'),
    address: z.string().trim().max(300).optional(),
    pincode: z.string().trim().regex(/^\d{6}$/).optional(),
    /** For tests that need one: an HNW e-prescription code, or a prescription saved in the member's vault. */
    rxCode: z.string().trim().max(40).optional(),
    rxRecordId: z.string().trim().max(40).optional(),
    referringDoctor: z.string().trim().max(120).optional(),
    clinicalReason: z.string().trim().max(500).optional(),
    useBenefit: z.boolean().default(false),
    prepAcknowledged: z.literal(true, { errorMap: () => ({ message: 'Please confirm you have read the preparation instructions' }) }),
    consent: z.literal(true, { errorMap: () => ({ message: 'Consent is required' }) }),
    idempotencyKey: z.string().min(8).max(80),
  })
  .refine((v) => v.patientAge >= 18 || (v.guardianName ?? '').length >= 2, { message: 'A parent or guardian is needed for a patient under 18', path: ['guardianName'] })
  .refine((v) => !v.home || ((v.address ?? '').length >= 10 && !!v.pincode), { message: 'Enter the collection address and PIN code', path: ['address'] });
export type LabBookingInput = z.infer<typeof labBookingSchema>;

export const labCancelSchema = z.object({ reason: z.string().trim().min(3).max(300) });
export const rxDecisionSchema = z.object({ decision: z.enum(['VERIFIED', 'REJECTED']), note: z.string().trim().max(300).optional() }).refine((v) => v.decision === 'VERIFIED' || (v.note ?? '').length >= 3, { message: 'Say why the prescription was not accepted', path: ['note'] });
export const labStatusSchema = z.object({ status: z.enum(['COLLECTED', 'PROCESSING', 'NO_SHOW']), note: z.string().trim().max(300).optional() });

export const labReportSchema = z.object({
  results: z.array(z.object({ testId: z.string().min(1), values: z.record(z.string().max(40)), remarks: z.string().trim().max(1000).optional() })).min(1),
  impression: z.string().trim().max(3000).optional(),
  verifiedBy: z.string().trim().min(3).max(120),
  file: z.object({ name: z.string().trim().min(1).max(120), mime: z.enum(UPLOAD_MIME), base64: z.string().min(10) }).optional(),
});
export type LabReportInput = z.infer<typeof labReportSchema>;

export const recordUploadSchema = z.object({
  kind: z.enum(RECORD_KINDS),
  title: z.string().trim().min(2).max(120),
  recordDate: z.coerce.date(),
  provider: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(3000).optional(),
  file: z.object({ name: z.string().trim().min(1).max(120), mime: z.enum(UPLOAD_MIME), base64: z.string().min(10) }).optional(),
}).refine((v) => v.recordDate.getTime() <= Date.now() + 86_400_000, { message: 'The date cannot be in the future', path: ['recordDate'] });
export type RecordUploadInput = z.infer<typeof recordUploadSchema>;

export const recordShareSchema = z.object({
  professionalId: z.string().min(1),
  recordIds: z.array(z.string().min(1)).min(1).max(50),
  days: z.coerce.number().int().min(1).max(MAX_SHARE_DAYS),
  purpose: z.string().trim().min(3).max(200),
  consent: z.literal(true, { errorMap: () => ({ message: 'Consent is required to share records' }) }),
});
export type RecordShareInput = z.infer<typeof recordShareSchema>;
