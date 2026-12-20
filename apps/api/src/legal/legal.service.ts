import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { LEGAL_SLUGS, LEGAL_TITLES, legalAcceptSchema, legalDraftSchema, legalDraftUpdateSchema, pendingAcceptances, type LegalSlug } from '@hnw/validation';
import type { z } from 'zod';
import { PrismaService } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { NotificationsService } from '../common/notifications.service';
import type { AuthUser } from '../common/auth.decorators';

@Injectable()
export class LegalService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly notify: NotificationsService) {}

  private async current() {
    const rows = await this.prisma.legalDocument.findMany({ where: { status: 'PUBLISHED' }, orderBy: [{ slug: 'asc' }, { version: 'desc' }] });
    const seen = new Set<string>();
    return rows.filter((r) => (seen.has(r.slug) ? false : (seen.add(r.slug), true)));
  }

  /** The current published version of every document, in a fixed order. */
  async list() {
    const cur = await this.current();
    return LEGAL_SLUGS.map((s) => cur.find((c) => c.slug === s)).filter(Boolean).map((d) => ({ id: d!.id, slug: d!.slug, version: d!.version, title: d!.title, body: d!.body, summary: d!.summary, effectiveAt: d!.effectiveAt }));
  }

  async bySlug(slug: string, version?: number) {
    if (!(LEGAL_SLUGS as readonly string[]).includes(slug)) throw new NotFoundException('Document not found');
    const versions = await this.prisma.legalDocument.findMany({ where: { slug, status: { in: ['PUBLISHED', 'RETIRED'] } }, orderBy: { version: 'desc' }, select: { id: true, version: true, status: true, effectiveAt: true, summary: true } });
    const pick = version ? versions.find((v) => v.version === version) : versions.find((v) => v.status === 'PUBLISHED');
    if (!pick) throw new NotFoundException('Document not found');
    const d = await this.prisma.legalDocument.findUniqueOrThrow({ where: { id: pick.id } });
    return { id: d.id, slug: d.slug, version: d.version, title: d.title, body: d.body, summary: d.summary, effectiveAt: d.effectiveAt, current: d.status === 'PUBLISHED', versions };
  }

  async mine(user: AuthUser) {
    const [cur, accepted] = await Promise.all([this.current(), this.prisma.legalAcceptance.findMany({ where: { userId: user.id }, orderBy: { acceptedAt: 'desc' } })]);
    const pending = pendingAcceptances(cur, accepted);
    return {
      pending: pending.map((p) => { const d = cur.find((c) => c.slug === p.slug)!; return { ...p, title: d.title, summary: d.summary, effectiveAt: d.effectiveAt }; }),
      history: accepted.map((a) => ({ slug: a.slug, title: LEGAL_TITLES[a.slug as LegalSlug] ?? a.slug, version: a.version, acceptedAt: a.acceptedAt })),
    };
  }

  async accept(user: AuthUser, input: z.infer<typeof legalAcceptSchema>) {
    const d = await this.prisma.legalDocument.findFirst({ where: { slug: input.slug, version: input.version, status: 'PUBLISHED' } });
    if (!d) throw new ConflictException('That version is no longer current. Reload the page to read the latest one.');
    await this.prisma.legalAcceptance.upsert({ where: { userId_documentId: { userId: user.id, documentId: d.id } }, create: { userId: user.id, documentId: d.id, slug: d.slug, version: d.version }, update: {} });
    await this.audit.log({ actorUserId: user.id, action: 'legal.accepted', entityType: 'LegalDocument', entityId: d.id, metadata: { slug: d.slug, version: d.version } });
    return this.mine(user);
  }

  /** Records acceptance of every current required document — used at registration. */
  async acceptAllRequired(userId: string) {
    const cur = await this.current();
    for (const d of cur.filter((c) => c.slug === 'terms' || c.slug === 'privacy')) {
      await this.prisma.legalAcceptance.upsert({ where: { userId_documentId: { userId, documentId: d.id } }, create: { userId, documentId: d.id, slug: d.slug, version: d.version }, update: {} });
    }
  }

  /* ---------- admin ---------- */
  async adminList() {
    const rows = await this.prisma.legalDocument.findMany({ orderBy: [{ slug: 'asc' }, { version: 'desc' }], select: { id: true, slug: true, version: true, title: true, status: true, summary: true, effectiveAt: true, updatedAt: true } });
    const counts = await this.prisma.legalAcceptance.groupBy({ by: ['documentId'], _count: { _all: true } });
    const by = new Map(counts.map((c) => [c.documentId, c._count._all]));
    return rows.map((r) => ({ ...r, acceptances: by.get(r.id) ?? 0 }));
  }

  async adminGet(id: string) {
    const d = await this.prisma.legalDocument.findUnique({ where: { id } });
    if (!d) throw new NotFoundException('Document not found');
    return d;
  }

  async createDraft(user: AuthUser, input: z.infer<typeof legalDraftSchema>) {
    if (await this.prisma.legalDocument.count({ where: { slug: input.slug, status: 'DRAFT' } })) throw new ConflictException('There is already a draft of this document. Edit that one.');
    const last = await this.prisma.legalDocument.findFirst({ where: { slug: input.slug }, orderBy: { version: 'desc' } });
    const d = await this.prisma.legalDocument.create({ data: { slug: input.slug, version: (last?.version ?? 0) + 1, title: input.title, body: input.body, summary: input.summary || null, createdById: user.id } });
    await this.audit.log({ actorUserId: user.id, action: 'legal.draft_created', entityType: 'LegalDocument', entityId: d.id, metadata: { slug: d.slug, version: d.version } });
    return d;
  }

  async updateDraft(user: AuthUser, id: string, input: z.infer<typeof legalDraftUpdateSchema>) {
    const d = await this.adminGet(id);
    if (d.status !== 'DRAFT') throw new BadRequestException('Published versions can’t be edited. Start a new draft.');
    const u = await this.prisma.legalDocument.update({ where: { id }, data: { ...(input.title ? { title: input.title } : {}), ...(input.body ? { body: input.body } : {}), ...(input.summary !== undefined ? { summary: input.summary || null } : {}) } });
    await this.audit.log({ actorUserId: user.id, action: 'legal.draft_updated', entityType: 'LegalDocument', entityId: id });
    return u;
  }

  async publish(user: AuthUser, id: string) {
    const d = await this.adminGet(id);
    if (d.status !== 'DRAFT') throw new BadRequestException('Only a draft can be published');
    if (d.version > 1 && !d.summary) throw new BadRequestException('Add a short summary of what changed — members see it when asked to accept.');
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.legalDocument.updateMany({ where: { slug: d.slug, status: 'PUBLISHED' }, data: { status: 'RETIRED' } }),
      this.prisma.legalDocument.update({ where: { id }, data: { status: 'PUBLISHED', effectiveAt: now, publishedById: user.id } }),
    ]);
    await this.audit.log({ actorUserId: user.id, action: 'legal.published', entityType: 'LegalDocument', entityId: id, metadata: { slug: d.slug, version: d.version } });
    return this.adminGet(id);
  }

  async discard(user: AuthUser, id: string) {
    const d = await this.adminGet(id);
    if (d.status !== 'DRAFT') throw new BadRequestException('Only a draft can be discarded');
    await this.prisma.legalDocument.delete({ where: { id } });
    await this.audit.log({ actorUserId: user.id, action: 'legal.draft_discarded', entityType: 'LegalDocument', entityId: id });
    return { ok: true };
  }
}
