import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import type { LoginInput, RegisterInput } from '@hnw/validation';
import { PrismaService } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/auth.decorators';
import { hashIp } from '../common/crypto';

const SESSION_DAYS = 7;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
  ) {}

  async register(input: RegisterInput, meta: { ip?: string; ua?: string }) {
    const exists = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (exists) throw new ConflictException('An account with this email already exists');
    const user = await this.prisma.user.create({
      data: {
        email: input.email,
        name: input.name,
        phone: input.phone,
        passwordHash: await bcrypt.hash(input.password, 11),
      },
    });
    await this.audit.log({ actorUserId: user.id, action: 'auth.register', entityType: 'User', entityId: user.id, ipHash: hashIp(meta.ip) });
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
    return this.issueSession(user.id, meta);
  }

  private async issueSession(userId: string, meta: { ip?: string; ua?: string }) {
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
