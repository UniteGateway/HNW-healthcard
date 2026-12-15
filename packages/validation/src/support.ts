import { z } from 'zod';

/* ============================== Support tickets, live chat and grievances (Module 28) ============================== */

export const TICKET_KINDS = ['TICKET', 'CHAT', 'GRIEVANCE'] as const;
export type TicketKind = (typeof TICKET_KINDS)[number];
export const TICKET_KIND_LABEL: Record<TicketKind, string> = { TICKET: 'Support request', CHAT: 'Live chat', GRIEVANCE: 'Grievance' };

export const TICKET_CATEGORIES = ['ACCOUNT', 'MEMBERSHIP', 'PAYMENT_REFUND', 'BOOKING', 'TELEMEDICINE', 'LAB_REPORT', 'PRIVACY', 'PROVIDER_CONDUCT', 'SHOP_ORDER', 'TECHNICAL', 'OTHER'] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];
export const TICKET_CATEGORY_LABEL: Record<TicketCategory, string> = {
  ACCOUNT: 'Account and sign-in',
  MEMBERSHIP: 'Membership and card',
  PAYMENT_REFUND: 'Payment or refund',
  BOOKING: 'A booking or appointment',
  TELEMEDICINE: 'Teleconsultation',
  LAB_REPORT: 'Lab test or report',
  PRIVACY: 'Privacy and my data',
  PROVIDER_CONDUCT: 'A provider’s conduct',
  SHOP_ORDER: 'An HNWmart or pharmacy order',
  TECHNICAL: 'Something is not working',
  OTHER: 'Something else',
};

export const TICKET_STATUSES = ['OPEN', 'IN_PROGRESS', 'AWAITING_MEMBER', 'RESOLVED', 'CLOSED'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];
export const TICKET_STATUS_LABEL: Record<TicketStatus, string> = { OPEN: 'Open', IN_PROGRESS: 'Being worked on', AWAITING_MEMBER: 'Waiting for you', RESOLVED: 'Resolved', CLOSED: 'Closed' };
export const TICKET_OPEN: TicketStatus[] = ['OPEN', 'IN_PROGRESS', 'AWAITING_MEMBER'];

/**
 * Response deadlines. Grievances follow the Consumer Protection (E-Commerce) Rules, 2020: acknowledge within 48 hours,
 * resolve within one month. These are defaults to be confirmed by legal review.
 */
export const SLA = {
  TICKET: { firstResponseHours: 24, resolveDays: 7 },
  CHAT: { firstResponseHours: 1, resolveDays: 2 },
  GRIEVANCE: { firstResponseHours: 48, resolveDays: 30 },
} as const satisfies Record<TicketKind, { firstResponseHours: number; resolveDays: number }>;

export function ticketDeadlines(kind: TicketKind, createdAt: Date) {
  const s = SLA[kind];
  return { respondBy: new Date(createdAt.getTime() + s.firstResponseHours * 3_600_000), resolveBy: new Date(createdAt.getTime() + s.resolveDays * 86_400_000) };
}
/** Whether a deadline was missed: overdue if not met by the deadline. */
export const isOverdue = (deadline: Date, metAt: Date | null | undefined, now = new Date()) => (metAt ? metAt > deadline : now > deadline);

/** Who may move a ticket where. Members can close or reopen their own; staff handle the rest. */
export function canTicketTransition(from: TicketStatus, to: TicketStatus, actor: 'member' | 'staff'): boolean {
  if (from === to) return false;
  if (actor === 'member') return (to === 'CLOSED' && from !== 'CLOSED') || (to === 'OPEN' && (from === 'RESOLVED' || from === 'AWAITING_MEMBER'));
  if (from === 'CLOSED') return false;
  return to !== 'OPEN';
}

export const ticketCreateSchema = z.object({
  kind: z.enum(TICKET_KINDS).default('TICKET'),
  category: z.enum(TICKET_CATEGORIES),
  subject: z.string().trim().min(5, 'Add a short subject').max(120),
  message: z.string().trim().min(10, 'Describe the problem in a sentence or two').max(4000),
  reference: z.string().trim().max(40).optional(),
});
export type TicketCreateInput = z.infer<typeof ticketCreateSchema>;
export const ticketMessageSchema = z.object({ message: z.string().trim().min(1).max(4000) });
export const ticketStatusSchema = z.object({ status: z.enum(TICKET_STATUSES), note: z.string().trim().max(1000).optional() });
export const ticketRateSchema = z.object({ rating: z.coerce.number().int().min(1).max(5), comment: z.string().trim().max(500).optional() });

/* ============================== Privacy: export and deletion (DPDP rights) ============================== */

/** Days a member has to change their mind before an account deletion is carried out. */
export const DELETION_COOLING_DAYS = 14;
/** Days an export download stays available. */
export const EXPORT_LINK_DAYS = 7;
/** What is removed and what the law requires HNW to keep. Shown on the deletion screen. */
export const DELETION_EFFECTS = {
  removed: ['Your name, email, mobile number and profile', 'Records you uploaded to your medical vault, and their files', 'Doctor shares (all access ends)', 'Saved services, preferences and sign-in sessions', 'Marketing and optional consents'],
  kept: ['Payment, invoice and tax records, for the period tax law requires (usually 8 years)', 'Clinical records written by hospitals, doctors and labs, which they must keep under medical record rules', 'Security and audit logs, without your name'],
} as const;

export const deletionRequestSchema = z.object({
  reason: z.string().trim().max(500).optional(),
  confirm: z.literal('DELETE', { errorMap: () => ({ message: 'Type DELETE to confirm' }) }),
});

/* ============================== Two-factor authentication ============================== */

export const totpCodeSchema = z.object({ code: z.string().trim().regex(/^(\d{6}|[A-Z0-9]{4}-[A-Z0-9]{4})$/i, 'Enter the 6-digit code or a backup code') });
export const twoFactorLoginSchema = z.object({ challenge: z.string().min(20), code: z.string().trim().min(6).max(9) });
export const BACKUP_CODE_COUNT = 8;

/* ============================== Emergency directory (India) ============================== */

export const EMERGENCY_NUMBERS = [
  { number: '112', name: 'National emergency', detail: 'Police, fire and ambulance — one number, anywhere in India.', urgent: true },
  { number: '108', name: 'Ambulance', detail: 'Emergency ambulance in most states.', urgent: true },
  { number: '102', name: 'Mother and child ambulance', detail: 'Free transport for pregnant women and sick infants.', urgent: true },
  { number: '1098', name: 'Childline', detail: 'Help for children in distress, day and night.', urgent: false },
  { number: '181', name: 'Women helpline', detail: 'Support for women facing violence.', urgent: false },
  { number: '14416', name: 'Tele-MANAS', detail: 'Free mental health support, 24×7, many languages.', urgent: false },
  { number: '1930', name: 'Cyber fraud helpline', detail: 'Report online financial fraud quickly.', urgent: false },
  { number: '1915', name: 'National Consumer Helpline', detail: 'Consumer complaints and advice.', urgent: false },
] as const;
