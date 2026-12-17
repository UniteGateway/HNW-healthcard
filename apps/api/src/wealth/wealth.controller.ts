import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { z } from 'zod';
import {
  ADMIN_PERMISSIONS, advisorBookingSchema, advisorUpdateSchema, applicationSchema, claimSchema, claimUpdateSchema, completeSchema, docReviewSchema,
  externalPolicySchema, financeDocSchema, financialProfileSchema, goalSchema, goalUpdateSchema, kycSchema, leadSchema, leadUpdateSchema, offerSchema,
  partnerProfileSchema, productSchema, rolesFor,
} from '@hnw/validation';
import { zbody } from '../common/zod.pipe';
import { AuthUser, CurrentUser, PlatformRoles, Public } from '../common/auth.decorators';
import { WealthService } from './wealth.service';
import { FinancePartnerService } from './finance-partner.service';

const Can = (p: keyof typeof ADMIN_PERMISSIONS) => PlatformRoles(...rolesFor(p));
const actBody = z.object({ action: z.enum(['WITHDRAW', 'ACCEPT', 'DECLINE', 'RESPOND']), note: z.string().trim().max(500).optional() });
const claimActBody = z.object({ action: z.enum(['WITHDRAW', 'RESPOND']), note: z.string().trim().max(500).optional() });
const productActBody = z.object({ action: z.enum(['SUBMIT', 'PAUSE', 'RESUME']) });
const reviewBody = z.object({ decision: z.enum(['APPROVE', 'REJECT', 'PAUSE']), note: z.string().trim().max(500).optional() });
const renewBody = z.object({ reference: z.string().trim().min(3).max(60), amountPaise: z.number().int().min(1).max(1e10), endDate: z.coerce.date() });
const num = (v?: string) => (v && /^\d+$/.test(v) ? Number(v) : undefined);

