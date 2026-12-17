import { z } from 'zod';

/**
 * Module 13 — Fitness & lifestyle. General wellness guidance for adults only: no diagnosis, no treatment,
 * no calorie prescriptions for medical conditions. Anything clinical is pointed to a doctor or dietitian.
 */

export const WELLNESS_LIMITS = { minAge: 18, logsPerDay: 10, maxWeeklyLossKg: 1, minTargetBmi: 18.5, challengeMax: 5 } as const;
const DAY = 86_400_000;

/* ------------------------------------------------------------------ readiness (PAR-Q style) */

/** Pre-activity questions modelled on the PAR-Q+ general health section. Any "yes" means check with a doctor first. */
export const READINESS_QUESTIONS = [
  { key: 'heart', text: 'Has a doctor ever said you have a heart condition or high blood pressure?' },
  { key: 'chestPain', text: 'Do you feel pain in your chest at rest, in daily activities, or when you exercise?' },
  { key: 'dizziness', text: 'Do you lose balance because of dizziness, or have you fainted in the last 12 months?' },
  { key: 'chronic', text: 'Have you been diagnosed with another long-term condition, such as diabetes, asthma or kidney disease?' },
  { key: 'medication', text: 'Are you taking prescribed medicine for a long-term condition?' },
  { key: 'joints', text: 'Do you have a bone, joint or soft-tissue problem that could get worse with more activity?' },
  { key: 'pregnancy', text: 'Are you pregnant or have you given birth in the last 6 months?' },
  { key: 'supervised', text: 'Has a doctor said you should only do medically supervised activity?' },
] as const;
export type ReadinessKey = (typeof READINESS_QUESTIONS)[number]['key'];

export const ACTIVITY_LEVELS = ['SEDENTARY', 'LIGHT', 'MODERATE', 'ACTIVE'] as const;
export type ActivityLevel = (typeof ACTIVITY_LEVELS)[number];
export const ACTIVITY_LEVEL_LABEL: Record<ActivityLevel, string> = {
  SEDENTARY: 'Mostly sitting, little planned exercise', LIGHT: 'Some walking, under 75 minutes a week', MODERATE: '75–150 minutes of activity a week', ACTIVE: 'More than 150 minutes a week',
};
export const FITNESS_GOALS = ['GENERAL', 'WEIGHT', 'STRENGTH', 'STAMINA', 'FLEXIBILITY'] as const;
export type FitnessGoal = (typeof FITNESS_GOALS)[number];
export const FITNESS_GOAL_LABEL: Record<FitnessGoal, string> = { GENERAL: 'Feel healthier overall', WEIGHT: 'Reach a healthy weight', STRENGTH: 'Build strength', STAMINA: 'Build stamina', FLEXIBILITY: 'Move more freely' };
export const DIET_PREFERENCES = ['VEG', 'EGG', 'NON_VEG', 'VEGAN', 'JAIN'] as const;
export type DietPreference = (typeof DIET_PREFERENCES)[number];
export const DIET_LABEL: Record<DietPreference, string> = { VEG: 'Vegetarian', EGG: 'Eggetarian', NON_VEG: 'Non-vegetarian', VEGAN: 'Vegan', JAIN: 'Jain' };

export const assessmentSchema = z.object({
  heightCm: z.number().min(120).max(230),
  weightKg: z.number().min(30).max(250),
  activityLevel: z.enum(ACTIVITY_LEVELS),
  goal: z.enum(FITNESS_GOALS),
  diet: z.enum(DIET_PREFERENCES).default('VEG'),
  answers: z.record(z.enum(READINESS_QUESTIONS.map((q) => q.key) as [ReadinessKey, ...ReadinessKey[]]), z.boolean()),
  restingPulse: z.number().int().min(35).max(140).optional(),
  pushUps: z.number().int().min(0).max(200).optional(),
  walkMinutes: z.number().min(5).max(60).optional(),
});
export type AssessmentInput = z.infer<typeof assessmentSchema>;

/** CLEARED: build up as planned. DOCTOR_FIRST: light activity only until a doctor agrees. */
export function readiness(answers: Partial<Record<ReadinessKey, boolean>>) {
  const flagged = READINESS_QUESTIONS.filter((q) => answers[q.key]).map((q) => q.key);
  return { status: flagged.length ? ('DOCTOR_FIRST' as const) : ('CLEARED' as const), flagged };
}

