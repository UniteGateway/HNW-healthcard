import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { TicketStatus } from '@prisma/client';
import { ticketCreateSchema, ticketMessageSchema, ticketRateSchema, ticketStatusSchema, type TicketCreateInput } from '@hnw/validation';
import { zbody } from '../common/zod.pipe';
import { AuthUser, CurrentUser } from '../common/auth.decorators';
import { SupportService } from './support.service';

@ApiTags('support')
@Controller()
export class SupportController {
  constructor(private readonly svc: SupportService) {}

  @Post('support/tickets')
  create(@CurrentUser() u: AuthUser, @Body(zbody(ticketCreateSchema)) b: TicketCreateInput) {
    return this.svc.create(u, b);
  }

  @Get('support/tickets')
  mine(@CurrentUser() u: AuthUser, @Query('kind') kind?: string) {
    return this.svc.mine(u, kind);
  }

  @Get('support/tickets/:id')
  detail(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.svc.detail(u, id);
  }

  @HttpCode(200)
  @Post('support/tickets/:id/messages')
  reply(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(ticketMessageSchema)) b: { message: string }) {
    return this.svc.reply(u, id, b.message);
  }

  @HttpCode(200)
  @Post('support/tickets/:id/status')
  status(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(ticketStatusSchema)) b: { status: TicketStatus; note?: string }) {
    return this.svc.setStatus(u, id, b.status, b.note);
  }

  @HttpCode(200)
  @Post('support/tickets/:id/rating')
  rate(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(ticketRateSchema)) b: { rating: number; comment?: string }) {
    return this.svc.rate(u, id, b.rating, b.comment);
  }

  @Get('admin/support/queue')
  queue(@CurrentUser() u: AuthUser, @Query() q: { kind?: string; status?: string; mine?: string; overdue?: string }) {
    return this.svc.queue(u, q);
  }

  @Get('admin/support/stats')
  stats(@CurrentUser() u: AuthUser) {
    return this.svc.stats(u);
  }

  @HttpCode(200)
  @Post('admin/support/tickets/:id/assign')
  assign(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.svc.assign(u, id);
  }
}
