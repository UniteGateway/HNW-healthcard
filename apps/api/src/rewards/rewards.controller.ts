import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  ADMIN_PERMISSIONS,
  referralCodeField,
  referralReviewSchema,
  rewardCampaignSchema,
  rewardCampaignStatusSchema,
  rewardDisputeDecisionSchema,
  rewardDisputeSchema,
  rewardPayoutDecisionSchema,
  rewardReverseSchema,
  rewardWithdrawSchema,
  rolesFor,
} from '@hnw/validation';
import { zbody } from '../common/zod.pipe';
import { AuthUser, CurrentUser, PlatformRoles, Public } from '../common/auth.decorators';
import { RewardsService } from './rewards.service';

const Can = (p: keyof typeof ADMIN_PERMISSIONS) => PlatformRoles(...rolesFor(p));

@ApiTags('rewards')
@Controller()
export class RewardsController {
  constructor(private readonly svc: RewardsService) {}

  /* ---------- Public ---------- */
  @Public() @Get('rewards/code/:code')
  lookup(@Param('code') code: string) { return this.svc.lookupCode(referralCodeField.parse(code)); }

  @Public() @Get('rewards/campaigns')
  campaigns() { return this.svc.campaigns(); }

  @Public() @Get('rewards/campaigns/:code')
  campaign(@Param('code') code: string, @CurrentUser() u?: AuthUser) { return this.svc.campaign(u, code); }

  @Public() @Get('rewards/cashback-products')
  cashbackProducts() { return this.svc.cashbackProducts(); }

  /* ---------- Member ---------- */
  @Get('rewards/summary')
  summary(@CurrentUser() u: AuthUser) { return this.svc.summary(u); }

  @Post('rewards/campaigns/:code/join')
  join(@CurrentUser() u: AuthUser, @Param('code') code: string) { return this.svc.join(u, code); }

  @Get('rewards/referrals')
  referrals(@CurrentUser() u: AuthUser) { return this.svc.referrals(u); }

  @Get('rewards/entries')
  entries(@CurrentUser() u: AuthUser, @Query('status') status?: string) { return this.svc.entries(u, status); }

  @Get('rewards/entries/:code')
  entry(@CurrentUser() u: AuthUser, @Param('code') code: string) { return this.svc.entry(u, code); }

  @Get('rewards/payouts')
  payouts(@CurrentUser() u: AuthUser) { return this.svc.payouts(u); }

  @Post('rewards/payouts')
  withdraw(@CurrentUser() u: AuthUser, @Body(zbody(rewardWithdrawSchema)) b: any) { return this.svc.withdraw(u, b); }

  @Get('rewards/disputes')
  disputes(@CurrentUser() u: AuthUser) { return this.svc.disputes(u); }

  @Post('rewards/disputes')
  raise(@CurrentUser() u: AuthUser, @Body(zbody(rewardDisputeSchema)) b: any) { return this.svc.raiseDispute(u, b); }

  /* ---------- Admin ---------- */
  @Can('rewards.manage') @Get('admin/rewards/overview')
  overview() { return this.svc.adminOverview(); }

  @Can('rewards.manage') @Post('admin/rewards/process-due') @HttpCode(200)
  processDue() { return this.svc.reconcile(); }

  @Can('rewards.manage') @Get('admin/rewards/payouts')
  adminPayouts(@Query('status') s?: string) { return this.svc.adminPayouts(s); }

  @Can('rewards.manage') @Get('admin/rewards/payouts/:id/destination')
  destination(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.payoutDestination(u, id); }

  @Can('rewards.manage') @Post('admin/rewards/payouts/:id') @HttpCode(200)
  decidePayout(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(rewardPayoutDecisionSchema)) b: any) { return this.svc.decidePayout(u, id, b); }

  @Can('rewards.manage') @Get('admin/rewards/referrals')
  adminReferrals(@Query('status') s?: string) { return this.svc.adminReferrals(s); }

  @Can('rewards.manage') @Post('admin/rewards/referrals/:id') @HttpCode(200)
  reviewReferral(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(referralReviewSchema)) b: any) { return this.svc.reviewReferral(u, id, b); }

  @Can('rewards.manage') @Get('admin/rewards/disputes')
  adminDisputes(@Query('status') s?: string) { return this.svc.adminDisputes(s); }

  @Can('rewards.manage') @Post('admin/rewards/disputes/:id') @HttpCode(200)
  decideDispute(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(rewardDisputeDecisionSchema)) b: any) { return this.svc.decideDispute(u, id, b); }

  @Can('rewards.manage') @Get('admin/rewards/entries')
  adminEntries(@Query('status') s?: string) { return this.svc.adminEntries(s); }

  @Can('rewards.manage') @Post('admin/rewards/entries/:id/reverse') @HttpCode(200)
  reverse(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(rewardReverseSchema)) b: { reason: string }) { return this.svc.reverseEntry(u, id, b.reason); }

  @Can('rewards.manage') @Get('admin/campaigns')
  adminCampaigns() { return this.svc.adminCampaigns(); }

  @Can('rewards.manage') @Post('admin/campaigns')
  createCampaign(@CurrentUser() u: AuthUser, @Body(zbody(rewardCampaignSchema)) b: any) { return this.svc.createCampaign(u, b); }

  @Can('rewards.manage') @Put('admin/campaigns/:id')
  updateCampaign(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(rewardCampaignSchema)) b: any) { return this.svc.updateCampaign(u, id, b); }

  @Can('rewards.manage') @Post('admin/campaigns/:id/status') @HttpCode(200)
  campaignStatus(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(rewardCampaignStatusSchema)) b: { status: 'ACTIVE' | 'PAUSED' | 'ENDED'; reason?: string }) { return this.svc.setCampaignStatus(u, id, b.status, b.reason); }
}
