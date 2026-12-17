import { z } from 'zod';
import { zIndianMobile } from './schemas';

/**
 * BSquare — children's health with parental consent (Modules 14 and 24).
 *
 * Ground rules (from the HNW brief and India's DPDP Act, s.9):
 * - Every child profile needs verifiable consent from a parent or lawful guardian; no consent, no data.
 * - No tracking, behavioural monitoring or targeted advertising directed at children.
 * - No disease prediction or automated clinical diagnosis. HNW only records what a parent enters or what a
 *   qualified professional records and reviews; guidance is general and points to a paediatrician.
 * - Schools see enrolment, consent status and attendance, and only aggregate screening counts with small groups hidden.
 */

export const BSQUARE_LIMITS = {
  /** A child profile is for anyone under this age (years). */
  maxAgeYears: 18,
  consentVersion: 'BSQ-2026-12',
  /** Aggregates drawn from fewer children than this are hidden in school reports. */
  minGroup: 5,
  /** School invitation codes expire after this many days. */
  inviteDays: 60,
  /** A parent may add at most this many growth entries per child per day. */
  maxGrowthPerDay: 3,
  maxChildrenPerGuardian: 8,
} as const;

/* ------------------------------------------------------------------ consent */

export const CHILD_CONSENT_PURPOSES = ['PROFILE', 'GROWTH_TRACKING', 'SCHOOL_SCREENING', 'SCHOOL_COMMUNICATIONS', 'EXPERT_SHARING'] as const;
export type ChildConsentPurpose = (typeof CHILD_CONSENT_PURPOSES)[number];

export const CHILD_CONSENT_INFO: Record<ChildConsentPurpose, { label: string; text: string; required: boolean }> = {
  PROFILE: {
    label: 'Child profile',
    text: 'HNW may hold my child’s name, date of birth and sex to create a BSquare profile and child card. Required for BSquare; withdrawing it closes the profile.',
    required: true,
  },
  GROWTH_TRACKING: {
    label: 'Growth and wellness records',
    text: 'HNW may store the height, weight and wellness entries I add, and those recorded by a professional I or my child’s school choose.',
    required: false,
  },
  SCHOOL_SCREENING: {
    label: 'School health screening',
    text: 'My child may be screened at school health camps by a verified professional. Results come to me; the school sees only whether my child attended and totals across many children.',
    required: false,
  },
  SCHOOL_COMMUNICATIONS: {
    label: 'School messages',
    text: 'My child’s school may send me notices and camp dates through HNW.',
    required: false,
  },
  EXPERT_SHARING: {
    label: 'Share with a chosen expert',
    text: 'When I book an expert for my child, they may see my child’s BSquare records for that consultation.',
    required: false,
  },
};

export const childConsentSchema = z.object({
  purposes: z.array(z.enum(CHILD_CONSENT_PURPOSES)).min(1),
  relationship: z.enum(['MOTHER', 'FATHER', 'LEGAL_GUARDIAN']),
  declaration: z.literal(true, { errorMap: () => ({ message: 'Confirm that you are the parent or lawful guardian' }) }),
});

export const RELATIONSHIP_LABEL: Record<'MOTHER' | 'FATHER' | 'LEGAL_GUARDIAN', string> = { MOTHER: 'Mother', FATHER: 'Father', LEGAL_GUARDIAN: 'Legal guardian' };

/* ------------------------------------------------------------------ age */

export function ageInMonths(dob: Date, at: Date = new Date()): number {
  let m = (at.getFullYear() - dob.getFullYear()) * 12 + (at.getMonth() - dob.getMonth());
  if (at.getDate() < dob.getDate()) m -= 1;
  return Math.max(0, m);
}

export function ageLabel(months: number): string {
  if (months < 24) return `${months} month${months === 1 ? '' : 's'}`;
  const y = Math.floor(months / 12);
  const r = months % 12;
  return r && y < 6 ? `${y} y ${r} m` : `${y} years`;
}

export const AGE_BANDS = ['INFANT', 'TODDLER', 'PRESCHOOL', 'SCHOOL', 'TEEN'] as const;
export type AgeBand = (typeof AGE_BANDS)[number];
export const AGE_BAND_LABEL: Record<AgeBand, string> = {
  INFANT: 'Infant (under 1)', TODDLER: 'Toddler (1–2)', PRESCHOOL: 'Pre-school (3–5)', SCHOOL: 'School age (6–11)', TEEN: 'Teen (12–17)',
};

