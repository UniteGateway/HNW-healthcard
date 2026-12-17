import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { ContentKind, ContentStatus, EnquiryKind, EnquiryStatus, Prisma } from '@prisma/client';
import { DOCTOR_ROLES, ENQUIRY_RETENTION_DAYS, contentSlug, publishProblem, type ContentInput, type EnquiryInput } from '@hnw/validation';
import { PrismaService } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { AuthUser } from '../common/auth.decorators';
import { decryptJson, encryptJson, hashIp, sha256 } from '../common/crypto';
import { nextSequence } from '../common/counters';

const DAY = 86_400_000;
const PUBLIC_FIELDS = { id: true, kind: true, slug: true, title: true, summary: true, category: true, city: true, image: true, startsAt: true, endsAt: true, location: true, capacity: true, employment: true, department: true, illustrative: true, publishedAt: true, isDemo: true } as const;
type Contact = { name: string; email: string; phone: string | null; message: string; link: string | null };

@Injectable()
export class SiteService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  /* ------------------------------ public ------------------------------ */
  async list(q: { kind?: string; q?: string; category?: string; city?: string; past?: string; page?: string }) {
    const kind = (['ARTICLE', 'STORY', 'EVENT', 'JOB'].includes(q.kind ?? '') ? q.kind : undefined) as ContentKind | undefined;
    const now = new Date();
    const page = Math.max(1, Number(q.page) || 1);
    const where: Prisma.SiteContentWhereInput = {
      status: 'PUBLISHED',
      ...(kind ? { kind } : {}),
      ...(q.category ? { category: q.category } : {}),
      ...(q.city ? { city: { equals: q.city, mode: 'insensitive' } } : {}),
      ...(q.q ? { OR: [{ title: { contains: q.q.slice(0, 60), mode: 'insensitive' } }, { summary: { contains: q.q.slice(0, 60), mode: 'insensitive' } }] } : {}),
      ...(kind === 'EVENT' ? (q.past === '1' ? { startsAt: { lt: now } } : { startsAt: { gte: now } }) : {}),
    };
    const orderBy: Prisma.SiteContentOrderByWithRelationInput = kind === 'EVENT' ? { startsAt: q.past === '1' ? 'desc' : 'asc' } : { publishedAt: 'desc' };
    const [total, rows] = await Promise.all([
      this.prisma.siteContent.count({ where }),
      this.prisma.siteContent.findMany({ where, orderBy, skip: (page - 1) * 12, take: 12, select: { ...PUBLIC_FIELDS, _count: { select: { enquiries: { where: { kind: 'EVENT' } } } } } }),
    ]);
    return { total, page, pages: Math.max(1, Math.ceil(total / 12)), rows: rows.map(({ _count, ...r }) => ({ ...r, seatsLeft: r.kind === 'EVENT' && r.capacity ? Math.max(0, r.capacity - _count.enquiries) : null })) };
  }

  async bySlug(slug: string) {
    const c = await this.prisma.siteContent.findFirst({ where: { slug, status: 'PUBLISHED' }, select: { ...PUBLIC_FIELDS, body: true, consentRef: true, _count: { select: { enquiries: { where: { kind: 'EVENT' } } } } } });
    if (!c) throw new NotFoundException('Not found');
    const { _count, consentRef, ...rest } = c;
    return { ...rest, consented: !!consentRef, seatsLeft: c.kind === 'EVENT' && c.capacity ? Math.max(0, c.capacity - _count.enquiries) : null, started: c.kind === 'EVENT' && !!c.startsAt && c.startsAt <= new Date() };
  }

  /** Public counts for the network pages, computed from verified records only. */
  async network() {
    const verified = { verificationStatus: 'VERIFIED' as const };
    const [hospitals, labs, doctors, tele, cities, plans] = await Promise.all([
      this.prisma.organization.count({ where: { ...verified, type: 'HOSPITAL' } }),
      this.prisma.organization.count({ where: { ...verified, type: 'DIAGNOSTIC_LAB' } }),
      this.prisma.professional.count({ where: { ...verified, role: { in: [...DOCTOR_ROLES] }, org: verified } }),
      this.prisma.teleProvider.count({ where: { active: true, professional: verified, org: verified } }),
      this.prisma.organization.groupBy({ by: ['city'], where: { ...verified, type: { not: 'HNW' } } }),
      this.prisma.membershipPlan.count({ where: { status: 'ACTIVE' } }),
    ]);
    return { hospitals, labs, doctors, teleDoctors: tele, cities: cities.map((c) => c.city).sort(), plans, sample: true };
  }

  /** Verified doctors at verified organisations (public profile facts only). */
  async doctors(q: { q?: string; specialty?: string; city?: string }) {
    const rows = await this.prisma.professional.findMany({
      where: {
        verificationStatus: 'VERIFIED', role: { in: [...DOCTOR_ROLES] }, org: { verificationStatus: 'VERIFIED', ...(q.city ? { city: { equals: q.city, mode: 'insensitive' } } : {}) },
        ...(q.specialty ? { specialty: { contains: q.specialty.slice(0, 40), mode: 'insensitive' } } : {}),
        ...(q.q ? { fullName: { contains: q.q.slice(0, 60), mode: 'insensitive' } } : {}),
      },
      orderBy: { fullName: 'asc' }, take: 200,
      select: { id: true, fullName: true, role: true, specialty: true, qualifications: true, yearsExperience: true, languages: true, isDemo: true, org: { select: { id: true, displayName: true, city: true, type: true } }, teleProvider: { select: { id: true, status: true, active: true } } },
    });
    return rows.map((p) => ({
      id: p.id, name: p.fullName, role: p.role, specialty: p.specialty, qualifications: p.qualifications, yearsExperience: p.yearsExperience, languages: p.languages, isDemo: p.isDemo,
      org: { id: p.org.id, name: p.org.displayName, city: p.org.city, href: p.org.type === 'HOSPITAL' ? `/hospitals/${p.org.id}` : `/marketplace/providers/${p.org.id}` },
      tele: p.teleProvider?.active ? { id: p.teleProvider.id, status: p.teleProvider.status } : null,
    }));
  }

  async enquire(e: EnquiryInput, meta: { ip?: string }) {
    const contact: Contact = { name: e.name, email: e.email, phone: e.phone, message: e.message, link: e.link };
    const emailHash = sha256(e.email.toLowerCase());
    return this.prisma.$transaction(async (tx) => {
      if (e.kind === 'EVENT' || e.kind === 'CAREERS') {
        const want: ContentKind = e.kind === 'EVENT' ? 'EVENT' : 'JOB';
        const c = await tx.siteContent.findFirst({ where: { id: e.contentId!, kind: want, status: 'PUBLISHED' } });
        if (!c) throw new NotFoundException(e.kind === 'EVENT' ? 'That event is not open for registration' : 'That job is no longer open');
        // Serialise registrations per item so capacity and duplicates hold under load.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'enquiry:' + c.id}))`;
        if (await tx.enquiry.count({ where: { contentId: c.id, emailHash } })) throw new ConflictException(e.kind === 'EVENT' ? 'This email is already registered for the event' : 'You have already applied for this job');
        if (e.kind === 'EVENT') {
          if (c.startsAt && c.startsAt <= new Date()) throw new ConflictException('Registration has closed: the event has started');
          if (c.capacity && (await tx.enquiry.count({ where: { contentId: c.id, kind: 'EVENT' } })) >= c.capacity) throw new ConflictException('This event is full');
        }
      }
      const code = `HNW-EN-${String(await nextSequence(tx, 'enquiry')).padStart(6, '0')}`;
      const row = await tx.enquiry.create({ data: {
        code, kind: e.kind as EnquiryKind, topic: e.topic ?? null, city: e.city, organisation: e.organisation, employees: e.employees ?? null,
        contentId: e.kind === 'EVENT' || e.kind === 'CAREERS' ? e.contentId : null, contactCipher: encryptJson(contact), emailHash,
      } });
      await this.audit.log({ action: 'site.enquiry.created', entityType: 'Enquiry', entityId: row.id, ipHash: hashIp(meta.ip), metadata: { kind: e.kind } }, tx);
      return { code, kind: e.kind };
    });
  }

  /* ------------------------------ admin: content ------------------------------ */
  async adminList(q: { kind?: string; status?: string }) {
    return this.prisma.siteContent.findMany({
      where: { ...(q.kind ? { kind: q.kind as ContentKind } : {}), ...(q.status ? { status: q.status as ContentStatus } : {}) },
      orderBy: { updatedAt: 'desc' }, take: 300,
      include: { _count: { select: { enquiries: true } } },
    });
  }

  async adminGet(id: string) {
    const c = await this.prisma.siteContent.findUnique({ where: { id }, include: { _count: { select: { enquiries: true } } } });
    if (!c) throw new NotFoundException('Not found');
    return c;
  }

  private async uniqueSlug(title: string, id?: string) {
    const base = contentSlug(title);
    for (let i = 0; i < 50; i++) {
      const slug = i ? `${base}-${i + 1}` : base;
      const hit = await this.prisma.siteContent.findUnique({ where: { slug }, select: { id: true } });
      if (!hit || hit.id === id) return slug;
    }
    return `${base}-${Date.now()}`;
  }

  async create(actor: AuthUser, c: ContentInput) {
    const row = await this.prisma.siteContent.create({ data: { ...this.data(c), slug: await this.uniqueSlug(c.title), authorId: actor.id } });
    await this.audit.log({ actorUserId: actor.id, action: 'site.content.created', entityType: 'SiteContent', entityId: row.id, metadata: { kind: c.kind } });
    return row;
  }

  async update(actor: AuthUser, id: string, c: ContentInput) {
    const cur = await this.adminGet(id);
    if (cur.kind !== c.kind) throw new BadRequestException('The type of an item can’t change');
    if (cur.status === 'PUBLISHED') { const p = publishProblem(c); if (p) throw new BadRequestException(p); }
    // The address of a published item stays the same so shared links keep working.
    const slug = cur.status === 'PUBLISHED' ? cur.slug : await this.uniqueSlug(c.title, id);
    const row = await this.prisma.siteContent.update({ where: { id }, data: { ...this.data(c), slug } });
    await this.audit.log({ actorUserId: actor.id, action: 'site.content.updated', entityType: 'SiteContent', entityId: id });
    return row;
  }

  async setStatus(actor: AuthUser, id: string, status: ContentStatus) {
    const cur = await this.adminGet(id);
    if (status === 'PUBLISHED') { const p = publishProblem({ kind: cur.kind, startsAt: cur.startsAt }); if (p) throw new BadRequestException(p); }
    const row = await this.prisma.siteContent.update({ where: { id }, data: { status, publishedAt: status === 'PUBLISHED' ? cur.publishedAt ?? new Date() : cur.publishedAt } });
    await this.audit.log({ actorUserId: actor.id, action: `site.content.${status.toLowerCase()}`, entityType: 'SiteContent', entityId: id });
    return row;
  }

  private data(c: ContentInput) {
    const ev = c.kind === 'EVENT', job = c.kind === 'JOB';
    return {
      kind: c.kind, title: c.title, summary: c.summary, body: c.body, category: c.kind === 'ARTICLE' ? c.category ?? null : null, city: c.city, image: c.image ?? null,
      startsAt: ev ? c.startsAt : null, endsAt: ev ? c.endsAt : null, location: ev ? c.location : null, capacity: ev ? c.capacity ?? null : null,
      employment: job ? c.employment ?? null : null, department: job ? c.department : null,
      illustrative: c.kind === 'STORY' ? c.illustrative : false, consentRef: c.kind === 'STORY' ? c.consentRef : null,
    };
  }

  /* ------------------------------ admin: enquiries ------------------------------ */
  /** Deletes enquiries older than the retention period. Runs whenever staff open the inbox. */
  async purgeExpired() {
    const r = await this.prisma.enquiry.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - ENQUIRY_RETENTION_DAYS * DAY) } } });
    if (r.count) await this.audit.log({ action: 'site.enquiry.purged', entityType: 'Enquiry', metadata: { count: r.count } });
    return r.count;
  }

  async enquiries(q: { kind?: string; status?: string }) {
    await this.purgeExpired();
    const where: Prisma.EnquiryWhereInput = { ...(q.kind ? { kind: q.kind as EnquiryKind } : {}), ...(q.status ? { status: q.status as EnquiryStatus } : {}) };
    const [rows, counts] = await Promise.all([
      this.prisma.enquiry.findMany({ where, orderBy: { createdAt: 'desc' }, take: 300, include: { content: { select: { title: true, kind: true, slug: true } } } }),
      this.prisma.enquiry.groupBy({ by: ['kind', 'status'], _count: { _all: true } }),
    ]);
    return {
      rows: rows.map((r) => { const c = decryptJson<Contact>(r.contactCipher); return { id: r.id, code: r.code, kind: r.kind, topic: r.topic, city: r.city, organisation: r.organisation, status: r.status, name: c.name, content: r.content, createdAt: r.createdAt, isDemo: r.isDemo }; }),
      counts: counts.map((c) => ({ kind: c.kind, status: c.status, count: c._count._all })),
      retentionDays: ENQUIRY_RETENTION_DAYS,
    };
  }

  async enquiry(actor: AuthUser, id: string) {
    const r = await this.prisma.enquiry.findUnique({ where: { id }, include: { content: { select: { title: true, kind: true, slug: true, startsAt: true } } } });
    if (!r) throw new NotFoundException('Enquiry not found');
    await this.audit.log({ actorUserId: actor.id, action: 'site.enquiry.viewed', entityType: 'Enquiry', entityId: id });
    const { contactCipher, emailHash: _h, ...rest } = r;
    return { ...rest, contact: decryptJson<Contact>(contactCipher) };
  }

  async setEnquiryStatus(actor: AuthUser, id: string, status: EnquiryStatus, note?: string) {
    const r = await this.prisma.enquiry.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('Enquiry not found');
    const row = await this.prisma.enquiry.update({ where: { id }, data: { status, note: note ?? r.note, assigneeId: status === 'NEW' ? null : r.assigneeId ?? actor.id, closedAt: status === 'CLOSED' ? new Date() : null } });
    await this.audit.log({ actorUserId: actor.id, action: 'site.enquiry.status', entityType: 'Enquiry', entityId: id, metadata: { status } });
    return { id: row.id, status: row.status };
  }
}
