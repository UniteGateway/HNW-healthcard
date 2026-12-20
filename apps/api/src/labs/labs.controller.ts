import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import {
  LAB_SLOT_KINDS,
  labBookingSchema,
  labCancelSchema,
  labReportSchema,
  labSearchSchema,
  labSlotsCreateSchema,
  labStatusSchema,
  labTestSchema,
  recordShareSchema,
  recordUploadSchema,
  rxDecisionSchema,
  type LabBookingInput,
  type LabReportInput,
  type LabSlotsCreateInput,
  type LabTestInput,
  type RecordShareInput,
  type RecordUploadInput,
} from '@hnw/validation';
import { zbody } from '../common/zod.pipe';
import { AuthUser, CurrentUser, Public } from '../common/auth.decorators';
import { LabsService } from './labs.service';
import { RecordsService } from './records.service';

const parse = <T extends z.ZodTypeAny>(schema: T, v: unknown): z.infer<T> => {
  const r = schema.safeParse(v);
  if (!r.success) throw new BadRequestException(r.error.issues.map((i) => i.message).join('; '));
  return r.data;
};

function sendFile(res: Response, f: { file: { name: string; mime: string }; bytes: Buffer }) {
  res.setHeader('Content-Type', f.file.mime);
  res.setHeader('Content-Disposition', `inline; filename="${f.file.name.replace(/"/g, '')}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(f.bytes);
}

@ApiTags('diagnostics')
@Controller()
export class LabsController {
  constructor(private readonly svc: LabsService, private readonly records: RecordsService) {}

  /* ---------- public discovery ---------- */
  @Public()
  @Get('labs')
  search(@Query() q: Record<string, string>) {
    return this.svc.searchLabs(parse(labSearchSchema, q));
  }

  @Public()
  @Get('labs/cities')
  cities() {
    return this.svc.cities();
  }

  @Public()
  @Get('labs/tests')
  tests(@Query() q: Record<string, string>) {
    return this.svc.tests(parse(labSearchSchema, q));
  }

  @Public()
  @Get('labs/:id')
  lab(@Param('id') id: string) {
    return this.svc.lab(id);
  }

  @Public()
  @Get('labs/:id/slots')
  slots(@Param('id') id: string, @Query('kind') kind: string) {
    return this.svc.slots(id, parse(z.enum(LAB_SLOT_KINDS), kind));
  }

  /* ---------- member ---------- */
  @Get('diagnostics/entitlements')
  entitlements(@CurrentUser() u: AuthUser) {
    return this.svc.entitlements(u);
  }

  @Post('diagnostics/bookings')
  book(@CurrentUser() u: AuthUser, @Body(zbody(labBookingSchema)) b: LabBookingInput) {
    return this.svc.book(u, b);
  }

  @Get('diagnostics/bookings')
  mine(@CurrentUser() u: AuthUser) {
    return this.svc.mine(u);
  }

  @Get('diagnostics/bookings/:id')
  detail(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.svc.detail(u, id);
  }

  @Post('diagnostics/bookings/:id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(labCancelSchema)) b: { reason: string }) {
    return this.svc.cancel(u, id, b.reason);
  }

  @Get('diagnostics/bookings/:id/report')
  report(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.svc.report(u, id);
  }

  @Get('diagnostics/bookings/:id/report/file')
  async reportFile(@CurrentUser() u: AuthUser, @Param('id') id: string, @Res() res: Response) {
    sendFile(res, await this.svc.reportFile(u, id));
  }

  @Get('diagnostics/results')
  results(@CurrentUser() u: AuthUser) {
    return this.svc.results(u);
  }

  /* ---------- records vault ---------- */
  @Get('records')
  list(@CurrentUser() u: AuthUser, @Query('kind') kind?: string) {
    return this.records.list(u, kind || undefined);
  }

  @Post('records')
  upload(@CurrentUser() u: AuthUser, @Body(zbody(recordUploadSchema)) b: RecordUploadInput) {
    return this.records.upload(u, b);
  }

  @Get('records/doctors')
  doctors(@Query('q') q?: string) {
    return this.records.doctors(q?.slice(0, 60));
  }

  @Get('records/consent-history')
  history(@CurrentUser() u: AuthUser) {
    return this.records.consentHistory(u);
  }

  @Post('records/shares')
  share(@CurrentUser() u: AuthUser, @Body(zbody(recordShareSchema)) b: RecordShareInput) {
    return this.records.share(u, b);
  }

  @Post('records/shares/:id/revoke')
  @HttpCode(200)
  revoke(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.records.revoke(u, id);
  }

  @Get('records/shared-with-me')
  sharedWithMe(@CurrentUser() u: AuthUser) {
    return this.records.sharedWithMe(u);
  }

  @Get('records/shared/:shareId/:recordId')
  viewShared(@CurrentUser() u: AuthUser, @Param('shareId') s: string, @Param('recordId') r: string) {
    return this.records.viewShared(u, s, r);
  }

  @Get('records/shared/:shareId/:recordId/file')
  async sharedFile(@CurrentUser() u: AuthUser, @Param('shareId') s: string, @Param('recordId') r: string, @Res() res: Response) {
    sendFile(res, await this.records.sharedFile(u, s, r));
  }

  @Get('records/:id')
  record(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.records.detail(u, id);
  }

  @Get('records/:id/file')
  async recordFile(@CurrentUser() u: AuthUser, @Param('id') id: string, @Res() res: Response) {
    sendFile(res, await this.records.file(u, id));
  }

  @Delete('records/:id')
  remove(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.records.remove(u, id);
  }

  /* ---------- lab workspace ---------- */
  @Get('orgs/:orgId/lab/overview')
  overview(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string) {
    return this.svc.overview(u, orgId);
  }

  @Get('orgs/:orgId/lab/tests')
  labTests(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string) {
    return this.svc.labTests(u, orgId);
  }

  @Post('orgs/:orgId/lab/tests')
  createTest(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Body(zbody(labTestSchema)) b: LabTestInput) {
    return this.svc.saveTest(u, orgId, b);
  }

  @Patch('orgs/:orgId/lab/tests/:id')
  updateTest(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Param('id') id: string, @Body(zbody(labTestSchema)) b: LabTestInput) {
    return this.svc.saveTest(u, orgId, b, id);
  }

  @Post('orgs/:orgId/lab/slots')
  createSlots(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Body(zbody(labSlotsCreateSchema)) b: LabSlotsCreateInput) {
    return this.svc.createSlots(u, orgId, b);
  }

  @Get('orgs/:orgId/lab/capacity')
  capacity(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string) { return this.svc.capacity(u, orgId); }

  @Get('orgs/:orgId/lab/calendar')
  calendar(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Query('from') from?: string, @Query('days') days?: string) {
    const f = from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? new Date(new Date(`${from}T00:00:00Z`).getTime() - 330 * 60_000) : new Date(Date.now() - 3_600_000);
    return this.svc.calendar(u, orgId, f, Number(days) || 7);
  }

  @Post('orgs/:orgId/lab/slots/:slotId/cancel')
  @HttpCode(200)
  cancelSlot(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Param('slotId') slotId: string, @Body(zbody(labCancelSchema)) b: { reason: string }) {
    return this.svc.cancelSlot(u, orgId, slotId, b.reason);
  }

  @Get('orgs/:orgId/lab/bookings')
  labBookings(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Query() q: Record<string, string>) {
    return this.svc.labBookings(u, orgId, { date: q.date, status: q.status, rx: q.rx, kind: q.kind });
  }

  @Post('orgs/:orgId/lab/check-in')
  @HttpCode(200)
  checkIn(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Body(zbody(z.object({ code: z.string().trim().min(6).max(30) }))) b: { code: string }) {
    return this.svc.checkIn(u, orgId, b.code);
  }

  @Post('lab/bookings/:id/rx')
  @HttpCode(200)
  rx(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(rxDecisionSchema)) b: { decision: 'VERIFIED' | 'REJECTED'; note?: string }) {
    return this.svc.rxDecision(u, id, b.decision, b.note);
  }

  @Get('lab/bookings/:id/rx-file')
  async rxFile(@CurrentUser() u: AuthUser, @Param('id') id: string, @Res() res: Response) {
    sendFile(res, await this.svc.rxFile(u, id));
  }

  @Post('lab/bookings/:id/status')
  @HttpCode(200)
  status(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(labStatusSchema)) b: { status: 'COLLECTED' | 'PROCESSING' | 'NO_SHOW'; note?: string }) {
    return this.svc.setStatus(u, id, b.status, b.note);
  }

  @Post('lab/bookings/:id/report')
  @HttpCode(200)
  release(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(labReportSchema)) b: LabReportInput) {
    return this.svc.releaseReport(u, id, b);
  }

  @Get('orgs/:orgId/lab/settlements')
  settlements(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string) {
    return this.svc.settlements(u, orgId);
  }

  @Get('orgs/:orgId/lab/analytics')
  analytics(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string) {
    return this.svc.analytics(u, orgId);
  }
}
