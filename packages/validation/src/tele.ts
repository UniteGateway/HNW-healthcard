import { z } from 'zod';
import { SPECIALTY_SLUGS } from './opd';

/**
 * Telemedicine domain rules.
 *
 * Based on India's Telemedicine Practice Guidelines (2020): only registered medical practitioners consult; the
 * patient's identity, age and consent are recorded; medicines are limited by consultation mode (List O / A / B);
 * Schedule X and NDPS drugs are never prescribed by teleconsultation. These rules are a defensible default and
 * need clinical and legal review before going live.
 */

export const TELE_STATUSES = ['ONLINE', 'BUSY', 'SCHEDULED', 'OFFLINE'] as const;
export type TeleStatus = (typeof TELE_STATUSES)[number];
export const TELE_STATUS_LABEL: Record<TeleStatus, string> = { ONLINE: 'Online', BUSY: 'Busy', SCHEDULED: 'Scheduled', OFFLINE: 'Offline' };

export const TELE_MODES = ['VIDEO', 'AUDIO', 'CHAT'] as const;
export type TeleMode = (typeof TELE_MODES)[number];
export const TELE_KINDS = ['INSTANT', 'SCHEDULED', 'FOLLOW_UP', 'SECOND_OPINION'] as const;
export type TeleKind = (typeof TELE_KINDS)[number];

export type TeleConsultStatus = 'WAITING' | 'IN_CALL' | 'NOTES_PENDING' | 'COMPLETED' | 'CANCELLED' | 'EXPIRED' | 'DECLINED';
export const TELE_ACTIVE: TeleConsultStatus[] = ['WAITING', 'IN_CALL', 'NOTES_PENDING'];
export const TELE_TRANSITIONS: Record<TeleConsultStatus, TeleConsultStatus[]> = {
  WAITING: ['IN_CALL', 'CANCELLED', 'EXPIRED', 'DECLINED'],
  IN_CALL: ['NOTES_PENDING', 'COMPLETED'],
  NOTES_PENDING: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
  EXPIRED: [],
  DECLINED: [],
};
export function canTeleTransition(from: TeleConsultStatus, to: TeleConsultStatus) {
  return TELE_TRANSITIONS[from].includes(to);
}
/** Statuses that end a consultation without a service: the fee is refunded and any benefit is returned. */
export const TELE_UNSERVED: TeleConsultStatus[] = ['CANCELLED', 'EXPIRED', 'DECLINED'];

/** A heartbeat older than this means the doctor's app is closed: show them as offline. */
export const PRESENCE_STALE_MIN = 15;
/** Unanswered instant requests expire (and are refunded) after this long. */
export const INSTANT_EXPIRY_MIN = 30;
/** Scheduled consultations expire this long after their start time if not taken. */
export const SCHEDULED_GRACE_MIN = 30;
/** A doctor may start a scheduled consultation this long before its time. */
export const SCHEDULED_EARLY_MIN = 10;
/** Second opinions are asynchronous: the doctor has this long to take the case. */
export const SECOND_OPINION_EXPIRY_HOURS = 48;
export const MAX_QUEUE = 10;
export const AVG_CONSULT_MIN = 10;
export const FOLLOW_UP_GRACE_DAYS = 3;
/** Platform fee on paid teleconsultations, with GST on the fee (same model as the marketplace). */
export const TELE_PLATFORM_FEE_BPS = 1000;
export const GST_ON_FEE_BPS = 1800;

/** Presence shown to members: a stale ONLINE/BUSY heartbeat is treated as offline. Sample doctors keep their set status. */
export function effectiveStatus(p: { status: TeleStatus; lastSeenAt: Date | string | null; isDemo?: boolean }, now = new Date()): TeleStatus {
  if (p.status !== 'ONLINE' && p.status !== 'BUSY') return p.status;
  if (p.isDemo) return p.status;
  const seen = p.lastSeenAt ? new Date(p.lastSeenAt).getTime() : 0;
  return now.getTime() - seen > PRESENCE_STALE_MIN * 60_000 ? 'OFFLINE' : p.status;
}

/** When an unstarted consultation lapses. */
export function expiresAt(c: { kind: TeleKind; queuedAt: Date; scheduledFor?: Date | null }): Date {
  if (c.kind === 'SECOND_OPINION') return new Date(c.queuedAt.getTime() + SECOND_OPINION_EXPIRY_HOURS * 3_600_000);
  if (c.scheduledFor) return new Date(c.scheduledFor.getTime() + SCHEDULED_GRACE_MIN * 60_000);
  return new Date(c.queuedAt.getTime() + INSTANT_EXPIRY_MIN * 60_000);
}

