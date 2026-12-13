import { BadRequestException, ConflictException, Inject, Injectable, HttpException, HttpStatus, UnauthorizedException } from '@nestjs/common';
import { createHmac, randomInt, timingSafeEqual } from 'crypto';
import {
  CONSENT_PURPOSES,
  CONSENT_VERSION,
  OTP_MAX_ATTEMPTS,
  OTP_MAX_REQUESTS_PER_10_MIN,
  OTP_TTL_MS,
  type ConsentPurpose,
  type OtpRequestInput,
  type OtpVerifyInput,
  type ProfileUpdateInput,
} from '@hnw/validation';
import { PrismaService, Tx } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/auth.decorators';
import { hashIp } from '../common/crypto';
import { AuthService } from '../auth/auth.service';
import { MembershipService } from '../membership/membership.service';
import { SMS_GATEWAY, type SmsGateway } from './sms-gateway';

const codeHash = (challengeId: string, code: string) => createHmac('sha256', process.env.JWT_SECRET ?? '').update(`${challengeId}:${code}`).digest('hex');

@Injectable()
export class AccountService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly auth: AuthService,
    private readonly membership: MembershipService,
    @Inject(SMS_GATEWAY) private readonly sms: SmsGateway,
  ) {}

  /* ------------------------------ consent ------------------------------ */

  async recordConsents(userId: string, grants: Array<{ purpose: ConsentPurpose; granted: boolean }>, ip?: string, tx?: Tx) {
    await (tx ?? this.prisma).consentRecord.createMany({ data: grants.map((g) => ({ userId, purpose: g.purpose, granted: g.granted, version: CONSENT_VERSION, ipHash: hashIp(ip) })) });
  }

  async consents(user: AuthUser) {
    const history = await this.prisma.consentRecord.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' } });
    return {
      version: CONSENT_VERSION,
      purposes: CONSENT_PURPOSES.map((p) => {
        const latest = history.find((h) => h.purpose === p.code);
        return { ...p, granted: latest?.granted ?? false, version: latest?.version ?? null, updatedAt: latest?.createdAt ?? null };
      }),
      history: history.map((h) => ({ id: h.id, purpose: h.purpose, granted: h.granted, version: h.version, createdAt: h.createdAt })),
    };
  }

  async updateConsent(user: AuthUser, purpose: ConsentPurpose, granted: boolean, ip?: string) {
    const def = CONSENT_PURPOSES.find((p) => p.code === purpose)!;
    if (def.required && !granted) {
      throw new BadRequestException(`${def.title} is needed to use HNW. To withdraw it, request account deletion from Support → Data deletion.`);
    }
    await this.recordConsents(user.id, [{ purpose, granted }], ip);
    await this.audit.log({ actorUserId: user.id, action: granted ? 'consent.granted' : 'consent.withdrawn', entityType: 'ConsentRecord', entityId: user.id, metadata: { purpose } });
    return this.consents(user);
  }

  /* ------------------------------ OTP ------------------------------ */

  /**
   * Sends a one-time code. LOGIN codes are only sent to a phone that a member has already verified; the response is
   * the same either way so the endpoint cannot be used to discover registered numbers.
   */
  async requestOtp(input: OtpRequestInput, user: AuthUser | null) {
    let targetUserId: string | null = null;
    if (input.purpose === 'VERIFY_PHONE') {
      if (!user) throw new UnauthorizedException('Sign in to verify a mobile number');
      const taken = await this.prisma.user.findFirst({ where: { phone: input.phone, phoneVerifiedAt: { not: null }, id: { not: user.id } } });
      if (taken) throw new ConflictException('This mobile number is already verified on another account');
      targetUserId = user.id;
    } else {
      const owner = await this.prisma.user.findFirst({ where: { phone: input.phone, phoneVerifiedAt: { not: null }, disabledAt: null } });
      targetUserId = owner?.id ?? null;
    }
    const recent = await this.prisma.otpChallenge.count({ where: { phone: input.phone, purpose: input.purpose, createdAt: { gt: new Date(Date.now() - 10 * 60_000) } } });
    if (recent >= OTP_MAX_REQUESTS_PER_10_MIN) throw new HttpException('Too many codes requested. Try again in 10 minutes.', HttpStatus.TOO_MANY_REQUESTS);

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const ch = await this.prisma.otpChallenge.create({ data: { phone: input.phone, purpose: input.purpose, userId: targetUserId, codeHash: 'pending', expiresAt: new Date(Date.now() + OTP_TTL_MS) } });
    await this.prisma.otpChallenge.update({ where: { id: ch.id }, data: { codeHash: codeHash(ch.id, code) } });
    if (targetUserId) await this.sms.send(input.phone, `${code} is your HNW verification code. It expires in 5 minutes. Do not share it with anyone.`);
    return {
      ok: true,
      expiresInSeconds: OTP_TTL_MS / 1000,
      // Development only: the sandbox has no real SMS, so the code is returned to make the flow testable.
      ...(this.sms.isSandbox && targetUserId ? { devCode: code } : {}),
    };
  }

  async consumeOtp(input: OtpVerifyInput) {
    const ch = await this.prisma.otpChallenge.findFirst({ where: { phone: input.phone, purpose: input.purpose, consumedAt: null }, orderBy: { createdAt: 'desc' } });
    const fail = () => new UnauthorizedException('The code is incorrect or has expired. Request a new code.');
    if (!ch || ch.expiresAt < new Date() || ch.attempts >= OTP_MAX_ATTEMPTS || !ch.userId) throw fail();
    const expected = Buffer.from(ch.codeHash, 'hex');
    const got = Buffer.from(codeHash(ch.id, input.code), 'hex');
    if (expected.length !== got.length || !timingSafeEqual(expected, got)) {
      await this.prisma.otpChallenge.update({ where: { id: ch.id }, data: { attempts: { increment: 1 } } });
      throw fail();
    }
    // Single use, guarded against a concurrent second verification.
    const res = await this.prisma.otpChallenge.updateMany({ where: { id: ch.id, consumedAt: null }, data: { consumedAt: new Date() } });
    if (res.count !== 1) throw fail();
    return ch;
  }

  async verifyOtpLogin(input: OtpVerifyInput, meta: { ip?: string; ua?: string }) {
    const ch = await this.consumeOtp({ ...input, purpose: 'LOGIN' });
    const user = await this.prisma.user.findUnique({ where: { id: ch.userId! } });
    if (!user || user.disabledAt || user.phone !== input.phone || !user.phoneVerifiedAt) throw new UnauthorizedException('The code is incorrect or has expired. Request a new code.');
    await this.audit.log({ actorUserId: user.id, action: 'auth.login_otp', entityType: 'User', entityId: user.id, ipHash: hashIp(meta.ip) });
    return this.auth.startSession(user, meta);
  }

  async verifyPhone(user: AuthUser, input: OtpVerifyInput) {
    const ch = await this.consumeOtp({ ...input, purpose: 'VERIFY_PHONE' });
    if (ch.userId !== user.id) throw new UnauthorizedException('The code is incorrect or has expired. Request a new code.');
    const taken = await this.prisma.user.findFirst({ where: { phone: input.phone, phoneVerifiedAt: { not: null }, id: { not: user.id } } });
    if (taken) throw new ConflictException('This mobile number is already verified on another account');
    await this.prisma.user.update({ where: { id: user.id }, data: { phone: input.phone, phoneVerifiedAt: new Date() } });
    await this.audit.log({ actorUserId: user.id, action: 'auth.phone_verified', entityType: 'User', entityId: user.id });
    return this.profile(user);
  }

  /* ------------------------------ profile & member home ------------------------------ */

  async profile(user: AuthUser) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { id: true, name: true, email: true, emailVerifiedAt: true, phone: true, phoneVerifiedAt: true, city: true, createdAt: true, isDemo: true } });
    return u;
  }

  async updateProfile(user: AuthUser, input: ProfileUpdateInput) {
    await this.prisma.user.update({ where: { id: user.id }, data: input });
    await this.audit.log({ actorUserId: user.id, action: 'profile.updated', entityType: 'User', entityId: user.id, metadata: { fields: Object.keys(input) } });
    return this.profile(user);
  }

  /** One call for the member home screen. Contains no clinical data. */
  async home(user: AuthUser) {
    const now = new Date();
    const [profile, membership, bookings, unread, latest, consents, appointments] = await Promise.all([
      this.profile(user),
      this.membership.mine(user),
      this.prisma.booking.findMany({
        where: { requesterUserId: user.id, requesterType: 'MEMBER' },
        select: { id: true, code: true, status: true, startsAt: true, totalPaise: true, resource: { select: { title: true, vertical: true } }, providerOrg: { select: { displayName: true, city: true } } },
        orderBy: { startsAt: 'asc' },
      }),
      this.prisma.notification.count({ where: { userId: user.id, readAt: null } }),
      this.prisma.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 5 }),
      this.consents(user),
      this.prisma.appointment.findMany({
        where: { userId: user.id, status: { in: ['BOOKED', 'CHECKED_IN', 'IN_CONSULTATION'] }, slot: { endsAt: { gt: now } } },
        orderBy: { slot: { startsAt: 'asc' } },
        take: 3,
        select: { id: true, code: true, status: true, slot: { select: { startsAt: true, session: { select: { professional: { select: { fullName: true } } } } } }, org: { select: { displayName: true } }, department: { select: { name: true } } },
      }),
    ]);
    const closed = ['COMPLETED', 'SETTLED', 'CANCELLED', 'REJECTED', 'EXPIRED'];
    const open = bookings.filter((b) => !closed.includes(b.status));
    const upcoming = open.filter((b) => b.startsAt > now).slice(0, 3);
    const checklist = [
      { key: 'phone', label: 'Verify your mobile number', done: !!profile.phoneVerifiedAt, href: '/auth/mobile-otp' },
      { key: 'email', label: 'Verify your email', done: !!profile.emailVerifiedAt, href: '/auth/email-verification' },
      { key: 'city', label: 'Add your city', done: !!profile.city, href: '/auth/profile-details' },
      { key: 'membership', label: 'Choose a membership', done: !!membership && membership.status !== 'PENDING_PAYMENT', href: '/membership/card-comparison' },
      { key: 'activate', label: 'Activate your digital card', done: membership?.status === 'ACTIVE', href: '/auth/digital-card-activation' },
    ];
    return {
      profile,
      membership,
      bookings: { open: open.length, total: bookings.length, upcoming },
      appointments,
      notifications: { unread, latest },
      consents: { optionalGranted: consents.purposes.filter((p) => !p.required && p.granted).length, optionalTotal: consents.purposes.filter((p) => !p.required).length },
      checklist,
    };
  }
}