export function ageBand(months: number): AgeBand {
  if (months < 12) return 'INFANT';
  if (months < 36) return 'TODDLER';
  if (months < 72) return 'PRESCHOOL';
  if (months < 144) return 'SCHOOL';
  return 'TEEN';
}

export const childRegistrationSchema = z.object({
  name: z.string().trim().min(2).max(80),
  dateOfBirth: z.coerce.date(),
  sex: z.enum(['FEMALE', 'MALE', 'OTHER']),
  /** Reuse a child already in the family list instead of creating a new entry. */
  familyMemberId: z.string().optional(),
}).refine((v) => v.dateOfBirth.getTime() <= Date.now(), { message: 'Date of birth can’t be in the future', path: ['dateOfBirth'] })
  .refine((v) => ageInMonths(v.dateOfBirth) < BSQUARE_LIMITS.maxAgeYears * 12, { message: 'BSquare is for children under 18', path: ['dateOfBirth'] });

/* ------------------------------------------------------------------ growth */

export const GROWTH_SOURCES = ['PARENT', 'PROFESSIONAL', 'SCHOOL_CAMP'] as const;
export type GrowthSource = (typeof GROWTH_SOURCES)[number];
export const GROWTH_SOURCE_LABEL: Record<GrowthSource, string> = { PARENT: 'Entered by parent', PROFESSIONAL: 'Recorded by a professional', SCHOOL_CAMP: 'School health camp' };

export const growthEntrySchema = z.object({
  measuredOn: z.coerce.date(),
  heightCm: z.number().min(40).max(210).optional(),
  weightKg: z.number().min(1.5).max(160).optional(),
  headCm: z.number().min(30).max(60).optional(),
}).refine((v) => v.heightCm != null || v.weightKg != null || v.headCm != null, { message: 'Enter at least one measurement' })
  .refine((v) => v.measuredOn.getTime() <= Date.now() + 60_000, { message: 'Date can’t be in the future', path: ['measuredOn'] });

/** Percentiles are read by a qualified professional from the IAP/WHO charts they use; HNW never computes them. */
export const percentileSchema = z.object({
  heightPercentile: z.number().min(0).max(100).optional(),
  weightPercentile: z.number().min(0).max(100).optional(),
  bmiPercentile: z.number().min(0).max(100).optional(),
  note: z.string().trim().max(500).optional(),
});

export function bmi(heightCm?: number | null, weightKg?: number | null): number | null {
  if (!heightCm || !weightKg) return null;
  const m = heightCm / 100;
  return Math.round((weightKg / (m * m)) * 10) / 10;
}

/** Flags entries that look like typing mistakes (not a health judgement), so the parent can check them. */
export function implausibleChange(prev: { heightCm?: number | null; measuredOn: Date } | null, next: { heightCm?: number | null; measuredOn: Date }): string | null {
  if (!prev?.heightCm || !next.heightCm) return null;
  if (next.measuredOn > prev.measuredOn && next.heightCm < prev.heightCm - 1.5) return 'Height is lower than the previous entry. Please check the numbers.';
  return null;
}

/* ------------------------------------------------------------------ screening */

export const SCREENING_KINDS = ['GROWTH', 'VISION', 'HEARING', 'DENTAL', 'GENERAL'] as const;
export type ChildScreeningKind = (typeof SCREENING_KINDS)[number];
export const SCREENING_KIND_LABEL: Record<ChildScreeningKind, string> = {
  GROWTH: 'Height and weight', VISION: 'Vision', HEARING: 'Hearing', DENTAL: 'Dental', GENERAL: 'General physical check',
};

