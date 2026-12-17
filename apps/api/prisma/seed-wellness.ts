/**
 * Fitness & lifestyle and Community sample data (Modules 13 and 15). Every group, post, offer, challenge and log is
 * fictional and marked isDemo or tied to a demo account. Offers are not real partner deals and can't be booked.
 */
import type { PrismaClient } from '@prisma/client';
import { anonymousAlias } from '@hnw/validation';
import { createHash } from 'node:crypto';
import { encryptJson } from '../src/common/crypto';

const DOMAIN = 'hnw-demo.example';
const DAY = 86_400_000;
const day = (offset: number) => { const d = new Date(Date.now() + offset * DAY); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); };
const h = (s: string) => createHash('sha256').update(s).digest('hex');

const GROUPS = [
  ['morning-walkers', 'Morning walkers', 'FITNESS', 'Share routes, step counts and the small wins that keep you moving.', '/images/group-run.webp'],
  ['home-cooking', 'Healthy home cooking', 'NUTRITION', 'Everyday Indian recipes with more vegetables, whole grains and less oil.', '/images/healthy-bowl.webp'],
  ['calm-minds', 'Calm minds', 'MENTAL_WELLNESS', 'A gentle space to talk about stress, sleep and looking after your mind. Peer support, not therapy.', '/images/yoga-sunset.webp'],
  ['new-parents', 'New parents', 'PARENTING', 'Sleep, feeding and first milestones — share what worked for you.', '/images/kids-smiling.webp'],
  ['living-with-diabetes', 'Living with diabetes', 'CHRONIC_CARE', 'Day-to-day tips and encouragement. Medicine questions go to your doctor.', '/images/doctor-consult.webp'],
  ['caregivers-circle', 'Caregivers’ circle', 'CAREGIVERS', 'Support for people caring for a parent, partner or child.', '/images/family-generations.webp'],
] as const;
const RULES = ['Be kind and respectful.', 'Share experiences, not prescriptions — medicine questions go to a doctor.', 'No phone numbers, emails or selling.', 'In an emergency call 112; for mental health support call Tele-MANAS 14416.'];

const POSTS: Array<[string, number, string, string, boolean]> = [
  ['morning-walkers', 1, 'Hit 7,000 steps five days running', 'Started with 3,000 a day last month. Walking after dinner with my family made the difference — anyone else use the evening slot?', false],
  ['morning-walkers', 2, 'Best time to walk in Pune winter?', 'Mornings are foggy near the river. Do you prefer 7 am or after work?', false],
  ['home-cooking', 3, 'Ragi dosa that my kids actually eat', 'Half ragi, half rice batter, a little curd, rested overnight. Crisp edges and no complaints. Share your millet swaps!', false],
  ['home-cooking', 4, 'Low-oil tadka ideas?', 'Trying to cut oil without losing flavour. Dry-roasting spices first helps; what else works for you?', false],
  ['calm-minds', 5, 'Box breathing before meetings', 'Four counts in, hold, out, hold. Two minutes before a big call settles my nerves. Sharing in case it helps someone.', true],
  ['calm-minds', 6, 'Sleep has been rough lately', 'Work stress keeps me up. I’ve started keeping the phone outside the bedroom. Any other tips that helped you?', true],
  ['new-parents', 7, 'Four-month sleep regression survival', 'Taking turns with my partner for the late feed saved us. It does pass!', false],
  ['living-with-diabetes', 8, 'Swapping evening snacks', 'Roasted chana instead of biscuits has helped me feel fuller. My doctor reviews my readings every three months.', false],
  ['caregivers-circle', 9, 'Looking after Dad after his surgery', 'Learning to ask relatives for specific help (one meal, one hospital visit) made it manageable. How do you avoid burnout?', false],
];

