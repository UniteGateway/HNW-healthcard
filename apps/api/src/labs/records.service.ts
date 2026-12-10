import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { RecordShareInput, RecordUploadInput } from '@hnw/validation';
import { PrismaService } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { NotificationsService } from '../common/notifications.service';
import { decryptJson, encryptJson } from '../common/crypto';
import type { AuthUser } from '../common/auth.decorators';
import { StorageService } from '../storage/storage.service';

const DAY = 86_400_000;
const recordSelect = { id: true, kind: true, source: true, title: true, recordDate: true, provider: true, notesCipher: true, fileId: true, labBookingId: true, isDemo: true, createdAt: true, file: { select: { name: true, mime: true, sizeBytes: true } } } satisfies Prisma.MedicalRecordSelect;
type RecordRow = Prisma.MedicalRecordGetPayload<{ select: typeof recordSelect }>;

const view = (r: RecordRow, withNotes: boolean) => ({
  id: r.id,
  kind: r.kind,
  source: r.source,
  title: r.title,
  recordDate: r.recordDate,
  provider: r.provider,
  notes: withNotes && r.notesCipher ? decryptJson<{ notes: string }>(r.notesCipher).notes : null,
  file: r.file,
  labBookingId: r.labBookingId,
  isDemo: r.isDemo,
  createdAt: r.createdAt,
});

/**
 * The member's medical records vault. Records belong to the member: HNW labs add reports automatically, members
 * upload their own, and a doctor sees a record only while the member's share is active. Every outside view is logged
 * and shown to the member in their consent history.
 */
