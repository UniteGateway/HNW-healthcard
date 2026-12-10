import { z } from 'zod';

/* ============================== Module 05 — Hospitals & OPD ============================== */

export const SPECIALTIES = [
  ['general-medicine', 'General Medicine'],
  ['cardiology', 'Cardiology'],
  ['orthopaedics', 'Orthopaedics'],
  ['paediatrics', 'Paediatrics'],
  ['obstetrics-gynaecology', 'Obstetrics & Gynaecology'],
  ['dermatology', 'Dermatology'],
  ['ent', 'ENT'],
  ['ophthalmology', 'Ophthalmology'],
  ['neurology', 'Neurology'],
  ['gastroenterology', 'Gastroenterology'],
  ['pulmonology', 'Pulmonology'],
  ['endocrinology', 'Endocrinology'],
  ['psychiatry', 'Psychiatry'],
  ['urology', 'Urology'],
  ['nephrology', 'Nephrology'],
  ['oncology', 'Oncology'],
  ['dental', 'Dental'],
  ['physiotherapy', 'Physiotherapy'],
] as const;
export type Specialty = (typeof SPECIALTIES)[number][0];
export const SPECIALTY_SLUGS = SPECIALTIES.map(([s]) => s) as [Specialty, ...Specialty[]];
export const SPECIALTY_LABELS = Object.fromEntries(SPECIALTIES) as Record<Specialty, string>;
export const specialtyLabel = (s: string | null | undefined) => (s && (SPECIALTY_LABELS as Record<string, string>)[s]) || s || '';

export const AppointmentStatus = {
  BOOKED: 'BOOKED',
  CHECKED_IN: 'CHECKED_IN',
  IN_CONSULTATION: 'IN_CONSULTATION',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
  NO_SHOW: 'NO_SHOW',
} as const;
export type AppointmentStatus = keyof typeof AppointmentStatus;

/** Allowed appointment transitions. Anything else is rejected by the API. */
export const APPOINTMENT_TRANSITIONS: Record<AppointmentStatus, AppointmentStatus[]> = {
  BOOKED: ['CHECKED_IN', 'CANCELLED', 'NO_SHOW'],
  CHECKED_IN: ['IN_CONSULTATION', 'NO_SHOW'],
  IN_CONSULTATION: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: [],
};
export const canAppointmentTransition = (from: AppointmentStatus, to: AppointmentStatus) => APPOINTMENT_TRANSITIONS[from].includes(to);

/** Member changes (cancel with benefit restored, reschedule) are allowed up to this many hours before the slot. */
export const OPD_CHANGE_CUTOFF_HOURS = 2;
export const OPD_MAX_RESCHEDULES = 2;
/** Check-in opens this many minutes before the slot and closes this many minutes after it starts. */
export const CHECKIN_OPENS_MIN = 60;
export const CHECKIN_CLOSES_MIN = 30;
/** A booked patient who has not arrived this long after the slot start can be marked a no-show. */
export const NO_SHOW_AFTER_MIN = 30;
/** How far ahead members can book. */
export const OPD_BOOKING_HORIZON_DAYS = 30;

const MIN = 60_000;

export function canMemberChange(slotStart: Date | string, now: Date = new Date()) {
  return new Date(slotStart).getTime() - now.getTime() >= OPD_CHANGE_CUTOFF_HOURS * 60 * MIN;
}

export type CheckInWindow = 'EARLY' | 'OPEN' | 'CLOSED';
export function checkInWindow(slotStart: Date | string, now: Date = new Date()): CheckInWindow {
  const t = new Date(slotStart).getTime();
  if (now.getTime() < t - CHECKIN_OPENS_MIN * MIN) return 'EARLY';
  if (now.getTime() > t + CHECKIN_CLOSES_MIN * MIN) return 'CLOSED';
  return 'OPEN';
}

export function canMarkNoShow(slotStart: Date | string, now: Date = new Date()) {
  return now.getTime() >= new Date(slotStart).getTime() + NO_SHOW_AFTER_MIN * MIN;
}

/**
 * Split an OPD session into slots. The first `memberFreeSlots` slots are reserved for HNW members
 * using an OPD membership benefit at this hospital.
 */
