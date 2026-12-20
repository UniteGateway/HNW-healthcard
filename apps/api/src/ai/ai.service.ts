import { ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  AI_DISCLAIMER, CARE_LEVEL_LABELS, CRISIS_MESSAGE, DOCTOR_MATCH_RANKING, EMERGENCY_MESSAGE, MEASUREMENT_LABELS, READING_FLAG_LABELS,
  explainFlag, glossaryFor, guardOutput, safetyCheck, suggestSpecialty, symptomGuidance,
  type AiAskInput, type AiFeature, type AiMode, type FinancialProfile, type MeasurementType, type ReadingFlag, type SymptomGuidanceInput,
} from '@hnw/validation';
import { PrismaService } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { decryptJson, encryptJson } from '../common/crypto';
import type { AuthUser } from '../common/auth.decorators';
import { LabsService } from '../labs/labs.service';
import { TeleService } from '../tele/tele.service';
import { MartService } from '../mart/mart.service';
import { WellnessService } from '../wellness/wellness.service';
import { makeAiProvider, SandboxProvider, type AiProvider, type AiReply } from './ai-provider';

const DAY = 86_400_000;
const rupees = (p: number) => `₹${Math.round(p / 100).toLocaleString('en-IN')}`;

@Injectable()
export class AiService {
  private readonly log = new Logger('AiService');
  private provider: AiProvider = makeAiProvider();
  private readonly sandbox = new SandboxProvider();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly labs: LabsService,
    private readonly tele: TeleService,
    private readonly mart: MartService,
    private readonly wellness: WellnessService,
  ) {}

  /** Lets tests swap in a fake model. */
  setProvider(p: AiProvider) { this.provider = p; }

  /* ------------------------------------------------------------------ consent */
  async settings(user: AuthUser) {
    const s = await this.prisma.aiSettings.findUnique({ where: { userId: user.id } });
    return { useHealthData: s?.useHealthData ?? false, useFinanceProfile: s?.useFinanceProfile ?? false, keepHistory: s?.keepHistory ?? true, updatedAt: s?.updatedAt ?? null, provider: this.provider.name };
  }

  async updateSettings(user: AuthUser, input: { useHealthData: boolean; useFinanceProfile: boolean; keepHistory: boolean }) {
    await this.prisma.aiSettings.upsert({ where: { userId: user.id }, create: { userId: user.id, ...input }, update: input });
    if (!input.keepHistory) await this.prisma.aiInteraction.updateMany({ where: { userId: user.id }, data: { contentCipher: null } });
    await this.audit.log({ actorUserId: user.id, action: 'ai.settings_updated', entityType: 'AiSettings', entityId: user.id, metadata: input });
    return this.settings(user);
  }

  private async requireHealthConsent(user: AuthUser) {
    const s = await this.prisma.aiSettings.findUnique({ where: { userId: user.id } });
    if (!s?.useHealthData) throw new ForbiddenException('Turn on “Use my health records” in AI transparency to use this feature');
    return s;
  }

  private async record(user: AuthUser, row: { feature: AiFeature; mode?: AiMode; provider: string; model?: string | null; question?: string; answer?: string; dataUsed?: string[]; safetyFlags?: string[]; blocked?: boolean; latencyMs?: number }) {
    const s = await this.prisma.aiSettings.findUnique({ where: { userId: user.id } });
    const keep = s?.keepHistory ?? true;
    await this.prisma.aiInteraction.create({
      data: {
        userId: user.id, feature: row.feature, mode: row.mode ?? 'GENERAL', provider: row.provider, model: row.model ?? null,
        contentCipher: keep && (row.question || row.answer) ? encryptJson({ question: row.question ?? '', answer: row.answer ?? '' }) : null,
        dataUsed: row.dataUsed ?? [], safetyFlags: row.safetyFlags ?? [], blocked: row.blocked ?? false, latencyMs: row.latencyMs ?? 0,
      },
    });
  }

  /* ------------------------------------------------------------------ assistant & money basics */
  async ask(user: AuthUser, input: AiAskInput) {
    const feature: AiFeature = input.mode === 'FINANCE' ? 'FINANCE_EDUCATION' : 'ASSISTANT';
    const safety = safetyCheck(input.message);
    if (safety.emergency || safety.crisis) {
      const text = safety.crisis ? CRISIS_MESSAGE : EMERGENCY_MESSAGE;
      await this.record(user, { feature, mode: input.mode, provider: 'safety-check', question: input.message, answer: text, safetyFlags: safety.flags, blocked: true });
      return { text, emergency: safety.emergency, crisis: safety.crisis, blocked: true, provider: 'safety-check', model: null, disclaimer: AI_DISCLAIMER.HEALTH, dataUsed: [] as string[], removed: [] as string[] };
    }
    const dataUsed: string[] = [];
    let context: string | undefined;
    if (input.mode === 'FINANCE') {
      const s = await this.prisma.aiSettings.findUnique({ where: { userId: user.id } });
      const fp = s?.useFinanceProfile ? await this.prisma.financeProfile.findUnique({ where: { userId: user.id } }) : null;
      if (fp) {
        const p = decryptJson<FinancialProfile>(fp.cipher);
        context = `monthly income about ${rupees(p.monthlyIncomePaise)}, existing EMIs ${rupees(p.existingEmiPaise ?? 0)}, ${p.dependants ?? 0} dependants, goals: ${(p.goals ?? []).join(', ').toLowerCase() || 'none set'}.`;
        dataUsed.push('Financial profile (income, EMIs, dependants, goals)');
      }
    }
    const t0 = Date.now();
    let reply: AiReply;
    try {
      reply = await this.provider.reply(input.mode, input.history, input.message, context);
    } catch (e) {
      this.log.warn(`AI provider failed, using sandbox: ${(e as Error).message}`);
      reply = await this.sandbox.reply(input.mode, input.history, input.message, context);
    }
    const guarded = guardOutput(reply.text);
    const text = guarded.text || 'I can’t answer that safely. Please speak to a doctor or a registered adviser.';
    const flags = [...safety.flags, ...guarded.removed.map((r) => `removed:${r}`), ...(reply.refused ? ['refused'] : [])];
    await this.record(user, { feature, mode: input.mode, provider: reply.provider, model: reply.model, question: input.message, answer: text, dataUsed, safetyFlags: flags, latencyMs: Date.now() - t0 });
    return { text, emergency: false, crisis: false, blocked: false, provider: reply.provider, model: reply.model, disclaimer: AI_DISCLAIMER[input.mode], dataUsed, removed: guarded.removed };
  }

  /* ------------------------------------------------------------------ health summary */
  async healthSummary(user: AuthUser) {
    await this.requireHealthConsent(user);
    const now = new Date();
    const [membership, appts, consults, results, readings, alerts, kiosk] = await Promise.all([
      this.prisma.membership.findFirst({ where: { userId: user.id, status: 'ACTIVE' }, include: { plan: { select: { name: true } } } }),
      this.prisma.appointment.count({ where: { userId: user.id, status: 'BOOKED', slot: { startsAt: { gte: now } } } }),
      this.prisma.teleConsult.count({ where: { userId: user.id, endedAt: { gte: new Date(now.getTime() - 180 * DAY) } } }),
      this.labs.results(user),
      this.prisma.iotReading.findMany({ where: { userId: user.id, takenAt: { gte: new Date(now.getTime() - 30 * DAY) } }, orderBy: { takenAt: 'desc' }, take: 50 }),
      this.prisma.healthAlert.count({ where: { userId: user.id, status: 'OPEN' } }),
      this.prisma.kioskMeasurement.findMany({ where: { userId: user.id }, orderBy: { takenAt: 'desc' }, take: 10, select: { type: true, flag: true, takenAt: true } }),
    ]);
    // Latest value per lab parameter.
    const latest = new Map<string, (typeof results)[number]>();
    for (const r of results) latest.set(`${r.test}:${r.key}`, r);
    const labRows = [...latest.values()];
    const outside = labRows.filter((r) => r.flag === 'HIGH' || r.flag === 'LOW');
    const byType = new Map<string, { flag: string; takenAt: Date }>();
    for (const r of readings) if (!byType.has(r.type)) byType.set(r.type, { flag: r.flag, takenAt: r.takenAt });

    const sections = [
      { title: 'Membership', items: [membership ? `${membership.plan.name} card, active${membership.endsAt ? ` until ${membership.endsAt.toLocaleDateString('en-IN')}` : ''}` : 'No active membership'] },
      { title: 'Care', items: [`${appts} upcoming OPD appointment${appts === 1 ? '' : 's'}`, `${consults} teleconsultation${consults === 1 ? '' : 's'} in the last 6 months`] },
      { title: 'Lab results', items: labRows.length ? [`${labRows.length} results on file from your released reports`, outside.length ? `${outside.length} marked by the lab as outside its reference range: ${outside.slice(0, 5).map((r) => `${r.name} (${r.flag === 'HIGH' ? 'above' : 'below'})`).join(', ')}` : 'All latest results are within the lab’s reference ranges'] : ['No lab reports yet'] },
      { title: 'Home device readings (30 days)', items: byType.size ? [...byType.entries()].map(([t, v]) => `${MEASUREMENT_LABELS[t as MeasurementType] ?? t}: last reading ${READING_FLAG_LABELS[v.flag as ReadingFlag] ?? v.flag}`) : ['No device readings'] },
      { title: 'Alerts', items: [alerts ? `${alerts} device alert${alerts === 1 ? '' : 's'} waiting for your review` : 'No open alerts'] },
      ...(kiosk.length ? [{ title: 'Kiosk checks', items: [`Last kiosk check ${kiosk[0].takenAt.toLocaleDateString('en-IN')}: ${kiosk.filter((k) => k.flag !== 'NORMAL').length} of ${kiosk.length} recent readings flagged`] }] : []),
    ];
    const talkPoints = [
      ...(outside.length ? ['Ask your doctor about the lab results marked outside the range.'] : []),
      ...(alerts ? ['Review your open device alerts.'] : []),
      ...(!labRows.length ? ['No recent tests on file; ask a doctor whether a routine check-up is right for you.'] : []),
      'Bring this summary to your next consultation.',
    ];
    const dataUsed = ['Membership', 'Appointments and consultations (counts only)', 'Released lab results', 'Home device readings', 'Kiosk readings'];
    await this.record(user, { feature: 'HEALTH_SUMMARY', mode: 'HEALTH', provider: 'rules', dataUsed });
    return { generatedAt: now, sections, talkPoints, dataUsed, disclaimer: AI_DISCLAIMER.HEALTH, note: 'Built from your HNW records by fixed rules. It lists facts; it does not interpret them.' };
  }

  /* ------------------------------------------------------------------ wellness ideas */
  async wellnessIdeas(user: AuthUser) {
    await this.requireHealthConsent(user);
    const d = await this.wellness.dashboard(user);
    const ideas: { title: string; why: string; link: string }[] = [];
    if (!d.assessed) ideas.push({ title: 'Take the 2-minute fitness check', why: 'It screens for anything that needs a doctor first and tailors your plan.', link: '/wellness/fitness-assessment' });
    if (d.assessed && d.readiness && d.readiness === 'DOCTOR_FIRST') ideas.push({ title: 'Check with a doctor before harder exercise', why: 'Your fitness check flagged something to discuss first.', link: '/telemedicine' });
    if (d.activeMinutes < d.weeklyTarget) ideas.push({ title: `Add ${d.weeklyTarget - d.activeMinutes} active minutes this week`, why: `You have ${d.activeMinutes} of the ${d.weeklyTarget} minutes adults are advised to aim for.`, link: '/wellness/workout-tracker' });
    if (d.avgSleep !== null && d.avgSleep < 7) ideas.push({ title: 'Aim for 7–8 hours of sleep', why: `Your average over ${d.sleepNights} nights is ${d.avgSleep} hours.`, link: '/wellness/sleep-dashboard' });
    if (d.avgSleep === null) ideas.push({ title: 'Log your sleep for a week', why: 'It helps spot patterns in rest and energy.', link: '/wellness/sleep-dashboard' });
    if (d.bmiBand && d.bmiBand !== 'NORMAL') ideas.push({ title: 'Talk to a dietitian', why: 'Your BMI is outside the healthy range for Indian adults. A dietitian can make a plan with you.', link: '/wellness/dietitian-booking' });
    if (!d.mindfulMinutes) ideas.push({ title: 'Try a 5-minute breathing session', why: 'Short daily breaks can ease stress.', link: '/wellness/meditation' });
    if (!d.challenges) ideas.push({ title: 'Join a step challenge', why: 'Group goals make habits easier to keep.', link: '/wellness/challenges' });
    const dataUsed = ['Fitness check result', 'Workout, sleep and mindfulness logs', 'Latest weight and BMI'];
    await this.record(user, { feature: 'WELLNESS', mode: 'HEALTH', provider: 'rules', dataUsed });
    return { ideas: ideas.slice(0, 6), snapshot: d, dataUsed, disclaimer: AI_DISCLAIMER.HEALTH };
  }

  /* ------------------------------------------------------------------ symptom guidance */
  async symptomGuidance(user: AuthUser, input: SymptomGuidanceInput) {
    const g = symptomGuidance(input);
    const doctors = g.level === 'EMERGENCY' ? [] : (await this.tele.doctors({ specialty: g.specialty })).filter((d) => d.status === 'ONLINE' || d.status === 'SCHEDULED').slice(0, 3);
    await this.record(user, { feature: 'SYMPTOM_GUIDANCE', mode: 'HEALTH', provider: 'rules', safetyFlags: g.level === 'EMERGENCY' ? ['emergency'] : [], blocked: g.level === 'EMERGENCY' });
    return { ...g, levelLabel: CARE_LEVEL_LABELS[g.level], doctors, disclaimer: AI_DISCLAIMER.HEALTH, note: 'This tells you where to get care. It does not say what condition you have.' };
  }

  /* ------------------------------------------------------------------ report explanation */
  async reports(user: AuthUser) {
    const rows = await this.prisma.labBooking.findMany({ where: { userId: user.id, status: 'REPORT_READY' }, orderBy: { reportAt: 'desc' }, take: 20, select: { id: true, code: true, reportAt: true, org: { select: { displayName: true } }, items: { select: { name: true } } } });
    return rows.map((r) => ({ id: r.id, code: r.code, reportAt: r.reportAt, lab: r.org.displayName, tests: r.items.map((i) => i.name) }));
  }

  async explainReport(user: AuthUser, bookingId: string) {
    await this.requireHealthConsent(user);
    const owns = await this.prisma.labBooking.findFirst({ where: { id: bookingId, userId: user.id } });
    if (!owns) throw new NotFoundException('Report not found');
    const r = await this.labs.report(user, bookingId);
    const tests = r.tests.map((t) => ({
      name: t.name,
      rows: t.rows.map((p) => ({ name: p.name, value: p.value, unit: p.unit, flag: p.flag, meaning: glossaryFor(p.key, p.name), position: explainFlag(p.flag, p.low, p.high, p.unit) })),
    }));
    const outside = tests.flatMap((t) => t.rows.filter((p) => p.flag === 'HIGH' || p.flag === 'LOW').map((p) => p.name));
    const questions = [
      ...(outside.length ? [`What do the results for ${outside.slice(0, 3).join(', ')} mean for me?`, 'Do I need to repeat any test, and when?'] : ['Is there anything in this report I should follow up on?']),
      'Should any of my medicines or habits change?',
    ];
    await this.record(user, { feature: 'REPORT_EXPLANATION', mode: 'HEALTH', provider: 'rules', dataUsed: [`Lab report ${r.code}`] });
    return { code: r.code, lab: r.lab, releasedAt: r.releasedAt, impression: r.impression, tests, outsideCount: outside.length, questions, disclaimer: AI_DISCLAIMER.HEALTH, note: 'Explains the words and where each value sits against the lab’s range. Only a doctor can interpret what it means for you.' };
  }

  /* ------------------------------------------------------------------ product discovery */
  async discover(user: AuthUser, query: string) {
    const q = query.trim().slice(0, 100);
    const t = q.toLowerCase();
    const store = /protein|whey|supplement|vitamin|nutrition/.test(t) ? 'NUTRITION' : /yoga|mat|dumbbell|gym|fitness|band/.test(t) ? 'FITNESS' : /organic|millet|honey|ghee|staple/.test(t) ? 'ORGANIC' : undefined;
    const words = t.replace(/\b(i need|i want|looking for|something for|good|best|a|an|the|for|my|some)\b/g, ' ').split(/\s+/).filter((w) => w.length > 2);
    let res = await this.mart.search({ q: words.join(' ') || undefined, store, sort: 'rating', inStock: true });
    if (!res.items.length && words.length > 1) res = await this.mart.search({ q: words[0], store, sort: 'rating', inStock: true });
    await this.record(user, { feature: 'PRODUCT_DISCOVERY', provider: 'rules', question: q });
    return { query: q, store: store ?? null, interpreted: words, items: res.items.slice(0, 12), note: 'Matched on what you typed and product ratings. Your health records are never used to suggest products, and sellers cannot pay to appear here.' };
  }

  /* ------------------------------------------------------------------ doctor matching */
  async matchDoctors(user: AuthUser, concern: string) {
    const safety = safetyCheck(concern);
    if (safety.emergency || safety.crisis) {
      await this.record(user, { feature: 'DOCTOR_MATCHING', mode: 'HEALTH', provider: 'safety-check', safetyFlags: safety.flags, blocked: true });
      return { emergency: true, message: safety.crisis ? CRISIS_MESSAGE : EMERGENCY_MESSAGE, specialty: null, doctors: [], ranking: DOCTOR_MATCH_RANKING };
    }
    const s = suggestSpecialty(concern);
    let doctors = await this.tele.doctors({ specialty: s.specialty });
    if (!doctors.length && s.specialty !== 'general-medicine') doctors = await this.tele.doctors({ specialty: 'general-medicine' });
    await this.record(user, { feature: 'DOCTOR_MATCHING', mode: 'HEALTH', provider: 'rules', question: concern });
    return { emergency: false, message: null, specialty: s.specialty, matched: s.matched, doctors: doctors.slice(0, 6), ranking: DOCTOR_MATCH_RANKING };
  }

  /* ------------------------------------------------------------------ transparency */
  async transparency(user: AuthUser) {
    const [settings, rows, byFeature] = await Promise.all([
      this.settings(user),
      this.prisma.aiInteraction.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 50 }),
      this.prisma.aiInteraction.groupBy({ by: ['feature'], where: { userId: user.id }, _count: true }),
    ]);
    return {
      settings,
      provider: { name: this.provider.name, model: this.provider.name === 'claude' ? process.env.AI_MODEL || 'claude-opus-5-5' : null, live: this.provider.name !== 'sandbox' },
      counts: Object.fromEntries(byFeature.map((f) => [f.feature, f._count])),
      items: rows.map((r) => ({
        id: r.id, feature: r.feature, mode: r.mode, provider: r.provider, model: r.model, dataUsed: r.dataUsed, safetyFlags: r.safetyFlags, blocked: r.blocked, createdAt: r.createdAt,
        content: r.contentCipher ? decryptJson<{ question: string; answer: string }>(r.contentCipher) : null,
      })),
    };
  }

  async clearHistory(user: AuthUser) {
    const r = await this.prisma.aiInteraction.deleteMany({ where: { userId: user.id } });
    await this.audit.log({ actorUserId: user.id, action: 'ai.history_cleared', entityType: 'AiInteraction', entityId: user.id, metadata: { count: r.count } });
    return { deleted: r.count };
  }
}
