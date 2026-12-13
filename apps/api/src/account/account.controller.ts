import { Body, Controller, Get, HttpCode, Patch, Post, Req, Res, UnauthorizedException } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { consentUpdateSchema, otpRequestSchema, otpVerifySchema, profileUpdateSchema, type ConsentUpdateInput, type OtpRequestInput, type OtpVerifyInput, type ProfileUpdateInput } from '@hnw/validation';
import { zbody } from '../common/zod.pipe';
import { AuthUser, CurrentUser, Public } from '../common/auth.decorators';
import { SESSION_COOKIE } from '../auth/auth.guard';
import { AccountService } from './account.service';

@ApiTags('account')
@Controller()
export class AccountController {
  constructor(private readonly svc: AccountService) {}

  @Public()
  @Throttle({ default: { limit: process.env.NODE_ENV === 'test' ? 1000 : 5, ttl: 60_000 } })
  @HttpCode(200)
  @Post('auth/otp/request')
  requestOtp(@Body(zbody(otpRequestSchema)) body: OtpRequestInput, @Req() req: Request & { user?: AuthUser }) {
    return this.svc.requestOtp(body, req.user ?? null);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('auth/otp/verify')
  async verifyOtp(@Body(zbody(otpVerifySchema)) body: OtpVerifyInput, @Req() req: Request & { user?: AuthUser }, @Res({ passthrough: true }) res: Response) {
    if (body.purpose === 'VERIFY_PHONE') {
      if (!req.user) throw new UnauthorizedException('Sign in to verify a mobile number');
      return this.svc.verifyPhone(req.user, body);
    }
    const s = await this.svc.verifyOtpLogin(body, { ip: req.ip, ua: req.headers['user-agent'] });
    if ('challenge' in s) return { ok: false, twoFactorRequired: true, challenge: s.challenge };
    res.cookie(SESSION_COOKIE, s.token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: s.maxAgeMs, path: '/' });
    return { ok: true, token: s.token };
  }

  @Get('me/profile')
  profile(@CurrentUser() u: AuthUser) {
    return this.svc.profile(u);
  }

  @Patch('me/profile')
  updateProfile(@CurrentUser() u: AuthUser, @Body(zbody(profileUpdateSchema)) body: ProfileUpdateInput) {
    return this.svc.updateProfile(u, body);
  }

  @Get('me/consents')
  consents(@CurrentUser() u: AuthUser) {
    return this.svc.consents(u);
  }

  @HttpCode(200)
  @Post('me/consents')
  updateConsent(@CurrentUser() u: AuthUser, @Body(zbody(consentUpdateSchema)) body: ConsentUpdateInput, @Req() req: Request) {
    return this.svc.updateConsent(u, body.purpose, body.granted, req.ip);
  }

  @Get('member/home')
  home(@CurrentUser() u: AuthUser) {
    return this.svc.home(u);
  }
}
