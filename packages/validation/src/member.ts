import { z } from 'zod';

/* ============================== Languages ============================== */
/** Languages a member can choose. Only onboarding screens are translated so far (see `translated`). */
export const LANGUAGES = [
  { code: 'en', name: 'English', native: 'English', translated: true },
  { code: 'hi', name: 'Hindi', native: 'हिन्दी', translated: true },
  { code: 'mr', name: 'Marathi', native: 'मराठी', translated: true },
  { code: 'ta', name: 'Tamil', native: 'தமிழ்', translated: false },
  { code: 'te', name: 'Telugu', native: 'తెలుగు', translated: false },
  { code: 'bn', name: 'Bengali', native: 'বাংলা', translated: false },
  { code: 'kn', name: 'Kannada', native: 'ಕನ್ನಡ', translated: false },
  { code: 'gu', name: 'Gujarati', native: 'ગુજરાતી', translated: false },
] as const;
export type LanguageCode = (typeof LANGUAGES)[number]['code'];
export const LANGUAGE_CODES = LANGUAGES.map((l) => l.code) as [LanguageCode, ...LanguageCode[]];

/* ============================== Profile ============================== */
export const SEXES = ['FEMALE', 'MALE', 'OTHER'] as const;
const pastDate = z.coerce.date().refine((d) => d.getTime() < Date.now(), 'Date must be in the past').refine((d) => d.getFullYear() >= 1900, 'Check the year');

export const profileDetailsSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  city: z.string().trim().min(2).max(80).optional(),
  dateOfBirth: pastDate.optional(),
  sex: z.enum(SEXES).optional(),
  language: z.enum(LANGUAGE_CODES).optional(),
});
export type ProfileDetailsInput = z.infer<typeof profileDetailsSchema>;

/** Whole years between a date of birth and `at`. */
export function ageOn(dob: Date | string, at: Date = new Date()): number {
  const d = new Date(dob);
  let age = at.getFullYear() - d.getFullYear();
  const m = at.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && at.getDate() < d.getDate())) age--;
  return age;
}

/* ============================== Family ============================== */
export const FAMILY_RELATIONS = ['SPOUSE', 'CHILD', 'PARENT', 'PARENT_IN_LAW', 'SIBLING', 'GRANDPARENT', 'OTHER'] as const;
export const FAMILY_RELATION_LABEL: Record<(typeof FAMILY_RELATIONS)[number], string> = {
  SPOUSE: 'Spouse', CHILD: 'Child', PARENT: 'Parent', PARENT_IN_LAW: 'Parent-in-law', SIBLING: 'Brother or sister', GRANDPARENT: 'Grandparent', OTHER: 'Other dependant',
};
export const FAMILY_MAX = 8;

export const familyMemberSchema = z.object({
  name: z.string().trim().min(2).max(120),
  relation: z.enum(FAMILY_RELATIONS),
  dateOfBirth: pastDate,
  sex: z.enum(SEXES),
  phone: z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a 10-digit Indian mobile number').optional().or(z.literal('').transform(() => undefined)),
  /** Required for dependants aged 18 or over: the manager confirms the adult agreed to be added. */
  adultConsent: z.boolean().optional(),
});
export type FamilyMemberInput = z.infer<typeof familyMemberSchema>;

/** Rules for adding a family member: adults must have agreed; a child must be under 25 to be listed as a child. */
export function familyMemberProblem(input: { relation: string; dateOfBirth: Date | string; adultConsent?: boolean }, at = new Date()): string | null {
  const age = ageOn(input.dateOfBirth, at);
  if (age < 0) return 'Check the date of birth';
  if (age >= 18 && !input.adultConsent) return 'An adult family member must agree to be added. Confirm they have agreed.';
  if (input.relation === 'CHILD' && age >= 25) return 'Children can be covered up to age 25. Use "Other dependant" if they depend on you.';
  return null;
}

