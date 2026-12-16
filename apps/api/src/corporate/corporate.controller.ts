import { BadRequestException, Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import {
  ADMIN_PERMISSIONS,
  corporateEmployeeBulkSchema,
  corporateEmployeeSchema,
  corporateEmployeeUpdateSchema,
  corporateProfileSchema,
  memberGiftOrderSchema,
  rolesFor,
  voucherAssignSchema,
  voucherCheckSchema,
  voucherGiftSchema,
  voucherOrderSchema,
  voucherRedeemSchema,
  voucherRevokeSchema,
} from '@hnw/validation';
import { zbody } from '../common/zod.pipe';
import { AuthUser, CurrentUser, PlatformRoles } from '../common/auth.decorators';
import { CorporateService } from './corporate.service';

const Can = (p: keyof typeof ADMIN_PERMISSIONS) => PlatformRoles(...rolesFor(p));
const quoteQuery = z.object({ tier: z.enum(['OXYGEN', 'SILVER', 'GOLD', 'PLATINUM']), quantity: z.coerce.number().int().min(1).max(1000) });
const parseQuote = (q: Record<string, string>) => { const r = quoteQuery.safeParse(q); if (!r.success) throw new BadRequestException(r.error.issues[0]?.message ?? 'Invalid quote'); return r.data; };
const payBody = z.object({ simulateFailure: z.boolean().optional() });

@ApiTags('corporate')
@Controller()
export class CorporateController {
  constructor(private readonly svc: CorporateService) {}

  /* ---------- Company (organisation type CORPORATE) ---------- */
  @Get('corporate/:orgId/dashboard')
  dashboard(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string) { return this.svc.dashboard(u, orgId); }

  @Patch('corporate/:orgId/profile')
  profile(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Body(zbody(corporateProfileSchema)) b: any) { return this.svc.updateProfile(u, orgId, b); }

  @Get('corporate/:orgId/employees')
  employees(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Query('search') search?: string, @Query('status') status?: string, @Query('department') department?: string) { return this.svc.employees(u, orgId, { search, status, department }); }

  @Post('corporate/:orgId/employees')
  addEmployee(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Body(zbody(corporateEmployeeSchema)) b: any) { return this.svc.addEmployees(u, orgId, [b]); }

  @Post('corporate/:orgId/employees/bulk')
  addEmployees(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Body(zbody(corporateEmployeeBulkSchema)) b: any) { return this.svc.addEmployees(u, orgId, b.rows); }

  @Patch('corporate/:orgId/employees/:id')
  updateEmployee(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Param('id') id: string, @Body(zbody(corporateEmployeeUpdateSchema)) b: any) { return this.svc.updateEmployee(u, orgId, id, b); }

  @Get('corporate/quote')
  quote(@Query() q: Record<string, string>) { const p = parseQuote(q); return this.svc.quote(p.tier, p.quantity, true); }

  @Post('corporate/:orgId/orders')
  order(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Body(zbody(voucherOrderSchema)) b: any) { return this.svc.companyOrder(u, orgId, b); }

  @Post('corporate/:orgId/orders/:id/pay') @HttpCode(200)
  pay(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Param('id') id: string, @Body(zbody(payBody)) b: any) { return this.svc.companyPay(u, orgId, id, b.simulateFailure); }

  @Get('corporate/:orgId/orders')
  orders(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string) { return this.svc.companyOrders(u, orgId); }

  @Get('corporate/:orgId/orders/:id/invoice')
  invoice(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Param('id') id: string) { return this.svc.invoice(u, orgId, id); }

  @Get('corporate/:orgId/vouchers')
  vouchers(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Query('status') status?: string, @Query('purpose') purpose?: string) { return this.svc.companyVouchers(u, orgId, { status, purpose }); }

  @Post('corporate/:orgId/vouchers/:id/assign') @HttpCode(200)
  assign(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Param('id') id: string, @Body(zbody(voucherAssignSchema)) b: any) { return this.svc.assign(u, orgId, id, b.employeeId); }

  @Post('corporate/:orgId/vouchers/:id/gift') @HttpCode(200)
  gift(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Param('id') id: string, @Body(zbody(voucherGiftSchema)) b: any) { return this.svc.gift(u, orgId, id, b); }

  @Post('corporate/:orgId/vouchers/:id/reissue') @HttpCode(200)
  reissue(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Param('id') id: string) { return this.svc.reissue(u, { orgId }, id); }

  @Post('corporate/:orgId/vouchers/:id/recall') @HttpCode(200)
  recall(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Param('id') id: string) { return this.svc.recall(u, { orgId }, id); }

  @Get('corporate/:orgId/utilization')
  utilization(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string) { return this.svc.utilization(u, orgId); }

  @Get('corporate/:orgId/hr-report')
  hrReport(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string) { return this.svc.hrReport(u, orgId); }

  /* ---------- Member gifts and redemption ---------- */
  @Get('gifts/quote')
  giftQuote(@Query() q: Record<string, string>) { const p = parseQuote(q); return this.svc.quote(p.tier, Math.min(p.quantity, 5), false); }

  @Get('gifts')
  gifts(@CurrentUser() u: AuthUser) { return this.svc.memberGifts(u); }

  @Post('gifts/orders')
  giftOrder(@CurrentUser() u: AuthUser, @Body(zbody(memberGiftOrderSchema)) b: any) { return this.svc.memberGiftOrder(u, b); }

  @Post('gifts/orders/:id/pay') @HttpCode(200)
  giftPay(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(payBody)) b: any) { return this.svc.memberGiftPay(u, id, b.simulateFailure); }

  @Post('gifts/:id/send') @HttpCode(200)
  giftSend(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(voucherGiftSchema)) b: any) { return this.svc.memberGiftSend(u, id, b); }

  @Post('gifts/:id/reissue') @HttpCode(200)
  giftReissue(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.reissue(u, { userId: u.id }, id); }

  @Post('gifts/:id/recall') @HttpCode(200)
  giftRecall(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.recall(u, { userId: u.id }, id); }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('vouchers/check') @HttpCode(200)
  check(@CurrentUser() u: AuthUser, @Body(zbody(voucherCheckSchema)) b: any) { return this.svc.check(u, b.code); }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('vouchers/redeem') @HttpCode(200)
  redeem(@CurrentUser() u: AuthUser, @Body(zbody(voucherRedeemSchema)) b: any) { return this.svc.redeem(u, b); }

  /* ---------- HNW admin ---------- */
  @Can('corporates.manage') @Get('admin/corporates')
  adminList() { return this.svc.adminList(); }

  @Can('corporates.manage') @Get('admin/corporates/orders')
  adminOrders() { return this.svc.adminOrders(); }

  @Can('corporates.manage') @Get('admin/corporates/:orgId/vouchers')
  adminVouchers(@Param('orgId') orgId: string) { return this.svc.adminVouchers(orgId); }

  @Can('corporates.manage') @Post('admin/corporates/vouchers/:id/revoke') @HttpCode(200)
  adminRevoke(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(voucherRevokeSchema)) b: any) { return this.svc.adminRevoke(u, id, b.reason); }

  @Can('corporates.manage') @Post('admin/corporates/expire-due') @HttpCode(200)
  async adminExpire() { return { expired: await this.svc.expireDue() }; }
}