/** A professional’s outcome after a screening. It is not a diagnosis. */
export const SCREENING_OUTCOMES = ['NO_CONCERN', 'FOLLOW_UP_ADVISED', 'REFER_TO_SPECIALIST'] as const;
export type ChildScreeningOutcome = (typeof SCREENING_OUTCOMES)[number];
export const SCREENING_OUTCOME_LABEL: Record<ChildScreeningOutcome, string> = {
  NO_CONCERN: 'No concern noted', FOLLOW_UP_ADVISED: 'Follow-up advised', REFER_TO_SPECIALIST: 'See a specialist',
};
export const SCREENING_OUTCOME_HELP: Record<ChildScreeningOutcome, string> = {
  NO_CONCERN: 'Nothing needing action was noted at this screening. Keep up routine check-ups.',
  FOLLOW_UP_ADVISED: 'The professional suggests a check with your paediatrician or family doctor. It is not a diagnosis.',
  REFER_TO_SPECIALIST: 'The professional suggests seeing a specialist for a full examination. Screening can’t diagnose; a specialist will.',
};

export const SCREENING_STATUSES = ['DRAFT', 'RELEASED'] as const;

export const screeningRecordSchema = z.object({
  childId: z.string().min(1),
  kind: z.enum(SCREENING_KINDS),
  outcome: z.enum(SCREENING_OUTCOMES),
  observations: z.string().trim().min(3).max(1500),
  advice: z.string().trim().max(800).optional(),
  heightCm: z.number().min(40).max(210).optional(),
  weightKg: z.number().min(1.5).max(160).optional(),
});

/* ------------------------------------------------------------------ development */

export const MILESTONE_ANSWERS = ['YES', 'NOT_YET', 'UNSURE'] as const;
export type MilestoneAnswer = (typeof MILESTONE_ANSWERS)[number];

/** Common milestones, phrased for parents. They are prompts for a conversation with a doctor, not a test. */
export const MILESTONES: Record<AgeBand, Array<{ key: string; area: string; text: string }>> = {
  INFANT: [
    { key: 'inf-smile', area: 'Social', text: 'Smiles back when you smile' },
    { key: 'inf-head', area: 'Movement', text: 'Holds head steady when held upright' },
    { key: 'inf-sounds', area: 'Communication', text: 'Turns towards sounds and voices' },
    { key: 'inf-reach', area: 'Movement', text: 'Reaches for and grasps toys' },
    { key: 'inf-babble', area: 'Communication', text: 'Babbles sounds like “ba-ba” or “ma-ma”' },
    { key: 'inf-sit', area: 'Movement', text: 'Sits with or without support (by about 9 months)' },
  ],
  TODDLER: [
    { key: 'tod-walk', area: 'Movement', text: 'Walks without holding on' },
    { key: 'tod-words', area: 'Communication', text: 'Uses several single words' },
    { key: 'tod-point', area: 'Social', text: 'Points to show you something interesting' },
    { key: 'tod-follow', area: 'Understanding', text: 'Follows simple instructions like “bring the ball”' },
    { key: 'tod-pretend', area: 'Play', text: 'Plays pretend, like feeding a doll' },
    { key: 'tod-two-words', area: 'Communication', text: 'Puts two words together (by about 2 years)' },
  ],
  PRESCHOOL: [
    { key: 'pre-sentences', area: 'Communication', text: 'Speaks in sentences that family members understand' },
    { key: 'pre-play', area: 'Social', text: 'Plays with other children and takes turns' },
    { key: 'pre-hop', area: 'Movement', text: 'Runs, climbs and hops on one foot' },
    { key: 'pre-draw', area: 'Fine motor', text: 'Draws a circle or simple shapes' },
    { key: 'pre-dress', area: 'Self-care', text: 'Dresses with a little help' },
    { key: 'pre-story', area: 'Understanding', text: 'Retells parts of a familiar story' },
  ],
  SCHOOL: [
    { key: 'sch-read', area: 'Learning', text: 'Reading and writing are progressing at school' },
    { key: 'sch-friends', area: 'Social', text: 'Has friends and gets along in groups' },
    { key: 'sch-coord', area: 'Movement', text: 'Rides a bicycle, catches a ball or skips' },
    { key: 'sch-feelings', area: 'Emotional', text: 'Can talk about feelings and calm down after being upset' },
    { key: 'sch-sleep', area: 'Wellbeing', text: 'Sleeps well most nights and wakes rested' },
    { key: 'sch-focus', area: 'Learning', text: 'Can focus on homework or a task for a while' },
  ],
  TEEN: [
    { key: 'teen-mood', area: 'Emotional', text: 'Moods are mostly steady; worries don’t stop daily life' },
    { key: 'teen-friends', area: 'Social', text: 'Has supportive friendships' },
    { key: 'teen-school', area: 'Learning', text: 'Managing schoolwork without lasting distress' },
    { key: 'teen-sleep', area: 'Wellbeing', text: 'Gets enough sleep on school nights' },
    { key: 'teen-active', area: 'Wellbeing', text: 'Is physically active on most days' },
    { key: 'teen-talk', area: 'Communication', text: 'Feels able to talk to a trusted adult' },
  ],
};