/* ============================== Address ============================== */
export const INDIAN_STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala',
  'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura',
  'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Andaman and Nicobar Islands', 'Chandigarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Jammu and Kashmir',
  'Ladakh', 'Lakshadweep', 'Puducherry',
] as const;
export const addressSchema = z.object({
  label: z.string().trim().min(2).max(30).default('Home'),
  line1: z.string().trim().min(3, 'Add a house or flat number and street').max(120),
  line2: z.string().trim().max(120).optional(),
  landmark: z.string().trim().max(80).optional(),
  city: z.string().trim().min(2).max(80),
  state: z.enum(INDIAN_STATES),
  pincode: z.string().trim().regex(/^[1-9]\d{5}$/, 'Enter a 6-digit PIN code'),
  isDefault: z.boolean().optional(),
});
export type AddressInput = z.infer<typeof addressSchema>;

/* ============================== Physical cards ============================== */
export const CARD_DELIVERY_STATUSES = ['REQUESTED', 'PRINTED', 'DISPATCHED', 'DELIVERED', 'RETURNED', 'CANCELLED'] as const;
export type CardDeliveryStatus = (typeof CARD_DELIVERY_STATUSES)[number];
export const CARD_DELIVERY_LABEL: Record<CardDeliveryStatus, string> = { REQUESTED: 'Requested', PRINTED: 'Printed', DISPATCHED: 'With the courier', DELIVERED: 'Delivered', RETURNED: 'Returned to HNW', CANCELLED: 'Cancelled' };
const NEXT: Record<CardDeliveryStatus, CardDeliveryStatus[]> = { REQUESTED: ['PRINTED', 'CANCELLED'], PRINTED: ['DISPATCHED', 'CANCELLED'], DISPATCHED: ['DELIVERED', 'RETURNED'], DELIVERED: [], RETURNED: ['DISPATCHED', 'CANCELLED'], CANCELLED: [] };
export const canCardDeliveryMove = (from: CardDeliveryStatus, to: CardDeliveryStatus) => NEXT[from].includes(to);
export const REPLACEMENT_REASONS = ['LOST', 'STOLEN', 'DAMAGED', 'NAME_CHANGE'] as const;
export const REPLACEMENT_REASON_LABEL: Record<(typeof REPLACEMENT_REASONS)[number], string> = { LOST: 'Lost', STOLEN: 'Stolen', DAMAGED: 'Damaged', NAME_CHANGE: 'Name changed' };
/** Lost or stolen cards are blocked at once: the card's QR code is replaced so the old card stops working. */
export const replacementBlocksOldCard = (reason: string) => reason === 'LOST' || reason === 'STOLEN';
export const cardDeliverySchema = z.object({ addressId: z.string().min(1) });
export const cardReplacementSchema = z.object({ addressId: z.string().min(1), reason: z.enum(REPLACEMENT_REASONS) });
export const cardDeliveryStatusSchema = z.object({ status: z.enum(CARD_DELIVERY_STATUSES), trackingNumber: z.string().trim().max(40).optional(), note: z.string().trim().max(200).optional() });

/* ============================== Email & recovery ============================== */
export const EMAIL_TOKEN_TTL_MS = { VERIFY_EMAIL: 24 * 3_600_000, RESET_PASSWORD: 30 * 60_000 } as const;
export const strongPassword = z.string().min(10, 'Use at least 10 characters').max(128).regex(/[A-Za-z]/, 'Include a letter').regex(/\d/, 'Include a number');
export const recoveryRequestSchema = z.object({ email: z.string().trim().toLowerCase().email() });
export const passwordResetSchema = z.object({ token: z.string().min(20).max(200), password: strongPassword });
export const otpPasswordResetSchema = z.object({ phone: z.string().trim().regex(/^[6-9]\d{9}$/), code: z.string().regex(/^\d{6}$/), password: strongPassword });
export const emailTokenSchema = z.object({ token: z.string().min(20).max(200) });