/* ------------------------------------------------------------------ BMI (Asian cut-offs) */

export const BMI_BANDS = ['UNDER', 'NORMAL', 'OVER', 'OBESE'] as const;
export type BmiBand = (typeof BMI_BANDS)[number];
/** WHO expert consultation (2004) and Indian consensus guidelines (2009) use lower cut-offs for Asian adults. */
export const BMI_BAND_LABEL: Record<BmiBand, string> = { UNDER: 'Below 18.5', NORMAL: '18.5–22.9', OVER: '23–24.9', OBESE: '25 and above' };
export const BMI_NOTE = 'BMI is a screening number for adults, read with Asian cut-offs. It doesn’t measure body fat or health on its own; a doctor looks at the whole picture.';

export function bmiValue(heightCm: number, weightKg: number) {
  const m = heightCm / 100;
  return Math.round((weightKg / (m * m)) * 10) / 10;
}
export function bmiBand(bmi: number): BmiBand {
  return bmi < 18.5 ? 'UNDER' : bmi < 23 ? 'NORMAL' : bmi < 25 ? 'OVER' : 'OBESE';
}
/** Waist above 90 cm (men) or 80 cm (women) is the Indian consensus marker of abdominal obesity. */
export function waistFlag(waistCm: number | null | undefined, sex: string | null | undefined) {
  if (!waistCm || !sex) return false;
  return sex === 'MALE' ? waistCm > 90 : sex === 'FEMALE' ? waistCm > 80 : false;
}

export const measurementSchema = z.object({
  measuredOn: z.coerce.date(),
  weightKg: z.number().min(30).max(250),
  waistCm: z.number().min(40).max(200).optional(),
}).refine((v) => v.measuredOn.getTime() <= Date.now() + DAY / 2, { message: 'Date can’t be in the future', path: ['measuredOn'] });

/* ------------------------------------------------------------------ weight goal */

export const weightGoalSchema = z.object({
  targetKg: z.number().min(30).max(250),
  targetDate: z.coerce.date(),
});

/** Checks a target is safe: no faster than 1 kg a week and not below a BMI of 18.5. Returns null when fine. */
export function weightGoalProblem(heightCm: number, currentKg: number, targetKg: number, targetDate: Date, now = new Date()) {
  const weeks = (targetDate.getTime() - now.getTime()) / (7 * DAY);
  if (weeks < 2) return 'Pick a date at least two weeks away.';
  if (bmiValue(heightCm, targetKg) < WELLNESS_LIMITS.minTargetBmi) return 'That target is below a healthy weight for your height. Please talk to a doctor or dietitian.';
  const rate = Math.abs(currentKg - targetKg) / weeks;
  if (rate > WELLNESS_LIMITS.maxWeeklyLossKg) return `That needs ${rate.toFixed(1)} kg a week. A safe pace is up to ${WELLNESS_LIMITS.maxWeeklyLossKg} kg a week; choose a later date.`;
  return null;
}

/* ------------------------------------------------------------------ fitness plan */

export const WORKOUT_TYPES = ['WALK', 'RUN', 'CYCLE', 'YOGA', 'STRENGTH', 'SWIM', 'SPORT', 'DANCE', 'OTHER'] as const;
export type WorkoutType = (typeof WORKOUT_TYPES)[number];
export const WORKOUT_LABEL: Record<WorkoutType, string> = { WALK: 'Brisk walk', RUN: 'Run', CYCLE: 'Cycling', YOGA: 'Yoga', STRENGTH: 'Strength', SWIM: 'Swimming', SPORT: 'Sport', DANCE: 'Dance', OTHER: 'Other' };
export const INTENSITIES = ['LIGHT', 'MODERATE', 'VIGOROUS'] as const;
export type Intensity = (typeof INTENSITIES)[number];
export const INTENSITY_LABEL: Record<Intensity, string> = { LIGHT: 'Light — easy to talk and sing', MODERATE: 'Moderate — can talk, not sing', VIGOROUS: 'Vigorous — only a few words' };

