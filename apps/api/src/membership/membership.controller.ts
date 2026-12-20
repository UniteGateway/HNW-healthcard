import { BadRequestException, Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { MembershipTier } from '@prisma/client';
import { z } from 'zod';
import {
  agreementStatusSchema,
  benefitRedeemSchema,
  cardVerifySchema,
  membershipCheckoutSchema,
  membershipPaySchema,
  membershipRenewSchema,
  membershipUpgradeSchema,
  planUpdateSchema,
  zMembershipTier,
  type BenefitRedeemInput,
  type MembershipCheckoutInput,
} from '@hnw/validation';
import { zbody } from '../common/zod.pipe';
import { AdminOnly, AuthUser, CurrentUser, PlatformRoles, Public } from '../common/auth.decorators';
import { MembershipService } from './membership.service';

@ApiTags('membership')
@Controller()
export class MembershipController {
  constructor(private readonly svc: MembershipService) {}

  @Public()
  @Get('membership/plans')
  plans(@Query('city') city?: string) {
    return this.svc.plans(city?.slice(0, 80));
  }

  @Get('membership/me')
  mine(@CurrentUser() u: AuthUser) {
    return this.svc.mine(u);
  }

  @Get('membership/orders')
  orders(@CurrentUser() u: AuthUser) {
    return this.svc.orders(u);
  }

  @Get('membership/orders/:id')
  order(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.svc.order(u, id);
  }

  @Get('membership/usage')
  usage(@CurrentUser() u: AuthUser) {
    return this.svc.usage(u);
  }

  @Post('membership/checkout')
  checkout(@CurrentUser() u: AuthUser, @Body(zbody(membershipCheckoutSchema)) body: MembershipCheckoutInput) {
    return this.svc.checkout(u, body);
  }

  @HttpCode(200)
  @Post('membership/orders/:id/pay')
  pay(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(membershipPaySchema)) body: { simulateFailure?: boolean }) {
    return this.svc.pay(u, id, body.simulateFailure);
  }

  @HttpCode(200)
  @Post('membership/activate')
  activate(@CurrentUser() u: AuthUser) {
    return this.svc.activate(u);
  }

  @Post('membership/renew')
  renew(@CurrentUser() u: AuthUser, @Body(zbody(membershipRenewSchema)) body: { idempotencyKey: string; agentCode?: string }) {
    return this.svc.renew(u, body.idempotencyKey, body.agentCode);
  }

  @Get('membership/upgrade-quote')
  async upgradeQuote(@CurrentUser() u: AuthUser, @Query('tier') tier: string) {
    const parsed = zMembershipTier.safeParse(tier);
    if (!parsed.success) throw new BadRequestException('Unknown tier');
    const t = parsed.data as MembershipTier;
    const q = await this.svc.upgradeQuote(u, t);
    return { from: q.membership.planId, to: { tier: q.plan.tier, name: q.plan.name }, price: q.price };
  }

  @Post('membership/upgrade')
  upgrade(@CurrentUser() u: AuthUser, @Body(zbody(membershipUpgradeSchema)) body: { tier: MembershipTier; idempotencyKey: string; agentCode?: string }) {
    return this.svc.upgrade(u, body.tier, body.idempotencyKey, body.agentCode);
  }

  /* provider desk */
  @HttpCode(200)
  @Post('membership/verify')
  verify(@CurrentUser() u: AuthUser, @Body(zbody(cardVerifySchema)) body: { token: string; orgId: string }) {
    return this.svc.verifyCard(u, body.token, body.orgId);
  }

  @Post('membership/redeem')
  redeem(@CurrentUser() u: AuthUser, @Body(zbody(benefitRedeemSchema)) body: BenefitRedeemInput) {
    return this.svc.redeem(u, body);
  }

  /* admin */
  @PlatformRoles('SUPPORT_AGENT', 'PLATFORM_ADMIN', 'SUPER_ADMIN')
  @Get('admin/membership/plans')
  adminPlans() {
    return this.svc.adminPlans();
  }

  @AdminOnly()
  @Patch('admin/membership/plans/:id')
  updatePlan(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(planUpdateSchema)) body: z.infer<typeof planUpdateSchema>) {
    return this.svc.updatePlan(u, id, body);
  }

  @PlatformRoles('SUPPORT_AGENT', 'PLATFORM_ADMIN', 'SUPER_ADMIN')
  @Get('admin/membership/agreements')
  agreements() {
    return this.svc.adminAgreements();
  }

  @AdminOnly()
  @HttpCode(200)
  @Post('admin/membership/agreements/:id/status')
  agreementStatus(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(agreementStatusSchema)) body: { status: 'DRAFT' | 'ACTIVE' | 'SUSPENDED' | 'EXPIRED' }) {
    return this.svc.setAgreementStatus(u, id, body.status);
  }

  @PlatformRoles('SUPPORT_AGENT', 'PLATFORM_ADMIN', 'SUPER_ADMIN')
  @Get('admin/membership/stats')
  stats() {
    return this.svc.adminStats();
  }
}