/* ============================== Identity ============================== */
export const ID_DOC_TYPES = ['AADHAAR', 'PAN', 'PASSPORT', 'DRIVING_LICENCE', 'VOTER_ID'] as const;
export const ID_DOC_LABEL: Record<(typeof ID_DOC_TYPES)[number], string> = { AADHAAR: 'Aadhaar (last 4 digits only)', PAN: 'PAN card', PASSPORT: 'Passport', DRIVING_LICENCE: 'Driving licence', VOTER_ID: 'Voter ID' };
const ID_PATTERN: Record<(typeof ID_DOC_TYPES)[number], RegExp> = {
  AADHAAR: /^\d{4}$/, // never the full Aadhaar number (Aadhaar Act, 2016)
  PAN: /^[A-Z]{5}\d{4}[A-Z]$/,
  PASSPORT: /^[A-Z][0-9]{7}$/,
  DRIVING_LICENCE: /^[A-Z]{2}[0-9]{2}[0-9A-Z ]{8,14}$/,
  VOTER_ID: /^[A-Z]{3}[0-9]{7}$/,
};
export const identitySchema = z.object({ docType: z.enum(ID_DOC_TYPES), number: z.string().trim().toUpperCase(), nameOnDoc: z.string().trim().min(2).max(120), consent: z.literal(true, { errorMap: () => ({ message: 'Consent is needed to verify your identity' }) }) })
  .refine((v) => ID_PATTERN[v.docType].test(v.number.replace(/\s/g, v.docType === 'DRIVING_LICENCE' ? ' ' : '')), { message: 'That number does not look right for this document', path: ['number'] });

/* ============================== Preferences ============================== */
export const NOTIFICATION_CATEGORIES = [
  { code: 'BOOKINGS', title: 'Appointments and bookings', description: 'Confirmations, changes and cancellations.', required: true },
  { code: 'PAYMENTS', title: 'Payments and refunds', description: 'Receipts, refunds and settlements.', required: true },
  { code: 'SECURITY', title: 'Account security', description: 'Sign-ins, password and two-factor changes.', required: true },
  { code: 'HEALTH_REMINDERS', title: 'Health reminders', description: 'Follow-ups and reports ready. Never contains results.', required: false },
  { code: 'MEMBERSHIP', title: 'Membership and benefits', description: 'Renewals, benefits used and card delivery.', required: false },
  { code: 'OFFERS', title: 'Offers and events', description: 'Health camps, events and partner offers. Needs marketing consent.', required: false },
] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number]['code'];
export const NOTIFICATION_CHANNELS = ['inApp', 'email', 'sms'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];
export type NotificationPrefs = Record<NotificationCategory, Record<NotificationChannel, boolean>>;
export function defaultNotificationPrefs(): NotificationPrefs {
  const out = {} as NotificationPrefs;
  for (const c of NOTIFICATION_CATEGORIES) out[c.code] = { inApp: true, email: c.code !== 'OFFERS', sms: c.required };
  out.OFFERS = { inApp: false, email: false, sms: false };
  return out;
}
/** Merges stored preferences with defaults; required categories are always on in-app. */
export function resolveNotificationPrefs(stored: unknown): NotificationPrefs {
  const base = defaultNotificationPrefs();
  const s = (stored && typeof stored === 'object' ? stored : {}) as Partial<Record<string, Partial<Record<NotificationChannel, unknown>>>>;
  for (const c of NOTIFICATION_CATEGORIES) {
    for (const ch of NOTIFICATION_CHANNELS) { const v = s[c.code]?.[ch]; if (typeof v === 'boolean') base[c.code][ch] = v; }
    if (c.required) base[c.code].inApp = true;
  }
  return base;
}
export const notificationPrefsSchema = z.object({ category: z.enum(NOTIFICATION_CATEGORIES.map((c) => c.code) as [NotificationCategory, ...NotificationCategory[]]), channel: z.enum(NOTIFICATION_CHANNELS), enabled: z.boolean() });

export const TEXT_SIZES = ['standard', 'large', 'extra-large'] as const;
export const accessibilitySchema = z.object({ textSize: z.enum(TEXT_SIZES), highContrast: z.boolean(), reduceMotion: z.boolean(), underlineLinks: z.boolean() });
export type AccessibilityPrefs = z.infer<typeof accessibilitySchema>;
export const DEFAULT_ACCESSIBILITY: AccessibilityPrefs = { textSize: 'standard', highContrast: false, reduceMotion: false, underlineLinks: false };

