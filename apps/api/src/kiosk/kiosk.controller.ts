import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import {
  ADMIN_PERMISSIONS, DEVICE_STATUSES, calibrationSchema, deviceCheckSchema, deviceCreateSchema, kioskCreateSchema, kioskFeesSchema, kioskMeasurementSchema,
  kioskSaleSchema, kioskTicketCreateSchema, kioskTicketUpdateSchema, referralSchema, rolesFor, sessionStartSchema,
} from '@hnw/validation';
import { zbody } from '../common/zod.pipe';
import { AuthUser, CurrentUser, PlatformRoles } from '../common/auth.decorators';
import { KioskService } from './kiosk.service';

const Can = (p: keyof typeof ADMIN_PERMISSIONS) => PlatformRoles(...rolesFor(p));
const deviceStatusBody = z.object({ status: z.enum(DEVICE_STATUSES) });
const kioskStatusBody = z.object({ status: z.enum(['ACTIVE', 'SUSPENDED', 'CLOSED']), note: z.string().trim().max(500).optional() });
const payoutBody = z.object({ reference: z.string().trim().max(60).optional() });
const referralStatusBody = z.object({ status: z.enum(['BOOKED', 'DISMISSED']) });

@ApiTags('kiosk')
@Controller()
export class KioskController {
  constructor(private readonly svc: KioskService) {}

  /* ---------- operator ---------- */
  @Get('orgs/:orgId/kiosk/profile') profile(@CurrentUser() u: AuthUser, @Param('orgId') o: string) { return this.svc.profile(u, o); }
  @Get('orgs/:orgId/kiosk/overview') overview(@CurrentUser() u: AuthUser, @Param('orgId') o: string) { return this.svc.overview(u, o); }
  @Post('orgs/:orgId/kiosks') createKiosk(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Body(zbody(kioskCreateSchema)) b: z.infer<typeof kioskCreateSchema>) { return this.svc.createKiosk(u, o, b); }
  @Get('orgs/:orgId/kiosk/devices') devices(@CurrentUser() u: AuthUser, @Param('orgId') o: string) { return this.svc.devices(u, o); }
  @Post('kiosks/:id/devices') addDevice(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(deviceCreateSchema)) b: z.infer<typeof deviceCreateSchema>) { return this.svc.addDevice(u, id, b); }
  @Post('kiosk-devices/:id/checks') check(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(deviceCheckSchema)) b: z.infer<typeof deviceCheckSchema>) { return this.svc.checkDevice(u, id, b); }
  @Put('kiosk-devices/:id/calibration') calibrate(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(calibrationSchema)) b: z.infer<typeof calibrationSchema>) { return this.svc.calibrate(u, id, b); }
  @Patch('kiosk-devices/:id') deviceStatus(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(deviceStatusBody)) b: z.infer<typeof deviceStatusBody>) { return this.svc.setDeviceStatus(u, id, b.status); }

  @Post('kiosk/sessions') start(@CurrentUser() u: AuthUser, @Body(zbody(sessionStartSchema)) b: z.infer<typeof sessionStartSchema>) { return this.svc.startSession(u, b); }
  @Get('orgs/:orgId/kiosk/sessions') sessions(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Query('status') status?: string) { return this.svc.sessions(u, o, { status }); }
  @Get('kiosk/sessions/:id') session(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.session(u, id); }
  @Post('kiosk/sessions/:id/measurements') measure(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(kioskMeasurementSchema)) b: z.infer<typeof kioskMeasurementSchema>) { return this.svc.measure(u, id, b); }
  @Delete('kiosk/sessions/:id/measurements/:mid') removeReading(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('mid') mid: string) { return this.svc.deleteReading(u, id, mid); }
  @Post('kiosk/sessions/:id/referral') refer(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(referralSchema)) b: z.infer<typeof referralSchema>) { return this.svc.refer(u, id, b); }
  @Post('kiosk/sessions/:id/complete') complete(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.complete(u, id); }
  @Post('kiosk/sessions/:id/cancel') cancel(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.cancel(u, id); }

  @Post('kiosk/sales') sell(@CurrentUser() u: AuthUser, @Body(zbody(kioskSaleSchema)) b: z.infer<typeof kioskSaleSchema>) { return this.svc.sell(u, b); }
  @Get('orgs/:orgId/kiosk/sales') sales(@CurrentUser() u: AuthUser, @Param('orgId') o: string) { return this.svc.sales(u, o); }
  @Get('orgs/:orgId/kiosk/earnings') earnings(@CurrentUser() u: AuthUser, @Param('orgId') o: string) { return this.svc.earnings(u, o); }
  @Get('orgs/:orgId/kiosk/tickets') tickets(@CurrentUser() u: AuthUser, @Param('orgId') o: string) { return this.svc.tickets(u, o); }
  @Post('kiosk/tickets') raise(@CurrentUser() u: AuthUser, @Body(zbody(kioskTicketCreateSchema)) b: z.infer<typeof kioskTicketCreateSchema>) { return this.svc.raiseTicket(u, b); }
  @Patch('kiosk/tickets/:id') updateTicket(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(kioskTicketUpdateSchema)) b: z.infer<typeof kioskTicketUpdateSchema>) { return this.svc.updateTicket(u, id, b); }

  /* ---------- member ---------- */
  @Get('kiosk/my-visits') myVisits(@CurrentUser() u: AuthUser) { return this.svc.myVisits(u); }
  @Patch('kiosk/my-visits/:id/referral') referralStatus(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(referralStatusBody)) b: z.infer<typeof referralStatusBody>) { return this.svc.dismissReferral(u, id, b.status); }

  /* ---------- admin ---------- */
  @Get('admin/kiosks') @Can('kiosks.manage') admin(@CurrentUser() u: AuthUser) { return this.svc.adminOverview(u); }
  @Patch('admin/kiosks/:id') @Can('kiosks.manage') adminStatus(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(kioskStatusBody)) b: z.infer<typeof kioskStatusBody>) { return this.svc.adminSetStatus(u, id, b.status, b.note); }
  @Put('admin/kiosks/fees') @Can('kiosks.manage') fees(@CurrentUser() u: AuthUser, @Body(zbody(kioskFeesSchema)) b: z.infer<typeof kioskFeesSchema>) { return this.svc.adminSetFees(u, b); }
  @Post('admin/kiosks/operators/:orgId/payout') @Can('kiosks.manage') payout(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Body(zbody(payoutBody)) b: z.infer<typeof payoutBody>) { return this.svc.adminPayout(u, o, b.reference); }
}