export const developmentChecklistSchema = z.object({
  childId: z.string().min(1),
  answers: z.record(z.enum(MILESTONE_ANSWERS)),
});

/**
 * Lists the items a parent marked "not yet" or "unsure" so they can raise them with a doctor.
 * Deliberately no score, rating or label: development varies and only a professional can assess it.
 */
export function checklistFollowUps(band: AgeBand, answers: Record<string, MilestoneAnswer>) {
  const items = MILESTONES[band];
  const discuss = items.filter((i) => answers[i.key] === 'NOT_YET' || answers[i.key] === 'UNSURE');
  return {
    answered: items.filter((i) => answers[i.key]).length,
    total: items.length,
    discuss: discuss.map((i) => ({ key: i.key, area: i.area, text: i.text, answer: answers[i.key]! })),
    message: discuss.length
      ? 'You marked some items as not yet or unsure. Children develop at different paces; mention these at your child’s next check-up, or book a paediatrician.'
      : 'Thanks. Keep enjoying everyday play and talk, and keep routine check-ups.',
  };
}

/* ------------------------------------------------------------------ wellness */

/** General guidance ranges (WHO and IAP public guidance). Shown as information, never as a judgement on the child. */
export const WELLNESS_GUIDE: Record<AgeBand, { sleep: [number, number]; activeMinutes: number; screenMaxMinutes: number | null; notes: string }> = {
  INFANT: { sleep: [12, 16], activeMinutes: 30, screenMaxMinutes: 0, notes: 'Floor play and tummy time several times a day. No screen time except video calls with family.' },
  TODDLER: { sleep: [11, 14], activeMinutes: 180, screenMaxMinutes: 60, notes: 'Lots of active play spread through the day. Under 2: avoid screens; from 2: at most an hour, watched together.' },
  PRESCHOOL: { sleep: [10, 13], activeMinutes: 180, screenMaxMinutes: 60, notes: 'At least 3 hours of play a day, including an hour of energetic play.' },
  SCHOOL: { sleep: [9, 12], activeMinutes: 60, screenMaxMinutes: 120, notes: 'At least 60 minutes of moderate-to-vigorous activity daily. Keep recreational screens limited and out of bedrooms at night.' },
  TEEN: { sleep: [8, 10], activeMinutes: 60, screenMaxMinutes: 120, notes: 'Daily activity, regular sleep times, and screens off an hour before bed help mood and focus.' },
};

export const wellnessLogSchema = z.object({
  childId: z.string().min(1),
  loggedOn: z.coerce.date(),
  sleepHours: z.number().min(0).max(20).optional(),
  activeMinutes: z.number().int().min(0).max(720).optional(),
  screenMinutes: z.number().int().min(0).max(1200).optional(),
  fruitVegServings: z.number().int().min(0).max(20).optional(),
});

export type WellnessFeedback = 'WITHIN' | 'BELOW' | 'ABOVE';
export function wellnessFeedback(band: AgeBand, log: { sleepHours?: number | null; activeMinutes?: number | null; screenMinutes?: number | null }) {
  const g = WELLNESS_GUIDE[band];
  const out: Partial<Record<'sleep' | 'active' | 'screen', WellnessFeedback>> = {};
  if (log.sleepHours != null) out.sleep = log.sleepHours < g.sleep[0] ? 'BELOW' : log.sleepHours > g.sleep[1] ? 'ABOVE' : 'WITHIN';
  if (log.activeMinutes != null) out.active = log.activeMinutes < g.activeMinutes ? 'BELOW' : 'WITHIN';
  if (log.screenMinutes != null && g.screenMaxMinutes != null) out.screen = log.screenMinutes > g.screenMaxMinutes ? 'ABOVE' : 'WITHIN';
  return out;
}