export const workoutSchema = z.object({
  loggedOn: z.coerce.date(),
  type: z.enum(WORKOUT_TYPES),
  minutes: z.number().int().min(5).max(300),
  intensity: z.enum(INTENSITIES),
  steps: z.number().int().min(0).max(80_000).optional(),
  note: z.string().trim().max(200).optional(),
});

/** WHO 2020: 150–300 minutes of moderate activity a week; vigorous minutes count double. */
export const WEEKLY_TARGET_MINUTES = 150;
export function activeMinutes(logs: Array<{ minutes: number; intensity: Intensity | string }>) {
  return logs.reduce((a, l) => a + (l.intensity === 'VIGOROUS' ? l.minutes * 2 : l.intensity === 'MODERATE' ? l.minutes : 0), 0);
}

export interface PlanDay { day: string; focus: string; type: WorkoutType | 'REST'; minutes: number; intensity: Intensity | null; how: string }
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * A simple, conservative weekly plan built from the assessment. Not a prescription: anyone with a "yes"
 * on the readiness questions gets light activity only until a doctor agrees.
 */
export function buildPlan(level: ActivityLevel, goal: FitnessGoal, status: 'CLEARED' | 'DOCTOR_FIRST'): { weeklyMinutes: number; days: PlanDay[]; note: string } {
  if (status === 'DOCTOR_FIRST') {
    const days = DAYS.map((day, i): PlanDay => (i % 2 === 0
      ? { day, focus: 'Gentle movement', type: 'WALK', minutes: 10, intensity: 'LIGHT', how: 'Easy-paced walk. Stop if you feel chest pain, breathlessness or dizziness.' }
      : { day, focus: 'Rest', type: 'REST', minutes: 0, intensity: null, how: 'Rest, or light stretching.' }));
    return { weeklyMinutes: 40, days, note: 'Light activity only until a doctor confirms what’s right for you. Book a consultation and share this plan.' };
  }
  const base = { SEDENTARY: 15, LIGHT: 20, MODERATE: 30, ACTIVE: 40 }[level];
  const main: WorkoutType = goal === 'STRENGTH' ? 'STRENGTH' : goal === 'FLEXIBILITY' ? 'YOGA' : goal === 'STAMINA' ? (level === 'ACTIVE' ? 'RUN' : 'CYCLE') : 'WALK';
  const intensity: Intensity = level === 'SEDENTARY' ? 'LIGHT' : level === 'ACTIVE' ? 'VIGOROUS' : 'MODERATE';
  const how: Record<WorkoutType | 'REST', string> = {
    WALK: 'Brisk pace — you can talk but not sing. Warm up and cool down for 3 minutes each.',
    RUN: 'Easy run with walking breaks as needed. Keep most of it conversational.',
    CYCLE: 'Steady cycling, outdoors or stationary, at a pace you can keep.',
    YOGA: 'Sun salutations and standing poses; breathe slowly and don’t force stretches.',
    STRENGTH: 'Body-weight squats, wall or knee push-ups, lunges and planks: 2–3 sets of 8–12.',
    SWIM: 'Easy laps with rests.', SPORT: 'Any sport you enjoy.', DANCE: 'Upbeat music, keep moving.', OTHER: 'Any activity you enjoy.', REST: 'Rest or a gentle walk.',
  };
  const pattern: Array<[WorkoutType | 'REST', string]> = [[main, 'Main session'], ['STRENGTH', 'Strength (twice a week)'], [main, 'Main session'], ['YOGA', 'Mobility'], [main, 'Main session'], ['STRENGTH', 'Strength (twice a week)'], ['REST', 'Rest']];
  const days = pattern.map(([type, focus], i): PlanDay => ({
    day: DAYS[i]!, focus, type, minutes: type === 'REST' ? 0 : type === 'YOGA' ? 20 : base, intensity: type === 'REST' ? null : type === 'YOGA' ? 'LIGHT' : intensity, how: how[type],
  }));
  return { weeklyMinutes: days.reduce((a, d) => a + d.minutes, 0), days, note: 'Increase each session by about 5 minutes a week until you reach 150 minutes of moderate activity. Stop and seek care if you feel chest pain, faintness or severe breathlessness.' };
}

/* ------------------------------------------------------------------ nutrition */

