import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { z } from 'zod';
import { disputeResolutionSchema, reviewDecisionSchema } from '@hnw/validation';
import { zbody } from '../common/zod.pipe';
import { AdminOnly, AuthUser, CurrentUser, PlatformRoles } from '../common/auth.decorators';
import { AdminService } from './admin.service';
import { FinanceService } from '../finance/finance.service';
import { AnalyticsService } from '../analytics/analytics.service';
import { BookingsService } from '../bookings/bookings.service';

type Review = z.infer<typeof reviewDecisionSchema>;

@ApiTags('admin')
@Controller('admin')
@PlatformRoles('PLATFORM_ADMIN', 'SUPER_ADMIN', 'SUPPORT_AGENT')
export class AdminController {
  constructor(
    private readonly svc: AdminService,
    private readonly finance: FinanceService,
    private readonly analytics: AnalyticsService,
    private readonly bookings: BookingsService,
  ) {}

  @Get('overview')
  overview() {
    return this.svc.overview();
  }

  @Get('verifications')
  verifications() {
    return this.svc.verifications();
  }

  @AdminOnly()
  @HttpCode(200)
  @Post('orgs/:id/review')
  reviewOrg(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(reviewDecisionSchema)) b: Review) {
    return this.svc.reviewOrg(u, id, b.decision, b.note);
  }

  @AdminOnly()
  @HttpCode(200)
  @Post('credentials/:id/review')
  reviewCredential(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(reviewDecisionSchema)) b: Review) {
    return this.svc.reviewCredential(u, id, b.decision, b.note);
  }

  @Get('resources')
  resources(@Query('status') status?: string) {
    return this.svc.resources(status);
  }

  @AdminOnly()
  @HttpCode(200)
  @Post('resources/:id/review')
  reviewResource(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(reviewDecisionSchema)) b: Review) {
    return this.svc.reviewResource(u, id, b.decision, b.note);
  }

  @Get('bookings')
  list(@Query('status') status?: string, @Query('vertical') vertical?: string, @Query('urgency') urgency?: string) {
    return this.svc.bookings({ status, vertical, urgency });
  }

  @Get('disputes')
  disputes(@Query('status') status?: string) {
    return this.svc.disputes(status);
  }

  @HttpCode(200)
  @Post('disputes/:id/assign')
  assign(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.svc.assignDispute(u, id);
  }

  @AdminOnly()
  @HttpCode(200)
  @Post('disputes/:id/resolve')
  resolve(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(disputeResolutionSchema)) b: z.infer<typeof disputeResolutionSchema>) {
    return this.svc.resolveDispute(u, id, b);
  }

  @Get('settlements')
  settlements() {
    return this.svc.settlements();
  }

  @AdminOnly()
  @HttpCode(200)
  @Post('bookings/:id/settle')
  settle(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.finance.settle(u, id);
  }

  @AdminOnly()
  @HttpCode(200)
  @Post('jobs/expire')
  expire() {
    return this.bookings.expireStale();
  }

  @Get('ledger/trial-balance')
  trial() {
    return this.finance.trialBalance();
  }

  @Get('analytics')
  platformAnalytics(@Query('days') days?: string) {
    return this.analytics.platformAnalytics(Math.min(365, Math.max(7, Number(days) || 90)));
  }

  @Get('audit')
  audit(@Query('entityType') entityType?: string, @Query('entityId') entityId?: string, @Query('action') action?: string, @Query('cursor') cursor?: string) {
    return this.svc.audit_({ entityType, entityId, action, cursor });
  }
}
