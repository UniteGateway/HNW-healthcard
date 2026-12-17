import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, TicketKind, TicketStatus } from '@prisma/client';
import { canTicketTransition, isOverdue, ticketDeadlines, TICKET_KIND_LABEL, TICKET_OPEN, TICKET_STATUS_LABEL, type TicketCreateInput } from '@hnw/validation';
import { PrismaService } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { NotificationsService } from '../common/notifications.service';
import type { AuthUser } from '../common/auth.decorators';
import { isSupport } from '../common/access';
import { decryptJson, encryptJson } from '../common/crypto';
import { nextSequence } from '../common/counters';
import { RealtimeGateway } from '../realtime/realtime.gateway';

const enc = (text: string) => encryptJson({ text });
const dec = (c: string) => decryptJson<{ text: string }>(c).text;
const PREFIX: Record<TicketKind, string> = { TICKET: 'HNW-SR', CHAT: 'HNW-CH', GRIEVANCE: 'HNW-GR' };

type Row = Prisma.SupportTicketGetPayload<{ include: { messages: { include: { author: { select: { name: true } } } }; user: { select: { name: true; email: true } }; assignedTo: { select: { name: true } } } }>;

/** Support requests, live chat and grievances. Members see their own; support agents and admins see all. */
@Injectable()
export class SupportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
    private readonly rt: RealtimeGateway,
  ) {}

  private summary(t: Omit<Row, 'messages'> & { messages?: Row['messages'] }, now = new Date()) {
    const last = t.messages?.[t.messages.length - 1];
    return {
      id: t.id, code: t.code, kind: t.kind, category: t.category, subject: dec(t.subjectCipher), reference: t.reference, status: t.status,
      respondBy: t.respondBy, resolveBy: t.resolveBy, firstResponseAt: t.firstResponseAt, resolvedAt: t.resolvedAt, closedAt: t.closedAt,
      responseOverdue: isOverdue(t.respondBy, t.firstResponseAt, now) && TICKET_OPEN.includes(t.status),
      resolutionOverdue: isOverdue(t.resolveBy, t.resolvedAt, now) && TICKET_OPEN.includes(t.status),
      rating: t.rating, assignedTo: t.assignedTo?.name ?? null, member: t.user ? { name: t.user.name, email: t.user.email } : null,
      lastMessageAt: last?.createdAt ?? t.createdAt, lastFromStaff: last ? last.fromStaff : false,
      isDemo: t.isDemo, createdAt: t.createdAt, updatedAt: t.updatedAt,
    };
  }

  private include = { messages: { include: { author: { select: { name: true } } }, orderBy: { createdAt: 'asc' as const } }, user: { select: { name: true, email: true } }, assignedTo: { select: { name: true } } };

  private async load(id: string) {
    const t = await this.prisma.supportTicket.findUnique({ where: { id }, include: this.include });
    if (!t) throw new NotFoundException('Request not found');
    return t;
  }

  /** The owner or a support agent; anyone else gets 404 so tickets can't be discovered. */
  private async access(user: AuthUser, id: string) {
    const t = await this.load(id);
    const staff = isSupport(user);
    if (t.userId !== user.id && !staff) throw new NotFoundException('Request not found');
    return { t, staff: staff && t.userId !== user.id };
  }

  private ping(t: { id: string; userId: string }) {
    this.rt.emit([`user:${t.userId}`, 'support'], 'support.updated', { ticketId: t.id });
  }

  async create(user: AuthUser, input: TicketCreateInput) {
    if (input.kind === 'CHAT') {
      const open = await this.prisma.supportTicket.findFirst({ where: { userId: user.id, kind: 'CHAT', status: { in: TICKET_OPEN } } });
      if (open) return this.detail(user, open.id);
    }
    const now = new Date();
    const d = ticketDeadlines(input.kind, now);
    const t = await this.prisma.$transaction(async (tx) => {
      const n = await nextSequence(tx, `ticket:${input.kind}`);
      const t = await tx.supportTicket.create({
        data: { code: `${PREFIX[input.kind]}-${String(100000 + n)}`, kind: input.kind, category: input.category, subjectCipher: enc(input.subject), reference: input.reference || null, userId: user.id, respondBy: d.respondBy, resolveBy: d.resolveBy, messages: { create: { authorId: user.id, bodyCipher: enc(input.message) } } },
      });
      await this.audit.log({ actorUserId: user.id, action: `support.${input.kind.toLowerCase()}_created`, entityType: 'SupportTicket', entityId: t.id, metadata: { category: input.category } }, tx);
      await this.notify.notifyUsers([user.id], `${TICKET_KIND_LABEL[input.kind]} received · ${t.code}`, input.kind === 'GRIEVANCE' ? `We will acknowledge it by ${d.respondBy.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} and resolve it within 30 days.` : 'Our team will reply soon.', `/support/tickets/${t.id}`, tx);
      return t;
    });
    this.ping(t);
    return this.detail(user, t.id);
  }

  async mine(user: AuthUser, kind?: string) {
    const rows = await this.prisma.supportTicket.findMany({ where: { userId: user.id, ...(kind ? { kind: kind as TicketKind } : {}) }, include: this.include, orderBy: { updatedAt: 'desc' }, take: 100 });
    return rows.map((t) => this.summary(t));
  }

  async detail(user: AuthUser, id: string) {
    const { t, staff } = await this.access(user, id);
    if (staff) await this.audit.log({ actorUserId: user.id, action: 'support.ticket_viewed', entityType: 'SupportTicket', entityId: t.id });
    return {
      ...this.summary(t),
      viewer: staff ? 'staff' : 'member',
      messages: t.messages.map((m) => ({ id: m.id, body: dec(m.bodyCipher), fromStaff: m.fromStaff, system: m.system, author: m.system ? null : m.fromStaff ? `${m.author?.name ?? 'HNW support'} · HNW support` : m.author?.name ?? 'Member', at: m.createdAt })),
      canReply: t.status !== 'CLOSED',
      canRate: !staff && (t.status === 'RESOLVED' || t.status === 'CLOSED') && t.rating == null,
    };
  }

  async reply(user: AuthUser, id: string, message: string) {
    const { t, staff } = await this.access(user, id);
    if (t.status === 'CLOSED') throw new ConflictException('This request is closed. Open a new one if you still need help.');
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.supportMessage.create({ data: { ticketId: t.id, authorId: user.id, fromStaff: staff, bodyCipher: enc(message) } });
      const data: Prisma.SupportTicketUpdateInput = {};
      if (staff) {
        if (!t.firstResponseAt) data.firstResponseAt = now;
        if (t.status === 'OPEN') data.status = 'IN_PROGRESS';
        if (!t.assignedToId) data.assignedTo = { connect: { id: user.id } };
      } else if (t.status === 'AWAITING_MEMBER' || t.status === 'RESOLVED') {
        data.status = 'IN_PROGRESS';
        data.resolvedAt = null;
      }
      await tx.supportTicket.update({ where: { id: t.id }, data: { ...data, updatedAt: now } });
      if (staff) await this.notify.notifyUsers([t.userId], `New reply · ${t.code}`, 'HNW support replied to your request.', `/support/tickets/${t.id}`, tx);
    });
    this.ping(t);
    return this.detail(user, id);
  }

  async setStatus(user: AuthUser, id: string, to: TicketStatus, note?: string) {
    const { t, staff } = await this.access(user, id);
    const actor = staff ? 'staff' : 'member';
    if (!canTicketTransition(t.status, to, actor)) throw new ConflictException(`A ${TICKET_STATUS_LABEL[t.status].toLowerCase()} request can't be moved to ${TICKET_STATUS_LABEL[to].toLowerCase()}`);
    if (staff && to === 'RESOLVED' && !note) throw new BadRequestException('Explain the resolution to the member');
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const n = await tx.supportTicket.updateMany({
        where: { id: t.id, status: t.status },
        data: { status: to, ...(to === 'RESOLVED' ? { resolvedAt: now } : {}), ...(to === 'CLOSED' ? { closedAt: now } : {}), ...(to === 'OPEN' ? { resolvedAt: null } : {}), ...(staff && !t.firstResponseAt ? { firstResponseAt: now } : {}) },
      });
      if (n.count !== 1) throw new ConflictException('This request just changed. Refresh and try again.');
      await tx.supportMessage.create({ data: { ticketId: t.id, system: true, fromStaff: staff, bodyCipher: enc(`${staff ? 'HNW support' : 'You'} marked this ${TICKET_STATUS_LABEL[to].toLowerCase()}.${note ? ` ${note}` : ''}`) } });
      await this.audit.log({ actorUserId: user.id, action: 'support.status_changed', entityType: 'SupportTicket', entityId: t.id, metadata: { from: t.status, to } }, tx);
      if (staff) await this.notify.notifyUsers([t.userId], `${t.code}: ${TICKET_STATUS_LABEL[to].toLowerCase()}`, note ?? 'Your request was updated.', `/support/tickets/${t.id}`, tx);
    });
    this.ping(t);
    return this.detail(user, id);
  }

  async rate(user: AuthUser, id: string, rating: number, comment?: string) {
    const t = await this.load(id);
    if (t.userId !== user.id) throw new NotFoundException('Request not found');
    if (!(t.status === 'RESOLVED' || t.status === 'CLOSED')) throw new ConflictException('You can rate a request once it is resolved');
    const n = await this.prisma.supportTicket.updateMany({ where: { id, rating: null }, data: { rating, ratingComment: comment || null } });
    if (n.count !== 1) throw new ConflictException('You have already rated this request');
    return { ok: true };
  }

  /* ------------------------------ agent console ------------------------------ */

  async queue(user: AuthUser, q: { kind?: string; status?: string; mine?: string; overdue?: string }) {
    if (!isSupport(user)) throw new ForbiddenException('Support agents only');
    const where: Prisma.SupportTicketWhereInput = {};
    if (q.kind) where.kind = q.kind as TicketKind;
    where.status = q.status ? { in: q.status.split(',') as TicketStatus[] } : { in: TICKET_OPEN };
    if (q.mine === '1') where.assignedToId = user.id;
    const rows = await this.prisma.supportTicket.findMany({ where, include: this.include, orderBy: [{ respondBy: 'asc' }], take: 300 });
    const now = new Date();
    let list = rows.map((t) => this.summary(t, now));
    if (q.overdue === '1') list = list.filter((t) => t.responseOverdue || t.resolutionOverdue);
    const open = await this.prisma.supportTicket.groupBy({ by: ['kind'], where: { status: { in: TICKET_OPEN } }, _count: true });
    const all = await this.prisma.supportTicket.findMany({ where: { status: { in: TICKET_OPEN } }, select: { respondBy: true, resolveBy: true, firstResponseAt: true, resolvedAt: true } });
    return {
      tickets: list,
      counts: Object.fromEntries(open.map((o) => [o.kind, o._count])),
      overdue: all.filter((t) => isOverdue(t.respondBy, t.firstResponseAt, now) || isOverdue(t.resolveBy, t.resolvedAt, now)).length,
    };
  }

  async assign(user: AuthUser, id: string) {
    if (!isSupport(user)) throw new ForbiddenException('Support agents only');
    const t = await this.load(id);
    await this.prisma.supportTicket.update({ where: { id }, data: { assignedToId: user.id } });
    await this.audit.log({ actorUserId: user.id, action: 'support.assigned', entityType: 'SupportTicket', entityId: id });
    this.ping(t);
    return { ok: true };
  }

  async stats(user: AuthUser) {
    if (!isSupport(user)) throw new ForbiddenException('Support agents only');
    const since = new Date(Date.now() - 30 * 86_400_000);
    const rows = await this.prisma.supportTicket.findMany({ where: { createdAt: { gte: since } }, select: { kind: true, createdAt: true, firstResponseAt: true, resolvedAt: true, respondBy: true, resolveBy: true, rating: true } });
    const responded = rows.filter((r) => r.firstResponseAt);
    const hrs = responded.map((r) => (r.firstResponseAt!.getTime() - r.createdAt.getTime()) / 3_600_000);
    const rated = rows.filter((r) => r.rating != null);
    return {
      created: rows.length,
      grievances: rows.filter((r) => r.kind === 'GRIEVANCE').length,
      avgFirstResponseHours: hrs.length ? Math.round((hrs.reduce((a, b) => a + b, 0) / hrs.length) * 10) / 10 : null,
      withinResponseTarget: responded.length ? Math.round((responded.filter((r) => r.firstResponseAt! <= r.respondBy).length / responded.length) * 100) : null,
      avgRating: rated.length ? Math.round((rated.reduce((a, r) => a + r.rating!, 0) / rated.length) * 10) / 10 : null,
    };
  }
}
