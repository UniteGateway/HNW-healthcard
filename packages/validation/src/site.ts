import { z } from 'zod';

/* ---------------------------------------------------------------------------------------------
 * Public website (Module 01): editable content (news, stories, events, jobs) and enquiries.
 * ------------------------------------------------------------------------------------------- */

export const CONTENT_KINDS = ['ARTICLE', 'STORY', 'EVENT', 'JOB'] as const;
export type ContentKind = (typeof CONTENT_KINDS)[number];
export const CONTENT_KIND_LABEL: Record<ContentKind, string> = { ARTICLE: 'News & blog', STORY: 'Success story', EVENT: 'Health camp or event', JOB: 'Job opening' };
export const CONTENT_STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const;
export type ContentStatus = (typeof CONTENT_STATUSES)[number];
export const ARTICLE_CATEGORIES = ['HEALTH', 'WEALTH', 'WELLNESS', 'COMPANY', 'PARTNERS'] as const;
export const EMPLOYMENT_TYPES = ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERNSHIP'] as const;
/** Images a content item may use: keys of the site's licensed photo set (see apps/web/public/images/CREDITS.md). */
export const CONTENT_IMAGES = ['familyGenerations', 'familyHome', 'hospital', 'telemedicine', 'labs', 'pharmacy', 'wealth', 'doctor', 'wellness', 'children', 'community', 'nursing', 'imaging'] as const;

const text = (min: number, max: number, label: string) => z.string().trim().min(min, `${label} needs at least ${min} characters`).max(max, `${label} can be at most ${max} characters`);
const optText = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => (v ? v : null));
const optDate = z.union([z.string(), z.date()]).optional().nullable().transform((v, ctx) => {
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) { ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid date' }); return z.NEVER; }
  return d;
});

export const contentSchema = z.object({
  kind: z.enum(CONTENT_KINDS),
  title: text(5, 140, 'Title'),
  summary: text(10, 300, 'Summary'),
  body: text(20, 20000, 'Body'),
  category: z.enum(ARTICLE_CATEGORIES).optional().nullable(),
  city: optText(60),
  image: z.enum(CONTENT_IMAGES).optional().nullable(),
  startsAt: optDate,
  endsAt: optDate,
  location: optText(200),
  capacity: z.coerce.number().int().min(1).max(5000).optional().nullable(),
  employment: z.enum(EMPLOYMENT_TYPES).optional().nullable(),
  department: optText(60),
  illustrative: z.boolean().default(false),
  consentRef: optText(120),
}).superRefine((c, ctx) => {
  for (const p of contentProblems(c)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: p.message, path: [p.path] });
});
export type ContentInput = z.infer<typeof contentSchema>;

/** Rules per kind. A success story is either clearly illustrative or published with the person's written consent. */
export function contentProblems(c: { kind: ContentKind; startsAt?: Date | null; endsAt?: Date | null; location?: string | null; capacity?: number | null; employment?: string | null; illustrative?: boolean; consentRef?: string | null; category?: string | null }) {
  const out: Array<{ path: string; message: string }> = [];
  if (c.kind === 'EVENT') {
    if (!c.startsAt) out.push({ path: 'startsAt', message: 'An event needs a start time' });
    if (!c.location) out.push({ path: 'location', message: 'An event needs a venue' });
    if (!c.capacity) out.push({ path: 'capacity', message: 'An event needs a capacity' });
    if (c.startsAt && c.endsAt && c.endsAt <= c.startsAt) out.push({ path: 'endsAt', message: 'The end must be after the start' });
  }
  if (c.kind === 'JOB' && !c.employment) out.push({ path: 'employment', message: 'Choose the type of role' });
  if (c.kind === 'ARTICLE' && !c.category) out.push({ path: 'category', message: 'Choose a category' });
  if (c.kind === 'STORY' && !c.illustrative && !c.consentRef) out.push({ path: 'consentRef', message: 'A real person’s story needs a reference to their written consent; otherwise mark it as illustrative' });
  return out;
}

export const contentStatusSchema = z.object({ status: z.enum(CONTENT_STATUSES) });

