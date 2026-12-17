import { z } from 'zod';

/**
 * Module 15 — Community. Peer support and events, moderated. Posts never carry contact details or
 * medicine sales, crisis language shows help straight away, and adoption is information only (CARA).
 */

export const COMMUNITY_LIMITS = { postsPerDay: 5, commentsPerDay: 30, reportsToHide: 3, maxBody: 2000 } as const;

export const GROUP_TOPICS = ['FITNESS', 'NUTRITION', 'MENTAL_WELLNESS', 'PARENTING', 'CHRONIC_CARE', 'CAREGIVERS', 'SENIORS', 'WOMEN_HEALTH', 'MONEY'] as const;
export type GroupTopic = (typeof GROUP_TOPICS)[number];
export const GROUP_TOPIC_LABEL: Record<GroupTopic, string> = {
  FITNESS: 'Fitness', NUTRITION: 'Nutrition', MENTAL_WELLNESS: 'Mental wellness', PARENTING: 'Parenting', CHRONIC_CARE: 'Living with a long-term condition',
  CAREGIVERS: 'Caregivers', SENIORS: 'Healthy ageing', WOMEN_HEALTH: 'Women’s health', MONEY: 'Money & planning',
};

export const POST_STATUSES = ['VISIBLE', 'HIDDEN', 'REMOVED'] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

export const postSchema = z.object({
  groupSlug: z.string().trim().min(2).max(60),
  title: z.string().trim().min(5).max(120),
  body: z.string().trim().min(10).max(COMMUNITY_LIMITS.maxBody),
  anonymous: z.boolean().default(false),
  guidelines: z.literal(true),
});
export const commentSchema = z.object({ body: z.string().trim().min(2).max(1000), anonymous: z.boolean().default(false) });

