import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  accessibilitySchema, addressSchema, cardDeliverySchema, cardDeliveryStatusSchema, cardReplacementSchema, deactivationSchema, emailTokenSchema,
  familyMemberSchema, identityDecisionSchema, identitySchema, notificationPrefsSchema, otpPasswordResetSchema, passwordResetSchema, profileDetailsSchema, quickActionsSchema,
  recoveryRequestSchema, savedServiceSchema, ADMIN_PERMISSIONS, rolesFor,
  type AccessibilityPrefs, type AddressInput, type FamilyMemberInput, type ProfileDetailsInput,
} from '@hnw/validation';
import { zbody } from '../common/zod.pipe';
import { AdminOnly, AuthUser, CurrentUser, PlatformRoles, Public } from '../common/auth.decorators';
import { cookieOpts } from '../auth/auth.controller';
import { SESSION_COOKIE } from '../auth/auth.guard';
import { MemberAccountService } from './member-account.service';
import { FamilyService } from './family.service';
import { PasskeyService } from './passkey.service';
import { InsightsService } from './insights.service';

const Can = (p: keyof typeof ADMIN_PERMISSIONS) => PlatformRoles(...rolesFor(p));
const ceremonySchema = z.object({ ceremony: z.string().min(10), response: z.record(z.any()), name: z.string().trim().max(60).optional() });
const renameSchema = z.object({ name: z.string().trim().min(1).max(60) });
type Ceremony = z.infer<typeof ceremonySchema>;

@ApiTags('member')
@Controller()
export class MemberController {
  constructor(
    private readonly account: MemberAccountService,
    private readonly family: FamilyService,
    private readonly passkeys: PasskeyService,
    private readonly insights: InsightsService,
  ) {}

  /* profile & preferences */
  @Get('me/details') details(@CurrentUser() u: AuthUser) { return this.account.details(u); }
  @Patch('me/details') updateDetails(@CurrentUser() u: AuthUser, @Body(zbody(profileDetailsSchema)) b: ProfileDetailsInput) { return this.account.updateDetails(u, b); }
  @HttpCode(200) @Post('me/walkthrough-done') walkthrough(@CurrentUser() u: AuthUser) { return this.account.walkthroughDone(u); }
  @Get('me/preferences') prefs(@CurrentUser() u: AuthUser) { return this.account.preferences(u); }
  @Patch('me/preferences/notifications') notif(@CurrentUser() u: AuthUser, @Body(zbody(notificationPrefsSchema)) b: z.infer<typeof notificationPrefsSchema>, @Req() req: Request) { return this.account.setNotification(u, b.category, b.channel, b.enabled, req.ip); }
  @Patch('me/preferences/accessibility') a11y(@CurrentUser() u: AuthUser, @Body(zbody(accessibilitySchema)) b: AccessibilityPrefs) { return this.account.setAccessibility(u, b); }
  @Patch('me/preferences/quick-actions') quick(@CurrentUser() u: AuthUser, @Body(zbody(quickActionsSchema)) b: z.infer<typeof quickActionsSchema>) { return this.account.setQuickActions(u, b.actions); }

  /* email verification & recovery */
  @Throttle({ default: { limit: 5, ttl: 60_000 } }) @HttpCode(200) @Post('me/email/verify') sendVerify(@CurrentUser() u: AuthUser) { return this.account.sendVerification(u); }
  @Public() @Throttle({ default: { limit: 10, ttl: 60_000 } }) @HttpCode(200) @Post('auth/email/confirm') confirm(@Body(zbody(emailTokenSchema)) b: { token: string }) { return this.account.confirmEmail(b.token); }
  @Public() @Throttle({ default: { limit: 5, ttl: 60_000 } }) @HttpCode(200) @Post('auth/recovery/request') recover(@Body(zbody(recoveryRequestSchema)) b: { email: string }) { return this.account.requestReset(b.email); }
  @Public() @Throttle({ default: { limit: 10, ttl: 60_000 } }) @HttpCode(200) @Post('auth/recovery/reset') reset(@Body(zbody(passwordResetSchema)) b: { token: string; password: string }) { return this.account.resetWithToken(b.token, b.password); }
  @Public() @Throttle({ default: { limit: 10, ttl: 60_000 } }) @HttpCode(200) @Post('auth/recovery/reset-otp') resetOtp(@Body(zbody(otpPasswordResetSchema)) b: z.infer<typeof otpPasswordResetSchema>) { return this.account.resetWithOtp(b.phone, b.code, b.password); }

