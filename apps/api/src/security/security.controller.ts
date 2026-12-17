import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { totpCodeSchema, twoFactorLoginSchema } from '@hnw/validation';
import { zbody } from '../common/zod.pipe';
import { AuthUser, CurrentUser, Public } from '../common/auth.decorators';
import { SESSION_COOKIE } from '../auth/auth.guard';
import { SecurityService } from './security.service';

@ApiTags('security')
@Controller()
export class SecurityController {
  constructor(private readonly svc: SecurityService) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('auth/login/2fa')
  async login2fa(@Body(zbody(twoFactorLoginSchema)) b: { challenge: string; code: string }, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const s = await this.svc.completeLogin(b.challenge, b.code, { ip: req.ip, ua: req.headers['user-agent'] });
    res.cookie(SESSION_COOKIE, s.token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: s.maxAgeMs, path: '/' });
    return { ok: true, token: s.token };
  }

  @Get('me/2fa')
  status(@CurrentUser() u: AuthUser) {
    return this.svc.status(u);
  }

  @HttpCode(200)
  @Post('me/2fa/setup')
  setup(@CurrentUser() u: AuthUser) {
    return this.svc.setup(u);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('me/2fa/enable')
  enable(@CurrentUser() u: AuthUser, @Body(zbody(totpCodeSchema)) b: { code: string }) {
    return this.svc.enable(u, b.code);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('me/2fa/disable')
  disable(@CurrentUser() u: AuthUser, @Body(zbody(totpCodeSchema)) b: { code: string }) {
    return this.svc.disable(u, b.code);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('me/2fa/backup-codes')
  backup(@CurrentUser() u: AuthUser, @Body(zbody(totpCodeSchema)) b: { code: string }) {
    return this.svc.regenerateBackupCodes(u, b.code);
  }
}
