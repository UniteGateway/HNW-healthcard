import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../common/auth.decorators';
import { AnalyticsService } from './analytics.service';

@ApiTags('provider analytics')
@Controller('orgs/:orgId')
export class AnalyticsController {
  constructor(private readonly svc: AnalyticsService) {}

  @Get('dashboard')
  dashboard(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string) {
    return this.svc.dashboard(u, orgId);
  }

  @Get('performance')
  performance(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string) {
    return this.svc.performance(u, orgId);
  }

  @Get('analytics')
  analytics(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Query('days') days?: string) {
    const d = Math.min(365, Math.max(7, Number(days) || 90));
    return this.svc.orgAnalytics(u, orgId, d);
  }
}