/** Publishing rule: an event can't be published once it has started. */
export function publishProblem(c: { kind: ContentKind; startsAt?: Date | null }, now = new Date()): string | null {
  if (c.kind === 'EVENT' && c.startsAt && c.startsAt <= now) return 'This event has already started; it can’t be published';
  return null;
}

export function contentSlug(title: string) {
  return title.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'item';
}

/* ------------------------------------ enquiries ------------------------------------ */
export const ENQUIRY_KINDS = ['CONTACT', 'CORPORATE', 'EVENT', 'CAREERS', 'GIFTING'] as const;
export type EnquiryKind = (typeof ENQUIRY_KINDS)[number];
export const ENQUIRY_KIND_LABEL: Record<EnquiryKind, string> = { CONTACT: 'Contact us', CORPORATE: 'Corporate membership', EVENT: 'Event registration', CAREERS: 'Job application', GIFTING: 'Gift a card' };
export const CONTACT_TOPICS = ['GENERAL', 'MEMBERSHIP', 'PARTNERSHIP', 'MEDIA', 'FEEDBACK'] as const;
export const CONTACT_TOPIC_LABEL: Record<(typeof CONTACT_TOPICS)[number], string> = { GENERAL: 'General question', MEMBERSHIP: 'Membership', PARTNERSHIP: 'Becoming a partner', MEDIA: 'Media', FEEDBACK: 'Feedback' };
export const EMPLOYEE_BANDS = ['1-49', '50-249', '250-999', '1000-4999', '5000+'] as const;
export const ENQUIRY_STATUSES = ['NEW', 'IN_PROGRESS', 'CLOSED'] as const;
export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number];
/** Enquiries are deleted after this many days (data minimisation); the admin list says so. */
export const ENQUIRY_RETENTION_DAYS = 365;

const mobile = z.string().trim().regex(/^(?:\+?91[- ]?)?[6-9]\d{9}$/, 'Enter a valid Indian mobile number');
export const enquirySchema = z.object({
  kind: z.enum(ENQUIRY_KINDS),
  name: text(2, 80, 'Name'),
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(120),
  phone: mobile.optional().or(z.literal('')).transform((v) => v || null),
  city: optText(60),
  topic: z.enum(CONTACT_TOPICS).optional().nullable(),
  organisation: optText(120),
  employees: z.enum(EMPLOYEE_BANDS).optional().nullable(),
  contentId: z.string().max(40).optional().nullable(),
  message: z.string().trim().max(2000).optional().default(''),
  link: z.string().trim().url('Enter a full link, starting with https://').max(300).optional().or(z.literal('')).transform((v) => v || null),
  consent: z.literal(true, { errorMap: () => ({ message: 'Please agree so we can reply to you' }) }),
  /** Honeypot: hidden from people, filled in by bots. */
  website: z.string().max(0, 'Leave this empty').optional(),
}).superRefine((e, ctx) => {
  if (e.kind === 'CONTACT' && !e.topic) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Choose a topic', path: ['topic'] });
  if (e.kind === 'CONTACT' && e.message.length < 10) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Tell us a little more (at least 10 characters)', path: ['message'] });
  if (e.kind === 'CORPORATE' && !e.organisation) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Enter your organisation', path: ['organisation'] });
  if (e.kind === 'CORPORATE' && !e.employees) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Choose a team size', path: ['employees'] });
  if ((e.kind === 'EVENT' || e.kind === 'CAREERS') && !e.contentId) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Choose the event or job', path: ['contentId'] });
  if ((e.kind === 'EVENT' || e.kind === 'CORPORATE') && !e.phone) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Enter a mobile number so we can confirm', path: ['phone'] });
});
export type EnquiryInput = z.infer<typeof enquirySchema>;
export const enquiryStatusSchema = z.object({ status: z.enum(ENQUIRY_STATUSES), note: z.string().trim().max(500).optional() });

/** Words that suggest a medical emergency in a website message; the form then shows emergency numbers. */
export const EMERGENCY_HINT = /\b(chest pain|can'?t breathe|unconscious|bleeding heavily|stroke|heart attack|suicid|overdose|seizure)\b/i;
