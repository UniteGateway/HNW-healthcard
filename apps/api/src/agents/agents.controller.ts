import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { ADMIN_PERMISSIONS, agentApplySchema, agentPayoutDetailsSchema, agentReviewSchema, agentSettingsSchema, rolesFor, type AgentApplyInput, type AgentPayoutDetails } from '@hnw/validation';
import { CurrentUser, PlatformRoles, Public, type AuthUser } from '../common/auth.decorators';
import { zbody } from '../common/zod.pipe';
import { AgentsService } from './agents.service';

const Can = (p: keyof typeof ADMIN_PERMISSIONS) => PlatformRoles(...rolesFor(p));
const reverseBody = z.object({ reason: z.string().trim().min(3).max(300) });
const payoutBody = z.object({ reference: z.string().trim().max(80).optional() });

@Controller()
export class AgentsController {
  constructor(private readonly svc: AgentsService) {}

  @Public() @Get('agents/program') program() { return this.svc.program(); }
  @Public() @Throttle({ default: { limit: 30, ttl: 60_000 } }) @Get('agents/validate/:code') validate(@Param('code') code: string) { return this.svc.validate(code); }

  @Get('agents/me') me(@CurrentUser() u: AuthUser) { return this.svc.me(u); }
  @Post('agents/apply') apply(@CurrentUser() u: AuthUser, @Body(zbody(agentApplySchema)) b: AgentApplyInput) { return this.svc.apply(u, b); }
  @Get('agents/me/sales') sales(@CurrentUser() u: AuthUser) { return this.svc.sales(u); }
  @Get('agents/me/payouts') payouts(@CurrentUser() u: AuthUser) { return this.svc.payouts(u); }
  @Put('agents/me/payout-details') details(@CurrentUser() u: AuthUser, @Body(zbody(agentPayoutDetailsSchema)) b: AgentPayoutDetails) { return this.svc.setPayoutDetails(u, b); }

  @Can('agents.manage') @Get('admin/agents') list(@Query('status') status?: string) { return this.svc.adminList(status); }
  @Can('agents.manage') @Post('admin/agents/:id/review') @HttpCode(200) review(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(agentReviewSchema)) b: z.infer<typeof agentReviewSchema>) { return this.svc.review(u, id, b); }
  @Can('agents.manage') @Put('admin/agents/settings') settings(@CurrentUser() u: AuthUser, @Body(zbody(agentSettingsSchema)) b: z.infer<typeof agentSettingsSchema>) { return this.svc.updateSettings(u, b); }
  @Can('agents.manage') @Post('admin/agents/commissions/:id/reverse') @HttpCode(200) reverse(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(reverseBody)) b: z.infer<typeof reverseBody>) { return this.svc.reverse(u, id, b.reason); }
  @Can('agents.manage') @Post('admin/agents/:id/payout') @HttpCode(200) payout(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(payoutBody)) b: z.infer<typeof payoutBody>) { return this.svc.payout(u, id, b.reference); }
  @Can('agents.manage') @Get('admin/agents/:id/sales') agentSales(@Param('id') id: string) { return this.svc.adminSales(id); }
}
