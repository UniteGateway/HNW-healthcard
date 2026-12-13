import { BadRequestException, ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { BACKUP_CODE_COUNT } from '@hnw/validation';
import { PrismaService } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { NotificationsService } from '../common/notifications.service';
import type { AuthUser } from '../common/auth.decorators';
import { decryptJson, encryptJson, hashIp } from '../common/crypto';
import { AuthService } from '../auth/auth.service';
import { hashBackup, matchTotp, newBackupCodes, newTotpSecret, otpauthUri } from './totp';

const BAD = 'The code is incorrect. Check your authenticator app and try again.';

/** Two-factor sign-in with an authenticator app (TOTP) and single-use backup codes. */
@Injectable()
export class SecurityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
    private readonly auth: AuthService,
  ) {}

  async status(user: AuthUser) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { totpEnabledAt: true, totpCipher: true, totpBackupHashes: true } });
    return { enabled: !!u.totpEnabledAt, enabledAt: u.totpEnabledAt, pendingSetup: !u.totpEnabledAt && !!u.totpCipher, backupCodesLeft: u.totpEnabledAt ? u.totpBackupHashes.length : 0 };
  }

  /** Starts setup: a new secret the member adds to their app. Not active until confirmed with a code. */
  async setup(user: AuthUser) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    if (u.totpEnabledAt) throw new ConflictException('Two-factor sign-in is already on. Turn it off first to set up a new app.');
    const secret = newTotpSecret();
    await this.prisma.user.update({ where: { id: user.id }, data: { totpCipher: encryptJson({ secret }), totpLastStep: null } });
    return { secret, uri: otpauthUri(secret, u.email) };
  }

  /** Confirms setup with a code from the app; returns backup codes, shown once. */
  async enable(user: AuthUser, code: string) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    if (u.totpEnabledAt) throw new ConflictException('Two-factor sign-in is already on');
    if (!u.totpCipher) throw new BadRequestException('Start setup first');
    const { secret } = decryptJson<{ secret: string }>(u.totpCipher);
    const step = matchTotp(secret, code);
    if (step === null) throw new BadRequestException(BAD);
    const codes = newBackupCodes(BACKUP_CODE_COUNT);
    await this.prisma.user.update({ where: { id: user.id }, data: { totpEnabledAt: new Date(), totpLastStep: step, totpBackupHashes: codes.map(hashBackup) } });
    // Other devices must sign in again with the second factor.
    await this.prisma.session.updateMany({ where: { userId: user.id, revokedAt: null, id: { not: user.sessionId } }, data: { revokedAt: new Date() } });
    await this.audit.log({ actorUserId: user.id, action: 'security.2fa_enabled', entityType: 'User', entityId: user.id });
    await this.notify.notifyUsers([user.id], 'Two-factor sign-in is on', 'You will be asked for a code from your authenticator app when you sign in. Other devices were signed out.', '/support/two-factor-authentication');
    return { enabled: true, backupCodes: codes };
  }

  async disable(user: AuthUser, code: string) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    if (!u.totpEnabledAt) throw new ConflictException('Two-factor sign-in is not on');
    await this.checkSecondFactor(u.id, code);
    await this.prisma.user.update({ where: { id: user.id }, data: { totpEnabledAt: null, totpCipher: null, totpLastStep: null, totpBackupHashes: [] } });
    await this.audit.log({ actorUserId: user.id, action: 'security.2fa_disabled', entityType: 'User', entityId: user.id });
    await this.notify.notifyUsers([user.id], 'Two-factor sign-in is off', 'If you did not do this, change your password and contact support now.', '/support/two-factor-authentication');
    return { enabled: false };
  }

  async regenerateBackupCodes(user: AuthUser, code: string) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    if (!u.totpEnabledAt) throw new ConflictException('Two-factor sign-in is not on');
    await this.checkSecondFactor(u.id, code, { totpOnly: true });
    const codes = newBackupCodes(BACKUP_CODE_COUNT);
    await this.prisma.user.update({ where: { id: user.id }, data: { totpBackupHashes: codes.map(hashBackup) } });
    await this.audit.log({ actorUserId: user.id, action: 'security.backup_codes_regenerated', entityType: 'User', entityId: user.id });
    return { backupCodes: codes };
  }

  /** Completes a sign-in that needed a second factor. */
  async completeLogin(challenge: string, code: string, meta: { ip?: string; ua?: string }) {
    const userId = await this.auth.readChallenge(challenge);
    if (!userId) throw new UnauthorizedException('This sign-in has expired. Start again.');
    const u = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!u || u.disabledAt || !u.totpEnabledAt) throw new UnauthorizedException('This sign-in has expired. Start again.');
    try {
      await this.checkSecondFactor(u.id, code);
    } catch (e) {
      await this.audit.log({ actorUserId: u.id, action: 'auth.2fa_failed', entityType: 'User', entityId: u.id, ipHash: hashIp(meta.ip) });
      throw new UnauthorizedException((e as Error).message);
    }
    await this.audit.log({ actorUserId: u.id, action: 'auth.login_2fa', entityType: 'User', entityId: u.id, ipHash: hashIp(meta.ip) });
    return this.auth.issueSessionFor(u.id, meta);
  }

  /**
   * Accepts a current TOTP code (each 30-second code works once) or an unused backup code (consumed). Both checks are
   * conditional updates, so two requests with the same code cannot both succeed.
   */
  private async checkSecondFactor(userId: string, code: string, opts: { totpOnly?: boolean } = {}) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const c = code.trim().toUpperCase();
    if (/^\d{6}$/.test(c)) {
      if (!u.totpCipher) throw new BadRequestException(BAD);
      const step = matchTotp(decryptJson<{ secret: string }>(u.totpCipher).secret, c);
      if (step === null) throw new BadRequestException(BAD);
      const n = await this.prisma.user.updateMany({ where: { id: userId, OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }] }, data: { totpLastStep: step } });
      if (n.count !== 1) throw new BadRequestException('That code was already used. Wait for the next one.');
      return;
    }
    if (opts.totpOnly) throw new BadRequestException('Use a code from your authenticator app');
    const h = hashBackup(c);
    if (!u.totpBackupHashes.includes(h)) throw new BadRequestException(BAD);
    const n = await this.prisma.$executeRaw`UPDATE "User" SET "totpBackupHashes" = array_remove("totpBackupHashes", ${h}) WHERE id = ${userId} AND ${h} = ANY("totpBackupHashes")`;
    if (n !== 1) throw new BadRequestException(BAD);
    await this.audit.log({ actorUserId: userId, action: 'security.backup_code_used', entityType: 'User', entityId: userId, metadata: { left: u.totpBackupHashes.length - 1 } });
  }
}