/** Quick actions a member can pin to their home. */
export const QUICK_ACTIONS = [
  { code: 'card', label: 'Show my card', href: '/membership/digital-card', icon: 'qr' },
  { code: 'opd', label: 'Book OPD', href: '/hospitals', icon: 'hospital' },
  { code: 'tele', label: 'Talk to a doctor', href: '/telemedicine', icon: 'video' },
  { code: 'lab', label: 'Book a lab test', href: '/diagnostics', icon: 'flask' },
  { code: 'records', label: 'Medical records', href: '/diagnostics/records', icon: 'folder' },
  { code: 'upload', label: 'Upload a record', href: '/diagnostics/records/upload', icon: 'upload' },
  { code: 'family', label: 'My family', href: '/member/family-dashboard', icon: 'users' },
  { code: 'calendar', label: 'Calendar', href: '/member/calendar', icon: 'calendar' },
  { code: 'beds', label: 'Bed availability', href: '/marketplace/search?vertical=BED', icon: 'bed' },
  { code: 'support', label: 'Get help', href: '/support', icon: 'help' },
  { code: 'emergency', label: 'Emergency numbers', href: '/support/emergency-directory', icon: 'siren' },
  { code: 'directory', label: 'Find a partner', href: '/member/partner-directory', icon: 'search' },
] as const;
export type QuickActionCode = (typeof QUICK_ACTIONS)[number]['code'];
export const DEFAULT_QUICK_ACTIONS: QuickActionCode[] = ['card', 'opd', 'tele', 'lab', 'records', 'emergency'];
export const quickActionsSchema = z.object({ actions: z.array(z.enum(QUICK_ACTIONS.map((a) => a.code) as [QuickActionCode, ...QuickActionCode[]])).min(1).max(8) });

/* ============================== Saved services ============================== */
export const SAVED_KINDS = ['HOSPITAL', 'LAB', 'DOCTOR', 'RESOURCE'] as const;
export const savedServiceSchema = z.object({ kind: z.enum(SAVED_KINDS), refId: z.string().min(1).max(60) });

/* ============================== Deactivation ============================== */
export const deactivationSchema = z.object({ password: z.string().min(1), reason: z.string().trim().max(500).optional() });

/* ============================== Recommendations ============================== */
/** Facts about a member's account, from which plain service reminders are derived. No diagnosis, no product selling. */
export interface RecommendationFacts {
  now: Date;
  phoneVerified: boolean;
  emailVerified: boolean;
  profileComplete: boolean;
  hasAddress: boolean;
  twoFactor: boolean;
  passkeys: number;
  membership: null | { status: string; endsAt: Date | null; familySeats: number; tier: string };
  familyCards: number;
  familyMembers: number;
  physicalCardRequested: boolean;
  unusedBenefits: Array<{ code: string; title: string; remaining: number | null; category: string }>;
  followUpsDue: Array<{ kind: 'OPD' | 'TELE'; due: Date; with: string }>;
  reportsUnseen: number;
  dismissed: string[];
}
export interface Recommendation { id: string; title: string; body: string; why: string; href: string; cta: string; priority: number; kind: 'account' | 'care' | 'membership' | 'security' }

