import { BadRequestException, Body, Controller, Get, HttpCode, Param, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import {
  feedbackSchema,
  prescriptionSchema,
  presenceSchema,
  teleCancelSchema,
  teleDeclineSchema,
  teleDoctorSearchSchema,
  teleMessageSchema,
  teleNotesSchema,
  teleRequestSchema,
  teleShareSchema,
} from '@hnw/validation';
import { AuthUser, CurrentUser, Public } from '../common/auth.decorators';
import { TeleService } from './tele.service';

const parse = <T extends z.ZodTypeAny>(schema: T, v: unknown): z.infer<T> => {
  const r = schema.safeParse(v);
  if (!r.success) throw new BadRequestException(r.error.issues.map((i) => i.message).join('; '));
  return r.data;
};

@ApiTags('telemedicine')
@Controller('tele')
export class TeleController {
  constructor(private readonly svc: TeleService) {}

  /* ---------- public ---------- */

  @Public()
  @Get('doctors')
  doctors(@Query() q: Record<string, string>) {
    return this.svc.doctors(parse(teleDoctorSearchSchema, q));
  }

  @Public()
  @Get('specialties')
  specialties() {
    return this.svc.specialties();
  }

  @Public()
  @Get('doctors/:id')
  doctor(@Param('id') id: string) {
    return this.svc.doctor(id);
  }

  /* ---------- member ---------- */

  @Get('benefit')
  benefit(@CurrentUser() u: AuthUser) {
    return this.svc.benefit(u);
  }

  @Post('consults')
  request(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    return this.svc.request(u, parse(teleRequestSchema, body));
  }

  @Get('consults')
  mine(@CurrentUser() u: AuthUser) {
    return this.svc.mine(u);
  }

  @Get('prescriptions')
  prescriptions(@CurrentUser() u: AuthUser) {
    return this.svc.prescriptions(u);
  }

  @Get('consults/:id')
  detail(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.svc.detail(u, id);
  }

  @Post('consults/:id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.cancel(u, id, parse(teleCancelSchema, body).reason);
  }

  @Get('consults/:id/call')
  call(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.svc.callToken(u, id);
  }

  @Get('consults/:id/messages')
  messages(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.svc.messages(u, id);
  }

  @Post('consults/:id/messages')
  send(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.sendMessage(u, id, parse(teleMessageSchema, body).body);
  }

  @Post('consults/:id/shares')
  share(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.share(u, id, parse(teleShareSchema, body));
  }

  @Get('consults/:id/shares/:shareId/file')
  async sharedFile(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('shareId') shareId: string, @Res() res: Response) {
    const f = await this.svc.sharedRecordFile(u, id, shareId);
    res.setHeader('Content-Type', f.file.mime);
    res.setHeader('Content-Disposition', `inline; filename="${f.file.name.replace(/"/g, '')}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(f.bytes);
  }

  @Post('consults/:id/shares/:shareId/revoke')
  @HttpCode(200)
  revoke(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('shareId') shareId: string) {
    return this.svc.revokeShare(u, id, shareId);
  }

  @Post('consults/:id/feedback')
  feedback(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.feedback(u, id, parse(feedbackSchema, body));
  }

  /* ---------- doctor ---------- */

  @Get('doctor/console')
  console(@CurrentUser() u: AuthUser) {
    return this.svc.console(u);
  }

  @Post('doctor/presence')
  @HttpCode(200)
  presence(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    return this.svc.setPresence(u, parse(presenceSchema, body));
  }

  @Post('doctor/heartbeat')
  @HttpCode(200)
  heartbeat(@CurrentUser() u: AuthUser) {
    return this.svc.heartbeat(u);
  }

  @Post('doctor/training')
  @HttpCode(200)
  training(@CurrentUser() u: AuthUser) {
    return this.svc.declareTraining(u);
  }

  @Get('doctor/queue')
  queue(@CurrentUser() u: AuthUser) {
    return this.svc.queue(u);
  }

  @Get('doctor/follow-ups')
  followUps(@CurrentUser() u: AuthUser) {
    return this.svc.followUps(u);
  }

  @Get('doctor/history')
  history(@CurrentUser() u: AuthUser) {
    return this.svc.history(u);
  }

  @Get('doctor/earnings')
  earnings(@CurrentUser() u: AuthUser) {
    return this.svc.earnings(u);
  }

  @Post('doctor/consults/:id/start')
  @HttpCode(200)
  start(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.svc.start(u, id);
  }

  @Post('doctor/consults/:id/decline')
  @HttpCode(200)
  decline(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.decline(u, id, parse(teleDeclineSchema, body).reason);
  }

  @Post('doctor/consults/:id/end')
  @HttpCode(200)
  end(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.svc.endCall(u, id);
  }

  @Post('doctor/consults/:id/notes')
  @HttpCode(200)
  notes(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.writeNotes(u, id, parse(teleNotesSchema, body));
  }

  @Post('doctor/consults/:id/prescription')
  prescribe(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.prescribe(u, id, parse(prescriptionSchema, body));
  }
}
