/**
 * Hospital and doctor practice tools (Modules 16 and 17): organisation profile, staff roles,
 * patient-access log, doctor profile and doctor-ordered diagnostic tests.
 */
import { z } from 'zod';
import { LAB_CATEGORIES, IMAGING_MODALITIES } from './labs';

export const ORG_ROLE_LIST = ['OWNER', 'ADMIN', 'STAFF', 'VIEWER'] as const;
export type OrgRoleName = (typeof ORG_ROLE_LIST)[number];
export const ORG_ROLE_LABEL: Record<OrgRoleName, string> = { OWNER: 'Owner', ADMIN: 'Administrator', STAFF: 'Staff', VIEWER: 'View only' };
export const ORG_ROLE_HELP: Record<OrgRoleName, string> = {
  OWNER: 'Everything, including adding or removing owners and administrators.',
  ADMIN: 'Profile, departments, sessions, listings, billing and staff (except owners and administrators).',
  STAFF: 'Day-to-day work: queues, check-in, bookings and requests.',
  VIEWER: 'Can look at schedules and reports but cannot change anything.',
};
const RANK: Record<OrgRoleName, number> = { VIEWER: 1, STAFF: 2, ADMIN: 3, OWNER: 4 };

/** Who may give (or take away) which role. Owners manage everyone; administrators only staff and viewers. */
export function canManageRole(actor: OrgRoleName | null | undefined, target: OrgRoleName): boolean {
  if (!actor) return false;
  if (actor === 'OWNER') return true;
  if (actor === 'ADMIN') return RANK[target] <= RANK.STAFF;
  return false;
}

export const orgProfileSchema = z.object({
  description: z.string().trim().max(1000).optional().or(z.literal('')),
  contactEmail: z.string().trim().email('Enter a valid email').max(120),
  contactPhone: z.string().trim().regex(/^\+?[0-9 -]{8,16}$/, 'Enter a valid phone number'),
  addressLine: z.string().trim().min(5, 'Enter the street address').max(200),
});
export type OrgProfileInput = z.infer<typeof orgProfileSchema>;

export const staffAddSchema = z.object({ email: z.string().trim().toLowerCase().email('Enter a valid email'), role: z.enum(ORG_ROLE_LIST) });
export type StaffAddInput = z.infer<typeof staffAddSchema>;
export const staffRoleSchema = z.object({ role: z.enum(ORG_ROLE_LIST) });

/** Audit actions that mean "someone at this provider looked at or handled a patient's details". */
export const PATIENT_ACCESS_ACTIONS: Record<string, string> = {
  'patient_info.read': 'Viewed patient details on a booking',
  'opd.checked_in': 'Checked a patient in',
  'opd.summary_viewed': 'Viewed a visit summary',
  'opd.summary_recorded': 'Wrote a visit summary',
  'tele.consult_viewed': 'Opened a teleconsultation',
  'tele.prescription_issued': 'Issued an e-prescription',
  'lab.booking_viewed': 'Opened a lab booking',
  'lab.report_viewed': 'Viewed a lab report',
  'lab.report_file_viewed': 'Opened a report file',
  'lab.rx_file_viewed': 'Opened a prescription file',
  'testorder.issued': 'Ordered tests for a patient',
  'pharmacy.order_viewed': 'Opened a medicine order',
  'pharmacy.rx_viewed': 'Opened a prescription for a medicine order',
  'pharmacy.h1_register_viewed': 'Viewed the Schedule H1 register',
  'admission.viewed': 'Opened a hospital stay',
  'admission.list_viewed': 'Viewed the admissions list',
  'admission.discharge_written': 'Wrote a discharge summary',
};

export const doctorProfileSchema = z.object({
  bio: z.string().trim().max(1000).optional().or(z.literal('')),
  qualifications: z.string().trim().max(200).optional().or(z.literal('')),
  languages: z.array(z.string().trim().min(2).max(30)).max(8),
  yearsExperience: z.coerce.number().int().min(0).max(60),
});
export type DoctorProfileInput = z.infer<typeof doctorProfileSchema>;

/* ------------------------------ doctor-ordered tests ------------------------------ */

export const TEST_ORDER_VALID_DAYS = 30;
/** How long after a visit a doctor may still order tests from it. */
export const TEST_ORDER_WINDOW_DAYS = 7;
export const TEST_ORDER_PREFIX = 'HNW-TO-';
export const TEST_URGENCIES = ['ROUTINE', 'SOON'] as const;
export const TEST_URGENCY_LABEL: Record<(typeof TEST_URGENCIES)[number], string> = { ROUTINE: 'Routine', SOON: 'Within a few days' };

export const testOrderItemSchema = z.object({
  name: z.string().trim().min(2, 'Name the test').max(120),
  category: z.enum(LAB_CATEGORIES),
  modality: z.enum(IMAGING_MODALITIES).nullable().optional(),
});
export const testOrderSchema = z
  .object({
    items: z.array(testOrderItemSchema).min(1, 'Add at least one test').max(10),
    clinicalReason: z.string().trim().max(500).optional().or(z.literal('')),
    urgency: z.enum(TEST_URGENCIES).default('ROUTINE'),
    instructions: z.string().trim().max(300).optional().or(z.literal('')),
  })
  .superRefine((v, ctx) => {
    const imaging = v.items.some((i) => i.category === 'IMAGING' || !!i.modality);
    // Imaging must be clinically justified: the reason travels with the order to the lab.
    if (imaging && (v.clinicalReason ?? '').length < 10) ctx.addIssue({ code: 'custom', path: ['clinicalReason'], message: 'Scans need a clinical reason (at least 10 characters)' });
    for (const [i, it] of v.items.entries()) if (it.modality && it.category !== 'IMAGING') ctx.addIssue({ code: 'custom', path: ['items', i, 'category'], message: 'A scan type needs the imaging category' });
    const names = v.items.map((i) => i.name.toLowerCase());
    if (new Set(names).size !== names.length) ctx.addIssue({ code: 'custom', path: ['items'], message: 'The same test is listed twice' });
  });
export type TestOrderInput = z.infer<typeof testOrderSchema>;

export const isTestOrderCode = (code: string) => code.trim().toUpperCase().startsWith(TEST_ORDER_PREFIX);

/** Whether a visit that ended at `endedAt` can still have tests ordered from it. */
export function canOrderFromVisit(endedAt: Date | null, now = new Date()): boolean {
  if (!endedAt) return true; // visit still in progress
  return now.getTime() - endedAt.getTime() <= TEST_ORDER_WINDOW_DAYS * 86_400_000;
}

/** Month keys (YYYY-MM, UTC) for the last `n` months ending with the month of `now`. */
export function lastMonths(n: number, now = new Date()): string[] {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}
export const monthKey = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