export const NUTRITION_QUESTIONS = [
  { key: 'fruitVeg', text: 'Servings of fruit and vegetables on a usual day', options: [['0', 'None'], ['2', '1–2'], ['4', '3–4'], ['5', '5 or more']] },
  { key: 'wholeGrains', text: 'How often are your grains whole (atta, brown rice, millets, oats)?', options: [['0', 'Rarely'], ['1', 'Sometimes'], ['2', 'Mostly']] },
  { key: 'protein', text: 'Dal, legumes, paneer, curd, eggs, fish or meat in your meals', options: [['0', 'Rarely'], ['1', 'Once a day'], ['2', 'Most meals']] },
  { key: 'sugaryDrinks', text: 'Sugary drinks, packaged juice or sweetened tea/coffee per day', options: [['0', 'None'], ['1', 'One'], ['3', 'Two or more']] },
  { key: 'friedSnacks', text: 'Fried or packaged snacks per week', options: [['0', 'Rarely'], ['3', '2–4 times'], ['6', '5 or more']] },
  { key: 'water', text: 'Glasses of water per day', options: [['3', 'Under 4'], ['6', '4–7'], ['8', '8 or more']] },
  { key: 'skipMeals', text: 'Do you skip breakfast or other meals?', options: [['0', 'Rarely'], ['1', 'Sometimes'], ['2', 'Often']] },
] as const;
export type NutritionKey = (typeof NUTRITION_QUESTIONS)[number]['key'];
export const nutritionSchema = z.object({ answers: z.record(z.string(), z.coerce.number().int().min(0).max(10)) });

/** Simple tips from the answers. No scores or calorie targets. */
export function nutritionTips(a: Partial<Record<NutritionKey, number>>) {
  const tips: string[] = [];
  if ((a.fruitVeg ?? 0) < 5) tips.push('Aim for 5 servings of fruit and vegetables a day — add one to each meal and keep fruit handy for snacks.');
  if ((a.wholeGrains ?? 0) < 2) tips.push('Swap some refined grains for whole wheat, brown rice or millets like ragi and jowar.');
  if ((a.protein ?? 0) < 2) tips.push('Include a protein food — dal, chana, rajma, curd, paneer, eggs, fish or chicken — in most meals.');
  if ((a.sugaryDrinks ?? 0) > 0) tips.push('Cut down sugary drinks; try plain water, buttermilk or unsweetened lemon water.');
  if ((a.friedSnacks ?? 0) >= 3) tips.push('Keep fried and packaged snacks to once a week; roasted chana, sprouts or fruit are good swaps.');
  if ((a.water ?? 8) < 8) tips.push('Drink water through the day, more in hot weather and when active.');
  if ((a.skipMeals ?? 0) >= 1) tips.push('Regular meals, especially breakfast, help steady energy and appetite.');
  if (!tips.length) tips.push('You’re doing well. Keep variety in your plate and enjoy home-cooked meals.');
  return tips;
}

/** Sample day plans by diet. General healthy eating, not a therapeutic diet. */
export const MEAL_PLANS: Record<DietPreference, Array<{ meal: string; items: string }>> = {
  VEG: [{ meal: 'Breakfast', items: 'Vegetable poha or besan chilla, a bowl of curd, a fruit' }, { meal: 'Mid-morning', items: 'Buttermilk and a handful of roasted chana' }, { meal: 'Lunch', items: '2 multigrain rotis, dal, mixed vegetable sabzi, salad' }, { meal: 'Evening', items: 'Sprouts chaat or a fruit, tea without sugar' }, { meal: 'Dinner', items: 'Millet khichdi with vegetables, paneer bhurji (small), cucumber raita' }],
  EGG: [{ meal: 'Breakfast', items: '2-egg vegetable omelette, whole-wheat toast, a fruit' }, { meal: 'Mid-morning', items: 'Buttermilk and peanuts' }, { meal: 'Lunch', items: 'Brown rice or rotis, dal, palak sabzi, salad' }, { meal: 'Evening', items: 'Boiled egg or sprouts, green tea' }, { meal: 'Dinner', items: 'Rotis, egg curry with less oil, stir-fried vegetables' }],
  NON_VEG: [{ meal: 'Breakfast', items: 'Idli with sambar, a fruit' }, { meal: 'Mid-morning', items: 'Curd with seeds' }, { meal: 'Lunch', items: 'Rotis or rice, grilled fish or chicken curry, vegetables, salad' }, { meal: 'Evening', items: 'Roasted makhana, tea without sugar' }, { meal: 'Dinner', items: 'Dal, vegetable sabzi, 2 rotis' }],
  VEGAN: [{ meal: 'Breakfast', items: 'Ragi dosa with peanut chutney, a fruit' }, { meal: 'Mid-morning', items: 'Coconut water or soy milk, almonds' }, { meal: 'Lunch', items: 'Rotis, rajma or chole, mixed vegetables, salad' }, { meal: 'Evening', items: 'Sprouts salad' }, { meal: 'Dinner', items: 'Vegetable pulao with tofu, dal' }],
  JAIN: [{ meal: 'Breakfast', items: 'Moong dal chilla, a fruit' }, { meal: 'Mid-morning', items: 'Buttermilk, roasted makhana' }, { meal: 'Lunch', items: 'Rotis, dal, lauki or tinda sabzi, cabbage salad' }, { meal: 'Evening', items: 'Fruit chaat' }, { meal: 'Dinner (before sunset)', items: 'Jowar roti, kadhi, bhindi sabzi' }],
};