  /* passkeys */
  @Get('me/passkeys') listPasskeys(@CurrentUser() u: AuthUser) { return this.passkeys.list(u); }
  @HttpCode(200) @Post('me/passkeys/options') regOptions(@CurrentUser() u: AuthUser) { return this.passkeys.registrationOptions(u); }
  @Post('me/passkeys') addPasskey(@CurrentUser() u: AuthUser, @Body(zbody(ceremonySchema)) b: Ceremony) { return this.passkeys.register(u, b.ceremony, b.response as never, b.name); }
  @Patch('me/passkeys/:id') renamePasskey(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(renameSchema)) b: { name: string }) { return this.passkeys.rename(u, id, b.name); }
  @Delete('me/passkeys/:id') removePasskey(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.passkeys.remove(u, id); }
  @Public() @Throttle({ default: { limit: 20, ttl: 60_000 } }) @HttpCode(200) @Post('auth/passkey/options') loginOptions() { return this.passkeys.loginOptions(); }
  @Public() @Throttle({ default: { limit: 10, ttl: 60_000 } }) @HttpCode(200) @Post('auth/passkey/login')
  async passkeyLogin(@Body(zbody(ceremonySchema)) b: Ceremony, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const s = await this.passkeys.login(b.ceremony, b.response as never, { ip: req.ip, ua: req.headers['user-agent'] });
    res.cookie(SESSION_COOKIE, s.token, cookieOpts(s.maxAgeMs));
    return { ok: true };
  }

  /* deactivation & identity */
  @Get('me/deactivation') deactivationCheck(@CurrentUser() u: AuthUser) { return this.account.deactivationCheck(u); }
  @HttpCode(200) @Post('me/deactivate')
  async deactivate(@CurrentUser() u: AuthUser, @Body(zbody(deactivationSchema)) b: z.infer<typeof deactivationSchema>, @Res({ passthrough: true }) res: Response) {
    const r = await this.account.deactivate(u, b.password, b.reason);
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    return r;
  }
  @Get('me/identity') identity(@CurrentUser() u: AuthUser) { return this.account.identityChecks(u); }
  @Can('members.manage') @Get('admin/identity-checks') identityQueue(@Query('status') status?: string) { return this.account.identityQueue(status || 'SUBMITTED'); }
  @Can('members.manage') @Post('admin/identity-checks/:id/decide') decideIdentity(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(identityDecisionSchema)) b: z.infer<typeof identityDecisionSchema>) { return this.account.decideIdentity(u, id, b); }
  @Post('me/identity') submitIdentity(@CurrentUser() u: AuthUser, @Body(zbody(identitySchema)) b: z.infer<typeof identitySchema>) { return this.account.submitIdentity(u, b); }

  /* family */
  @Get('me/family') familyList(@CurrentUser() u: AuthUser) { return this.family.family(u); }
  @Post('me/family') addFamily(@CurrentUser() u: AuthUser, @Body(zbody(familyMemberSchema)) b: FamilyMemberInput) { return this.family.addMember(u, b); }
  @Patch('me/family/:id') updateFamily(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(familyMemberSchema)) b: FamilyMemberInput) { return this.family.updateMember(u, id, b); }
  @Delete('me/family/:id') removeFamily(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.family.removeMember(u, id); }
  @Post('me/family/:id/card') issueCard(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.family.issueCard(u, id); }
  @Get('me/family-cards/:cardId') familyCard(@CurrentUser() u: AuthUser, @Param('cardId') id: string) { return this.family.familyCard(u, id); }
  @HttpCode(200) @Post('me/family-cards/:cardId/revoke') revokeCard(@CurrentUser() u: AuthUser, @Param('cardId') id: string) { return this.family.revokeCard(u, id); }

  /* addresses & printed cards */
  @Get('me/addresses') addresses(@CurrentUser() u: AuthUser) { return this.family.addresses(u); }
  @Post('me/addresses') addAddress(@CurrentUser() u: AuthUser, @Body(zbody(addressSchema)) b: AddressInput) { return this.family.saveAddress(u, b); }
  @Patch('me/addresses/:id') updateAddress(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(addressSchema)) b: AddressInput) { return this.family.saveAddress(u, b, id); }
  @Delete('me/addresses/:id') deleteAddress(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.family.deleteAddress(u, id); }
  @Get('me/card-deliveries') deliveries(@CurrentUser() u: AuthUser) { return this.family.deliveries(u); }
  @Post('me/card-deliveries') requestCard(@CurrentUser() u: AuthUser, @Body(zbody(cardDeliverySchema)) b: { addressId: string }) { return this.family.requestFirst(u, b.addressId); }
  @Post('me/card-replacement') replace(@CurrentUser() u: AuthUser, @Body(zbody(cardReplacementSchema)) b: z.infer<typeof cardReplacementSchema>) { return this.family.requestReplacement(u, b.addressId, b.reason); }
  @HttpCode(200) @Post('me/card-deliveries/:id/cancel') cancelCard(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.family.cancelDelivery(u, id); }
  @PlatformRoles('SUPPORT_AGENT', 'PLATFORM_ADMIN', 'SUPER_ADMIN') @Get('admin/card-deliveries') adminDeliveries(@Query('status') status?: string) { return this.family.adminDeliveries(status); }
  @AdminOnly() @HttpCode(200) @Post('admin/card-deliveries/:id/status') adminStatus(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(cardDeliveryStatusSchema)) b: z.infer<typeof cardDeliveryStatusSchema>) { return this.family.adminSetStatus(u, id, b.status, b.trackingNumber, b.note); }

  /* insights */
  @Get('member/health-summary') health(@CurrentUser() u: AuthUser) { return this.insights.health(u); }
  @Get('member/wealth-summary') wealth(@CurrentUser() u: AuthUser) { return this.insights.wealth(u); }
  @Get('member/calendar') calendar(@CurrentUser() u: AuthUser, @Query('from') from: string, @Query('to') to: string) { return this.insights.calendar(u, new Date(from), new Date(to)); }
  @Get('member/calendar.ics')
  async ics(@CurrentUser() u: AuthUser, @Res() res: Response) {
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="hnw-calendar.ics"');
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(await this.insights.ics(u));
  }
  @Get('member/timeline') timeline(@CurrentUser() u: AuthUser, @Query('before') before?: string) { return this.insights.timeline(u, before); }
  @Get('member/recommendations') recs(@CurrentUser() u: AuthUser) { return this.insights.recommendations(u); }
  @HttpCode(200) @Post('member/recommendations/:id/dismiss') dismiss(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.account.dismiss(u, id); }
  @Get('me/saved') saved(@CurrentUser() u: AuthUser) { return this.insights.saved(u); }
  @Post('me/saved') save(@CurrentUser() u: AuthUser, @Body(zbody(savedServiceSchema)) b: z.infer<typeof savedServiceSchema>) { return this.insights.save(u, b.kind, b.refId); }
  @Delete('me/saved/:kind/:refId') unsave(@CurrentUser() u: AuthUser, @Param('kind') kind: string, @Param('refId') refId: string) { return this.insights.unsave(u, kind, refId); }
  @Public() @Get('directory') directory(@Query('type') type?: string, @Query('city') city?: string, @Query('q') q?: string) { return this.insights.directory({ type, city, q }); }
}
