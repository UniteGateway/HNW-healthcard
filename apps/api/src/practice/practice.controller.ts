import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { doctorProfileSchema, orgProfileSchema, staffAddSchema, staffRoleSchema, testOrderSchema, type DoctorProfileInput, type OrgProfileInput, type StaffAddInput, type TestOrderInput } from '@hnw/validation';
import { zbody } from '../common/zod.pipe';
import { AuthUser, CurrentUser } from '../common/auth.decorators';
import { PracticeService } from './practice.service';

const cancelSchema = z.object({ reason: z.string().trim().min(3, 'Give a reason').max(300) });
const source = (s: string) => (s === 'tele' ? 'TELE' : 'OPD') as 'TELE' | 'OPD';

@ApiTags('practice')
@Controller()
export class PracticeController {
  constructor(private readonly svc: PracticeService) {}

  /* hospital / provider */
  @Patch('orgs/:orgId/profile')
  profile(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Body(zbody(orgProfileSchema)) b: OrgProfileInput) { return this.svc.updateProfile(u, orgId, b); }

  @Get('orgs/:orgId/staff')
  staff(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string) { return this.svc.staff(u, orgId); }

  @Post('orgs/:orgId/staff')
  addStaff(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Body(zbody(staffAddSchema)) b: StaffAddInput) { return this.svc.addStaff(u, orgId, b); }

  @Patch('orgs/:orgId/staff/:id')
  role(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Param('id') id: string, @Body(zbody(staffRoleSchema)) b: z.infer<typeof staffRoleSchema>) { return this.svc.changeStaff(u, orgId, id, b.role); }

  @Delete('orgs/:orgId/staff/:id')
  remove(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Param('id') id: string) { return this.svc.changeStaff(u, orgId, id, null); }

  @Get('orgs/:orgId/patient-access')
  access(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Query('days') days?: string, @Query('staff') staff?: string) { return this.svc.patientAccess(u, orgId, Number(days) || 30, staff || undefined); }

  @Get('orgs/:orgId/billing')
  billing(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Query('months') months?: string) { return this.svc.billing(u, orgId, Number(months) || 6); }

  /* doctor */
  @Get('doctor/me')
  me(@CurrentUser() u: AuthUser) { return this.svc.doctorMe(u); }

  @Patch('doctor/me/profile')
  doctorProfile(@CurrentUser() u: AuthUser, @Body(zbody(doctorProfileSchema)) b: DoctorProfileInput) { return this.svc.updateDoctorProfile(u, b); }

  @Get('doctor/calendar')
  calendar(@CurrentUser() u: AuthUser, @Query('from') from?: string, @Query('days') days?: string) { return this.svc.doctorCalendar(u, from, Number(days) || 7); }

  @Get('doctor/analytics')
  analytics(@CurrentUser() u: AuthUser) { return this.svc.doctorAnalytics(u); }

  @Get('doctor/test-orders')
  orders(@CurrentUser() u: AuthUser) { return this.svc.doctorTestOrders(u); }

  @Get('doctor/visits/:source/:id/test-orders')
  visitOrders(@CurrentUser() u: AuthUser, @Param('source') s: string, @Param('id') id: string) { return this.svc.visitTestOrders(u, source(s), id); }

  @Post('doctor/visits/:source/:id/test-orders')
  issue(@CurrentUser() u: AuthUser, @Param('source') s: string, @Param('id') id: string, @Body(zbody(testOrderSchema)) b: TestOrderInput) { return this.svc.issueTestOrder(u, source(s), id, b); }

  @HttpCode(200)
  @Post('doctor/test-orders/:id/cancel')
  cancel(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(cancelSchema)) b: z.infer<typeof cancelSchema>) { return this.svc.cancelTestOrder(u, id, b.reason); }

  /* member */
  @Get('member/test-orders')
  mine(@CurrentUser() u: AuthUser) { return this.svc.memberTestOrders(u); }

  @Get('member/test-orders/:id')
  mineOne(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.memberTestOrder(u, id); }
}
