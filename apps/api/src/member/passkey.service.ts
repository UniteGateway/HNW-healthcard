import { BadRequestException, ConflictException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
  type AuthenticationResponseJSON, type AuthenticatorTransportFuture, type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { PrismaService } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { NotificationsService } from '../common/notifications.service';
import { AuthUser } from '../common/auth.decorators';
import { hashIp, sha256 } from '../common/crypto';
import { AuthService } from '../auth/auth.service';

const RP_ID = () => process.env.WEBAUTHN_RP_ID ?? 'localhost';
const ORIGIN = () => process.env.WEB_ORIGIN ?? 'http://localhost:3000';
const MAX_PASSKEYS = 10;

/**
 * Passkeys (WebAuthn): sign in with the phone's or laptop's fingerprint, face or screen lock. The private key never
 * leaves the device; HNW stores only the public key. User verification is required, so a passkey counts as both factors.
 * Challenges are carried in a signed 5-minute token and each can be used once.
 */
@Injectable()
export class PasskeyService {
  /** Used challenges until they expire. For several API instances move this to Redis (see go-live checklist). */
  private used = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
    private readonly auth: AuthService,
  ) {}

  private async ceremony(purpose: 'webauthn-reg' | 'webauthn-auth', challenge: string, sub?: string) {
    return this.jwt.signAsync({ purpose, challenge, ...(sub ? { sub } : {}) }, { expiresIn: '5m' });
  }

  private async readCeremony(token: string, purpose: string, sub?: string): Promise<string> {
    let p: { purpose?: string; challenge?: string; sub?: string; exp?: number };
    try {
      p = await this.jwt.verifyAsync(token);
    } catch {
      throw new BadRequestException('This request has expired. Try again.');
    }
    if (p.purpose !== purpose || !p.challenge || (sub && p.sub !== sub)) throw new BadRequestException('Invalid passkey request');
    const now = Date.now();
    for (const [k, exp] of this.used) if (exp < now) this.used.delete(k);
    const key = sha256(p.challenge);
    if (this.used.has(key)) throw new BadRequestException('This request was already used. Try again.');
    this.used.set(key, (p.exp ?? 0) * 1000 || now + 300_000);
    return p.challenge;
  }

  list(user: AuthUser) {
    return this.prisma.passkey.findMany({ where: { userId: user.id }, select: { id: true, name: true, createdAt: true, lastUsedAt: true, transports: true }, orderBy: { createdAt: 'asc' } });
  }

  async registrationOptions(user: AuthUser) {
    const existing = await this.prisma.passkey.findMany({ where: { userId: user.id } });
    if (existing.length >= MAX_PASSKEYS) throw new ConflictException(`You can add up to ${MAX_PASSKEYS} passkeys`);
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    const options = await generateRegistrationOptions({
      rpName: 'HNW — Health & Wealth',
      rpID: RP_ID(),
      userName: u.email,
      userDisplayName: u.name,
      userID: new TextEncoder().encode(u.id),
      attestationType: 'none',
      excludeCredentials: existing.map((p) => ({ id: p.credentialId, transports: p.transports as AuthenticatorTransportFuture[] })),
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    });
    return { options, ceremony: await this.ceremony('webauthn-reg', options.challenge, user.id) };
  }

  async register(user: AuthUser, ceremony: string, response: RegistrationResponseJSON, name?: string) {
    const challenge = await this.readCeremony(ceremony, 'webauthn-reg', user.id);
    let v;
    try {
      v = await verifyRegistrationResponse({ response, expectedChallenge: challenge, expectedOrigin: ORIGIN(), expectedRPID: RP_ID(), requireUserVerification: true });
    } catch (e) {
      throw new BadRequestException(`Passkey could not be added: ${(e as Error).message}`);
    }
    if (!v.verified || !v.registrationInfo) throw new BadRequestException('Passkey could not be verified');
    const c = v.registrationInfo.credential;
    if (await this.prisma.passkey.findUnique({ where: { credentialId: c.id } })) throw new ConflictException('This passkey is already registered');
    const row = await this.prisma.passkey.create({ data: { userId: user.id, credentialId: c.id, publicKey: Buffer.from(c.publicKey), counter: c.counter, transports: c.transports ?? [], name: (name || 'Passkey').slice(0, 60) } });
    await this.audit.log({ actorUserId: user.id, action: 'auth.passkey_added', entityType: 'Passkey', entityId: row.id });
    await this.notify.notifyUsers([user.id], 'Passkey added', `"${row.name}" can now be used to sign in. If this was not you, remove it and contact support.`, '/auth/biometric-login', undefined, 'SECURITY');
    return { id: row.id, name: row.name, createdAt: row.createdAt };
  }

  async rename(user: AuthUser, id: string, name: string) {
    const p = await this.prisma.passkey.findUnique({ where: { id } });
    if (!p || p.userId !== user.id) throw new NotFoundException('Passkey not found');
    return this.prisma.passkey.update({ where: { id }, data: { name: name.slice(0, 60) }, select: { id: true, name: true } });
  }

  async remove(user: AuthUser, id: string) {
    const p = await this.prisma.passkey.findUnique({ where: { id } });
    if (!p || p.userId !== user.id) throw new NotFoundException('Passkey not found');
    await this.prisma.passkey.delete({ where: { id } });
    await this.audit.log({ actorUserId: user.id, action: 'auth.passkey_removed', entityType: 'Passkey', entityId: id });
    return { ok: true };
  }

  async loginOptions() {
    const options = await generateAuthenticationOptions({ rpID: RP_ID(), userVerification: 'required', allowCredentials: [] });
    return { options, ceremony: await this.ceremony('webauthn-auth', options.challenge) };
  }

  async login(ceremony: string, response: AuthenticationResponseJSON, meta: { ip?: string; ua?: string }) {
    const challenge = await this.readCeremony(ceremony, 'webauthn-auth');
    const pk = await this.prisma.passkey.findUnique({ where: { credentialId: response.id }, include: { user: true } });
    const fail = () => new UnauthorizedException('This passkey is not recognised');
    if (!pk || pk.user.disabledAt || pk.user.deletedAt) throw fail();
    let v;
    try {
      v = await verifyAuthenticationResponse({
        response, expectedChallenge: challenge, expectedOrigin: ORIGIN(), expectedRPID: RP_ID(), requireUserVerification: true,
        credential: { id: pk.credentialId, publicKey: new Uint8Array(pk.publicKey), counter: pk.counter, transports: pk.transports as AuthenticatorTransportFuture[] },
      });
    } catch {
      await this.audit.log({ action: 'auth.passkey_failed', entityType: 'User', entityId: pk.userId, ipHash: hashIp(meta.ip) });
      throw fail();
    }
    if (!v.verified) throw fail();
    await this.prisma.passkey.update({ where: { id: pk.id }, data: { counter: v.authenticationInfo.newCounter, lastUsedAt: new Date() } });
    await this.audit.log({ actorUserId: pk.userId, action: 'auth.login_passkey', entityType: 'User', entityId: pk.userId, ipHash: hashIp(meta.ip) });
    return this.auth.issueSessionFor(pk.userId, meta);
  }
}
