import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import * as bcrypt from 'bcryptjs';
import { DELETION_COOLING_DAYS, EXPORT_LINK_DAYS } from '@hnw/validation';
import { PrismaService } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { NotificationsService } from '../common/notifications.service';
import type { AuthUser } from '../common/auth.decorators';
import { isAdmin } from '../common/access';
import { decryptJson } from '../common/crypto';
import { StorageService } from '../storage/storage.service';

const DAY = 86_400_000;
/** Fields never included in an export: secrets and internal tokens. */
const SECRET = new Set(['passwordHash', 'totpCipher', 'totpBackupHashes', 'totpLastStep', 'codeHash', 'checkInToken', 'ipHash', 'storageKey', 'idempotencyKey', 'gatewayChargeId', 'gatewayRefundId', 'verifyToken', 'publicKey', 'tokenHash']);

/** Replaces encrypted fields (`xCipher`) with their decrypted content under `x`, and drops secrets. */
function readable(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(readable);
  if (v instanceof Date) return v.toISOString();
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v)) {
      if (SECRET.has(k)) continue;
      if (k.endsWith('Cipher') && typeof val === 'string') {
        try { out[k.slice(0, -6) || 'content'] = decryptJson(val); } catch { out[k.slice(0, -6)] = '[unreadable]'; }
        continue;
      }
      out[k] = readable(val);
    }
    return out;
  }
  return v;
}

