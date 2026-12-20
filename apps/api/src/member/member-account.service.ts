import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import * as bcrypt from 'bcryptjs';
import {
  CONSENT_PURPOSES, DEFAULT_ACCESSIBILITY, DEFAULT_QUICK_ACTIONS, EMAIL_TOKEN_TTL_MS, QUICK_ACTIONS, resolveNotificationPrefs,
  type AccessibilityPrefs, type NotificationCategory, type NotificationChannel, type ProfileDetailsInput, type QuickActionCode,
} from '@hnw/validation';
import { PrismaService } from '../common/prisma.service';
import { identityNameMatches } from '@hnw/validation';
import { kycCheck } from './kyc-provider';
import { AuditService } from '../common/audit.service';
import { NotificationsService } from '../common/notifications.service';
import { AuthUser } from '../common/auth.decorators';
import { sha256 } from '../common/crypto';
import { AccountService } from '../account/account.service';
import { EMAIL_GATEWAY, EmailGateway } from './email-gateway';

interface Prefs { notifications?: unknown; accessibility?: Partial<AccessibilityPrefs>; quickActions?: QuickActionCode[]; dismissed?: string[]; walkthroughAt?: string }
const WEB = () => process.env.WEB_ORIGIN ?? 'http://localhost:3000';

@Injectable()
export class MemberAccountService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
    private readonly account: AccountService,
    @Inject(EMAIL_GATEWAY) private readonly email: EmailGateway,
  ) {}

  private async user(id: string) {
    return this.prisma.user.findUniqueOrThrow({ where: { id } });
  }
  prefsOf(u: { prefs: unknown }): Prefs {
    return (u.prefs && typeof u.prefs === 'object' ? u.prefs : {}) as Prefs;
  }
  private async savePrefs(userId: string, patch: Partial<Prefs>) {
    const u = await this.user(userId);
    const prefs = { ...this.prefsOf(u), ...patch };
    await this.prisma.user.update({ where: { id: userId }, data: { prefs: prefs as object } });
    return prefs;
  }

  /* ------------------------------ profile ------------------------------ */
  async details(user: AuthUser) {
    const u = await this.user(user.id);
    const p = this.prefsOf(u);
    return {
      id: u.id, name: u.name, email: u.email, emailVerified: !!u.emailVerifiedAt, phone: u.phone, phoneVerified: !!u.phoneVerifiedAt,
      city: u.city, dateOfBirth: u.dateOfBirth, sex: u.sex, language: u.language, createdAt: u.createdAt, isDemo: u.isDemo,
      walkthroughDone: !!p.walkthroughAt,
    };
  }

  async updateDetails(user: AuthUser, input: ProfileDetailsInput) {
    await this.prisma.user.update({ where: { id: user.id }, data: input });
    await this.audit.log({ actorUserId: user.id, action: 'profile.updated', entityType: 'User', entityId: user.id, metadata: { fields: Object.keys(input) } });
    return this.details(user);
  }

  async walkthroughDone(user: AuthUser) {
    await this.savePrefs(user.id, { walkthroughAt: new Date().toISOString() });
    return { ok: true };
  }

  /* ------------------------------ preferences ------------------------------ */
  async preferences(user: AuthUser) {
    const u = await this.user(user.id);
    const p = this.prefsOf(u);
    const marketing = await this.prisma.consentRecord.findFirst({ where: { userId: user.id, purpose: 'MARKETING_COMMUNICATIONS' }, orderBy: { createdAt: 'desc' } });
    return {
      notifications: resolveNotificationPrefs(p.notifications),
      marketingConsent: !!marketing?.granted,
      accessibility: { ...DEFAULT_ACCESSIBILITY, ...(p.accessibility ?? {}) },
      quickActions: (p.quickActions?.length ? p.quickActions : DEFAULT_QUICK_ACTIONS).filter((c) => QUICK_ACTIONS.some((a) => a.code === c)),
      language: u.language,
    };
  }

  /**
   * Turning on any "Offers" channel records marketing consent; turning the last one off withdraws it, so the consent
   * history always matches what the member chose here.
   */
  async setNotification(user: AuthUser, category: NotificationCategory, channel: NotificationChannel, enabled: boolean, ip?: string) {
    const u = await this.user(user.id);
    const p = this.prefsOf(u);
    const current = resolveNotificationPrefs(p.notifications);
    const def = CONSENT_PURPOSES.find((c) => c.code === 'MARKETING_COMMUNICATIONS')!;
    current[category][channel] = enabled;
    const next = resolveNotificationPrefs(current);
    await this.savePrefs(user.id, { notifications: next });
    if (category === 'OFFERS') {
      const anyOn = Object.values(next.OFFERS).some(Boolean);
      const latest = await this.prisma.consentRecord.findFirst({ where: { userId: user.id, purpose: def.code }, orderBy: { createdAt: 'desc' } });
      if (!!latest?.granted !== anyOn) await this.account.recordConsents(user.id, [{ purpose: def.code, granted: anyOn }], ip);
    }
    await this.audit.log({ actorUserId: user.id, action: 'prefs.notifications', entityType: 'User', entityId: user.id, metadata: { category, channel, enabled } });
    return this.preferences(user);
  }

  async setAccessibility(user: AuthUser, a: AccessibilityPrefs) {
    await this.savePrefs(user.id, { accessibility: a });
    return this.preferences(user);
  }

  async setQuickActions(user: AuthUser, actions: QuickActionCode[]) {
    await this.savePrefs(user.id, { quickActions: Array.from(new Set(actions)) });
    return this.preferences(user);
  }

  async dismiss(user: AuthUser, id: string) {
    const u = await this.user(user.id);
    const d = this.prefsOf(u).dismissed ?? [];
    await this.savePrefs(user.id, { dismissed: Array.from(new Set([...d, id.slice(0, 80)])).slice(-100) });
    return { ok: true };
  }

  /* ------------------------------ email verification & recovery ------------------------------ */
  private async issueEmailToken(userId: string, email: string, purpose: 'VERIFY_EMAIL' | 'RESET_PASSWORD') {
    const token = randomBytes(32).toString('base64url');
    await this.prisma.emailToken.updateMany({ where: { userId, purpose, usedAt: null }, data: { usedAt: new Date() } });
    await this.prisma.emailToken.create({ data: { userId, email, purpose, tokenHash: sha256(token), expiresAt: new Date(Date.now() + EMAIL_TOKEN_TTL_MS[purpose]) } });
    return token;
  }

  private async useEmailToken(token: string, purpose: 'VERIFY_EMAIL' | 'RESET_PASSWORD') {
    const row = await this.prisma.emailToken.findUnique({ where: { tokenHash: sha256(token) } });
    const bad = () => new BadRequestException('This link is invalid or has expired. Ask for a new one.');
    if (!row || row.purpose !== purpose || row.usedAt || row.expiresAt < new Date()) throw bad();
    const res = await this.prisma.emailToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
    if (res.count !== 1) throw bad();
    return row;
  }

  async sendVerification(user: AuthUser) {
    const u = await this.user(user.id);
    if (u.emailVerifiedAt) return { ok: true, alreadyVerified: true };
    const recent = await this.prisma.emailToken.count({ where: { userId: u.id, purpose: 'VERIFY_EMAIL', createdAt: { gt: new Date(Date.now() - 10 * 60_000) } } });
    if (recent >= 3) throw new ConflictException('Too many emails sent. Try again in 10 minutes.');
    const token = await this.issueEmailToken(u.id, u.email, 'VERIFY_EMAIL');
    const link = `${WEB()}/auth/email-verification?token=${token}`;
    await this.email.send(u.email, 'Verify your HNW email address', `Open this link within 24 hours to verify your email: ${link}`);
    return { ok: true, sentTo: u.email.replace(/^(.).*(@.*)$/, '$1•••$2'), ...(this.email.isSandbox ? { devLink: `/auth/email-verification?token=${token}` } : {}) };
  }

  async confirmEmail(token: string) {
    const row = await this.useEmailToken(token, 'VERIFY_EMAIL');
    const u = await this.user(row.userId);
    if (u.email !== row.email) throw new BadRequestException('Your email address changed after this link was sent. Ask for a new one.');
    await this.prisma.user.update({ where: { id: u.id }, data: { emailVerifiedAt: new Date() } });
    await this.audit.log({ actorUserId: u.id, action: 'auth.email_verified', entityType: 'User', entityId: u.id });
    return { ok: true, email: u.email };
  }

  /** Same answer whether or not the account exists, so it cannot be used to find registered emails. */
  async requestReset(email: string) {
    const u = await this.prisma.user.findUnique({ where: { email } });
    let devLink: string | undefined;
    if (u && !u.disabledAt && !u.deletedAt) {
      const recent = await this.prisma.emailToken.count({ where: { userId: u.id, purpose: 'RESET_PASSWORD', createdAt: { gt: new Date(Date.now() - 10 * 60_000) } } });
      if (recent < 3) {
        const token = await this.issueEmailToken(u.id, u.email, 'RESET_PASSWORD');
        await this.email.send(u.email, 'Reset your HNW password', `Open this link within 30 minutes to choose a new password: ${WEB()}/auth/account-recovery?token=${token}. If you did not ask for this, ignore this email.`);
        await this.audit.log({ actorUserId: u.id, action: 'auth.reset_requested', entityType: 'User', entityId: u.id });
        if (this.email.isSandbox) devLink = `/auth/account-recovery?token=${token}`;
      }
    }
    return { ok: true, message: 'If an account uses this email, we have sent a link to reset the password.', ...(devLink ? { devLink } : {}) };
  }

  private async setPassword(userId: string, password: string, via: string) {
    const passwordHash = await bcrypt.hash(password, 11);
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash } });
    // Every existing session ends: whoever had the old password is signed out.
    await this.prisma.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
    await this.audit.log({ actorUserId: userId, action: 'auth.password_reset', entityType: 'User', entityId: userId, metadata: { via } });
    await this.notify.notifyUsers([userId], 'Your password was changed', 'All devices were signed out. If this was not you, contact support straight away.', '/support', undefined, 'SECURITY');
  }

  async resetWithToken(token: string, password: string) {
    const row = await this.useEmailToken(token, 'RESET_PASSWORD');
    await this.setPassword(row.userId, password, 'email');
    // Following the link proves control of the email address.
    await this.prisma.user.updateMany({ where: { id: row.userId, email: row.email, emailVerifiedAt: null }, data: { emailVerifiedAt: new Date() } });
    return { ok: true };
  }

  async resetWithOtp(phone: string, code: string, password: string) {
    const ch = await this.account.consumeOtp({ phone, code, purpose: 'RESET_PASSWORD' });
    const u = await this.prisma.user.findUnique({ where: { id: ch.userId! } });
    if (!u || u.phone !== phone || !u.phoneVerifiedAt || u.disabledAt) throw new UnauthorizedException('The code is incorrect or has expired. Request a new code.');
    await this.setPassword(u.id, password, 'sms');
    return { ok: true };
  }

  /* ------------------------------ deactivation ------------------------------ */
  async deactivationCheck(user: AuthUser) {
    const now = new Date();
    const [appointments, consults, labs, bookings, owned, stays] = await Promise.all([
      this.prisma.appointment.count({ where: { userId: user.id, status: { in: ['BOOKED', 'CHECKED_IN', 'IN_CONSULTATION'] }, slot: { endsAt: { gt: now } } } }),
      this.prisma.teleConsult.count({ where: { userId: user.id, status: { in: ['WAITING', 'IN_CALL'] } } }),
      this.prisma.labBooking.count({ where: { userId: user.id, status: { in: ['BOOKED', 'COLLECTED', 'PROCESSING'] } } }),
      this.prisma.booking.count({ where: { requesterUserId: user.id, status: { in: ['REQUESTED', 'CONTRACT_PENDING', 'PAYMENT_PENDING', 'AWAITING_ADMISSION_CONFIRMATION', 'CONFIRMED', 'IN_PROGRESS'] } } }),
      this.prisma.orgMembership.count({ where: { userId: user.id, role: 'OWNER' } }),
      this.prisma.admission.count({ where: { userId: user.id, status: { in: ['REQUESTED', 'PRE_ADMISSION', 'ADMITTED', 'DISCHARGED'] } } }),
    ]);
    const blockers: string[] = [];
    if (appointments) blockers.push(`${appointments} upcoming hospital appointment${appointments > 1 ? 's' : ''}`);
    if (consults) blockers.push(`${consults} open teleconsultation${consults > 1 ? 's' : ''}`);
    if (labs) blockers.push(`${labs} lab booking${labs > 1 ? 's' : ''} in progress`);
    if (bookings) blockers.push(`${bookings} marketplace booking${bookings > 1 ? 's' : ''} in progress`);
    if (stays) blockers.push(`${stays} hospital stay${stays > 1 ? 's' : ''} not yet closed`);
    if (owned) blockers.push('you own a provider organisation — hand it over first');
    return { blockers, canDeactivate: blockers.length === 0 };
  }

  async deactivate(user: AuthUser, password: string, reason?: string) {
    const u = await this.user(user.id);
    if (!(await bcrypt.compare(password, u.passwordHash))) throw new ForbiddenException('Incorrect password');
    const check = await this.deactivationCheck(user);
    if (!check.canDeactivate) throw new ConflictException(`Finish or cancel first: ${check.blockers.join('; ')}`);
    await this.prisma.user.update({ where: { id: u.id }, data: { deactivatedAt: new Date() } });
    await this.prisma.session.updateMany({ where: { userId: u.id, revokedAt: null }, data: { revokedAt: new Date() } });
    await this.audit.log({ actorUserId: u.id, action: 'account.deactivated', entityType: 'User', entityId: u.id, metadata: { reason: reason?.slice(0, 200) } });
    return { ok: true };
  }

  /* ------------------------------ identity ------------------------------ */
  identityChecks(user: AuthUser) {
    return this.prisma.identityCheck.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, select: { id: true, docType: true, last4: true, nameOnDoc: true, status: true, provider: true, note: true, createdAt: true, reviewedAt: true } });
  }

  /**
   * Records an identity verification request and runs it through the KYC adapter (sandbox until a licensed provider is
   * connected). Only the last 4 characters of the document number are kept. Name mismatches go to a person at HNW.
   */
  async submitIdentity(user: AuthUser, input: { docType: string; number: string; nameOnDoc: string }) {
    const [pending, verified, me] = await Promise.all([
      this.prisma.identityCheck.count({ where: { userId: user.id, status: 'SUBMITTED' } }),
      this.prisma.identityCheck.count({ where: { userId: user.id, status: 'VERIFIED' } }),
      this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { name: true } }),
    ]);
    if (pending) throw new ConflictException('You already have a request waiting for review');
    if (verified) throw new ConflictException('Your identity is already verified');
    const clean = input.number.replace(/\s/g, '');
    const r = kycCheck({ ...input, accountName: me.name });
    const status = r.outcome === 'REVIEW' ? 'SUBMITTED' : r.outcome;
    const row = await this.prisma.identityCheck.create({
      data: { userId: user.id, docType: input.docType, last4: clean.slice(-4), nameOnDoc: input.nameOnDoc, provider: r.provider, status, note: r.reason, reviewedAt: status === 'SUBMITTED' ? null : new Date() },
    });
    await this.audit.log({ actorUserId: user.id, action: 'identity.submitted', entityType: 'IdentityCheck', entityId: row.id, metadata: { docType: input.docType, outcome: r.outcome } });
    return row;
  }

  /* ---------------------------- identity review (admin) ---------------------------- */
  async identityQueue(status = 'SUBMITTED') {
    const rows = await this.prisma.identityCheck.findMany({
      where: status === 'ALL' ? {} : { status }, orderBy: { createdAt: status === 'SUBMITTED' ? 'asc' : 'desc' }, take: 100,
      include: { user: { select: { id: true, name: true, email: true, phone: true } } },
    });
    const counts = await this.prisma.identityCheck.groupBy({ by: ['status'], _count: true });
    return {
      counts: Object.fromEntries(counts.map((c) => [c.status, c._count])),
      items: rows.map((r) => ({
        id: r.id, docType: r.docType, last4: r.last4, nameOnDoc: r.nameOnDoc, status: r.status, provider: r.provider, note: r.note, createdAt: r.createdAt, reviewedAt: r.reviewedAt,
        member: { id: r.user.id, fullName: r.user.name, email: r.user.email, phone: r.user.phone ? `••••••${r.user.phone.slice(-4)}` : null },
        nameMatches: identityNameMatches(r.nameOnDoc, r.user.name),
      })),
    };
  }

  async decideIdentity(actor: AuthUser, id: string, input: { decision: 'VERIFIED' | 'REJECTED'; note: string }) {
    const row = await this.prisma.identityCheck.findUnique({ where: { id } });
    if (!row) throw new NotFoundException();
    if (row.status !== 'SUBMITTED') throw new ConflictException('This request has already been decided');
    const done = await this.prisma.identityCheck.updateMany({ where: { id, status: 'SUBMITTED' }, data: { status: input.decision, note: input.note, reviewedAt: new Date() } });
    if (!done.count) throw new ConflictException('This request has already been decided');
    await this.audit.log({ actorUserId: actor.id, action: `identity.${input.decision.toLowerCase()}`, entityType: 'IdentityCheck', entityId: id, metadata: { userId: row.userId } });
    await this.notify.notifyUsers([row.userId], input.decision === 'VERIFIED' ? 'Identity verified' : 'Identity check not approved', input.decision === 'VERIFIED' ? 'Your identity check is complete.' : `Reason: ${input.note}. You can submit again.`, '/auth/identity-verification', undefined, 'SECURITY');
    return { id, status: input.decision };
  }

  async findUser(id: string) {
    const u = await this.prisma.user.findUnique({ where: { id } });
    if (!u) throw new NotFoundException();
    return u;
  }
}
