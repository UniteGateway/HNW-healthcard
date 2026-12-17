import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import {
  CLINICAL_SKILLS,
  COMMUNITY_LIMITS,
  anonymousAlias,
  commentSchema,
  moderationSchema,
  postSchema,
  reportSchema,
  safetyReportSchema,
  safetyUpdateSchema,
  screenPost,
  volunteerSchema,
  type VolunteerSkill,
} from '@hnw/validation';
import { PrismaService } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { NotificationsService } from '../common/notifications.service';
import { nextSequence } from '../common/counters';
import { decryptJson, encryptJson, sha256 } from '../common/crypto';
import type { AuthUser } from '../common/auth.decorators';

const DAY = 86_400_000;
const HEALTH_CAMP = /camp|screening|check-?up|blood drive/i;
type Update = { at: string; status: string; note: string; by: string };

@Injectable()
export class CommunityService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly notify: NotificationsService) {}

  private firstName(name: string) { return name.replace(/\s*\(.*\)\s*/, '').trim().split(/\s+/)[0] ?? 'Member'; }

  private screen(text: string) {
    const s = screenPost(text);
    if (s.blocked.length) throw new BadRequestException(s.blocked.join(' '));
    return s;
  }

  /* ------------------------------ home & groups ------------------------------ */
  async home(user: AuthUser) {
    const [groups, mine, recent, events] = await Promise.all([
      this.prisma.communityGroup.count(),
      this.prisma.groupMember.findMany({ where: { userId: user.id }, select: { groupId: true } }),
      this.prisma.communityPost.findMany({ where: { status: 'VISIBLE' }, orderBy: { createdAt: 'desc' }, take: 5, include: { group: { select: { slug: true, name: true } } } }),
      this.prisma.siteContent.count({ where: { kind: 'EVENT', status: 'PUBLISHED', startsAt: { gt: new Date() } } }),
    ]);
    const tickets = await this.prisma.eventTicket.count({ where: { userId: user.id, status: 'CONFIRMED' } });
    return { groups, joined: mine.length, upcomingEvents: events, tickets, recent: await this.present(user, recent) };
  }

  async groups(user: AuthUser) {
    const rows = await this.prisma.communityGroup.findMany({ orderBy: { name: 'asc' }, include: { _count: { select: { members: true, posts: { where: { status: 'VISIBLE' } } } } } });
    const mine = new Set((await this.prisma.groupMember.findMany({ where: { userId: user.id }, select: { groupId: true } })).map((m) => m.groupId));
    return rows.map((g) => ({ id: g.id, slug: g.slug, name: g.name, topic: g.topic, description: g.description, rules: g.rules, image: g.image, isDemo: g.isDemo, members: g._count.members, posts: g._count.posts, joined: mine.has(g.id) }));
  }

  async join(user: AuthUser, slug: string, on: boolean) {
    const g = await this.prisma.communityGroup.findUnique({ where: { slug } });
    if (!g) throw new NotFoundException('Group not found');
    if (on) await this.prisma.groupMember.upsert({ where: { groupId_userId: { groupId: g.id, userId: user.id } }, create: { groupId: g.id, userId: user.id }, update: {} });
    else await this.prisma.groupMember.deleteMany({ where: { groupId: g.id, userId: user.id } });
    return { joined: on };
  }

  /* ------------------------------ posts ------------------------------ */
  private async present(user: AuthUser, rows: Array<{ id: string; code: string; title: string; body: string; anonymous: boolean; alias: string | null; authorId: string; createdAt: Date; helpfulCount: number; commentCount: number; cureClaim: boolean; status: string; isDemo: boolean; group: { slug: string; name: string } }>) {
    const authors = await this.prisma.user.findMany({ where: { id: { in: [...new Set(rows.filter((r) => !r.anonymous).map((r) => r.authorId))] } }, select: { id: true, name: true } });
    const reacted = new Set((await this.prisma.postReaction.findMany({ where: { userId: user.id, postId: { in: rows.map((r) => r.id) } }, select: { postId: true } })).map((r) => r.postId));
    return rows.map((r) => ({
      id: r.id, code: r.code, title: r.title, body: r.body, group: r.group, createdAt: r.createdAt, helpful: r.helpfulCount, comments: r.commentCount, cureClaim: r.cureClaim, status: r.status, isDemo: r.isDemo,
      author: r.anonymous ? r.alias : this.firstName(authors.find((a) => a.id === r.authorId)?.name ?? 'Member'), anonymous: r.anonymous, mine: r.authorId === user.id, reacted: reacted.has(r.id),
    }));
  }

  async feed(user: AuthUser, q: { group?: string; q?: string; mine?: string }) {
    const rows = await this.prisma.communityPost.findMany({
      where: {
        status: 'VISIBLE',
        ...(q.group ? { group: { slug: q.group } } : {}),
        ...(q.mine === '1' ? { group: { members: { some: { userId: user.id } } } } : {}),
        ...(q.q ? { OR: [{ title: { contains: q.q.slice(0, 60), mode: 'insensitive' as const } }, { body: { contains: q.q.slice(0, 60), mode: 'insensitive' as const } }] } : {}),
      },
      orderBy: { createdAt: 'desc' }, take: 50, include: { group: { select: { slug: true, name: true } } },
    });
    return this.present(user, rows);
  }

  async post(user: AuthUser, code: string) {
    const p = await this.prisma.communityPost.findUnique({ where: { code }, include: { group: { select: { slug: true, name: true } }, comments: { where: { status: 'VISIBLE' }, orderBy: { createdAt: 'asc' } } } });
    if (!p || (p.status !== 'VISIBLE' && p.authorId !== user.id)) throw new NotFoundException('This post isn’t available');
    const [view] = await this.present(user, [p]);
    const names = await this.prisma.user.findMany({ where: { id: { in: p.comments.filter((c) => !c.anonymous).map((c) => c.authorId) } }, select: { id: true, name: true } });
    const reported = await this.prisma.postReport.count({ where: { postId: p.id, reporterId: user.id } });
    return {
      ...view!, reported: reported > 0, moderationNote: p.authorId === user.id ? p.moderationNote : null,
      commentList: p.comments.map((c) => ({ id: c.id, body: c.body, createdAt: c.createdAt, mine: c.authorId === user.id, author: c.anonymous ? c.alias : this.firstName(names.find((n) => n.id === c.authorId)?.name ?? 'Member') })),
    };
  }

  async create(user: AuthUser, p: z.infer<typeof postSchema>) {
    const g = await this.prisma.communityGroup.findUnique({ where: { slug: p.groupSlug } });
    if (!g) throw new NotFoundException('Group not found');
    const s = this.screen(`${p.title}\n${p.body}`);
    if (await this.prisma.communityPost.count({ where: { authorId: user.id, createdAt: { gte: new Date(Date.now() - DAY) } } }) >= COMMUNITY_LIMITS.postsPerDay) throw new ConflictException(`You can share up to ${COMMUNITY_LIMITS.postsPerDay} posts a day`);
    const row = await this.prisma.$transaction(async (tx) => {
      const code = `P${String(await nextSequence(tx, 'community-post')).padStart(6, '0')}`;
      await tx.groupMember.upsert({ where: { groupId_userId: { groupId: g.id, userId: user.id } }, create: { groupId: g.id, userId: user.id }, update: {} });
      return tx.communityPost.create({ data: { code, groupId: g.id, authorId: user.id, anonymous: p.anonymous, alias: p.anonymous ? anonymousAlias(sha256(`${user.id}:${g.id}`)) : null, title: p.title, body: p.body, cureClaim: s.cureClaim } });
    });
    await this.audit.log({ actorUserId: user.id, action: 'community.post_created', entityType: 'CommunityPost', entityId: row.id, metadata: { crisis: s.crisis, cureClaim: s.cureClaim } });
    return { code: row.code, crisis: s.crisis, cureClaim: s.cureClaim };
  }

  async removeOwn(user: AuthUser, code: string) {
    const p = await this.prisma.communityPost.findFirst({ where: { code, authorId: user.id } });
    if (!p) throw new NotFoundException('Not found');
    await this.prisma.communityPost.update({ where: { id: p.id }, data: { status: 'REMOVED', moderationNote: 'Deleted by the author' } });
    return { ok: true };
  }

  async comment(user: AuthUser, code: string, c: z.infer<typeof commentSchema>) {
    const p = await this.prisma.communityPost.findFirst({ where: { code, status: 'VISIBLE' } });
    if (!p) throw new NotFoundException('This post isn’t available');
    const s = this.screen(c.body);
    if (await this.prisma.communityComment.count({ where: { authorId: user.id, createdAt: { gte: new Date(Date.now() - DAY) } } }) >= COMMUNITY_LIMITS.commentsPerDay) throw new ConflictException('You’ve reached today’s reply limit');
    await this.prisma.$transaction([
      this.prisma.communityComment.create({ data: { postId: p.id, authorId: user.id, anonymous: c.anonymous, alias: c.anonymous ? anonymousAlias(sha256(`${user.id}:${p.groupId}`)) : null, body: c.body } }),
      this.prisma.communityPost.update({ where: { id: p.id }, data: { commentCount: { increment: 1 } } }),
    ]);
    return { ok: true, crisis: s.crisis };
  }

  async removeComment(user: AuthUser, id: string) {
    const c = await this.prisma.communityComment.findFirst({ where: { id, authorId: user.id, status: 'VISIBLE' } });
    if (!c) throw new NotFoundException('Not found');
    await this.prisma.$transaction([
      this.prisma.communityComment.update({ where: { id }, data: { status: 'REMOVED' } }),
      this.prisma.communityPost.update({ where: { id: c.postId }, data: { commentCount: { decrement: 1 } } }),
    ]);
    return { ok: true };
  }

  async helpful(user: AuthUser, code: string, on: boolean) {
    const p = await this.prisma.communityPost.findFirst({ where: { code, status: 'VISIBLE' } });
    if (!p) throw new NotFoundException('Not found');
    return this.prisma.$transaction(async (tx) => {
      const has = await tx.postReaction.findUnique({ where: { postId_userId: { postId: p.id, userId: user.id } } });
      if (on && !has) { await tx.postReaction.create({ data: { postId: p.id, userId: user.id } }); await tx.communityPost.update({ where: { id: p.id }, data: { helpfulCount: { increment: 1 } } }); }
      if (!on && has) { await tx.postReaction.delete({ where: { id: has.id } }); await tx.communityPost.update({ where: { id: p.id }, data: { helpfulCount: { decrement: 1 } } }); }
      return { reacted: on };
    });
  }

  /** Reports from 3 different members hide a post until a moderator looks at it. */
  async report(user: AuthUser, code: string, r: z.infer<typeof reportSchema>) {
    const p = await this.prisma.communityPost.findFirst({ where: { code, status: 'VISIBLE' } });
    if (!p) throw new NotFoundException('Not found');
    if (p.authorId === user.id) throw new BadRequestException('You can delete your own post instead');
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'post-report:' + p.id}))`;
      if (await tx.postReport.count({ where: { postId: p.id, reporterId: user.id } })) throw new ConflictException('You’ve already reported this post');
      await tx.postReport.create({ data: { postId: p.id, reporterId: user.id, reason: r.reason, detail: r.detail ?? null } });
      const n = await tx.postReport.count({ where: { postId: p.id, resolvedAt: null } });
      const hide = n >= COMMUNITY_LIMITS.reportsToHide || r.reason === 'SELF_HARM';
      await tx.communityPost.update({ where: { id: p.id }, data: { reportCount: n, ...(hide ? { status: 'HIDDEN' } : {}) } });
      await this.audit.log({ actorUserId: user.id, action: 'community.post_reported', entityType: 'CommunityPost', entityId: p.id, metadata: { reason: r.reason, hidden: hide } }, tx);
      return { hidden: hide };
    });
  }

  /* ------------------------------ moderation ------------------------------ */
  async queue(status = 'OPEN') {
    const rows = await this.prisma.communityPost.findMany({
      where: status === 'OPEN' ? { OR: [{ status: 'HIDDEN' }, { status: 'VISIBLE', reports: { some: { resolvedAt: null } } }, { status: 'VISIBLE', cureClaim: true, moderatedById: null }] } : { status: { in: ['REMOVED'] }, moderatedById: { not: null } },
      orderBy: { createdAt: 'desc' }, take: 100,
      include: { group: { select: { name: true, slug: true } }, reports: { where: status === 'OPEN' ? { resolvedAt: null } : {}, select: { reason: true, detail: true, createdAt: true } } },
    });
    return rows.map((p) => ({ id: p.id, code: p.code, title: p.title, body: p.body, status: p.status, group: p.group, cureClaim: p.cureClaim, createdAt: p.createdAt, anonymous: p.anonymous, alias: p.alias, reports: p.reports, note: p.moderationNote }));
  }

  async moderate(actor: AuthUser, id: string, m: z.infer<typeof moderationSchema>) {
    const p = await this.prisma.communityPost.findUnique({ where: { id } });
    if (!p) throw new NotFoundException('Not found');
    const status = m.action === 'REMOVE' ? 'REMOVED' : 'VISIBLE';
    await this.prisma.$transaction([
      this.prisma.communityPost.update({ where: { id }, data: { status, moderatedById: actor.id, moderationNote: m.note, reportCount: 0 } }),
      this.prisma.postReport.updateMany({ where: { postId: id, resolvedAt: null }, data: { resolvedAt: new Date() } }),
    ]);
    await this.audit.log({ actorUserId: actor.id, action: `community.post_${m.action.toLowerCase()}`, entityType: 'CommunityPost', entityId: id, metadata: { note: m.note } });
    if (m.action === 'REMOVE') await this.notify.notifyUsers([p.authorId], 'Your post was removed', `A moderator removed “${p.title}”: ${m.note}`, `/community/post-details?code=${p.code}`);
    return { status };
  }

  /* ------------------------------ events & tickets ------------------------------ */
  async events(user: AuthUser, camps: boolean) {
    const rows = await this.prisma.siteContent.findMany({ where: { kind: 'EVENT', status: 'PUBLISHED', startsAt: { gt: new Date(Date.now() - 30 * DAY) } }, orderBy: { startsAt: 'asc' }, include: { _count: { select: { enquiries: true } } } });
    const mine = await this.prisma.eventTicket.findMany({ where: { userId: user.id, contentId: { in: rows.map((r) => r.id) } } });
    return rows.filter((r) => !camps || HEALTH_CAMP.test(r.title)).map((r) => {
      const t = mine.find((m) => m.contentId === r.id);
      return { id: r.id, slug: r.slug, title: r.title, summary: r.summary, city: r.city, location: r.location, startsAt: r.startsAt, endsAt: r.endsAt, capacity: r.capacity, taken: r._count.enquiries, image: r.image, isDemo: r.isDemo, healthCamp: HEALTH_CAMP.test(r.title), past: !!r.startsAt && r.startsAt <= new Date(), ticket: t && t.status === 'CONFIRMED' ? t.code : null };
    });
  }

  /** Member registration shares the website's per-event lock and capacity count, so seats can't be oversold. */
  async register(user: AuthUser, contentId: string) {
    const u = await this.prisma.user.findUnique({ where: { id: user.id }, select: { name: true, email: true, phone: true } });
    if (!u) throw new NotFoundException('Account not found');
    const emailHash = sha256(u.email.toLowerCase());
    const out = await this.prisma.$transaction(async (tx) => {
      const c = await tx.siteContent.findFirst({ where: { id: contentId, kind: 'EVENT', status: 'PUBLISHED' } });
      if (!c) throw new NotFoundException('That event is not open for registration');
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'enquiry:' + c.id}))`;
      const prior = await tx.eventTicket.findUnique({ where: { contentId_userId: { contentId: c.id, userId: user.id } } });
      if (prior?.status === 'CONFIRMED') throw new ConflictException('You’re already registered for this event');
      if (await tx.enquiry.count({ where: { contentId: c.id, emailHash } })) throw new ConflictException('This email is already registered for the event');
      if (c.startsAt && c.startsAt <= new Date()) throw new ConflictException('Registration has closed: the event has started');
      if (c.capacity && (await tx.enquiry.count({ where: { contentId: c.id, kind: 'EVENT' } })) >= c.capacity) throw new ConflictException('This event is full');
      const enq = await tx.enquiry.create({ data: {
        code: `HNW-EN-${String(await nextSequence(tx, 'enquiry')).padStart(6, '0')}`, kind: 'EVENT', city: c.city, contentId: c.id, emailHash,
        contactCipher: encryptJson({ name: u.name, email: u.email, phone: u.phone ?? undefined, message: 'Registered from the member app' }),
      } });
      const code = `TKT-${String(await nextSequence(tx, 'event-ticket')).padStart(6, '0')}`;
      const data = { code, enquiryId: enq.id, status: 'CONFIRMED', cancelledAt: null, createdAt: new Date() };
      const t = prior ? await tx.eventTicket.update({ where: { id: prior.id }, data }) : await tx.eventTicket.create({ data: { ...data, contentId: c.id, userId: user.id } });
      await this.audit.log({ actorUserId: user.id, action: 'community.event_registered', entityType: 'EventTicket', entityId: t.id }, tx);
      return { code: t.code, title: c.title };
    });
    await this.notify.notifyUsers([user.id], 'You’re registered', `Your ticket ${out.code} for ${out.title} is in Community › Tickets.`, `/community/event-ticket?code=${out.code}`);
    return out;
  }

  async tickets(user: AuthUser) {
    const rows = await this.prisma.eventTicket.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' } });
    const events = await this.prisma.siteContent.findMany({ where: { id: { in: rows.map((r) => r.contentId) } }, select: { id: true, title: true, startsAt: true, location: true, city: true, slug: true, isDemo: true } });
    return rows.map((t) => ({ code: t.code, status: t.status, createdAt: t.createdAt, checkedInAt: t.checkedInAt, event: events.find((e) => e.id === t.contentId) ?? null }));
  }

  async ticket(user: AuthUser, code: string) {
    const t = (await this.tickets(user)).find((x) => x.code === code);
    if (!t) throw new NotFoundException('Ticket not found');
    const u = await this.prisma.user.findUnique({ where: { id: user.id }, select: { name: true } });
    return { ...t, holder: u?.name ?? '', qr: `hnw-ticket:${t.code}` };
  }

  /** Cancelling frees the seat: the linked registration is removed from the capacity count. */
  async cancelTicket(user: AuthUser, code: string) {
    const t = await this.prisma.eventTicket.findFirst({ where: { code, userId: user.id, status: 'CONFIRMED' } });
    if (!t) throw new NotFoundException('Ticket not found');
    const c = await this.prisma.siteContent.findUnique({ where: { id: t.contentId } });
    if (c?.startsAt && c.startsAt <= new Date()) throw new ConflictException('The event has started');
    await this.prisma.$transaction(async (tx) => {
      await tx.eventTicket.update({ where: { id: t.id }, data: { status: 'CANCELLED', cancelledAt: new Date(), enquiryId: null } });
      if (t.enquiryId) await tx.enquiry.deleteMany({ where: { id: t.enquiryId } });
    });
    return { ok: true };
  }

  /* ------------------------------ volunteering ------------------------------ */
  async opportunities(user: AuthUser) {
    const rows = await this.prisma.volunteerOpportunity.findMany({ where: { startsAt: { gt: new Date() } }, orderBy: { startsAt: 'asc' }, include: { signups: { where: { cancelledAt: null }, select: { userId: true, status: true, skill: true, hours: true } } } });
    return rows.map((o) => {
      const mine = o.signups.find((s) => s.userId === user.id);
      return { id: o.id, slug: o.slug, title: o.title, organiser: o.organiser, city: o.city, startsAt: o.startsAt, description: o.description, skills: o.skills, slots: o.slots, taken: o.signups.length, isDemo: o.isDemo, mine: mine ? { status: mine.status, skill: mine.skill, hours: mine.hours } : null };
    });
  }

  async volunteer(user: AuthUser, id: string, v: z.infer<typeof volunteerSchema>) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'volunteer:' + id}))`;
      const o = await tx.volunteerOpportunity.findUnique({ where: { id } });
      if (!o || o.startsAt <= new Date()) throw new NotFoundException('This opportunity isn’t open');
      if (!o.skills.includes(v.skill)) throw new BadRequestException('That role isn’t needed for this event');
      const prior = await tx.volunteerSignup.findUnique({ where: { opportunityId_userId: { opportunityId: id, userId: user.id } } });
      if (prior && !prior.cancelledAt) throw new ConflictException('You’ve already signed up');
      if ((await tx.volunteerSignup.count({ where: { opportunityId: id, cancelledAt: null } })) >= o.slots) throw new ConflictException('All volunteer places are taken');
      let status = 'CONFIRMED';
      if ((CLINICAL_SKILLS as readonly string[]).includes(v.skill)) {
        const pro = await tx.professional.findFirst({ where: { userId: user.id, verificationStatus: 'VERIFIED' } });
        status = pro ? 'CONFIRMED' : 'PENDING_VERIFICATION';
      }
      const data = { skill: v.skill as VolunteerSkill, hours: v.hours, note: v.note ?? null, status, cancelledAt: null };
      if (prior) await tx.volunteerSignup.update({ where: { id: prior.id }, data });
      else await tx.volunteerSignup.create({ data: { ...data, opportunityId: id, userId: user.id } });
      return { status };
    });
  }

  async withdrawVolunteer(user: AuthUser, id: string) {
    await this.prisma.volunteerSignup.updateMany({ where: { opportunityId: id, userId: user.id, cancelledAt: null }, data: { cancelledAt: new Date() } });
    return { ok: true };
  }

  /* ------------------------------ safety reports ------------------------------ */
  async safetyReport(user: AuthUser, r: z.infer<typeof safetyReportSchema>) {
    if (await this.prisma.safetyReport.count({ where: { userId: user.id, createdAt: { gte: new Date(Date.now() - DAY) } } }) >= 5) throw new ConflictException('You’ve sent several reports today. Please contact support if this is urgent.');
    const row = await this.prisma.$transaction(async (tx) => {
      const code = `SAF-${String(await nextSequence(tx, 'safety-report')).padStart(5, '0')}`;
      // Anonymous reports keep no link to the account, so they can't be traced back.
      return tx.safetyReport.create({ data: { code, userId: r.anonymous ? null : user.id, category: r.category, detailCipher: encryptJson({ details: r.details, where: r.where ?? null }) } });
    });
    await this.audit.log({ actorUserId: r.anonymous ? null : user.id, action: 'community.safety_reported', entityType: 'SafetyReport', entityId: row.id, metadata: { category: r.category } });
    return { code: row.code, anonymous: r.anonymous };
  }

  async mySafetyReports(user: AuthUser) {
    const rows = await this.prisma.safetyReport.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' } });
    return rows.map((r) => ({ code: r.code, category: r.category, status: r.status, createdAt: r.createdAt, updates: (r.updates as Update[]).map(({ at, status, note }) => ({ at, status, note })) }));
  }

  async adminSafety(actor: AuthUser, status?: string) {
    const rows = await this.prisma.safetyReport.findMany({ where: status ? { status } : { status: { in: ['OPEN', 'REVIEWING'] } }, orderBy: { createdAt: 'desc' }, take: 100 });
    await this.audit.log({ actorUserId: actor.id, action: 'community.safety_viewed', entityType: 'SafetyReport', entityId: 'list', metadata: { count: rows.length } });
    return rows.map((r) => ({ id: r.id, code: r.code, category: r.category, status: r.status, createdAt: r.createdAt, anonymous: !r.userId, ...decryptJson<{ details: string; where: string | null }>(r.detailCipher), updates: r.updates }));
  }

  async updateSafety(actor: AuthUser, id: string, u: z.infer<typeof safetyUpdateSchema>) {
    const r = await this.prisma.safetyReport.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('Not found');
    if (r.category === 'CHILD_SAFETY' && u.status === 'CLOSED' && !/police|1098|childline|cwc|dcpu|child welfare/i.test([u.note, ...(r.updates as Update[]).map((x) => x.note)].join(' ')))
      throw new BadRequestException('Child-safety reports can be closed only after recording the referral to Childline 1098, the police or the Child Welfare Committee');
    const updates = [...(r.updates as Update[]), { at: new Date().toISOString(), status: u.status, note: u.note, by: actor.id }];
    await this.prisma.safetyReport.update({ where: { id }, data: { status: u.status, updates, handledById: actor.id, closedAt: u.status === 'CLOSED' ? new Date() : null } });
    await this.audit.log({ actorUserId: actor.id, action: 'community.safety_updated', entityType: 'SafetyReport', entityId: id, metadata: { status: u.status } });
    if (r.userId) await this.notify.notifyUsers([r.userId], `Safety report ${r.code} updated`, u.note, '/community/safety-reporting');
    return { ok: true };
  }

}
