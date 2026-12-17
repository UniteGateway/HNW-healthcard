import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import {
  CHALLENGE_METRIC_LABEL,
  MEDITATIONS,
  SLEEP_GUIDE,
  WEEKLY_TARGET_MINUTES,
  WELLNESS_LIMITS,
  activeMinutes,
  assessmentSchema,
  bmiBand,
  bmiValue,
  buildPlan,
  challengeSchema,
  measurementSchema,
  mindfulSchema,
  moodCheckSchema,
  moodLogSchema,
  nutritionSchema,
  nutritionTips,
  offerInterestSchema,
  phq4Result,
  readiness,
  sleepSchema,
  waistFlag,
  wearableSchema,
  weekStart,
  weightGoalProblem,
  weightGoalSchema,
  workoutSchema,
  type ActivityLevel,
  type ChallengeMetric,
  type FitnessGoal,
} from '@hnw/validation';
import { PrismaService } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { NotificationsService } from '../common/notifications.service';
import { decryptJson, encryptJson } from '../common/crypto';
import type { AuthUser } from '../common/auth.decorators';

const DAY = 86_400_000;
const dayOf = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

@Injectable()
export class WellnessService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly notify: NotificationsService) {}

  /** Wellness tools are for adults; children's wellness lives in BSquare with a parent. */
  private async adult(user: AuthUser) {
    const u = await this.prisma.user.findUnique({ where: { id: user.id }, select: { dateOfBirth: true, sex: true } });
    if (u?.dateOfBirth && Date.now() - u.dateOfBirth.getTime() < WELLNESS_LIMITS.minAge * 365.25 * DAY) throw new ForbiddenException('Wellness tools are for adults. For children, use BSquare with a parent.');
    return u;
  }

  private async dailyLimit(model: 'workoutLog' | 'bodyMeasurement' | 'sleepLog' | 'moodEntry' | 'mindfulSession', userId: string) {
    const n = await (this.prisma[model] as unknown as { count: (a: object) => Promise<number> }).count({ where: { userId, createdAt: { gte: new Date(Date.now() - DAY) } } });
    if (n >= WELLNESS_LIMITS.logsPerDay * 2) throw new ConflictException('That’s a lot of entries for one day. Try again tomorrow.');
  }

  /* ------------------------------ dashboard ------------------------------ */
  async dashboard(user: AuthUser) {
    const since = weekStart();
    const [profile, lastWeight, week, sleep, mood, mindful, challenges, wearables] = await Promise.all([
      this.prisma.wellnessProfile.findUnique({ where: { userId: user.id } }),
      this.prisma.bodyMeasurement.findFirst({ where: { userId: user.id }, orderBy: { measuredOn: 'desc' } }),
      this.prisma.workoutLog.findMany({ where: { userId: user.id, loggedOn: { gte: since } } }),
      this.prisma.sleepLog.findMany({ where: { userId: user.id, sleptOn: { gte: new Date(Date.now() - 7 * DAY) } }, orderBy: { sleptOn: 'desc' } }),
      this.prisma.moodEntry.findFirst({ where: { userId: user.id, kind: 'MOOD' }, orderBy: { loggedOn: 'desc' }, select: { mood: true, loggedOn: true } }),
      this.prisma.mindfulSession.aggregate({ where: { userId: user.id, createdAt: { gte: since } }, _sum: { minutes: true } }),
      this.prisma.challengeParticipant.count({ where: { userId: user.id, leftAt: null, challenge: { status: 'ACTIVE' } } }),
      this.prisma.wearableLink.count({ where: { userId: user.id, status: 'CONNECTED' } }),
    ]);
    const bmi = profile && lastWeight ? bmiValue(profile.heightCm, lastWeight.weightKg) : null;
    const avgSleep = sleep.length ? Math.round((sleep.reduce((a, s) => a + s.hours, 0) / sleep.length) * 10) / 10 : null;
    return {
      assessed: !!profile, readiness: profile?.readiness ?? null, goal: profile?.goal ?? null,
      activeMinutes: activeMinutes(week), weeklyTarget: WEEKLY_TARGET_MINUTES, workouts: week.length,
      steps: week.reduce((a, w) => a + (w.steps ?? 0), 0),
      weightKg: lastWeight?.weightKg ?? null, bmi, bmiBand: bmi ? bmiBand(bmi) : null,
      avgSleep, sleepNights: sleep.length, lastMood: mood, mindfulMinutes: mindful._sum.minutes ?? 0,
      challenges, wearables,
    };
  }

  /* ------------------------------ assessment & plan ------------------------------ */
  async assess(user: AuthUser, a: z.infer<typeof assessmentSchema>) {
    await this.adult(user);
    const r = readiness(a.answers);
    const data = {
      heightCm: a.heightCm, activityLevel: a.activityLevel, goal: a.goal, diet: a.diet, readiness: r.status,
      readinessCipher: encryptJson({ answers: a.answers, flagged: r.flagged }),
      fitnessCipher: encryptJson({ restingPulse: a.restingPulse ?? null, pushUps: a.pushUps ?? null, walkMinutes: a.walkMinutes ?? null }),
      assessedAt: new Date(),
    };
    await this.prisma.$transaction(async (tx) => {
      await tx.wellnessProfile.upsert({ where: { userId: user.id }, create: { userId: user.id, ...data }, update: data });
      const today = dayOf(new Date());
      const has = await tx.bodyMeasurement.findFirst({ where: { userId: user.id, measuredOn: today } });
      if (has) await tx.bodyMeasurement.update({ where: { id: has.id }, data: { weightKg: a.weightKg } });
      else await tx.bodyMeasurement.create({ data: { userId: user.id, measuredOn: today, weightKg: a.weightKg } });
    });
    const bmi = bmiValue(a.heightCm, a.weightKg);
    return { readiness: r, bmi, bmiBand: bmiBand(bmi), plan: buildPlan(a.activityLevel, a.goal, r.status) };
  }

  async profile(user: AuthUser) {
    const p = await this.prisma.wellnessProfile.findUnique({ where: { userId: user.id } });
    if (!p) return null;
    const r = decryptJson<{ answers: Record<string, boolean>; flagged: string[] }>(p.readinessCipher);
    const f = p.fitnessCipher ? decryptJson<Record<string, number | null>>(p.fitnessCipher) : {};
    const n = p.nutritionCipher ? decryptJson<{ answers: Record<string, number>; at: string }>(p.nutritionCipher) : null;
    const last = await this.prisma.bodyMeasurement.findFirst({ where: { userId: user.id }, orderBy: { measuredOn: 'desc' } });
    return {
      heightCm: p.heightCm, activityLevel: p.activityLevel, goal: p.goal, diet: p.diet, readiness: p.readiness, flagged: r.flagged, answers: r.answers,
      fitness: f, nutrition: n, assessedAt: p.assessedAt, weightKg: last?.weightKg ?? null, targetKg: p.targetKg, targetDate: p.targetDate,
    };
  }

  async plan(user: AuthUser) {
    const p = await this.prisma.wellnessProfile.findUnique({ where: { userId: user.id } });
    if (!p) return null;
    const plan = buildPlan(p.activityLevel as ActivityLevel, p.goal as FitnessGoal, p.readiness as 'CLEARED' | 'DOCTOR_FIRST');
    const week = await this.prisma.workoutLog.findMany({ where: { userId: user.id, loggedOn: { gte: weekStart() } } });
    return { ...plan, readiness: p.readiness, goal: p.goal, level: p.activityLevel, done: activeMinutes(week), target: WEEKLY_TARGET_MINUTES };
  }

  /* ------------------------------ logs ------------------------------ */
  async workouts(user: AuthUser) {
    const rows = await this.prisma.workoutLog.findMany({ where: { userId: user.id }, orderBy: [{ loggedOn: 'desc' }, { createdAt: 'desc' }], take: 120 });
    const weeks: Array<{ week: string; minutes: number }> = [];
    for (let i = 7; i >= 0; i--) {
      const s = new Date(weekStart().getTime() - i * 7 * DAY), e = new Date(s.getTime() + 7 * DAY);
      weeks.push({ week: s.toISOString().slice(0, 10), minutes: activeMinutes(rows.filter((r) => r.loggedOn >= s && r.loggedOn < e)) });
    }
    return { items: rows, weeks, target: WEEKLY_TARGET_MINUTES };
  }

  async addWorkout(user: AuthUser, w: z.infer<typeof workoutSchema>) {
    await this.adult(user);
    if (w.loggedOn.getTime() > Date.now() + DAY / 2) throw new BadRequestException('The date can’t be in the future');
    await this.dailyLimit('workoutLog', user.id);
    return this.prisma.workoutLog.create({ data: { userId: user.id, loggedOn: dayOf(w.loggedOn), type: w.type, minutes: w.minutes, intensity: w.intensity, steps: w.steps ?? null, note: w.note ?? null } });
  }

  async removeWorkout(user: AuthUser, id: string) {
    const r = await this.prisma.workoutLog.deleteMany({ where: { id, userId: user.id } });
    if (!r.count) throw new NotFoundException('Not found');
    return { ok: true };
  }

  async measurements(user: AuthUser) {
    const [p, u, rows] = await Promise.all([
      this.prisma.wellnessProfile.findUnique({ where: { userId: user.id } }),
      this.prisma.user.findUnique({ where: { id: user.id }, select: { sex: true } }),
      this.prisma.bodyMeasurement.findMany({ where: { userId: user.id }, orderBy: { measuredOn: 'asc' }, take: 200 }),
    ]);
    const items = rows.map((r) => {
      const bmi = p ? bmiValue(p.heightCm, r.weightKg) : null;
      return { id: r.id, measuredOn: r.measuredOn, weightKg: r.weightKg, waistCm: r.waistCm, source: r.source, bmi, band: bmi ? bmiBand(bmi) : null, waistHigh: waistFlag(r.waistCm, u?.sex) };
    });
    return { heightCm: p?.heightCm ?? null, items, targetKg: p?.targetKg ?? null, targetDate: p?.targetDate ?? null };
  }

  async addMeasurement(user: AuthUser, m: z.infer<typeof measurementSchema>) {
    await this.adult(user);
    await this.dailyLimit('bodyMeasurement', user.id);
    const on = dayOf(m.measuredOn);
    const prev = await this.prisma.bodyMeasurement.findFirst({ where: { userId: user.id, measuredOn: { lt: on } }, orderBy: { measuredOn: 'desc' } });
    // A change of more than 3 kg a day is almost always a typing slip.
    if (prev && Math.abs(prev.weightKg - m.weightKg) / Math.max(1, (on.getTime() - prev.measuredOn.getTime()) / DAY) > 3) throw new BadRequestException(`That’s a big change from ${prev.weightKg} kg. Please check the number.`);
    const has = await this.prisma.bodyMeasurement.findFirst({ where: { userId: user.id, measuredOn: on } });
    if (has) return this.prisma.bodyMeasurement.update({ where: { id: has.id }, data: { weightKg: m.weightKg, waistCm: m.waistCm ?? null } });
    return this.prisma.bodyMeasurement.create({ data: { userId: user.id, measuredOn: on, weightKg: m.weightKg, waistCm: m.waistCm ?? null } });
  }

  async removeMeasurement(user: AuthUser, id: string) {
    const r = await this.prisma.bodyMeasurement.deleteMany({ where: { id, userId: user.id } });
    if (!r.count) throw new NotFoundException('Not found');
    return { ok: true };
  }

  async setGoal(user: AuthUser, g: z.infer<typeof weightGoalSchema>) {
    const p = await this.prisma.wellnessProfile.findUnique({ where: { userId: user.id } });
    if (!p) throw new BadRequestException('Do the fitness assessment first so we know your height');
    const last = await this.prisma.bodyMeasurement.findFirst({ where: { userId: user.id }, orderBy: { measuredOn: 'desc' } });
    if (!last) throw new BadRequestException('Add your current weight first');
    const problem = weightGoalProblem(p.heightCm, last.weightKg, g.targetKg, g.targetDate);
    if (problem) throw new BadRequestException(problem);
    await this.prisma.wellnessProfile.update({ where: { userId: user.id }, data: { targetKg: g.targetKg, targetDate: g.targetDate } });
    return { ok: true };
  }

  async clearGoal(user: AuthUser) {
    await this.prisma.wellnessProfile.updateMany({ where: { userId: user.id }, data: { targetKg: null, targetDate: null } });
    return { ok: true };
  }

  async nutrition(user: AuthUser, n: z.infer<typeof nutritionSchema>) {
    const p = await this.prisma.wellnessProfile.findUnique({ where: { userId: user.id } });
    if (!p) throw new BadRequestException('Do the fitness assessment first');
    await this.prisma.wellnessProfile.update({ where: { userId: user.id }, data: { nutritionCipher: encryptJson({ answers: n.answers, at: new Date().toISOString() }) } });
    return { tips: nutritionTips(n.answers) };
  }

  async setDiet(user: AuthUser, diet: string) {
    const r = await this.prisma.wellnessProfile.updateMany({ where: { userId: user.id }, data: { diet } });
    if (!r.count) throw new BadRequestException('Do the fitness assessment first');
    return { ok: true };
  }

  async sleep(user: AuthUser) {
    const items = await this.prisma.sleepLog.findMany({ where: { userId: user.id }, orderBy: { sleptOn: 'desc' }, take: 60 });
    const last14 = items.filter((s) => s.sleptOn.getTime() > Date.now() - 14 * DAY);
    return {
      items, guide: SLEEP_GUIDE,
      avg: last14.length ? Math.round((last14.reduce((a, s) => a + s.hours, 0) / last14.length) * 10) / 10 : null,
      inRange: last14.filter((s) => s.hours >= SLEEP_GUIDE.min && s.hours <= SLEEP_GUIDE.max).length, nights: last14.length,
    };
  }

  async addSleep(user: AuthUser, s: z.infer<typeof sleepSchema>) {
    await this.adult(user);
    if (s.sleptOn.getTime() > Date.now() + DAY / 2) throw new BadRequestException('The date can’t be in the future');
    await this.dailyLimit('sleepLog', user.id);
    const on = dayOf(s.sleptOn);
    return this.prisma.sleepLog.upsert({
      where: { userId_sleptOn_source: { userId: user.id, sleptOn: on, source: 'MANUAL' } },
      create: { userId: user.id, sleptOn: on, hours: s.hours, quality: s.quality, bedtime: s.bedtime ?? null },
      update: { hours: s.hours, quality: s.quality, bedtime: s.bedtime ?? null },
    });
  }

  /* ------------------------------ mental wellness ------------------------------ */
  async mood(user: AuthUser) {
    const rows = await this.prisma.moodEntry.findMany({ where: { userId: user.id }, orderBy: { loggedOn: 'desc' }, take: 60 });
    return rows.map((r) => {
      const d = r.dataCipher ? decryptJson<{ note?: string; answers?: Record<string, number> }>(r.dataCipher) : {};
      return { id: r.id, kind: r.kind, loggedOn: r.loggedOn, mood: r.mood, score: r.score, band: r.band, crisis: r.crisis, note: d.note ?? null };
    });
  }

  async logMood(user: AuthUser, m: z.infer<typeof moodLogSchema>) {
    await this.adult(user);
    await this.dailyLimit('moodEntry', user.id);
    return this.prisma.moodEntry.create({ data: { userId: user.id, kind: 'MOOD', loggedOn: dayOf(m.loggedOn), mood: m.mood, dataCipher: m.note ? encryptJson({ note: m.note }) : null } });
  }

  /** PHQ-4 self-check. Stored encrypted and visible only to the member. Not a diagnosis; never shared. */
  async moodCheck(user: AuthUser, c: z.infer<typeof moodCheckSchema>) {
    await this.adult(user);
    await this.dailyLimit('moodEntry', user.id);
    const r = phq4Result(c.answers, c.selfHarm);
    await this.prisma.moodEntry.create({ data: { userId: user.id, kind: 'PHQ4', loggedOn: dayOf(new Date()), score: r.total, band: r.band, crisis: r.crisis, dataCipher: encryptJson({ answers: c.answers, selfHarm: c.selfHarm }) } });
    return r;
  }

  async addMindful(user: AuthUser, m: z.infer<typeof mindfulSchema>) {
    if (!MEDITATIONS.some((x) => x.slug === m.slug)) throw new NotFoundException('Unknown session');
    await this.dailyLimit('mindfulSession', user.id);
    return this.prisma.mindfulSession.create({ data: { userId: user.id, slug: m.slug, minutes: m.minutes } });
  }

  async mindful(user: AuthUser) {
    const rows = await this.prisma.mindfulSession.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 30 });
    const week = rows.filter((r) => r.createdAt >= weekStart()).reduce((a, r) => a + r.minutes, 0);
    return { items: rows, weekMinutes: week, total: rows.length };
  }

  /* ------------------------------ wearables (test adapter) ------------------------------ */
  async wearables(user: AuthUser) {
    return this.prisma.wearableLink.findMany({ where: { userId: user.id }, orderBy: { connectedAt: 'desc' } });
  }

  async connect(user: AuthUser, w: z.infer<typeof wearableSchema>) {
    await this.adult(user);
    if (w.provider !== 'TEST_DEVICE') throw new BadRequestException('This app isn’t connected yet. HNW will add it once the partner integration is approved; the test device shows how it works.');
    const row = await this.prisma.wearableLink.upsert({
      where: { userId_provider: { userId: user.id, provider: w.provider } },
      create: { userId: user.id, provider: w.provider, scopes: w.scopes },
      update: { scopes: w.scopes, status: 'CONNECTED', disconnectedAt: null, connectedAt: new Date() },
    });
    await this.prisma.consentRecord.create({ data: { userId: user.id, purpose: 'WEARABLE_DATA', version: '2026-12', granted: true, source: `wearable:${w.provider}` } }).catch(() => undefined);
    await this.audit.log({ actorUserId: user.id, action: 'wellness.wearable_connected', entityType: 'WearableLink', entityId: row.id, metadata: { provider: w.provider, scopes: w.scopes } });
    return row;
  }

  /** The test adapter imports a week of clearly labelled sample readings, replacing any earlier test import. */
  async sync(user: AuthUser, id: string) {
    const link = await this.prisma.wearableLink.findFirst({ where: { id, userId: user.id, status: 'CONNECTED' } });
    if (!link) throw new NotFoundException('Not connected');
    const source = 'TEST_DEVICE';
    let workouts = 0, nights = 0;
    await this.prisma.$transaction(async (tx) => {
      await tx.workoutLog.deleteMany({ where: { userId: user.id, source } });
      await tx.sleepLog.deleteMany({ where: { userId: user.id, source } });
      for (let i = 1; i <= 7; i++) {
        const on = dayOf(new Date(Date.now() - i * DAY));
        if (link.scopes.includes('STEPS') || link.scopes.includes('ACTIVITY')) {
          await tx.workoutLog.create({ data: { userId: user.id, loggedOn: on, type: 'WALK', minutes: 20 + ((i * 7) % 25), intensity: 'MODERATE', steps: 5200 + ((i * 1371) % 4800), note: 'Imported from test device (sample data)', source } });
          workouts++;
        }
        if (link.scopes.includes('SLEEP')) {
          await tx.sleepLog.create({ data: { userId: user.id, sleptOn: on, hours: 6 + ((i * 3) % 5) / 2, quality: 3 + (i % 3), source } });
          nights++;
        }
      }
      await tx.wearableLink.update({ where: { id }, data: { lastSyncAt: new Date() } });
    });
    return { workouts, nights };
  }

  async disconnect(user: AuthUser, id: string, removeData: boolean) {
    const link = await this.prisma.wearableLink.findFirst({ where: { id, userId: user.id } });
    if (!link) throw new NotFoundException('Not found');
    await this.prisma.$transaction(async (tx) => {
      await tx.wearableLink.update({ where: { id }, data: { status: 'DISCONNECTED', disconnectedAt: new Date() } });
      if (removeData) {
        await tx.workoutLog.deleteMany({ where: { userId: user.id, source: link.provider } });
        await tx.sleepLog.deleteMany({ where: { userId: user.id, source: link.provider } });
      }
      await tx.consentRecord.create({ data: { userId: user.id, purpose: 'WEARABLE_DATA', version: '2026-12', granted: false, source: `wearable:${link.provider}` } }).catch(() => undefined);
    });
    await this.audit.log({ actorUserId: user.id, action: 'wellness.wearable_disconnected', entityType: 'WearableLink', entityId: id, metadata: { removeData } });
    return { ok: true };
  }

  /* ------------------------------ challenges ------------------------------ */
  private async progress(userId: string, c: { metric: string; startsOn: Date; endsOn: Date }) {
    const range = { gte: c.startsOn, lte: c.endsOn };
    switch (c.metric as ChallengeMetric) {
      case 'ACTIVE_MINUTES': return activeMinutes(await this.prisma.workoutLog.findMany({ where: { userId, loggedOn: range } }));
      case 'STEPS': return (await this.prisma.workoutLog.aggregate({ where: { userId, loggedOn: range }, _sum: { steps: true } }))._sum.steps ?? 0;
      case 'WORKOUT_DAYS': return (await this.prisma.workoutLog.groupBy({ by: ['loggedOn'], where: { userId, loggedOn: range } })).length;
      case 'MINDFUL_MINUTES': return (await this.prisma.mindfulSession.aggregate({ where: { userId, createdAt: range }, _sum: { minutes: true } }))._sum.minutes ?? 0;
      case 'SLEEP_NIGHTS': return (await this.prisma.sleepLog.groupBy({ by: ['sleptOn'], where: { userId, sleptOn: range, hours: { gte: 7 } } })).length;
    }
  }

  async challenges(user: AuthUser) {
    const rows = await this.prisma.wellnessChallenge.findMany({ where: { status: 'ACTIVE' }, orderBy: { startsOn: 'asc' }, include: { _count: { select: { participants: { where: { leftAt: null } } } } } });
    const mine = await this.prisma.challengeParticipant.findMany({ where: { userId: user.id, leftAt: null } });
    const out = [];
    for (const c of rows) {
      const p = mine.find((m) => m.challengeId === c.id);
      let progress: number | null = null;
      if (p) {
        progress = await this.progress(user.id, c);
        if (progress >= c.target && !p.completedAt) await this.prisma.challengeParticipant.update({ where: { id: p.id }, data: { completedAt: new Date() } });
      }
      out.push({ id: c.id, slug: c.slug, title: c.title, description: c.description, metric: c.metric, metricLabel: CHALLENGE_METRIC_LABEL[c.metric as ChallengeMetric], target: c.target, startsOn: c.startsOn, endsOn: c.endsOn, isDemo: c.isDemo, participants: c._count.participants, joined: !!p, progress, completed: p ? progress! >= c.target : false });
    }
    return out;
  }

  async join(user: AuthUser, id: string) {
    const c = await this.prisma.wellnessChallenge.findFirst({ where: { id, status: 'ACTIVE' } });
    if (!c) throw new NotFoundException('Challenge not found');
    if (c.endsOn < new Date()) throw new ConflictException('This challenge has ended');
    const active = await this.prisma.challengeParticipant.count({ where: { userId: user.id, leftAt: null, challenge: { status: 'ACTIVE', endsOn: { gte: new Date() } } } });
    if (active >= WELLNESS_LIMITS.challengeMax) throw new ConflictException(`You can be in up to ${WELLNESS_LIMITS.challengeMax} challenges at a time`);
    await this.prisma.challengeParticipant.upsert({ where: { challengeId_userId: { challengeId: id, userId: user.id } }, create: { challengeId: id, userId: user.id }, update: { leftAt: null, joinedAt: new Date() } });
    return { ok: true };
  }

  async leave(user: AuthUser, id: string) {
    await this.prisma.challengeParticipant.updateMany({ where: { challengeId: id, userId: user.id, leftAt: null }, data: { leftAt: new Date() } });
    return { ok: true };
  }

  async adminChallenges() {
    return this.prisma.wellnessChallenge.findMany({ orderBy: { createdAt: 'desc' }, include: { _count: { select: { participants: true } } } });
  }

  async createChallenge(actor: AuthUser, c: z.infer<typeof challengeSchema>) {
    const base = c.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50);
    const slug = (await this.prisma.wellnessChallenge.findUnique({ where: { slug: base } })) ? `${base}-${Date.now().toString(36)}` : base;
    const row = await this.prisma.wellnessChallenge.create({ data: { ...c, slug } });
    await this.audit.log({ actorUserId: actor.id, action: 'wellness.challenge_created', entityType: 'WellnessChallenge', entityId: row.id });
    return row;
  }

  async setChallengeStatus(actor: AuthUser, id: string, status: 'ACTIVE' | 'ENDED') {
    const row = await this.prisma.wellnessChallenge.update({ where: { id }, data: { status } }).catch(() => { throw new NotFoundException('Not found'); });
    await this.audit.log({ actorUserId: actor.id, action: `wellness.challenge_${status.toLowerCase()}`, entityType: 'WellnessChallenge', entityId: id });
    return row;
  }

  /* ------------------------------ lifestyle offers ------------------------------ */
  async offers(user: AuthUser, kind?: string) {
    const rows = await this.prisma.lifestyleOffer.findMany({ where: { active: true, ...(kind ? { kind: { in: kind.split(',') } } : {}) }, orderBy: { createdAt: 'asc' } });
    const mine = await this.prisma.offerInterest.findMany({ where: { userId: user.id }, select: { offerId: true, status: true } });
    return rows.map((o) => ({ ...o, interested: mine.find((m) => m.offerId === o.id)?.status ?? null }));
  }

  async interest(user: AuthUser, id: string, i: z.infer<typeof offerInterestSchema>) {
    const o = await this.prisma.lifestyleOffer.findFirst({ where: { id, active: true } });
    if (!o) throw new NotFoundException('Offer not found');
    const row = await this.prisma.offerInterest.upsert({
      where: { offerId_userId: { offerId: id, userId: user.id } },
      create: { offerId: id, userId: user.id, travelMonth: i.travelMonth ?? null, guests: i.guests, note: i.note ?? null },
      update: { travelMonth: i.travelMonth ?? null, guests: i.guests, note: i.note ?? null, status: 'NEW' },
    });
    await this.notify.notifyUsers([user.id], 'Interest noted', `We’ve noted your interest in ${o.title}. This is a sample offer and can’t be booked yet; we’ll contact you if it becomes available.`, '/wellness/travel-offers');
    return row;
  }

  async withdrawInterest(user: AuthUser, id: string) {
    await this.prisma.offerInterest.deleteMany({ where: { offerId: id, userId: user.id } });
    return { ok: true };
  }
}