/** DPDP rights: a privacy overview, a copy of your data, and account deletion. */
@Injectable()
export class PrivacyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
    private readonly storage: StorageService,
  ) {}

  async dashboard(user: AuthUser) {
    const id = user.id;
    const now = new Date();
    const [u, consents, shares, accesses, sessions, exports, deletion, counts] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id }, select: { email: true, phone: true, phoneVerifiedAt: true, city: true, createdAt: true, totpEnabledAt: true } }),
      this.prisma.consentRecord.findMany({ where: { userId: id }, orderBy: { createdAt: 'desc' } }),
      this.prisma.recordShare.count({ where: { userId: id, revokedAt: null, expiresAt: { gt: now } } }),
      this.prisma.recordAccess.findMany({ where: { record: { userId: id } }, orderBy: { at: 'desc' }, take: 5, include: { record: { select: { title: true } } } }),
      this.prisma.session.count({ where: { userId: id, revokedAt: null, expiresAt: { gt: now } } }),
      this.exports(user),
      this.prisma.deletionRequest.findFirst({ where: { userId: id, status: 'REQUESTED' } }),
      Promise.all([
        this.prisma.medicalRecord.count({ where: { userId: id, deletedAt: null } }),
        this.prisma.appointment.count({ where: { userId: id } }),
        this.prisma.teleConsult.count({ where: { userId: id } }),
        this.prisma.labBooking.count({ where: { userId: id } }),
        this.prisma.membershipOrder.count({ where: { userId: id } }),
        this.prisma.supportTicket.count({ where: { userId: id } }),
      ]),
    ]);
    // Latest decision per purpose.
    const latest = new Map<string, (typeof consents)[number]>();
    for (const c of consents) if (!latest.has(c.purpose)) latest.set(c.purpose, c);
    const [records, appointments, teleconsults, labBookings, orders, tickets] = counts;
    return {
      account: { email: u.email, phone: u.phone, phoneVerified: !!u.phoneVerifiedAt, city: u.city, since: u.createdAt, twoFactor: !!u.totpEnabledAt, activeSessions: sessions },
      data: [
        { key: 'records', label: 'Medical records in your vault', count: records, href: '/diagnostics/records' },
        { key: 'appointments', label: 'Hospital appointments', count: appointments, href: '/hospitals/upcoming-appointments' },
        { key: 'tele', label: 'Teleconsultations', count: teleconsults, href: '/telemedicine/consultation-history' },
        { key: 'labs', label: 'Lab bookings and reports', count: labBookings, href: '/diagnostics/bookings' },
        { key: 'orders', label: 'Membership orders and payments', count: orders, href: '/membership/transactions' },
        { key: 'tickets', label: 'Support requests', count: tickets, href: '/support/support-ticket' },
      ],
      consents: Array.from(latest.values()).map((c) => ({ purpose: c.purpose, granted: c.granted, version: c.version, at: c.createdAt })),
      activeShares: shares,
      recentAccess: accesses.map((a) => ({ record: a.record.title, viewer: a.viewerName, action: a.action, at: a.at })),
      latestExport: exports[0] ?? null,
      deletion: deletion ? { id: deletion.id, scheduledFor: deletion.scheduledFor, createdAt: deletion.createdAt } : null,
    };
  }

  /* ------------------------------ export ------------------------------ */

  async exports(user: AuthUser) {
    const rows = await this.prisma.dataExport.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 10 });
    const now = new Date();
    return rows.map((r) => ({ id: r.id, sizeBytes: r.sizeBytes, createdAt: r.createdAt, expiresAt: r.expiresAt, available: r.status === 'READY' && r.expiresAt > now && !!r.fileId }));
  }

  /** Builds a machine-readable copy of everything HNW holds about the member, and stores it encrypted. */
  async createExport(user: AuthUser) {
    const recent = await this.prisma.dataExport.findFirst({ where: { userId: user.id, createdAt: { gt: new Date(Date.now() - 10 * 60_000) } } });
    if (recent) throw new ConflictException('An export was made a few minutes ago. Download that one, or try again in 10 minutes.');
    const id = user.id;
    const [profile, consents, memberships, orders, benefitUses, appointments, teleconsults, prescriptions, labBookings, records, shares, accesses, bookings, tickets, notifications, sessions] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id } }),
      this.prisma.consentRecord.findMany({ where: { userId: id }, orderBy: { createdAt: 'asc' } }),
      this.prisma.membership.findMany({ where: { userId: id }, include: { plan: { select: { name: true, tier: true } } } }),
      this.prisma.membershipOrder.findMany({ where: { userId: id } }),
      this.prisma.benefitUsage.findMany({ where: { membership: { userId: id } } }),
      this.prisma.appointment.findMany({ where: { userId: id }, include: { summary: true, referrals: true } }),
      this.prisma.teleConsult.findMany({ where: { userId: id }, include: { messages: true, shares: true, feedback: true } }),
      this.prisma.prescription.findMany({ where: { consult: { userId: id } } }),
      this.prisma.labBooking.findMany({ where: { userId: id }, include: { items: true, events: true, report: true } }),
      this.prisma.medicalRecord.findMany({ where: { userId: id, deletedAt: null }, include: { file: { select: { name: true, mime: true, sizeBytes: true } } } }),
      this.prisma.recordShare.findMany({ where: { userId: id }, include: { items: { select: { recordId: true } } } }),
      this.prisma.recordAccess.findMany({ where: { record: { userId: id } } }),
      this.prisma.booking.findMany({ where: { requesterUserId: id } }),
      this.prisma.supportTicket.findMany({ where: { userId: id }, include: { messages: true } }),
      this.prisma.notification.findMany({ where: { userId: id } }),
      this.prisma.session.findMany({ where: { userId: id }, select: { createdAt: true, lastSeenAt: true, userAgent: true, revokedAt: true } }),
    ]);
    const [family, addresses, deliveries, passkeys, saved, identity, stays, legal] = await Promise.all([
      this.prisma.familyMember.findMany({ where: { userId: id }, include: { cards: { select: { cardNumber: true, status: true, issuedAt: true, revokedAt: true } } } }),
      this.prisma.address.findMany({ where: { userId: id } }),
      this.prisma.cardDelivery.findMany({ where: { userId: id } }),
      this.prisma.passkey.findMany({ where: { userId: id }, select: { name: true, createdAt: true, lastUsedAt: true } }),
      this.prisma.savedService.findMany({ where: { userId: id } }),
      this.prisma.identityCheck.findMany({ where: { userId: id } }),
      this.prisma.admission.findMany({ where: { userId: id }, include: { billItems: true, payments: true } }),
      this.prisma.legalAcceptance.findMany({ where: { userId: id }, select: { slug: true, version: true, acceptedAt: true } }),
    ]);
    const doc = {
      about: 'Your data held by HNW — Health & Wealth. Files in your medical vault can be downloaded from the vault itself; this export lists them. Encrypted fields are shown decrypted.',
      generatedAt: new Date().toISOString(),
      profile: readable(profile), consents: readable(consents), memberships: readable(memberships), membershipOrders: readable(orders), benefitUses: readable(benefitUses),
      hospitalAppointments: readable(appointments), teleconsultations: readable(teleconsults), prescriptions: readable(prescriptions), labBookings: readable(labBookings),
      medicalRecords: readable(records), recordShares: readable(shares), recordAccessLog: readable(accesses), marketplaceBookings: readable(bookings),
      supportRequests: readable(tickets), notifications: readable(notifications), signInSessions: readable(sessions),
      familyMembers: readable(family), addresses: readable(addresses), printedCards: readable(deliveries), passkeys: readable(passkeys), savedServices: readable(saved), identityChecks: readable(identity), hospitalStays: readable(stays), legalAcceptances: legal,
    };
    const bytes = Buffer.from(JSON.stringify(doc, null, 2), 'utf8');
    const file = await this.storage.saveGenerated(bytes, `hnw-data-export-${new Date().toISOString().slice(0, 10)}.json`, 'application/json', { userId: id });
    const exp = await this.prisma.dataExport.create({ data: { userId: id, fileId: file.id, sizeBytes: bytes.length, expiresAt: new Date(Date.now() + EXPORT_LINK_DAYS * DAY) } });
    await this.audit.log({ actorUserId: id, action: 'privacy.export_created', entityType: 'DataExport', entityId: exp.id, metadata: { bytes: bytes.length } });
    await this.notify.notifyUsers([id], 'Your data export is ready', `Download it within ${EXPORT_LINK_DAYS} days.`, '/support/data-export');
    return { id: exp.id, sizeBytes: bytes.length, createdAt: exp.createdAt, expiresAt: exp.expiresAt, available: true };
  }

  async exportFile(user: AuthUser, exportId: string) {
    const e = await this.prisma.dataExport.findFirst({ where: { id: exportId, userId: user.id } });
    if (!e || !e.fileId || e.status !== 'READY') throw new NotFoundException('Export not found');
    if (e.expiresAt < new Date()) {
      await this.storage.remove(e.fileId);
      await this.prisma.dataExport.update({ where: { id: e.id }, data: { status: 'EXPIRED', fileId: null } });
      throw new NotFoundException('This export has expired. Make a new one.');
    }
    await this.audit.log({ actorUserId: user.id, action: 'privacy.export_downloaded', entityType: 'DataExport', entityId: e.id });
    return this.storage.read(e.fileId);
  }

  /* ------------------------------ deletion ------------------------------ */

  async requestDeletion(user: AuthUser, reason?: string) {
    const open = await this.prisma.deletionRequest.findFirst({ where: { userId: user.id, status: 'REQUESTED' } });
    if (open) throw new ConflictException('Deletion is already scheduled');
    const orgs = await this.prisma.orgMembership.count({ where: { userId: user.id, role: 'OWNER' } });
    if (orgs) throw new ConflictException('You own a provider organisation on HNW. Transfer ownership or close it before deleting your account.');
    const r = await this.prisma.deletionRequest.create({ data: { userId: user.id, reason: reason || null, scheduledFor: new Date(Date.now() + DELETION_COOLING_DAYS * DAY) } });
    await this.audit.log({ actorUserId: user.id, action: 'privacy.deletion_requested', entityType: 'DeletionRequest', entityId: r.id });
    await this.notify.notifyUsers([user.id], 'Account deletion scheduled', `Your account will be deleted on ${r.scheduledFor.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}. You can cancel until then.`, '/support/data-deletion');
    return { id: r.id, scheduledFor: r.scheduledFor };
  }

  async cancelDeletion(user: AuthUser) {
    const n = await this.prisma.deletionRequest.updateMany({ where: { userId: user.id, status: 'REQUESTED' }, data: { status: 'CANCELLED', cancelledAt: new Date() } });
    if (!n.count) throw new NotFoundException('No deletion is scheduled');
    await this.audit.log({ actorUserId: user.id, action: 'privacy.deletion_cancelled', entityType: 'User', entityId: user.id });
    return { ok: true };
  }

  async deletionQueue(user: AuthUser) {
    if (!isAdmin(user)) throw new ForbiddenException('Administrators only');
    const rows = await this.prisma.deletionRequest.findMany({ orderBy: { scheduledFor: 'asc' }, take: 100, include: { user: { select: { email: true } } } });
    const now = new Date();
    return rows.map((r) => ({ id: r.id, status: r.status, scheduledFor: r.scheduledFor, createdAt: r.createdAt, completedAt: r.completedAt, due: r.status === 'REQUESTED' && r.scheduledFor <= now, account: r.status === 'COMPLETED' ? 'Deleted member' : r.user.email.replace(/^(.).*(@.*)$/, '$1•••$2') }));
  }

  /** Carries out deletions whose cooling-off period has ended. Run by an administrator or a scheduled job. */
  async processDue(user: AuthUser | null) {
    if (user && !isAdmin(user)) throw new ForbiddenException('Administrators only');
    const due = await this.prisma.deletionRequest.findMany({ where: { status: 'REQUESTED', scheduledFor: { lte: new Date() } } });
    let done = 0;
    for (const r of due) {
      await this.erase(r.userId, r.id, user?.id ?? null);
      done++;
    }
    return { processed: done };
  }

  /**
   * Erases personal data while keeping what the law requires: identity fields are replaced, vault records and their
   * files are deleted, shares end, sessions end, optional consents are withdrawn. Payment, tax and provider clinical
   * records stay (encrypted), no longer linked to a name.
   */
  private async erase(userId: string, requestId: string, actorId: string | null) {
    const files = await this.prisma.medicalRecord.findMany({ where: { userId, fileId: { not: null } }, select: { fileId: true } });
    const exportFiles = await this.prisma.dataExport.findMany({ where: { userId, fileId: { not: null } }, select: { fileId: true } });
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.recordShareItem.deleteMany({ where: { share: { userId } } });
      await tx.recordShare.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } });
      await tx.medicalRecord.updateMany({ where: { userId }, data: { deletedAt: now, notesCipher: null, title: 'Deleted', provider: null, fileId: null } });
      await tx.dataExport.updateMany({ where: { userId }, data: { status: 'EXPIRED', fileId: null } });
      await tx.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } });
      await tx.notification.deleteMany({ where: { userId } });
      await tx.familyCard.updateMany({ where: { familyMember: { userId }, status: 'ACTIVE' }, data: { status: 'REVOKED', revokedAt: now } });
      await tx.familyMember.updateMany({ where: { userId }, data: { name: 'Deleted', phone: null, removedAt: now } });
      for (const m of ['address', 'passkey', 'savedService', 'identityCheck', 'emailToken'] as const) await (tx[m] as { deleteMany: (a: object) => Promise<unknown> }).deleteMany({ where: { userId } });
      await tx.supportTicket.deleteMany({ where: { userId, kind: { not: 'GRIEVANCE' } } });
      // Wellness logs are personal and not needed by law: they go. Community posts stay readable only as "Deleted member".
      for (const m of ['wellnessProfile', 'bodyMeasurement', 'workoutLog', 'sleepLog', 'moodEntry', 'mindfulSession', 'wearableLink', 'challengeParticipant', 'offerInterest', 'groupMember', 'volunteerSignup', 'financeProfile', 'savingsGoal', 'financeLead', 'kioskMeasurement', 'kioskReferral', 'aiInteraction', 'healthAlert', 'iotReading', 'iotDevice', 'aiSettings'] as const) await (tx[m] as { deleteMany: (a: object) => Promise<unknown> }).deleteMany({ where: { userId } });
      await tx.kioskSession.updateMany({ where: { userId }, data: { holderMasked: 'Deleted account' } });
      // Sales partner: the account stops earning; PAN and payout history stay for tax records (s.194H), bank details go.
      await tx.salesAgent.updateMany({ where: { userId }, data: { status: 'SUSPENDED', payoutCipher: null, payoutHint: null, reviewNote: 'Account deleted' } });
      // Policies added by hand are the member's own notes; applications and HNW-issued policies stay with the regulated partner.
      await tx.insurancePolicy.deleteMany({ where: { userId, source: 'EXTERNAL' } });
      await tx.advisorBooking.updateMany({ where: { userId, status: { in: ['REQUESTED', 'CONFIRMED'] } }, data: { status: 'CANCELLED' } });
      await tx.communityPost.updateMany({ where: { authorId: userId }, data: { status: 'REMOVED', moderationNote: 'Account deleted' } });
      await tx.communityComment.updateMany({ where: { authorId: userId }, data: { status: 'REMOVED' } });
      await tx.consentRecord.create({ data: { userId, purpose: 'MARKETING_COMMUNICATIONS', version: 'deletion', granted: false, source: 'deletion' } });
      await tx.user.update({
        where: { id: userId },
        data: { email: `deleted-${userId}@deleted.invalid`, name: 'Deleted member', phone: null, phoneVerifiedAt: null, city: null, passwordHash: await bcrypt.hash(randomBytes(24).toString('hex'), 10), totpCipher: null, totpEnabledAt: null, totpBackupHashes: [], dateOfBirth: null, sex: null, prefs: {}, emailVerifiedAt: null, disabledAt: now, deletedAt: now },
      });
      await tx.deletionRequest.update({ where: { id: requestId }, data: { status: 'COMPLETED', completedAt: now } });
      await this.audit.log({ actorUserId: actorId, action: 'privacy.account_erased', entityType: 'User', entityId: userId }, tx);
    });
    for (const f of [...files, ...exportFiles]) if (f.fileId) await this.storage.remove(f.fileId).catch(() => undefined);
  }
}
