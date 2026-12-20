import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import {
  admissionAcceptSchema, admissionAdmitSchema, admissionCancelSchema, admissionChecklistSchema, admissionDeclineSchema, admissionPaymentModeSchema,
  assistanceRequestSchema, billItemSchema, billPaymentSchema, dischargeSummarySchema, preauthUpdateSchema,
} from '@hnw/validation';
import { zbody } from '../common/zod.pipe';
import { AuthUser, CurrentUser } from '../common/auth.decorators';
import { HospitalStayService } from './hospital-stay.service';

const claimBody = z.object({ consent: z.literal(true, { errorMap: () => ({ message: 'You must agree to share these details with your insurer' }) }) });

@ApiTags('hospital-stays')
@Controller()
export class HospitalStayController {
  constructor(private readonly svc: HospitalStayService) {}

  /* ---------- member ---------- */
  @Post('admissions') request(@CurrentUser() u: AuthUser, @Body(zbody(assistanceRequestSchema)) b: z.infer<typeof assistanceRequestSchema>) { return this.svc.requestAssistance(u, b); }
  @Get('admissions/mine') mine(@CurrentUser() u: AuthUser) { return this.svc.mine(u); }
  @Get('admissions/:id') detail(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.detail(u, id); }
  @Post('admissions/:id/checklist') memberChecklist(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(admissionChecklistSchema)) b: z.infer<typeof admissionChecklistSchema>) { return this.svc.memberChecklist(u, id, b.key, b.done); }
  @Post('admissions/:id/payment-mode') paymentMode(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(admissionPaymentModeSchema)) b: z.infer<typeof admissionPaymentModeSchema>) { return this.svc.setPaymentMode(u, id, b); }
  @Post('admissions/:id/cancel') cancel(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(admissionCancelSchema)) b: z.infer<typeof admissionCancelSchema>) { return this.svc.memberCancel(u, id, b.reason); }
  @Post('admissions/:id/claim') claim(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(claimBody)) b: z.infer<typeof claimBody>) { return this.svc.fileClaim(u, id, b.consent); }

  /* ---------- hospital ---------- */
  @Get('orgs/:orgId/admissions') list(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Query('status') status?: string) { return this.svc.hospitalList(u, o, status); }
  @Post('admissions/:id/accept') accept(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(admissionAcceptSchema)) b: z.infer<typeof admissionAcceptSchema>) { return this.svc.accept(u, id, b); }
  @Post('admissions/:id/decline') decline(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(admissionDeclineSchema)) b: z.infer<typeof admissionDeclineSchema>) { return this.svc.decline(u, id, b.reason); }
  @Post('admissions/:id/hospital-cancel') hospitalCancel(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(admissionCancelSchema)) b: z.infer<typeof admissionCancelSchema>) { return this.svc.hospitalCancel(u, id, b.reason); }
  @Post('admissions/:id/hospital-checklist') hospitalChecklist(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(admissionChecklistSchema)) b: z.infer<typeof admissionChecklistSchema>) { return this.svc.hospitalChecklist(u, id, b.key, b.done); }
  @Post('admissions/:id/admit') admit(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(admissionAdmitSchema)) b: z.infer<typeof admissionAdmitSchema>) { return this.svc.admit(u, id, b); }
  @Post('admissions/:id/preauth') preauth(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(preauthUpdateSchema)) b: z.infer<typeof preauthUpdateSchema>) { return this.svc.preauth(u, id, b); }
  @Post('admissions/:id/discharge') discharge(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(dischargeSummarySchema)) b: z.infer<typeof dischargeSummarySchema>) { return this.svc.discharge(u, id, b); }
  @Post('admissions/:id/bill/items') addItem(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(billItemSchema)) b: z.infer<typeof billItemSchema>) { return this.svc.addBillItem(u, id, b); }
  @Delete('admissions/:id/bill/items/:itemId') voidItem(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('itemId') itemId: string) { return this.svc.voidBillItem(u, id, itemId); }
  @Post('admissions/:id/bill/finalise') finalise(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.finaliseBill(u, id); }
  @Post('admissions/:id/bill/payments') pay(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(billPaymentSchema)) b: z.infer<typeof billPaymentSchema>) { return this.svc.recordPayment(u, id, b); }
}
