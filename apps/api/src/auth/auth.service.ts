import { LegalService } from '../legal/legal.service';
import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { CONSENT_VERSION, normalizeIndianMobile, type LoginInput, type RegisterInput } from '@hnw/validation';
import { PrismaService } from '../common/prisma.service';
import { RewardsService } from '../rewards/rewards.service';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/auth.decorators';
import { hashIp } from '../common/crypto';

const SESSION_DAYS = 7;
const CHALLENGE_MINUTES = 5;

export type SessionResult = { token: string; maxAgeMs: number } | { twoFactorRequired: true; challenge: string };

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
    private readonly rewards: RewardsService,
    private readonly legal: LegalService,
  ) {}

  async register(input: RegisterInput, meta: { ip?: string; ua?: string }) {
    const exists = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (exists) throw new ConflictException('An account with this email already exists');
    const passwordHash = await bcrypt.hash(input.password, 11);
    const user = await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: { email: input.email, name: input.name, phone: input.phone ? normalizeIndianMobile(input.phone) : undefined, passwordHash },
      });
      // DPDP: record the consent given at sign-up (required notices + the optional marketing choice).
      await tx.consentRecord.createMany({
        data: [
          { userId: u.id, purpose: 'TERMS_OF_USE', granted: true, version: CONSENT_VERSION, ipHash: hashIp(meta.ip) },
          { userId: u.id, purpose: 'PRIVACY_NOTICE', granted: true, version: CONSENT_VERSION, ipHash: hashIp(meta.ip) },
          { userId: u.id, purpose: 'MARKETING_COMMUNICATIONS', granted: !!input.marketing, version: CONSENT_VERSION, ipHash: hashIp(meta.ip) },
        ],
      });
      return u;
    });
    await this.audit.log({ actorUserId: user.id, action: 'auth.register', entityType: 'User', entityId: user.id, ipHash: hashIp(meta.ip) });
    // Single-level referral: recorded once the account exists; a bad code never blocks sign-up.
    if (input.referralCode) await this.rewards.onRegistered(user.id, input.referralCode);
    // The sign-up form requires agreeing to the terms and privacy notice: keep which versions were accepted.
    await this.legal.acceptAllRequired(user.id);
    return this.issueSession(user.id, meta);
  }

  async login(input: LoginInput, meta: { ip?: string; ua?: string }) {
    const user = await this.prisma.user.findUnique({ where: { email: input.email } });
    // Constant-ish time: always run bcrypt.
    const ok = await bcrypt.compare(input.password, user?.passwordHash ?? '$2a$11$invalidinvalidinvalidinvalidinvalidinvalidinvalidinv');
    if (!user || !ok || user.disabledAt) {
      await this.audit.log({ action: 'auth.login_failed', entityType: 'User', entityId: user?.id, ipHash: hashIp(meta.ip) });
      throw new UnauthorizedException('Incorrect email or password');
    }
    await this.audit.log({ actorUserId: user.id, action: 'auth.login', entityType: 'User', entityId: user.id, ipHash: hashIp(meta.ip) });
    return this.startSession(user, meta);
  }

  /**
   * After the first factor: issues a session, or — when the member has two-factor sign-in on — a short-lived signed
   * challenge that must be completed with an authenticator or backup code.
   */
  async startSession(user: { id: string; totpEnabledAt: Date | null }, meta: { ip?: string; ua?: string }): Promise<SessionResult> {
    if (!user.totpEnabledAt) return this.issueSession(user.id, meta);
    const challenge = await this.jwt.signAsync({ sub: user.id, purpose: '2fa' }, { expiresIn: `${CHALLENGE_MINUTES}m` });
    return { twoFactorRequired: true, challenge };
  }

  /** Reads a two-factor challenge; returns the user id or null. */
  async readChallenge(challenge: string): Promise<string | null> {
    try {
      const p = await this.jwt.verifyAsync<{ sub: string; purpose?: string }>(challenge);
      return p.purpose === '2fa' ? p.sub : null;
    } catch {
      return null;
    }
  }

  /** Issues a session for a user already authenticated by another factor (e.g. OTP). */
  issueSessionFor(userId: string, meta: { ip?: string; ua?: string }) {
    return this.issueSession(userId, meta);
  }

  private async issueSession(userId: string, meta: { ip?: string; ua?: string }) {
    // A member who paused their account reactivates it by signing in again.
    const back = await this.prisma.user.updateMany({ where: { id: userId, deactivatedAt: { not: null } }, data: { deactivatedAt: null } });
    if (back.count) {
      await this.audit.log({ actorUserId: userId, action: 'account.reactivated', entityType: 'User', entityId: userId });
      await this.prisma.notification.create({ data: { userId, title: 'Welcome back', body: 'Your HNW account is active again.', link: '/member' } });
    }
    const session = await this.prisma.session.create({
      data: {
        userId,
        userAgent: meta.ua?.slice(0, 300),
        ipHash: hashIp(meta.ip),
        expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000),
      },
    });
    const token = await this.jwt.signAsync({ sub: userId, sid: session.id }, { expiresIn: `${SESSION_DAYS}d` });
    return { token, maxAgeMs: SESSION_DAYS * 86_400_000 };
  }

  async logout(sessionId: string) {
    await this.prisma.session.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async resolveToken(token: string): Promise<AuthUser | null> {
    let payload: { sub: string; sid: string };
    try {
      payload = await this.jwt.verifyAsync(token);
    } catch {
      return null;
    }
    // Two-factor challenges carry no session id and must never work as a session.
    if (typeof payload.sid !== 'string' || typeof payload.sub !== 'string') return null;
    const session = await this.prisma.session.findUnique({
      where: { id: payload.sid },
      include: { user: { include: { memberships: { include: { org: true } } } } },
    });
    if (!session || session.revokedAt || session.expiresAt < new Date() || session.userId !== payload.sub) return null;
    const u = session.user;
    if (u.disabledAt) return null;
    return {
      id: u.id,
      email: u.email,
      name: u.name,
      platformRole: u.platformRole,
      sessionId: session.id,
      memberships: u.memberships.map((m) => ({
        orgId: m.orgId,
        role: m.role,
        orgType: m.org.type,
        orgName: m.org.displayName,
      })),
    };
  }

  async me(user: AuthUser) {
    const [unread, orgs] = await Promise.all([
      this.prisma.notification.count({ where: { userId: user.id, readAt: null } }),
      this.prisma.organization.findMany({
        where: { id: { in: user.memberships.map((m) => m.orgId) } },
        select: { id: true, displayName: true, type: true, verificationStatus: true, city: true },
      }),
    ]);
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      platformRole: user.platformRole,
      unreadNotifications: unread,
      organizations: orgs.map((o) => ({ ...o, role: user.memberships.find((m) => m.orgId === o.id)?.role })),
    };
  }
}
