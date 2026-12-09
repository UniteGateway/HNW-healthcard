import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import {
  attestationSchema,
  bookingRequestSchema,
  cancelSchema,
  decisionSchema,
  disputeSchema,
  ratingSchema,
  type BookingRequestInput,
} from '@hnw/validation';
import { zbody } from '../common/zod.pipe';
import { AuthUser, CurrentUser } from '../common/auth.decorators';
import { BookingsService } from './bookings.service';
import { FinanceService } from '../finance/finance.service';

const attestBody = z.object({ items: z.array(attestationSchema).min(1).max(30) });
const payBody = z.object({
  purpose: z.enum(['ADVANCE', 'BALANCE']),
  idempotencyKey: z.string().min(8).max(100),
  simulateFailure: z.boolean().optional(),
});
const completeBody = z.object({ note: z.string().max(1000).optional() });
const responseBody = z.object({ response: z.string().trim().min(2).max(2000) });

@ApiTags('bookings')
@Controller()
export class BookingsController {
  constructor(
    private readonly svc: BookingsService,
    private readonly finance: FinanceService,
  ) {}

  @Post('bookings')
  create(@CurrentUser() u: AuthUser, @Body(zbody(bookingRequestSchema)) body: BookingRequestInput) {
    return this.svc.create(u, body);
  }

  @Get('bookings/mine')
  mine(@CurrentUser() u: AuthUser) {
    return this.svc.listMine(u);
  }

  @Get('bookings/:id')
  get(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.svc.get(u, id);
  }

  @HttpCode(200)
  @Post('bookings/:id/checklist')
  attest(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(attestBody)) body: z.infer<typeof attestBody>) {
    return this.svc.attest(u, id, body.items);
  }

  @HttpCode(200)
  @Post('bookings/:id/verify-bed')
  verifyBed(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.svc.verifyBed(u, id);
  }

  @HttpCode(200)
  @Post('bookings/:id/approve')
  approve(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.svc.approve(u, id);
  }

  @HttpCode(200)
  @Post('bookings/:id/reject')
  reject(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(decisionSchema)) body: z.infer<typeof decisionSchema>) {
    return this.svc.reject(u, id, body.reason);
  }

  @HttpCode(200)
  @Post('bookings/:id/contract/accept')
  accept(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.svc.acceptContract(u, id);
  }

  @HttpCode(200)
  @Post('bookings/:id/pay')
  pay(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(payBody)) body: z.infer<typeof payBody>) {
    return this.svc.pay(u, id, body.purpose, body.idempotencyKey, body.simulateFailure);
  }

  @HttpCode(200)
  @Post('bookings/:id/confirm-admission')
  confirmAdmission(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.svc.confirmAdmission(u, id);
  }

  @HttpCode(200)
  @Post('bookings/:id/start')
  start(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.svc.start(u, id);
  }

  @HttpCode(200)
  @Post('bookings/:id/complete')
  complete(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(completeBody)) body: z.infer<typeof completeBody>) {
    return this.svc.complete(u, id, body.note);
  }

  @HttpCode(200)
  @Post('bookings/:id/cancel')
  cancel(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(cancelSchema)) body: z.infer<typeof cancelSchema>) {
    return this.svc.cancel(u, id, body.reason);
  }

  @Post('bookings/:id/rating')
  rate(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(ratingSchema)) body: z.infer<typeof ratingSchema>) {
    return this.svc.rate(u, id, body);
  }

  @HttpCode(200)
  @Post('bookings/:id/rating/response')
  respond(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(responseBody)) body: z.infer<typeof responseBody>) {
    return this.svc.respondToRating(u, id, body.response);
  }

  @Post('bookings/:id/disputes')
  dispute(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(disputeSchema)) body: z.infer<typeof disputeSchema>) {
    return this.svc.openDispute(u, id, body);
  }

  @Get('orgs/:orgId/bookings/incoming')
  incoming(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Query('status') status?: string) {
    return this.svc.incoming(u, orgId, status);
  }

  @Get('orgs/:orgId/bookings/outgoing')
  outgoing(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string) {
    return this.svc.outgoing(u, orgId);
  }

  @Get('invoices/:id')
  invoice(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.finance.invoice(u, id);
  }

  @Get('orgs/:orgId/finance')
  orgFinance(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string) {
    return this.finance.orgFinance(u, orgId);
  }
}