/** Whether a waiting consultation is due to be seen now (scheduled ones open a few minutes early). */
export function isDue(c: { scheduledFor?: Date | null }, now = new Date()) {
  return !c.scheduledFor || c.scheduledFor.getTime() - SCHEDULED_EARLY_MIN * 60_000 <= now.getTime();
}

/** Split of a paid fee. Doctor earnings depend only on the fee of a completed consultation — never on prescriptions, tests or referrals. */
export function teleSplit(feePaise: number, feeBps = TELE_PLATFORM_FEE_BPS) {
  const platformFee = Math.round((feePaise * feeBps) / 10_000);
  const gst = Math.round((platformFee * GST_ON_FEE_BPS) / 10_000);
  return { feePaise, platformFee, gst, providerNet: feePaise - platformFee - gst };
}

/* ------------------------------ e-prescription ------------------------------ */

export const RX_LISTS = ['O', 'A', 'B'] as const;
export type RxList = (typeof RX_LISTS)[number];
export const RX_LIST_LABEL: Record<RxList, string> = {
  O: 'List O — over-the-counter / safe in any mode',
  A: 'List A — video consultation or follow-up',
  B: 'List B — follow-up add-on after an in-person visit',
};

/**
 * Names that are Schedule X or NDPS controlled substances, which may never be prescribed by teleconsultation.
 * Illustrative, not exhaustive: production must use a maintained drug formulary.
 */
export const PROHIBITED_TERMS = [
  'morphine', 'fentanyl', 'pethidine', 'methadone', 'oxycodone', 'buprenorphine', 'tapentadol', 'pentazocine', 'codeine',
  'tramadol', 'ketamine', 'cocaine', 'cannabis', 'amphetamine', 'methylphenidate', 'modafinil', 'phenobarbital', 'secobarbital',
  'alprazolam', 'diazepam', 'lorazepam', 'clonazepam', 'nitrazepam', 'midazolam', 'zolpidem', 'meprobamate',
];

export function prohibitedMatch(name: string): string | null {
  const n = name.toLowerCase();
  return PROHIBITED_TERMS.find((t) => n.includes(t)) ?? null;
}

/** Whether a medicine from `list` may be prescribed in this consultation. */
export function rxAllowed(list: RxList, ctx: { mode: TeleMode; followUp: boolean; inPersonSeen: boolean }): { ok: boolean; reason?: string } {
  if (list === 'O') return { ok: true };
  if (list === 'A') return ctx.mode === 'VIDEO' || ctx.followUp ? { ok: true } : { ok: false, reason: 'List A medicines need a video consultation or a follow-up' };
  return ctx.followUp && ctx.inPersonSeen ? { ok: true } : { ok: false, reason: 'List B medicines are only for follow-ups of a condition already seen in person' };
}

export function checkPrescription(items: Array<{ name: string; list: RxList }>, ctx: { mode: TeleMode; followUp: boolean; inPersonSeen: boolean; kind: TeleKind }) {
  const problems: string[] = [];
  if (ctx.kind === 'SECOND_OPINION') problems.push('A second opinion cannot include a prescription');
  for (const it of items) {
    const bad = prohibitedMatch(it.name);
    if (bad) problems.push(`${it.name}: controlled substances cannot be prescribed by teleconsultation`);
    const allowed = rxAllowed(it.list, ctx);
    if (!allowed.ok) problems.push(`${it.name}: ${allowed.reason}`);
  }
  return { ok: problems.length === 0, problems };
}

/* ------------------------------ urgent symptoms ------------------------------ */

/** Red-flag phrases: shown with 112/108 guidance and never queued as an ordinary teleconsult. Not a diagnosis. */
export const RED_FLAGS = [
  'chest pain', 'breathless', 'difficulty breathing', 'unconscious', 'fainted', 'seizure', 'fits', 'stroke', 'face drooping',
  'slurred speech', 'severe bleeding', 'vomiting blood', 'suicid', 'overdose', 'poison', 'snake bite', 'severe burn', 'not breathing',
];
export function redFlagMatch(text: string): string | null {
  const t = text.toLowerCase();
  return RED_FLAGS.find((f) => t.includes(f)) ?? null;
}

/* ------------------------------ schemas ------------------------------ */

const zSpecialty = z.enum(SPECIALTY_SLUGS as unknown as [string, ...string[]]);

export const teleDoctorSearchSchema = z.object({
  specialty: zSpecialty.optional(),
  status: z.enum(TELE_STATUSES).optional(),
  language: z.string().max(30).optional(),
  q: z.string().max(80).optional(),
});
export type TeleDoctorSearchInput = z.infer<typeof teleDoctorSearchSchema>;