/* ------------------------------------------------------------------ content */

export const NUTRITION_GUIDE: Record<AgeBand, string[]> = {
  INFANT: ['Exclusive breastfeeding for the first 6 months, as WHO and IAP advise.', 'From 6 months, add mashed home foods like dal, rice, vegetables and fruit while breastfeeding continues.', 'No added salt, sugar or honey before 1 year.', 'Ask your paediatrician about iron and vitamin D.'],
  TODDLER: ['Three meals and two small snacks a day from the family pot, softly cooked.', 'Offer a variety: grains, dal or eggs, vegetables, fruit, milk or curd.', 'Limit juice and sweets; water is the best drink.', 'Let your child feed themselves, even if it gets messy.'],
  PRESCHOOL: ['A plate with half vegetables and fruit, a quarter grains and a quarter protein is a good guide.', 'Keep regular meal times and eat together.', 'Avoid packaged snacks high in salt, sugar or fat.', 'Offer new foods several times; tastes take time.'],
  SCHOOL: ['A good breakfast helps concentration at school.', 'Pack a tiffin with a grain, a protein and a fruit or vegetable.', 'Milk, curd, paneer and ragi help bone growth.', 'Limit sugary drinks and fried snacks to occasional treats.'],
  TEEN: ['Growth spurts raise appetite; offer filling, wholesome meals.', 'Iron-rich foods (green leafy vegetables, dals, jaggery, meat or eggs) matter, especially for girls.', 'Encourage water over energy and soft drinks.', 'Watch for skipped meals or worries about weight, and talk openly.'],
};

export const COGNITIVE_ACTIVITIES: Record<AgeBand, Array<{ title: string; minutes: number; text: string }>> = {
  INFANT: [
    { title: 'Talk and name', minutes: 10, text: 'Name things you see during the day. Pause so your baby can “answer” with sounds.' },
    { title: 'Peekaboo', minutes: 5, text: 'Hide your face and reappear. It builds memory and laughter.' },
    { title: 'Texture basket', minutes: 10, text: 'Let your baby touch safe soft, rough and smooth objects with you watching.' },
  ],
  TODDLER: [
    { title: 'Stack and topple', minutes: 10, text: 'Build towers with blocks or steel bowls and knock them down together.' },
    { title: 'Song with actions', minutes: 10, text: 'Sing rhymes with hand movements and let your child lead.' },
    { title: 'Sorting game', minutes: 10, text: 'Sort spoons, socks or toys by colour or size.' },
  ],
  PRESCHOOL: [
    { title: 'Story time', minutes: 15, text: 'Read a picture book and ask “what happens next?”.' },
    { title: 'Kitchen counting', minutes: 10, text: 'Count rotis, peas or spoons while helping in the kitchen.' },
    { title: 'Drawing feelings', minutes: 15, text: 'Draw happy, sad and angry faces and talk about when you feel each.' },
  ],
  SCHOOL: [
    { title: 'Board games', minutes: 30, text: 'Ludo, carrom or chess build planning, patience and turn-taking.' },
    { title: 'Puzzle of the day', minutes: 15, text: 'A riddle, jigsaw or number puzzle together after dinner.' },
    { title: 'Grow a plant', minutes: 10, text: 'Plant seeds, water them daily and keep a drawing diary.' },
  ],
  TEEN: [
    { title: 'Learn a skill', minutes: 30, text: 'Cooking, coding, music or a sport — something they choose.' },
    { title: 'Family debate night', minutes: 20, text: 'Pick a light topic and take sides; listen and respond respectfully.' },
    { title: 'Screen-free reading', minutes: 30, text: 'Read anything they enjoy, away from phones.' },
  ],
};