@Injectable()
export class RecordsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
    private readonly storage: StorageService,
  ) {}

  async list(user: AuthUser, kind?: string) {
    const rows = await this.prisma.medicalRecord.findMany({ where: { userId: user.id, deletedAt: null, ...(kind ? { kind: kind as never } : {}) }, select: { ...recordSelect, _count: { select: { shareItems: { where: { share: { revokedAt: null, expiresAt: { gt: new Date() } } } } } } }, orderBy: { recordDate: 'desc' } });
    return rows.map(({ _count, ...r }) => ({ ...view(r, false), activeShares: _count.shareItems }));
  }

  async upload(user: AuthUser, input: RecordUploadInput) {
    if (!input.file && !input.notes) throw new BadRequestException('Attach a file or write a note');
    const file = input.file ? await this.storage.save(input.file, { userId: user.id }) : null;
    try {
      const r = await this.prisma.medicalRecord.create({
        data: { userId: user.id, kind: input.kind, source: 'UPLOAD', title: input.title, recordDate: input.recordDate, provider: input.provider || null, notesCipher: input.notes ? encryptJson({ notes: input.notes }) : null, fileId: file?.id },
        select: recordSelect,
      });
      await this.audit.log({ actorUserId: user.id, action: 'record.uploaded', entityType: 'MedicalRecord', entityId: r.id, metadata: { kind: r.kind, file: !!file } });
      return view(r, true);
    } catch (e) {
      if (file) await this.storage.remove(file.id);
      throw e;
    }
  }

  async detail(user: AuthUser, id: string) {
    const r = await this.prisma.medicalRecord.findFirst({ where: { id, userId: user.id, deletedAt: null }, select: recordSelect });
    if (!r) throw new NotFoundException('Record not found');
    const shares = await this.prisma.recordShare.findMany({ where: { items: { some: { recordId: id } } }, include: { professional: { select: { fullName: true, specialty: true } } }, orderBy: { createdAt: 'desc' } });
    const accesses = await this.prisma.recordAccess.findMany({ where: { recordId: id }, orderBy: { at: 'desc' }, take: 50 });
    return { ...view(r, true), shares: shares.map((s) => ({ id: s.id, doctor: s.professional.fullName, specialty: s.professional.specialty, expiresAt: s.expiresAt, revokedAt: s.revokedAt, active: !s.revokedAt && s.expiresAt > new Date() })), accesses: accesses.map((a) => ({ viewer: a.viewerName, action: a.action, at: a.at })) };
  }

  async file(user: AuthUser, id: string) {
    const r = await this.prisma.medicalRecord.findFirst({ where: { id, userId: user.id, deletedAt: null } });
    if (!r?.fileId) throw new NotFoundException('File not found');
    return this.storage.read(r.fileId);
  }

  /** Removes the record from the vault and from every share. Lab reports stay with the lab as its own legal record. */
  async remove(user: AuthUser, id: string) {
    const r = await this.prisma.medicalRecord.findFirst({ where: { id, userId: user.id, deletedAt: null } });
    if (!r) throw new NotFoundException('Record not found');
    await this.prisma.$transaction(async (tx) => {
      await tx.recordShareItem.deleteMany({ where: { recordId: id } });
      await tx.medicalRecord.update({ where: { id }, data: { deletedAt: new Date() } });
      await this.audit.log({ actorUserId: user.id, action: 'record.deleted', entityType: 'MedicalRecord', entityId: id }, tx);
    });
    if (r.fileId && r.source === 'UPLOAD') await this.storage.remove(r.fileId);
    return { ok: true };
  }

  /* ------------------------------ sharing ------------------------------ */

  /** Doctors a member can share with: verified professionals who use HNW (linked to a user account). */
  async doctors(q?: string) {
    const rows = await this.prisma.professional.findMany({
      where: { userId: { not: null }, verificationStatus: 'VERIFIED', role: { in: ['PHYSICIAN', 'SURGEON'] }, ...(q ? { fullName: { contains: q, mode: 'insensitive' } } : {}) },
      select: { id: true, fullName: true, specialty: true, qualifications: true, org: { select: { displayName: true, city: true } }, isDemo: true },
      orderBy: { fullName: 'asc' },
      take: 50,
    });
    return rows;
  }

  async share(user: AuthUser, input: RecordShareInput) {
    const doc = await this.prisma.professional.findFirst({ where: { id: input.professionalId, userId: { not: null }, verificationStatus: 'VERIFIED' } });
    if (!doc) throw new NotFoundException('Doctor not found');
    if (doc.userId === user.id) throw new BadRequestException('You cannot share records with yourself');
    const ids = Array.from(new Set(input.recordIds));
    const recs = await this.prisma.medicalRecord.count({ where: { id: { in: ids }, userId: user.id, deletedAt: null } });
    if (recs !== ids.length) throw new BadRequestException('One or more records were not found');
    const s = await this.prisma.$transaction(async (tx) => {
      const created = await tx.recordShare.create({ data: { userId: user.id, professionalId: doc.id, purpose: input.purpose, expiresAt: new Date(Date.now() + input.days * DAY), items: { create: ids.map((recordId) => ({ recordId })) } } });
      await tx.consentRecord.create({ data: { userId: user.id, purpose: 'RECORD_SHARE', version: '1', granted: true } });
      await this.audit.log({ actorUserId: user.id, action: 'record.shared', entityType: 'RecordShare', entityId: created.id, metadata: { professionalId: doc.id, records: ids.length, days: input.days } }, tx);
      await this.notify.notifyUsers([doc.userId!], 'Records shared with you', `A patient shared ${ids.length} record${ids.length > 1 ? 's' : ''} for: ${input.purpose}`, '/portal/doctor/shared-records', tx);
      return created;
    });
    return { id: s.id, expiresAt: s.expiresAt };
  }

  async revoke(user: AuthUser, shareId: string) {
    const s = await this.prisma.recordShare.findFirst({ where: { id: shareId, userId: user.id } });
    if (!s) throw new NotFoundException('Share not found');
    if (s.revokedAt) return { ok: true };
    await this.prisma.$transaction(async (tx) => {
      await tx.recordShare.update({ where: { id: s.id }, data: { revokedAt: new Date() } });
      await tx.consentRecord.create({ data: { userId: user.id, purpose: 'RECORD_SHARE', version: '1', granted: false } });
      await this.audit.log({ actorUserId: user.id, action: 'record.share_revoked', entityType: 'RecordShare', entityId: s.id }, tx);
    });
    return { ok: true };
  }

  /** Every share the member has given and every outside view of their records. */
  async consentHistory(user: AuthUser) {
    const now = new Date();
    const shares = await this.prisma.recordShare.findMany({ where: { userId: user.id }, include: { professional: { select: { fullName: true, specialty: true, org: { select: { displayName: true } } } }, items: { include: { record: { select: { id: true, title: true, deletedAt: true } } } }, _count: { select: { accesses: true } } }, orderBy: { createdAt: 'desc' } });
    const accesses = await this.prisma.recordAccess.findMany({ where: { record: { userId: user.id } }, include: { record: { select: { title: true } } }, orderBy: { at: 'desc' }, take: 200 });
    return {
      shares: shares.map((s) => ({ id: s.id, doctor: s.professional.fullName, specialty: s.professional.specialty, org: s.professional.org?.displayName ?? null, purpose: s.purpose, createdAt: s.createdAt, expiresAt: s.expiresAt, revokedAt: s.revokedAt, active: !s.revokedAt && s.expiresAt > now, records: s.items.filter((i) => !i.record.deletedAt).map((i) => ({ id: i.record.id, title: i.record.title })), views: s._count.accesses })),
      accesses: accesses.map((a) => ({ id: a.id, record: a.record.title, viewer: a.viewerName, action: a.action, at: a.at })),
    };
  }

  /* ------------------------------ doctor side ------------------------------ */

  private async myProfessional(user: AuthUser) {
    const p = await this.prisma.professional.findFirst({ where: { userId: user.id } });
    if (!p) throw new ForbiddenException('Only doctors can see shared records');
    return p;
  }

  async sharedWithMe(user: AuthUser) {
    const p = await this.myProfessional(user);
    const now = new Date();
    const shares = await this.prisma.recordShare.findMany({ where: { professionalId: p.id, revokedAt: null, expiresAt: { gt: now } }, include: { user: { select: { name: true } }, items: { where: { record: { deletedAt: null } }, include: { record: { select: recordSelect } } } }, orderBy: { createdAt: 'desc' } });
    return shares.map((s) => ({ id: s.id, patient: s.user.name, purpose: s.purpose, createdAt: s.createdAt, expiresAt: s.expiresAt, records: s.items.map((i) => ({ id: i.record.id, kind: i.record.kind, title: i.record.title, recordDate: i.record.recordDate, provider: i.record.provider, hasFile: !!i.record.fileId, labBookingId: i.record.labBookingId })) }));
  }

  private async sharedRecord(user: AuthUser, shareId: string, recordId: string) {
    const p = await this.myProfessional(user);
    const s = await this.prisma.recordShare.findFirst({ where: { id: shareId, professionalId: p.id }, include: { items: { where: { recordId } } } });
    if (!s || !s.items.length) throw new NotFoundException('Record not found');
    if (s.revokedAt || s.expiresAt <= new Date()) throw new ForbiddenException('The patient’s permission to view this record has ended');
    const r = await this.prisma.medicalRecord.findFirst({ where: { id: recordId, deletedAt: null }, select: recordSelect });
    if (!r) throw new NotFoundException('Record not found');
    return { p, s, r };
  }

  async viewShared(user: AuthUser, shareId: string, recordId: string) {
    const { p, s, r } = await this.sharedRecord(user, shareId, recordId);
    await this.prisma.recordAccess.create({ data: { recordId, shareId: s.id, viewerUserId: user.id, viewerName: p.fullName, action: 'Viewed record' } });
    await this.audit.log({ actorUserId: user.id, action: 'record.viewed_by_doctor', entityType: 'MedicalRecord', entityId: recordId, metadata: { shareId } });
    let results: unknown = null;
    if (r.labBookingId) {
      const rep = await this.prisma.labReport.findUnique({ where: { bookingId: r.labBookingId } });
      if (rep) results = decryptJson(rep.resultsCipher);
    }
    return { ...view(r, true), results };
  }

  async sharedFile(user: AuthUser, shareId: string, recordId: string) {
    const { p, s, r } = await this.sharedRecord(user, shareId, recordId);
    let fileId = r.fileId;
    if (!fileId && r.labBookingId) fileId = (await this.prisma.labReport.findUnique({ where: { bookingId: r.labBookingId } }))?.fileId ?? null;
    if (!fileId) throw new NotFoundException('This record has no file');
    await this.prisma.recordAccess.create({ data: { recordId, shareId: s.id, viewerUserId: user.id, viewerName: p.fullName, action: 'Opened file' } });
    return this.storage.read(fileId);
  }
}