export const presenceSchema = z
  .object({ status: z.enum(['ONLINE', 'SCHEDULED', 'OFFLINE']), nextOnlineAt: z.coerce.date().optional() })
  .refine((v) => v.status !== 'SCHEDULED' || !!v.nextOnlineAt, { message: 'Choose when you will be online', path: ['nextOnlineAt'] });

export const teleRequestSchema = z
  .object({
    providerId: z.string().min(1),
    kind: z.enum(TELE_KINDS),
    mode: z.enum(TELE_MODES),
    scheduledFor: z.coerce.date().optional(),
    followUpOfId: z.string().optional(),
    patientName: z.string().trim().min(2).max(80),
    patientAge: z.coerce.number().int().min(0).max(120),
    patientSex: z.enum(['FEMALE', 'MALE', 'OTHER']),
    guardianName: z.string().trim().max(80).optional(),
    complaint: z.string().trim().min(5).max(1000),
    useBenefit: z.boolean().default(false),
    /** The member confirms the symptoms are not an emergency happening now (needed when the complaint mentions a red flag). */
    notEmergency: z.boolean().default(false),
    consent: z.literal(true, { errorMap: () => ({ message: 'Consent is required for a teleconsultation' }) }),
    idempotencyKey: z.string().min(8).max(80),
  })
  .refine((v) => v.patientAge >= 18 || (v.guardianName ?? '').length >= 2, { message: 'A parent or guardian must join for a patient under 18', path: ['guardianName'] })
  .refine((v) => v.kind !== 'SCHEDULED' || !!v.scheduledFor, { message: 'Choose a time', path: ['scheduledFor'] })
  .refine((v) => v.kind !== 'FOLLOW_UP' || !!v.followUpOfId, { message: 'Follow-ups must refer to an earlier consultation', path: ['followUpOfId'] })
  .refine((v) => v.kind !== 'SECOND_OPINION' || v.mode === 'CHAT', { message: 'Second opinions are written (chat) consultations', path: ['mode'] });
export type TeleRequestInput = z.infer<typeof teleRequestSchema>;

export const teleMessageSchema = z.object({ body: z.string().trim().min(1).max(2000) });
export const teleShareSchema = z
  .object({ title: z.string().trim().max(120).optional().or(z.literal('')), content: z.string().trim().max(5000).optional().or(z.literal('')), recordId: z.string().max(40).optional().or(z.literal('')) })
  .refine((v) => !!v.recordId || ((v.title ?? '').length >= 2 && (v.content ?? '').length >= 2), { message: 'Choose a record from your vault, or give a title and the report text' });

export const teleNotesSchema = z.object({
  history: z.string().trim().min(3).max(3000),
  examination: z.string().trim().max(2000).optional(),
  provisionalDiagnosis: z.string().trim().min(2).max(500),
  advice: z.string().trim().min(3).max(3000),
  investigations: z.string().trim().max(1000).optional(),
  followUpInDays: z.coerce.number().int().min(1).max(90).optional(),
  referInPerson: z.boolean().default(false),
});
export type TeleNotesInput = z.infer<typeof teleNotesSchema>;

export const rxItemSchema = z.object({
  name: z.string().trim().min(2).max(120),
  strength: z.string().trim().max(40).optional(),
  dose: z.string().trim().min(1).max(60),
  frequency: z.string().trim().min(1).max(60),
  durationDays: z.coerce.number().int().min(1).max(90),
  instructions: z.string().trim().max(200).optional(),
  list: z.enum(RX_LISTS),
});
export const prescriptionSchema = z.object({
  diagnosis: z.string().trim().min(2).max(300),
  items: z.array(rxItemSchema).min(1).max(10),
  advice: z.string().trim().max(1000).optional(),
  inPersonSeen: z.boolean().default(false),
});
export type PrescriptionInput = z.infer<typeof prescriptionSchema>;

export const feedbackSchema = z.object({ rating: z.coerce.number().int().min(1).max(5), comment: z.string().trim().max(500).optional() });
export const teleCancelSchema = z.object({ reason: z.string().trim().min(3).max(300) });
export const teleDeclineSchema = z.object({ reason: z.string().trim().min(3).max(300) });

export const TELE_STATUS_TONE: Record<TeleStatus, 'success' | 'warning' | 'info' | 'neutral'> = { ONLINE: 'success', BUSY: 'warning', SCHEDULED: 'info', OFFLINE: 'neutral' };