function sendFile(res: Response, f: { file: { name: string; mime: string }; bytes: Buffer }) {
  res.setHeader('Content-Type', f.file.mime);
  res.setHeader('Content-Disposition', `inline; filename="${f.file.name.replace(/"/g, '')}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(f.bytes);
}

@ApiTags('wealth')
@Controller()
export class WealthController {
  constructor(private readonly svc: WealthService, private readonly partner: FinancePartnerService) {}

  /* ---------- member ---------- */
  @Get('wealth/dashboard') dashboard(@CurrentUser() u: AuthUser) { return this.svc.dashboard(u); }
  @Get('wealth/profile') profile(@CurrentUser() u: AuthUser) { return this.svc.profile(u); }
  @Put('wealth/profile') saveProfile(@CurrentUser() u: AuthUser, @Body(zbody(financialProfileSchema)) b: z.infer<typeof financialProfileSchema>) { return this.svc.saveProfile(u, b); }
  @Public() @Get('wealth/partners') partners() { return this.svc.partners(); }
  @Public() @Get('wealth/products') products(@Query() q: { category?: string; subtype?: string; q?: string; partner?: string }) { return this.svc.products(q); }
  @Public() @Get('wealth/products/:code') product(@Param('code') code: string) { return this.svc.product(code); }
  @Get('wealth/products/:code/eligibility') eligibility(@CurrentUser() u: AuthUser, @Param('code') code: string, @Query() q: { amount?: string; tenure?: string }) { return this.svc.eligibility(u, code, num(q.amount), num(q.tenure)); }

  @Throttle({ default: { limit: process.env.NODE_ENV === 'test' ? 1000 : 10, ttl: 60_000 } })
  @Post('wealth/applications') apply(@CurrentUser() u: AuthUser, @Body(zbody(applicationSchema)) b: z.infer<typeof applicationSchema>) { return this.svc.apply(u, b); }
  @Get('wealth/applications') applications(@CurrentUser() u: AuthUser) { return this.svc.applications(u); }
  @Get('wealth/applications/:id') application(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.application(u, id); }
  @Post('wealth/applications/:id/action') act(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(actBody)) b: z.infer<typeof actBody>) { return this.svc.act(u, id, b.action, b.note); }
  @Throttle({ default: { limit: process.env.NODE_ENV === 'test' ? 1000 : 20, ttl: 60_000 } })
  @Post('wealth/applications/:id/documents') upload(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(financeDocSchema)) b: z.infer<typeof financeDocSchema>) { return this.svc.uploadDoc(u, id, b); }
  @Delete('wealth/documents/:id') removeDoc(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.removeDoc(u, id); }
  @Get('wealth/documents/:id/file') async docFile(@CurrentUser() u: AuthUser, @Param('id') id: string, @Res() res: Response) { sendFile(res, await this.svc.docFile(u, id)); }

  @Post('wealth/leads') lead(@CurrentUser() u: AuthUser, @Body(zbody(leadSchema)) b: z.infer<typeof leadSchema>) { return this.svc.createLead(u, b); }
  @Get('wealth/leads') leads(@CurrentUser() u: AuthUser) { return this.svc.leads(u); }
  @Delete('wealth/leads/:id') withdrawLead(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.withdrawLead(u, id); }

  @Post('wealth/advisor-bookings') book(@CurrentUser() u: AuthUser, @Body(zbody(advisorBookingSchema)) b: z.infer<typeof advisorBookingSchema>) { return this.svc.bookAdvisor(u, b); }
  @Get('wealth/advisor-bookings') bookings(@CurrentUser() u: AuthUser) { return this.svc.bookings(u); }
  @Delete('wealth/advisor-bookings/:id') cancelBooking(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.cancelBooking(u, id); }

  @Get('wealth/policies') policies(@CurrentUser() u: AuthUser) { return this.svc.policies(u); }
  @Post('wealth/policies') addPolicy(@CurrentUser() u: AuthUser, @Body(zbody(externalPolicySchema)) b: z.infer<typeof externalPolicySchema>) { return this.svc.addPolicy(u, b); }
  @Delete('wealth/policies/:id') removePolicy(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.removePolicy(u, id); }
  @Get('wealth/claims') claims(@CurrentUser() u: AuthUser) { return this.svc.claims(u); }
  @Post('wealth/claims') claim(@CurrentUser() u: AuthUser, @Body(zbody(claimSchema)) b: z.infer<typeof claimSchema>) { return this.svc.createClaim(u, b); }
  @Post('wealth/claims/:id/action') claimAct(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(claimActBody)) b: z.infer<typeof claimActBody>) { return this.svc.claimAct(u, id, b.action, b.note); }

  @Get('wealth/goals') goals(@CurrentUser() u: AuthUser) { return this.svc.goals(u); }
  @Post('wealth/goals') addGoal(@CurrentUser() u: AuthUser, @Body(zbody(goalSchema)) b: z.infer<typeof goalSchema>) { return this.svc.addGoal(u, b); }
  @Patch('wealth/goals/:id') updateGoal(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(goalUpdateSchema)) b: z.infer<typeof goalUpdateSchema>) { return this.svc.updateGoal(u, id, b.savedPaise); }
  @Delete('wealth/goals/:id') removeGoal(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.removeGoal(u, id); }
  @Get('wealth/transactions') events(@CurrentUser() u: AuthUser) { return this.svc.events(u); }

  /* ---------- financial partner ---------- */
  @Get('orgs/:orgId/finance/profile') pProfile(@CurrentUser() u: AuthUser, @Param('orgId') o: string) { return this.partner.profile(u, o); }
  @Put('orgs/:orgId/finance/profile') pSaveProfile(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Body(zbody(partnerProfileSchema)) b: z.infer<typeof partnerProfileSchema>) { return this.partner.saveProfile(u, o, b); }
  @Get('orgs/:orgId/finance/overview') pOverview(@CurrentUser() u: AuthUser, @Param('orgId') o: string) { return this.partner.overview(u, o); }
  @Get('orgs/:orgId/finance/products') pProducts(@CurrentUser() u: AuthUser, @Param('orgId') o: string) { return this.partner.products(u, o); }
  @Post('orgs/:orgId/finance/products') pCreate(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Body(zbody(productSchema)) b: z.infer<typeof productSchema>) { return this.partner.saveProduct(u, o, b); }
  @Put('orgs/:orgId/finance/products/:id') pUpdate(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Param('id') id: string, @Body(zbody(productSchema)) b: z.infer<typeof productSchema>) { return this.partner.saveProduct(u, o, b, id); }
  @Post('orgs/:orgId/finance/products/:id/action') pAct(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Param('id') id: string, @Body(zbody(productActBody)) b: z.infer<typeof productActBody>) { return this.partner.productAction(u, o, id, b.action); }
  @Get('orgs/:orgId/finance/leads') pLeads(@CurrentUser() u: AuthUser, @Param('orgId') o: string) { return this.partner.leads(u, o); }
  @Post('orgs/:orgId/finance/leads/:id') pLead(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Param('id') id: string, @Body(zbody(leadUpdateSchema)) b: z.infer<typeof leadUpdateSchema>) { return this.partner.updateLead(u, o, id, b); }
  @Get('orgs/:orgId/finance/applications') pApps(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Query('status') s?: string) { return this.partner.applications(u, o, s); }
  @Get('orgs/:orgId/finance/applications/:id') pApp(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Param('id') id: string) { return this.partner.application(u, o, id); }
  @Post('orgs/:orgId/finance/applications/:id/kyc') pKyc(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Param('id') id: string, @Body(zbody(kycSchema)) b: z.infer<typeof kycSchema>) { return this.partner.kyc(u, o, id, b); }
  @Post('orgs/:orgId/finance/applications/:id/offer') pOffer(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Param('id') id: string, @Body(zbody(offerSchema)) b: z.infer<typeof offerSchema>) { return this.partner.offer(u, o, id, b); }
  @Post('orgs/:orgId/finance/applications/:id/complete') pComplete(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Param('id') id: string, @Body(zbody(completeSchema)) b: z.infer<typeof completeSchema>) { return this.partner.complete(u, o, id, b); }
  @Post('orgs/:orgId/finance/documents/:docId/review') pDoc(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Param('docId') d: string, @Body(zbody(docReviewSchema)) b: z.infer<typeof docReviewSchema>) { return this.partner.reviewDoc(u, o, d, b); }
  @Get('orgs/:orgId/finance/policies') pPolicies(@CurrentUser() u: AuthUser, @Param('orgId') o: string) { return this.partner.policies(u, o); }
  @Post('orgs/:orgId/finance/policies/:id/renew') pRenew(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Param('id') id: string, @Body(zbody(renewBody)) b: z.infer<typeof renewBody>) { return this.partner.recordPremium(u, o, id, b); }
  @Get('orgs/:orgId/finance/claims') pClaims(@CurrentUser() u: AuthUser, @Param('orgId') o: string) { return this.partner.claims(u, o); }
  @Post('orgs/:orgId/finance/claims/:id') pClaim(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Param('id') id: string, @Body(zbody(claimUpdateSchema)) b: z.infer<typeof claimUpdateSchema>) { return this.partner.updateClaim(u, o, id, b); }
  @Post('orgs/:orgId/finance/bookings/:id') pBooking(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Param('id') id: string, @Body(zbody(advisorUpdateSchema)) b: z.infer<typeof advisorUpdateSchema>) { return this.partner.updateBooking(u, o, id, b); }
  @Get('orgs/:orgId/finance/analytics') pAnalytics(@CurrentUser() u: AuthUser, @Param('orgId') o: string) { return this.partner.analytics(u, o); }

  /* ---------- HNW admin ---------- */
  @Can('finance.manage') @Get('admin/finance/partners') aPartners(@CurrentUser() u: AuthUser) { return this.partner.adminPartners(u); }
  @Can('finance.manage') @Get('admin/finance/products') aProducts(@Query('status') s?: string) { return this.partner.adminProducts(s || 'PENDING_REVIEW'); }
  @Can('finance.manage') @Post('admin/finance/products/:id/review') aReview(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(reviewBody)) b: z.infer<typeof reviewBody>) { return this.partner.reviewProduct(u, id, b); }
}
