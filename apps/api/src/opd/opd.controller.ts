import { BadRequestException, Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import {
  appointmentCancelSchema,
  appointmentCreateSchema,
  appointmentRescheduleSchema,
  appointmentStatusSchema,
  checkInSchema,
  consultationSummarySchema,
  departmentCreateSchema,
  departmentUpdateSchema,
  hospitalSearchSchema,
  opdSessionCreateSchema,
  referralCreateSchema,
  slotQuerySchema,
  type AppointmentCreateInput,
  type ConsultationSummaryInput,
  type OpdSessionCreateInput,
} from '@hnw/validation';
import { zbody } from '../common/zod.pipe';
import { AuthUser, CurrentUser, Public } from '../common/auth.decorators';
import { OpdService } from './opd.service';

const parse = <T extends z.ZodTypeAny>(schema: T, v: unknown): z.infer<T> => {
  const r = schema.safeParse(v);
  if (!r.success) throw new BadRequestException(r.error.issues.map((i) => i.message).join('; '));
  return r.data;
};

@ApiTags('hospitals-opd')
@Controller()
export class OpdController {
  constructor(private readonly svc: OpdService) {}

  /* ---------- public discovery ---------- */

  @Public()
  @Get('hospitals')
  search(@Query() q: Record<string, string>) {
    return this.svc.searchHospitals(parse(hospitalSearchSchema, q));
  }

  @Public()
  @Get('hospitals/specialties')
  specialties(@Query('city') city?: string) {
    return this.svc.specialties(city?.slice(0, 60));
  }

  @Public()
  @Get('hospitals/slots/:slotId')
  slot(@Param('slotId') slotId: string) {
    return this.svc.slot(slotId);
  }

  @Public()
  @Get('hospitals/doctors/:id')
  doctor(@Param('id') id: string) {
    return this.svc.doctor(id);
  }

  @Public()
  @Get('hospitals/doctors/:id/slots')
  doctorSlots(@Param('id') id: string, @Query() q: Record<string, string>) {
    const f = parse(slotQuerySchema, q);
    return this.svc.slots({ professionalId: id, from: f.from, days: f.days });
  }

  @Public()
  @Get('hospitals/:id')
  hospital(@Param('id') id: string) {
    return this.svc.hospital(id);
  }

  @Public()
  @Get('hospitals/:id/slots')
  hospitalSlots(@Param('id') id: string, @Query() q: Record<string, string>) {
    const f = parse(slotQuerySchema, q);
    return this.svc.slots({ orgId: id, specialty: f.specialty, from: f.from, days: f.days });
  }

  /* ---------- member ---------- */

  @Get('opd/benefit')
  benefit(@CurrentUser() u: AuthUser, @Query('orgId') orgId: string) {
    if (!orgId) throw new BadRequestException('orgId is required');
    return this.svc.benefitAt(u, orgId);
  }

  @Get('opd/free-slots')
  freeSlots(@CurrentUser() u: AuthUser) {
    return this.svc.freeSlots(u);
  }

  @Post('opd/appointments')
  book(@CurrentUser() u: AuthUser, @Body(zbody(appointmentCreateSchema)) b: AppointmentCreateInput) {
    return this.svc.book(u, b);
  }

  @Get('opd/appointments')
  mine(@CurrentUser() u: AuthUser) {
    return this.svc.mine(u);
  }

  @Get('opd/referrals')
  referrals(@CurrentUser() u: AuthUser) {
    return this.svc.referrals(u);
  }

  @Get('opd/appointments/:id')
  detail(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.svc.detail(u, id);
  }

  @Post('opd/appointments/:id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(appointmentCancelSchema)) b: { reason: string }) {
    return this.svc.cancel(u, id, b.reason);
  }

  @Post('opd/appointments/:id/reschedule')
  @HttpCode(200)
  reschedule(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(appointmentRescheduleSchema)) b: { slotId: string }) {
    return this.svc.reschedule(u, id, b.slotId);
  }

  /* ---------- hospital clinic ---------- */

  @Post('opd/appointments/:id/status')
  @HttpCode(200)
  status(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(appointmentStatusSchema)) b: { status: 'IN_CONSULTATION' | 'NO_SHOW' }) {
    return this.svc.setStatus(u, id, b.status);
  }

  @Post('opd/appointments/:id/summary')
  summary(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(consultationSummarySchema)) b: ConsultationSummaryInput) {
    return this.svc.writeSummary(u, id, b);
  }

  @Post('opd/appointments/:id/referrals')
  refer(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(referralCreateSchema)) b: z.infer<typeof referralCreateSchema>) {
    return this.svc.refer(u, id, b);
  }

  @Get('orgs/:orgId/opd/queue')
  queue(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Query('date') date?: string, @Query('departmentId') departmentId?: string, @Query('mine') mine?: string) {
    const d = date ? new Date(date) : undefined;
    if (d && Number.isNaN(d.getTime())) throw new BadRequestException('Invalid date');
    return this.svc.queue(u, orgId, { date: d, departmentId, mine: mine === '1' || mine === 'true' });
  }

  @Post('orgs/:orgId/opd/check-in')
  @HttpCode(200)
  checkIn(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Body() b: { token?: string; appointmentId?: string }) {
    if (b?.appointmentId && typeof b.appointmentId === 'string') return this.svc.checkIn(u, orgId, { appointmentId: b.appointmentId });
    const { token } = parse(checkInSchema, { token: typeof b?.token === 'string' ? tokenFrom(b.token) : undefined });
    return this.svc.checkIn(u, orgId, { token });
  }

  @Get('orgs/:orgId/opd/departments')
  departments(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string) {
    return this.svc.departments(u, orgId);
  }

  @Post('orgs/:orgId/opd/departments')
  createDepartment(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Body(zbody(departmentCreateSchema)) b: z.infer<typeof departmentCreateSchema>) {
    return this.svc.createDepartment(u, orgId, b);
  }

  @Patch('orgs/:orgId/opd/departments/:id')
  updateDepartment(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Param('id') id: string, @Body(zbody(departmentUpdateSchema)) b: z.infer<typeof departmentUpdateSchema>) {
    return this.svc.updateDepartment(u, orgId, id, b);
  }

  @Get('orgs/:orgId/opd/sessions')
  sessions(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string) {
    return this.svc.sessions(u, orgId);
  }

  @Post('orgs/:orgId/opd/sessions')
  createSession(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Body(zbody(opdSessionCreateSchema)) b: OpdSessionCreateInput) {
    return this.svc.createSession(u, orgId, b);
  }

  @Post('orgs/:orgId/opd/sessions/:id/cancel')
  @HttpCode(200)
  cancelSession(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Param('id') id: string, @Body(zbody(appointmentCancelSchema)) b: { reason: string }) {
    return this.svc.cancelSession(u, orgId, id, b.reason);
  }
}

/** Accept either the raw token or the full check-in URL scanned from the member's QR. */
function tokenFrom(v: string) {
  try {
    return new URL(v).searchParams.get('t') ?? v.trim();
  } catch {
    return v.trim();
  }
}