export async function seedWellness(prisma: PrismaClient) {
  if (await prisma.communityGroup.count()) return { skipped: true };
  const members = await prisma.user.findMany({ where: { email: { in: Array.from({ length: 10 }, (_, i) => `member${i + 1}@${DOMAIN}`) } }, select: { id: true, email: true } });
  const me = await prisma.user.findUnique({ where: { email: `member@${DOMAIN}` }, select: { id: true } });
  const author = (n: number) => members[n % members.length]?.id ?? me!.id;

  const groupIds: Record<string, string> = {};
  for (const [slug, name, topic, description, image] of GROUPS) {
    const g = await prisma.communityGroup.create({ data: { slug, name: `${name} (Sample)`, topic, description, rules: RULES, image, isDemo: true } });
    groupIds[slug] = g.id;
    for (let i = 0; i < 4; i++) await prisma.groupMember.create({ data: { groupId: g.id, userId: author(i + slug.length) } }).catch(() => undefined);
  }
  if (me) await prisma.groupMember.create({ data: { groupId: groupIds['morning-walkers']!, userId: me.id } });

  let seq = 0;
  for (const [slug, n, title, body, anon] of POSTS) {
    seq++;
    const gid = groupIds[slug]!, uid = author(n);
    const p = await prisma.communityPost.create({ data: {
      code: `P${String(seq).padStart(6, '0')}`, groupId: gid, authorId: uid, anonymous: anon, alias: anon ? anonymousAlias(h(`${uid}:${gid}`)) : null,
      title, body, helpfulCount: (n * 3) % 7, commentCount: 1, isDemo: true, createdAt: new Date(Date.now() - (12 - n) * DAY),
    } });
    await prisma.communityComment.create({ data: { postId: p.id, authorId: author(n + 3), body: 'Thanks for sharing — this is really helpful.', isDemo: true, createdAt: new Date(Date.now() - (11 - n) * DAY) } });
  }
  await prisma.$executeRaw`INSERT INTO "Counter" ("key","value") VALUES ('community-post', ${seq}) ON CONFLICT ("key") DO UPDATE SET "value" = GREATEST("Counter"."value", ${seq})`;

  const challenges = [
    ['december-step-up', 'December step-up (Sample)', 'Walk 1,50,000 steps this month. Log walks or connect a device.', 'STEPS', 150000, -16, 14],
    ['150-active-minutes', '150 active minutes (Sample)', 'Reach the WHO weekly target of 150 active minutes — vigorous minutes count double.', 'ACTIVE_MINUTES', 150, -3, 4],
    ['mindful-fortnight', 'Mindful fortnight (Sample)', 'Spend 60 minutes on breathing or meditation over two weeks.', 'MINDFUL_MINUTES', 60, -5, 9],
    ['sleep-reset', 'Sleep reset (Sample)', 'Get 7 or more hours of sleep on 10 nights this month.', 'SLEEP_NIGHTS', 10, -16, 14],
  ] as const;
  for (const [slug, title, description, metric, target, s, e] of challenges) {
    const c = await prisma.wellnessChallenge.create({ data: { slug, title, description, metric, target, startsOn: day(s), endsOn: new Date(day(e).getTime() + DAY - 1), isDemo: true } });
    for (let i = 0; i < 3 + (target % 5); i++) await prisma.challengeParticipant.create({ data: { challengeId: c.id, userId: author(i) } }).catch(() => undefined);
  }

  const offers = [
    ['RETREAT', 'Sahyadri yoga retreat, 3 nights (Sample)', 'Sample Retreats', 'Lonavala', 'Daily yoga, sattvic meals and guided nature walks.', 18500, ['Members’ rate shown is illustrative', 'Daily yoga and meditation', 'Vegetarian meals'], '/images/yoga-sunset.webp'],
    ['RETREAT', 'Kerala Ayurveda wellness week (Sample)', 'Sample Ayurveda Resort', 'Kovalam', 'Seven days of wellness therapies, beach walks and healthy food.', 42000, ['Consultation with a registered Ayurveda practitioner', 'Not a medical treatment'], '/images/natural-care.webp'],
    ['HOTEL', 'Business hotel near hospitals (Sample)', 'Sample Hotels', 'Pune', 'Comfortable rooms for families accompanying a patient, near Pune’s major hospitals.', 3200, ['Early check-in on request', 'Shuttle to nearby hospitals'], '/images/hospital-reception.webp'],
    ['HOTEL', 'Hill-station family stay (Sample)', 'Sample Hill Resorts', 'Mahabaleshwar', 'Family rooms with walking trails and fresh, local food.', 5600, ['Kids stay free (illustrative)', 'Guided walks'], '/images/family-home.webp'],
    ['SPA', 'Ayurveda massage and steam (Sample)', 'Sample Wellness Spa', 'Mumbai', 'A 90-minute relaxation session.', 2800, ['Relaxation only — not therapy'], '/images/singing-bowl.webp'],
    ['GYM', '3-month gym and studio pass (Sample)', 'Sample Fitness Studios', 'Bengaluru', 'Gym floor, group classes and a fitness check-in with a trainer.', 6900, ['Trainer orientation', 'Group yoga and HIIT classes'], '/images/gym-dumbbells.webp'],
  ] as const;
  for (const [kind, title, partner, city, summary, priceFrom, perks, image] of offers) {
    await prisma.lifestyleOffer.create({ data: { slug: title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, ''), kind, title, partner, city, summary, priceFrom, perks: [...perks], image, isDemo: true } });
  }

  const opps = [
    ['bp-camp-volunteers', 'Blood pressure camp volunteers (Sample)', 'HNW Community (Sample)', 'Pune', 9, 'Help run registration, queues and awareness at a free screening camp.', ['REGISTRATION', 'LOGISTICS', 'MEDICAL', 'NURSING'], 12],
    ['blood-drive-helpers', 'Blood drive helpers (Sample)', 'Pune Sample Blood Centre', 'Pune', 16, 'Welcome donors, serve refreshments and help with the post-donation rest area.', ['BLOOD_DRIVE', 'REGISTRATION'], 8],
    ['school-awareness-talks', 'Healthy habits talks in schools (Sample)', 'HNW Community (Sample)', 'Mumbai', 23, 'Give short, fun talks on handwashing, sleep and screen time to Class 4–6 students.', ['AWARENESS', 'TRANSLATION'], 6],
  ] as const;
  for (const [slug, title, organiser, city, d, description, skills, slots] of opps) {
    await prisma.volunteerOpportunity.create({ data: { slug, title, organiser, city, startsAt: new Date(day(d).getTime() + 3.5 * 3_600_000), description, skills: [...skills], slots, isDemo: true } });
  }

  // The demo member's own wellness history.
  if (me && !(await prisma.wellnessProfile.findUnique({ where: { userId: me.id } }))) {
    await prisma.wellnessProfile.create({ data: {
      userId: me.id, heightCm: 172, activityLevel: 'LIGHT', goal: 'WEIGHT', diet: 'VEG', readiness: 'CLEARED',
      readinessCipher: encryptJson({ answers: {}, flagged: [] }), fitnessCipher: encryptJson({ restingPulse: 76, pushUps: 12, walkMinutes: 20 }),
      targetKg: 72, targetDate: day(120), assessedAt: day(-60),
    } });
    const weights = [79.4, 78.9, 78.6, 78.1, 77.8, 77.2, 76.9, 76.5];
    for (let i = 0; i < weights.length; i++) await prisma.bodyMeasurement.create({ data: { userId: me.id, measuredOn: day(-56 + i * 8), weightKg: weights[i]!, waistCm: 92 - i * 0.6, createdAt: day(-56 + i * 8) } });
    const types = ['WALK', 'YOGA', 'WALK', 'STRENGTH', 'CYCLE'] as const;
    for (let i = 1; i <= 40; i++) {
      if (i % 3 === 0) continue;
      const t = types[i % types.length]!;
      await prisma.workoutLog.create({ data: { userId: me.id, loggedOn: day(-i), type: t, minutes: 20 + (i % 4) * 8, intensity: t === 'YOGA' ? 'LIGHT' : i % 5 === 0 ? 'VIGOROUS' : 'MODERATE', steps: t === 'WALK' ? 4200 + (i * 431) % 3800 : null, createdAt: day(-i) } });
    }
    for (let i = 1; i <= 14; i++) await prisma.sleepLog.create({ data: { userId: me.id, sleptOn: day(-i), hours: 6 + ((i * 5) % 7) / 2, quality: 2 + (i % 4), bedtime: i % 2 ? '23:15' : '22:40', createdAt: day(-i) } });
    for (let i = 1; i <= 10; i++) await prisma.moodEntry.create({ data: { userId: me.id, kind: 'MOOD', loggedOn: day(-i * 2), mood: 3 + (i % 3), createdAt: day(-i * 2) } });
    for (let i = 1; i <= 4; i++) await prisma.mindfulSession.create({ data: { userId: me.id, slug: i % 2 ? 'box-breathing' : 'body-scan', minutes: i % 2 ? 4 : 8, createdAt: day(-i) } });
    const step = await prisma.wellnessChallenge.findUnique({ where: { slug: 'december-step-up' } });
    if (step) await prisma.challengeParticipant.create({ data: { challengeId: step.id, userId: me.id } }).catch(() => undefined);
  }
  return { groups: GROUPS.length, posts: POSTS.length, challenges: challenges.length, offers: offers.length, opportunities: opps.length };
}