/* ------------------------------------------------------------------ sleep */

export const sleepSchema = z.object({
  sleptOn: z.coerce.date(),
  hours: z.number().min(0).max(16),
  quality: z.number().int().min(1).max(5),
  bedtime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
});
export const SLEEP_GUIDE = { min: 7, max: 9, note: 'Adults need 7–9 hours. Keep a regular bedtime, a dark quiet room, and screens off an hour before bed. Loud snoring with daytime sleepiness is worth discussing with a doctor.' };

/* ------------------------------------------------------------------ mental wellness */

/** PHQ-4 (Kroenke 2009): two anxiety (GAD-2) and two depression (PHQ-2) items, scored 0–3 over the last two weeks. */
export const PHQ4 = [
  { key: 'nervous', group: 'anxiety', text: 'Feeling nervous, anxious or on edge' },
  { key: 'worry', group: 'anxiety', text: 'Not being able to stop or control worrying' },
  { key: 'interest', group: 'mood', text: 'Little interest or pleasure in doing things' },
  { key: 'down', group: 'mood', text: 'Feeling down, depressed or hopeless' },
] as const;
export const PHQ_OPTIONS = [[0, 'Not at all'], [1, 'Several days'], [2, 'More than half the days'], [3, 'Nearly every day']] as const;
export const moodCheckSchema = z.object({
  answers: z.object({ nervous: z.number().int().min(0).max(3), worry: z.number().int().min(0).max(3), interest: z.number().int().min(0).max(3), down: z.number().int().min(0).max(3) }),
  /** Asked separately and always acted on, whatever the score. */
  selfHarm: z.boolean(),
});
export const CRISIS_HELP = 'If you are thinking about harming yourself, please reach out now: call Tele-MANAS on 14416 or 1-800-891-4416 (free, 24×7), or 112 in an emergency. You are not alone.';

export function phq4Result(a: { nervous: number; worry: number; interest: number; down: number }, selfHarm: boolean) {
  const anxiety = a.nervous + a.worry, mood = a.interest + a.down, total = anxiety + mood;
  const band = total >= 9 ? 'SEVERE' : total >= 6 ? 'MODERATE' : total >= 3 ? 'MILD' : 'NONE';
  return {
    total, anxiety, mood, band, crisis: selfHarm,
    followUp: selfHarm || anxiety >= 3 || mood >= 3,
    message: selfHarm ? CRISIS_HELP
      : anxiety >= 3 || mood >= 3 ? 'Your answers suggest it would help to talk to a professional. This short check isn’t a diagnosis; a counsellor or doctor can help you understand what’s going on.'
        : 'Thanks for checking in. Keep up what helps you — sleep, movement, time with people you trust — and check in again in two weeks.',
  };
}

export const moodLogSchema = z.object({ loggedOn: z.coerce.date(), mood: z.number().int().min(1).max(5), note: z.string().trim().max(500).optional() });
export const MOOD_LABEL = ['', 'Very low', 'Low', 'Okay', 'Good', 'Great'] as const;