export const PARENT_GUIDANCE = [
  { slug: 'routine-checkups', title: 'Routine check-ups and vaccines', text: 'Follow the IAP immunisation schedule and your paediatrician’s check-up plan. Keep your child’s vaccination card safe and bring it to visits.' },
  { slug: 'screen-time', title: 'Healthy screen habits', text: 'Make a family media plan: screen-free meals and bedrooms, content you have checked, and time for play outdoors.' },
  { slug: 'sleep', title: 'Sleep that helps growth', text: 'A regular bedtime, a calm routine and a dark, quiet room help children fall asleep and stay asleep.' },
  { slug: 'emotions', title: 'Talking about feelings', text: 'Name feelings, listen without rushing to fix, and let your child know all feelings are okay even when some behaviours aren’t.' },
  { slug: 'exam-stress', title: 'Exam stress', text: 'Keep sleep and meals regular, praise effort, and watch for lasting worry, withdrawal or changes in eating. Talk to a counsellor or doctor if it continues.' },
  { slug: 'when-to-see-doctor', title: 'When to see a doctor', text: 'Trust your instincts. See a doctor for high or lasting fever, breathing trouble, dehydration, unusual drowsiness, or anything that worries you. In an emergency call 112 or 108.' },
];

export const SAFETY_TOPICS = [
  { slug: 'body-safety', title: 'Body safety', text: 'Teach the correct names for body parts, that their body belongs to them, and that they should tell you if anyone makes them uncomfortable — even someone they know. Childline: 1098.' },
  { slug: 'online-safety', title: 'Online safety', text: 'Keep devices in shared spaces, use parental controls, and teach children never to share photos, location or passwords, and to tell you about upsetting messages.' },
  { slug: 'road-safety', title: 'Road safety', text: 'Helmets on two-wheelers, seat belts or child seats in cars, and holding hands when crossing roads.' },
  { slug: 'water-safety', title: 'Water safety', text: 'Never leave young children alone near buckets, tanks, pools or open water, even for a moment.' },
  { slug: 'home-safety', title: 'Poisons and burns at home', text: 'Store medicines, cleaners and kerosene locked and out of reach. Keep hot pans and irons away from edges.' },
  { slug: 'strangers', title: 'Safe adults and code words', text: 'Agree a family code word for pick-ups and teach your child who the safe adults are at school and nearby.' },
];

export const EXPERT_TYPES = [
  { code: 'PAEDIATRICS', label: 'Paediatrician', specialty: 'paediatrics' },
  { code: 'DENTAL', label: 'Dentist', specialty: 'dental' },
  { code: 'EYE', label: 'Eye specialist', specialty: 'ophthalmology' },
  { code: 'ENT', label: 'ENT (ear, nose, throat)', specialty: 'ent' },
  { code: 'MIND', label: 'Child mental health', specialty: 'psychiatry' },
] as const;

/* ------------------------------------------------------------------ schools */

export const SCHOOL_BOARDS = ['CBSE', 'ICSE', 'STATE', 'IB', 'IGCSE', 'OTHER'] as const;

export const schoolProfileSchema = z.object({
  displayName: z.string().trim().min(2).max(120),
  board: z.enum(SCHOOL_BOARDS),
  udiseCode: z.string().trim().regex(/^\d{11}$/, 'UDISE+ code has 11 digits').optional(),
  principalName: z.string().trim().min(2).max(80),
  safeguardingLeadName: z.string().trim().min(2).max(80),
  safeguardingLeadPhone: zIndianMobile,
  studentCount: z.number().int().min(1).max(20000).optional(),
  contactEmail: z.string().trim().email().optional(),
});

export const studentSchema = z.object({
  studentRef: z.string().trim().min(1).max(30),
  name: z.string().trim().min(2).max(80),
  classSection: z.string().trim().min(1).max(12),
  guardianPhone: zIndianMobile,
});

export const studentBulkSchema = z.object({ rows: z.array(studentSchema).min(1).max(500) });

/** Parses pasted rows: student ID, name, class-section, guardian mobile — separated by commas or tabs. */
export function parseStudentRows(text: string) {
  const ok: Array<z.infer<typeof studentSchema>> = [];
  const errors: Array<{ line: number; message: string }> = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line || /^student\s*id/i.test(line)) return;
    const [studentRef, name, classSection, guardianPhone] = line.split(/\t|,/).map((s) => s.trim());
    const r = studentSchema.safeParse({ studentRef, name, classSection, guardianPhone });
    if (r.success) ok.push(r.data);
    else errors.push({ line: i + 1, message: r.error.issues[0]?.message ?? 'Invalid row' });
  });
  return { ok, errors };
}