export const REPORT_REASONS = ['MEDICAL_MISINFORMATION', 'SELLING', 'PERSONAL_INFO', 'HARASSMENT', 'SELF_HARM', 'SPAM', 'OTHER'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const REPORT_REASON_LABEL: Record<ReportReason, string> = {
  MEDICAL_MISINFORMATION: 'Unsafe or false health advice', SELLING: 'Selling medicines or products', PERSONAL_INFO: 'Shares someone’s personal details',
  HARASSMENT: 'Harassment or hate', SELF_HARM: 'Someone may be at risk of harm', SPAM: 'Spam', OTHER: 'Something else',
};
export const reportSchema = z.object({ reason: z.enum(REPORT_REASONS), detail: z.string().trim().max(500).optional() });

export const MODERATION_ACTIONS = ['RESTORE', 'REMOVE', 'DISMISS'] as const;
export const moderationSchema = z.object({ action: z.enum(MODERATION_ACTIONS), note: z.string().trim().min(3).max(500) });

const PHONE = /(?:\+?91[\s-]?)?[6-9]\d(?:[\s-]?\d){8}\b/;
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const SELLING = /\b(dm|whatsapp|call)\b.{0,30}\b(buy|order|price|sell)|\b(selling|for sale|cheap)\b.{0,40}\b(tablets?|capsules?|medicines?|injections?|syrup)|\b(buy|order)\b.{0,20}\bwithout (a )?prescription/i;
const CRISIS = /\b(kill myself|end my life|suicid\w*|want to die|self[- ]harm|hurt myself|no reason to live)\b/i;
const CURE_CLAIM = /\b(cures?|guaranteed (cure|results?)|100% cure|reverse(s|d)? (diabetes|cancer)|stop (your )?(medicine|insulin))\b/i;

/**
 * Checks text before it is posted. Blocks contact details and medicine selling; flags crisis language so
 * help is shown; warns about cure claims (posted with a reminder, and reviewable by moderators).
 */
export function screenPost(text: string) {
  const blocked: string[] = [];
  if (PHONE.test(text)) blocked.push('Please remove phone numbers. For everyone’s safety, contact details aren’t allowed in posts.');
  if (EMAIL.test(text)) blocked.push('Please remove email addresses. Contact details aren’t allowed in posts.');
  if (SELLING.test(text)) blocked.push('Buying or selling medicines or products isn’t allowed in the community.');
  return { blocked, crisis: CRISIS.test(text), cureClaim: CURE_CLAIM.test(text) };
}

export const CRISIS_LINES = [
  { name: 'Tele-MANAS (mental health, 24×7, free)', number: '14416' },
  { name: 'Emergency', number: '112' },
  { name: 'Ambulance', number: '108' },
] as const;

/** A short, stable alias so anonymous posts read naturally without revealing who wrote them. */
export function anonymousAlias(seed: string) {
  const a = ['Calm', 'Bright', 'Steady', 'Kind', 'Gentle', 'Brave', 'Quiet', 'Hopeful'];
  const b = ['Lotus', 'Banyan', 'River', 'Peacock', 'Monsoon', 'Neem', 'Sparrow', 'Mango'];
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `${a[h % a.length]} ${b[(h >>> 8) % b.length]}`;
}

/* ------------------------------------------------------------------ events, volunteering, CSR, safety */

export const eventRegisterSchema = z.object({ consent: z.literal(true) });

export const VOLUNTEER_SKILLS = ['MEDICAL', 'NURSING', 'LOGISTICS', 'REGISTRATION', 'TRANSLATION', 'AWARENESS', 'BLOOD_DRIVE'] as const;
export type VolunteerSkill = (typeof VOLUNTEER_SKILLS)[number];
export const VOLUNTEER_SKILL_LABEL: Record<VolunteerSkill, string> = {
  MEDICAL: 'Doctor (registration checked)', NURSING: 'Nurse (registration checked)', LOGISTICS: 'Setting up and logistics', REGISTRATION: 'Registration desk',
  TRANSLATION: 'Language help', AWARENESS: 'Health awareness talks', BLOOD_DRIVE: 'Blood drive support',
};
/** Clinical roles need a verified professional registration before the organiser confirms them. */
export const CLINICAL_SKILLS: readonly VolunteerSkill[] = ['MEDICAL', 'NURSING'];
export const volunteerSchema = z.object({
  skill: z.enum(VOLUNTEER_SKILLS),
  hours: z.number().int().min(1).max(12),
  note: z.string().trim().max(300).optional(),
  consent: z.literal(true),
});

export const SAFETY_CATEGORIES = ['UNSAFE_PRACTICE', 'FAKE_PROVIDER', 'FRAUD', 'HARASSMENT', 'CHILD_SAFETY', 'DATA_MISUSE', 'OTHER'] as const;
export type SafetyCategory = (typeof SAFETY_CATEGORIES)[number];
export const SAFETY_CATEGORY_LABEL: Record<SafetyCategory, string> = {
  UNSAFE_PRACTICE: 'Unsafe care or practice', FAKE_PROVIDER: 'Someone posing as a doctor or provider', FRAUD: 'Scam or fraud', HARASSMENT: 'Harassment at an event or online',
  CHILD_SAFETY: 'A child may be at risk', DATA_MISUSE: 'Misuse of personal or health data', OTHER: 'Something else',
};
export const SAFETY_STATUSES = ['OPEN', 'REVIEWING', 'ACTION_TAKEN', 'CLOSED'] as const;
export const safetyReportSchema = z.object({
  category: z.enum(SAFETY_CATEGORIES),
  details: z.string().trim().min(20).max(3000),
  where: z.string().trim().max(200).optional(),
  anonymous: z.boolean().default(false),
});
export const safetyUpdateSchema = z.object({ status: z.enum(SAFETY_STATUSES), note: z.string().trim().min(3).max(1000) });

/** Adoption in India runs only through CARA and authorised agencies. HNW gives information and links, never matching. */
export const ADOPTION_RESOURCES = [
  { name: 'Central Adoption Resource Authority (CARA)', url: 'https://cara.wcd.gov.in', note: 'The statutory body for adoption in India. Prospective parents register on CARINGS through CARA.' },
  { name: 'Child Helpline', url: 'tel:1098', note: '1098 — free, 24×7 help for children in need of care and protection.' },
  { name: 'District Child Protection Unit', url: 'https://cara.wcd.gov.in', note: 'Each district’s DCPU and Specialised Adoption Agencies are listed on the CARA website.' },
] as const;