export const MEDITATIONS = [
  { slug: 'box-breathing', title: 'Box breathing', minutes: 4, steps: ['Breathe in through your nose for 4 counts.', 'Hold for 4 counts.', 'Breathe out slowly for 4 counts.', 'Hold for 4 counts. Repeat.'] },
  { slug: 'body-scan', title: 'Body scan', minutes: 8, steps: ['Sit or lie comfortably and close your eyes.', 'Notice your feet, then slowly move your attention up through your body.', 'Where you find tension, breathe into it and let it soften.', 'Finish with three slow breaths.'] },
  { slug: 'anulom-vilom', title: 'Anulom vilom (alternate-nostril breathing)', minutes: 5, steps: ['Sit tall. Close the right nostril with your thumb and breathe in through the left.', 'Close the left nostril, open the right, and breathe out.', 'Breathe in through the right, switch, breathe out through the left.', 'Keep it gentle; stop if you feel light-headed.'] },
  { slug: 'gratitude', title: 'Three good things', minutes: 3, steps: ['Think of three things that went well today.', 'For each, notice why it went well.', 'Breathe slowly and let the feeling settle.'] },
] as const;
export const mindfulSchema = z.object({ slug: z.string().min(1).max(40), minutes: z.number().int().min(1).max(120) });

/* ------------------------------------------------------------------ challenges, wearables, offers */

export const CHALLENGE_METRICS = ['ACTIVE_MINUTES', 'STEPS', 'WORKOUT_DAYS', 'MINDFUL_MINUTES', 'SLEEP_NIGHTS'] as const;
export type ChallengeMetric = (typeof CHALLENGE_METRICS)[number];
export const CHALLENGE_METRIC_LABEL: Record<ChallengeMetric, string> = { ACTIVE_MINUTES: 'active minutes', STEPS: 'steps', WORKOUT_DAYS: 'days with a workout', MINDFUL_MINUTES: 'mindful minutes', SLEEP_NIGHTS: 'nights with 7+ hours’ sleep' };
export const challengeSchema = z.object({
  title: z.string().trim().min(3).max(100), description: z.string().trim().min(10).max(1000),
  metric: z.enum(CHALLENGE_METRICS), target: z.number().int().min(1).max(10_000_000),
  startsOn: z.coerce.date(), endsOn: z.coerce.date(),
}).refine((v) => v.endsOn > v.startsOn, { message: 'End after the start', path: ['endsOn'] });

export const WEARABLE_PROVIDERS = ['GOOGLE_HEALTH_CONNECT', 'APPLE_HEALTH', 'FITBIT', 'GARMIN', 'TEST_DEVICE'] as const;
export type WearableProvider = (typeof WEARABLE_PROVIDERS)[number];
export const WEARABLE_LABEL: Record<WearableProvider, string> = { GOOGLE_HEALTH_CONNECT: 'Health Connect (Android)', APPLE_HEALTH: 'Apple Health (iPhone)', FITBIT: 'Fitbit', GARMIN: 'Garmin Connect', TEST_DEVICE: 'Test device (sample data)' };
export const WEARABLE_SCOPES = ['STEPS', 'ACTIVITY', 'SLEEP', 'HEART_RATE'] as const;
export const wearableSchema = z.object({ provider: z.enum(WEARABLE_PROVIDERS), scopes: z.array(z.enum(WEARABLE_SCOPES)).min(1), consent: z.literal(true) });

export const OFFER_KINDS = ['RETREAT', 'HOTEL', 'SPA', 'GYM'] as const;
export type OfferKind = (typeof OFFER_KINDS)[number];
export const OFFER_KIND_LABEL: Record<OfferKind, string> = { RETREAT: 'Wellness retreat', HOTEL: 'Hotel stay', SPA: 'Spa & Ayurveda', GYM: 'Gym & studio' };
export const offerInterestSchema = z.object({ travelMonth: z.string().regex(/^\d{4}-\d{2}$/).optional(), guests: z.number().int().min(1).max(10).default(2), note: z.string().trim().max(300).optional(), contactConsent: z.literal(true) });

export function weekStart(d = new Date()) {
  const ist = new Date(d.getTime() + 5.5 * 3_600_000);
  const day = (ist.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() - day) - 5.5 * 3_600_000);
}