export const ENROLMENT_STATUSES = ['INVITED', 'LINKED', 'DECLINED', 'WITHDRAWN'] as const;
export type EnrolmentStatus = (typeof ENROLMENT_STATUSES)[number];
export const ENROLMENT_STATUS_LABEL: Record<EnrolmentStatus, string> = { INVITED: 'Waiting for parent', LINKED: 'Linked by parent', DECLINED: 'Parent declined', WITHDRAWN: 'Withdrawn' };

export const CAMP_STATUSES = ['REQUESTED', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'DECLINED'] as const;
export type CampStatus = (typeof CAMP_STATUSES)[number];
export const CAMP_STATUS_LABEL: Record<CampStatus, string> = {
  REQUESTED: 'Waiting for provider', CONFIRMED: 'Confirmed', COMPLETED: 'Completed', CANCELLED: 'Cancelled', DECLINED: 'Provider declined',
};

export const campSchema = z.object({
  title: z.string().trim().min(3).max(120),
  date: z.coerce.date(),
  kinds: z.array(z.enum(SCREENING_KINDS)).min(1),
  classes: z.array(z.string().trim().min(1).max(12)).min(1).max(40),
  providerOrgId: z.string().min(1),
  notes: z.string().trim().max(500).optional(),
}).refine((v) => v.date.getTime() > Date.now() + 86_400_000, { message: 'Schedule at least a day ahead', path: ['date'] });

export const ATTENDANCE_STATUSES = ['PRESENT', 'ABSENT', 'EXCUSED'] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export const NOTICE_KINDS = ['GENERAL', 'CAMP', 'EVENT', 'HOLIDAY'] as const;
export const noticeSchema = z.object({
  title: z.string().trim().min(3).max(120),
  body: z.string().trim().min(3).max(2000),
  kind: z.enum(NOTICE_KINDS).default('GENERAL'),
  eventOn: z.coerce.date().optional(),
  classes: z.array(z.string().trim().min(1).max(12)).max(40).default([]),
});

export const SAFEGUARDING_CATEGORIES = ['PHYSICAL', 'EMOTIONAL', 'SEXUAL', 'NEGLECT', 'BULLYING', 'ONLINE', 'STAFF_CONDUCT', 'OTHER'] as const;
export type SafeguardingCategory = (typeof SAFEGUARDING_CATEGORIES)[number];
export const SAFEGUARDING_CATEGORY_LABEL: Record<SafeguardingCategory, string> = {
  PHYSICAL: 'Physical harm', EMOTIONAL: 'Emotional harm', SEXUAL: 'Sexual abuse or exploitation', NEGLECT: 'Neglect', BULLYING: 'Bullying', ONLINE: 'Online harm', STAFF_CONDUCT: 'Concern about an adult’s conduct', OTHER: 'Other',
};
export const SAFEGUARDING_STATUSES = ['OPEN', 'ACKNOWLEDGED', 'REFERRED', 'CLOSED'] as const;
export type SafeguardingStatus = (typeof SAFEGUARDING_STATUSES)[number];

export const safeguardingSchema = z.object({
  category: z.enum(SAFEGUARDING_CATEGORIES),
  description: z.string().trim().min(10).max(3000),
  childRef: z.string().trim().max(60).optional(),
  immediateDanger: z.boolean().default(false),
});

/** Sexual offences against children must be reported to police or the SJPU under POCSO s.19; HNW never decides that. */
export const MANDATORY_REPORT_CATEGORIES: SafeguardingCategory[] = ['SEXUAL'];

export const safeguardingUpdateSchema = z.object({
  status: z.enum(['ACKNOWLEDGED', 'REFERRED', 'CLOSED']),
  note: z.string().trim().min(3).max(1000),
  referredTo: z.string().trim().max(120).optional(),
});

export const SAFEGUARDING_HELP = 'If a child is in immediate danger, call 112. Childline (24×7): 1098. Sexual offences against children must be reported to the police or Special Juvenile Police Unit under the POCSO Act.';

/** Hides a count drawn from too few children, so no child can be singled out in a school report. */
export function schoolSuppress(count: number, groupSize: number): number | null {
  return groupSize < BSQUARE_LIMITS.minGroup ? null : count;
}

export function inviteExpiry(from: Date = new Date()): Date {
  return new Date(from.getTime() + BSQUARE_LIMITS.inviteDays * 86_400_000);
}