export function recommendations(f: RecommendationFacts): Recommendation[] {
  const out: Recommendation[] = [];
  const day = 86_400_000;
  for (const fu of f.followUpsDue) {
    const days = Math.round((fu.due.getTime() - f.now.getTime()) / day);
    if (days > 14) continue;
    out.push({ id: `followup:${fu.kind}:${fu.due.toISOString().slice(0, 10)}`, kind: 'care', priority: days < 0 ? 100 : 90, title: days < 0 ? 'A follow-up is overdue' : `Follow-up due ${days === 0 ? 'today' : `in ${days} day${days === 1 ? '' : 's'}`}`, body: `Your doctor (${fu.with}) asked to see you again.`, why: 'Your doctor set a follow-up date.', href: fu.kind === 'TELE' ? '/telemedicine/follow-up' : '/hospitals', cta: 'Book follow-up' });
  }
  if (f.reportsUnseen > 0) out.push({ id: 'reports', kind: 'care', priority: 85, title: `${f.reportsUnseen} new report${f.reportsUnseen > 1 ? 's' : ''} ready`, body: 'Open your report and share it with your doctor if you have questions.', why: 'A lab released a report you have not opened.', href: '/diagnostics/records', cta: 'Open records' });
  const m = f.membership;
  if (!m) out.push({ id: 'membership', kind: 'membership', priority: 60, title: 'Choose a membership', body: 'Compare plans and see which benefits are live in your city.', why: 'You do not have an HNW membership yet.', href: '/membership/card-comparison', cta: 'Compare plans' });
  else if (m.status === 'ACTIVE' && m.endsAt) {
    const left = Math.ceil((m.endsAt.getTime() - f.now.getTime()) / day);
    if (left <= 30) out.push({ id: `renew:${m.endsAt.toISOString().slice(0, 10)}`, kind: 'membership', priority: 80, title: `Your membership ends in ${left} day${left === 1 ? '' : 's'}`, body: 'Renew to keep your card and benefits active.', why: 'Your membership is ending soon.', href: '/membership/renewal', cta: 'Renew' });
    const seatsFree = m.familySeats - f.familyCards;
    if (seatsFree > 0) out.push({ id: 'family-seats', kind: 'membership', priority: 50, title: `${seatsFree} family card${seatsFree > 1 ? 's' : ''} included`, body: f.familyMembers ? 'Issue cards to the family members you have added.' : 'Add family members to give them their own card.', why: `Your ${m.tier.toLowerCase()} plan includes family cards you have not used.`, href: '/membership/family-card-management', cta: 'Manage family cards' });
    if (!f.physicalCardRequested) out.push({ id: 'physical-card', kind: 'membership', priority: 30, title: 'Get a printed card', body: 'Your digital card works everywhere; a printed card is handy at hospital desks.', why: 'You have not asked for a printed card.', href: '/auth/physical-card-delivery', cta: 'Request card' });
    for (const b of f.unusedBenefits.slice(0, 2)) out.push({ id: `benefit:${b.code}`, kind: 'membership', priority: 40, title: `Unused benefit: ${b.title}`, body: b.remaining == null ? 'Included in your plan.' : `${b.remaining} left in this period.`, why: 'A benefit on your plan has not been used yet. Use it only if you need it.', href: '/membership/benefit-ledger', cta: 'See benefits' });
  }
  if (!f.phoneVerified) out.push({ id: 'phone', kind: 'account', priority: 75, title: 'Verify your mobile number', body: 'Needed for sign-in codes and appointment updates.', why: 'Your mobile number is not verified.', href: '/auth/mobile-otp', cta: 'Verify' });
  if (!f.emailVerified) out.push({ id: 'email', kind: 'account', priority: 70, title: 'Verify your email', body: 'So you can recover your account and receive receipts.', why: 'Your email address is not verified.', href: '/auth/email-verification', cta: 'Verify email' });
  if (!f.profileComplete) out.push({ id: 'profile', kind: 'account', priority: 55, title: 'Complete your profile', body: 'Add your date of birth and city so bookings are filled in for you.', why: 'Some profile details are missing.', href: '/auth/profile-details', cta: 'Complete profile' });
  if (!f.hasAddress) out.push({ id: 'address', kind: 'account', priority: 35, title: 'Add an address', body: 'Needed for home sample collection and card delivery.', why: 'You have not saved an address.', href: '/auth/address-and-location', cta: 'Add address' });
  if (!f.twoFactor && f.passkeys === 0) out.push({ id: 'security', kind: 'security', priority: 65, title: 'Protect your health records', body: 'Turn on two-factor sign-in or add a passkey.', why: 'Your account uses a password only.', href: '/support/two-factor-authentication', cta: 'Secure my account' });
  return out.filter((r) => !f.dismissed.includes(r.id)).sort((a, b) => b.priority - a.priority);
}

/** Compares the name on an ID with the account name: every word of the shorter name must appear in the longer (initials allowed). */
export function identityNameMatches(onDoc: string, account: string): boolean {
  const words = (s: string) => s.toLowerCase().replace(/\(sample\)/g, '').replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
  const a = words(onDoc), b = words(account);
  if (!a.length || !b.length) return false;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.every((w) => long.some((x) => x === w || (w.length === 1 && x.startsWith(w)) || (x.length === 1 && w.startsWith(x))));
}
export const identityDecisionSchema = z.object({ decision: z.enum(['VERIFIED', 'REJECTED']), note: z.string().trim().min(3).max(300) });
