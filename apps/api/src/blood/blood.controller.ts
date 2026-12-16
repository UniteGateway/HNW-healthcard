import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import {
  ADMIN_PERMISSIONS,
  DONATION_KINDS,
  appointmentSchema,
  bloodBankProfileSchema,
  bloodDriveSchema,
  bloodRequestSchema,
  discardSchema,
  donationRecordSchema,
  donorRegistrationSchema,
  requestDecisionSchema,
  rolesFor,
  screeningSchema,
  testResultSchema,
} from '@hnw/validation';
import { zbody } from '../common/zod.pipe';
import { AuthUser, CurrentUser, PlatformRoles, Public } from '../common/auth.decorators';
import { BloodService } from './blood.service';

const Can = (p: keyof typeof ADMIN_PERMISSIONS) => PlatformRoles(...rolesFor(p));
const respondBody = z.object({ willing: z.boolean() });
const walkInBody = z.object({ donorCode: z.string().trim().min(6).max(20), kind: z.enum(DONATION_KINDS).default('WHOLE_BLOOD') });
const driveStatusBody = z.object({ status: z.enum(['PUBLISHED', 'CANCELLED', 'COMPLETED']) });

@ApiTags('blood-bank')
@Controller()
export class BloodController {
  constructor(private readonly svc: BloodService) {}

  /* ---------- Public ---------- */
  @Public() @Get('blood/banks')
  directory(@Query() q: Record<string, string>) { return this.svc.directory(q); }

  @Public() @Get('blood/availability')
  availability(@Query() q: Record<string, string>) { return this.svc.availability(q); }

  @Public() @Get('blood/banks/:id')
  bank(@Param('id') id: string) { return this.svc.bankPublic(id); }

  @Public() @Get('blood/banks/:id/slots')
  slots(@Param('id') id: string, @Query('date') date: string) { return this.svc.slots(id, date); }

  @Public() @Get('blood/drives')
  drives(@Query() q: Record<string, string>) { return this.svc.drives(q); }

  /* ---------- Donor ---------- */
  @Get('blood/donor')
  donor(@CurrentUser() u: AuthUser) { return this.svc.donorMe(u); }

  @Put('blood/donor')
  register(@CurrentUser() u: AuthUser, @Body(zbody(donorRegistrationSchema)) b: any) { return this.svc.registerDonor(u, b); }

  @Post('blood/donor/screening') @HttpCode(200)
  screen(@CurrentUser() u: AuthUser, @Body(zbody(screeningSchema)) b: any) { return this.svc.screen(u, b.kind, b.answers); }

  @Post('blood/appointments')
  book(@CurrentUser() u: AuthUser, @Body(zbody(appointmentSchema)) b: any) { return this.svc.book(u, b); }

  @Delete('blood/appointments/:id')
  cancelAppt(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.cancelAppointment(u, id); }

  @Get('blood/matching')
  matching(@CurrentUser() u: AuthUser) { return this.svc.matching(u); }

  @Post('blood/matching/:id') @HttpCode(200)
  respond(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(respondBody)) b: any) { return this.svc.respond(u, id, b.willing); }

  /* ---------- Requests ---------- */
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('blood/requests')
  request(@CurrentUser() u: AuthUser, @Body(zbody(bloodRequestSchema)) b: any) { return this.svc.createRequest(u, b); }

  @Get('blood/requests')
  myRequests(@CurrentUser() u: AuthUser) { return this.svc.myRequests(u); }

  @Get('blood/requests/:code')
  myRequest(@CurrentUser() u: AuthUser, @Param('code') code: string) { return this.svc.myRequest(u, code); }

  @Post('blood/requests/:code/cancel') @HttpCode(200)
  cancel(@CurrentUser() u: AuthUser, @Param('code') code: string) { return this.svc.cancelRequest(u, code); }

  /* ---------- Blood centre ---------- */
  @Get('blood-bank/:orgId/overview')
  overview(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string) { return this.svc.overview(u, orgId); }

  @Get('blood-bank/:orgId/profile')
  profile(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string) { return this.svc.profile(u, orgId); }

  @Put('blood-bank/:orgId/profile')
  updateProfile(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Body(zbody(bloodBankProfileSchema)) b: any) { return this.svc.updateProfile(u, orgId, b); }

  @Get('blood-bank/:orgId/units')
  units(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Query() q: Record<string, string>) { return this.svc.units(u, orgId, q); }

  @Get('blood-bank/:orgId/expiry')
  expiry(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string) { return this.svc.expiry(u, orgId); }

  @Post('blood-bank/:orgId/units/:id/discard') @HttpCode(200)
  discard(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Param('id') id: string, @Body(zbody(discardSchema)) b: any) { return this.svc.discard(u, orgId, id, b.reason); }

  @Get('blood-bank/:orgId/requests')
  requests(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Query('status') status?: string) { return this.svc.requests(u, orgId, status); }

  @Get('blood-bank/:orgId/requests/:code')
  bankRequest(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Param('code') code: string) { return this.svc.request(u, orgId, code); }

  @Post('blood-bank/:orgId/requests/:code') @HttpCode(200)
  decide(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Param('code') code: string, @Body(zbody(requestDecisionSchema)) b: any) { return this.svc.decide(u, orgId, code, b.action, b.units, b.reason); }

  @Get('blood-bank/:orgId/calendar')
  calendar(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Query('from') from?: string, @Query('days') days?: string) { return this.svc.calendar(u, orgId, from, Number(days) || 7); }

  @Post('blood-bank/:orgId/walk-in')
  walkIn(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Body(zbody(walkInBody)) b: any) { return this.svc.walkIn(u, orgId, b.donorCode, b.kind); }

  @Post('blood-bank/:orgId/appointments/:id/record') @HttpCode(200)
  record(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Param('id') id: string, @Body(zbody(donationRecordSchema)) b: any) { return this.svc.record(u, orgId, id, b); }

  @Get('blood-bank/:orgId/donors')
  donors(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Query('search') search?: string) { return this.svc.donors(u, orgId, search); }

  @Get('blood-bank/:orgId/tests')
  tests(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Query('status') status?: string) { return this.svc.pendingTests(u, orgId, status); }

  @Get('blood-bank/:orgId/tests/:id')
  testRecord(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Param('id') id: string) { return this.svc.testRecord(u, orgId, id); }

  @Post('blood-bank/:orgId/tests/:id') @HttpCode(200)
  recordTests(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Param('id') id: string, @Body(zbody(testResultSchema)) b: any) { return this.svc.recordTests(u, orgId, id, b); }

  @Get('blood-bank/:orgId/drives')
  orgDrives(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string) { return this.svc.orgDrives(u, orgId); }

  @Post('blood-bank/:orgId/drives')
  createDrive(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Body(zbody(bloodDriveSchema)) b: any) { return this.svc.createDrive(u, orgId, b); }

  @Post('blood-bank/:orgId/drives/:id/status') @HttpCode(200)
  driveStatus(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Param('id') id: string, @Body(zbody(driveStatusBody)) b: any) { return this.svc.driveStatus(u, orgId, id, b.status); }

  /* ---------- Admin ---------- */
  @Get('admin/blood-banks') @Can('providers.view')
  admin() { return this.svc.adminBanks(); }

  @Post('admin/blood-banks/expire-due') @HttpCode(200) @Can('providers.manage')
  expire() { return this.svc.expireDue(); }
}