export function buildSlots(startsAt: Date, endsAt: Date, slotMinutes: number, memberFreeSlots = 0) {
  const out: Array<{ startsAt: Date; endsAt: Date; memberFree: boolean }> = [];
  for (let t = startsAt.getTime(), i = 0; t + slotMinutes * MIN <= endsAt.getTime(); t += slotMinutes * MIN, i++) {
    out.push({ startsAt: new Date(t), endsAt: new Date(t + slotMinutes * MIN), memberFree: i < memberFreeSlots });
  }
  return out;
}

/* ------------------------------ schemas ------------------------------ */

const id = z.string().min(1).max(40);
const text = (max: number) => z.string().trim().max(max);

export const zSpecialty = z.enum(SPECIALTY_SLUGS);

export const hospitalSearchSchema = z.object({
  city: text(60).optional(),
  specialty: zSpecialty.optional(),
  q: text(80).optional(),
});
export type HospitalSearchInput = z.infer<typeof hospitalSearchSchema>;

export const slotQuerySchema = z.object({
  from: z.coerce.date().optional(),
  days: z.coerce.number().int().min(1).max(OPD_BOOKING_HORIZON_DAYS).default(7),
  specialty: zSpecialty.optional(),
});

export const departmentCreateSchema = z.object({
  specialty: zSpecialty,
  name: text(80).min(2).optional(),
  description: text(500).optional(),
  location: text(80).optional(),
});
export const departmentUpdateSchema = z.object({
  description: text(500).optional(),
  location: text(80).optional(),
  isActive: z.boolean().optional(),
  professionalIds: z.array(id).max(50).optional(),
});

export const opdSessionCreateSchema = z
  .object({
    departmentId: id,
    professionalId: id,
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date(),
    slotMinutes: z.number().int().min(5).max(60),
    capacityPerSlot: z.number().int().min(1).max(10).default(1),
    memberFreeSlots: z.number().int().min(0).max(100).default(0),
    feePaise: z.number().int().min(0).max(10_000_00),
  })
  .refine((v) => v.endsAt > v.startsAt, { message: 'End must be after start', path: ['endsAt'] })
  .refine((v) => v.endsAt.getTime() - v.startsAt.getTime() <= 8 * 60 * MIN, { message: 'A session can be at most 8 hours', path: ['endsAt'] })
  .refine((v) => v.endsAt.getTime() - v.startsAt.getTime() >= v.slotMinutes * MIN, { message: 'Session is shorter than one slot', path: ['endsAt'] });
export type OpdSessionCreateInput = z.infer<typeof opdSessionCreateSchema>;

export const appointmentCreateSchema = z.object({
  slotId: id,
  useBenefit: z.boolean().default(false),
  patientName: text(120).min(2),
  reason: text(500).min(3, 'Tell the doctor briefly why you are visiting'),
  idempotencyKey: z.string().min(8).max(80),
});
export type AppointmentCreateInput = z.infer<typeof appointmentCreateSchema>;

export const appointmentRescheduleSchema = z.object({ slotId: id });
export const appointmentCancelSchema = z.object({ reason: text(300).min(3) });
export const checkInSchema = z.object({ token: z.string().min(10).max(200) });
export const appointmentStatusSchema = z.object({ status: z.enum(['IN_CONSULTATION', 'NO_SHOW']) });

export const consultationSummarySchema = z.object({
  chiefComplaint: text(500).min(3),
  findings: text(2000).optional(),
  assessment: text(1000).min(3),
  advice: text(2000).min(3),
  vitals: z
    .object({
      bpSystolic: z.number().int().min(50).max(260).optional(),
      bpDiastolic: z.number().int().min(30).max(160).optional(),
      pulse: z.number().int().min(20).max(250).optional(),
      temperatureC: z.number().min(30).max(45).optional(),
      spo2: z.number().int().min(50).max(100).optional(),
      weightKg: z.number().min(1).max(350).optional(),
    })
    .optional(),
  followUpInDays: z.number().int().min(1).max(365).optional(),
});
export type ConsultationSummaryInput = z.infer<typeof consultationSummarySchema>;

export const referralCreateSchema = z.object({
  toSpecialty: zSpecialty,
  urgency: z.enum(['ROUTINE', 'SOON', 'URGENT']),
  reason: text(1000).min(3),
});
