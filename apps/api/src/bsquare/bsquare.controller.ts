import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import {
  ADMIN_PERMISSIONS,
  ATTENDANCE_STATUSES,
  CHILD_CONSENT_PURPOSES,
  campSchema,
  childConsentSchema,
  childRegistrationSchema,
  developmentChecklistSchema,
  growthEntrySchema,
  noticeSchema,
  rolesFor,
  safeguardingSchema,
  safeguardingUpdateSchema,
  schoolProfileSchema,
  studentBulkSchema,
  wellnessLogSchema,
} from '@hnw/validation';
import { zbody } from '../common/zod.pipe';
import { AuthUser, CurrentUser, PlatformRoles } from '../common/auth.decorators';
import { BsquareService } from './bsquare.service';
import { SchoolService, screeningBody } from './school.service';

const Can = (p: keyof typeof ADMIN_PERMISSIONS) => PlatformRoles(...rolesFor(p));
const registerBody = z.object({ child: childRegistrationSchema, consent: childConsentSchema });
const linkBody = z.object({ inviteCode: z.string().trim().min(4).max(20).optional(), enrolmentId: z.string().optional(), childId: z.string().min(1), screening: z.boolean().default(false), communications: z.boolean().default(false) })
  .refine((v) => v.inviteCode || v.enrolmentId, { message: 'Enter the invitation code from the school' });
const attendanceBody = z.object({ entries: z.array(z.object({ enrolmentId: z.string().min(1), status: z.enum(ATTENDANCE_STATUSES) })).min(1).max(500) });
const decideBody = z.object({ accept: z.boolean(), note: z.string().trim().max(500).optional() });
const codeBody = z.object({ code: z.string().trim().min(6).max(20) });
const cardBody = z.object({ qrToken: z.string().trim().min(10).max(60) });
const parentConcernBody = safeguardingSchema.extend({ schoolOrgId: z.string().optional() });

@ApiTags('bsquare')
@Controller()
export class BsquareController {
  constructor(private readonly svc: BsquareService, private readonly schools: SchoolService) {}

  /* ---------- Parents ---------- */
  @Get('bsq/children') list(@CurrentUser() u: AuthUser) { return this.svc.list(u); }
  @Post('bsq/children') register(@CurrentUser() u: AuthUser, @Body(zbody(registerBody)) b: z.infer<typeof registerBody>) { return this.svc.register(u, b.child, b.consent); }
  @Get('bsq/children/:id') detail(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.detail(u, id); }
  @Delete('bsq/children/:id') close(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.close(u, id); }

  @Get('bsq/children/:id/consents') consents(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.consents(u, id); }
  @Post('bsq/children/:id/consents') grant(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(childConsentSchema)) b: z.infer<typeof childConsentSchema>) { return this.svc.grant(u, id, b); }
  @Delete('bsq/children/:id/consents/:purpose') withdraw(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('purpose') p: string) {
    return this.svc.withdraw(u, id, z.enum(CHILD_CONSENT_PURPOSES).parse(p));
  }

  @Get('bsq/children/:id/card') card(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.card(u, id); }
  @Post('bsq/children/:id/card/rotate') rotate(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.rotateCard(u, id); }

  @Get('bsq/children/:id/growth') growth(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.growth(u, id); }
  @Post('bsq/children/:id/growth') addGrowth(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(growthEntrySchema)) b: z.infer<typeof growthEntrySchema>) { return this.svc.addGrowth(u, id, b); }
  @Delete('bsq/children/:id/growth/:gid') deleteGrowth(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('gid') gid: string) { return this.svc.deleteGrowth(u, id, gid); }

  @Get('bsq/children/:id/screenings') screenings(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.screenings(u, id); }
  @Get('bsq/children/:id/report') report(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.report(u, id); }
  @Get('bsq/children/:id/checklist') checklist(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.checklist(u, id); }
  @Post('bsq/checklist') saveChecklist(@CurrentUser() u: AuthUser, @Body(zbody(developmentChecklistSchema)) b: z.infer<typeof developmentChecklistSchema>) { return this.svc.saveChecklist(u, b); }
  @Get('bsq/children/:id/wellness') wellness(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('days') days?: string) { return this.svc.wellness(u, id, Math.min(60, Math.max(7, Number(days) || 14))); }
  @Put('bsq/wellness') logWellness(@CurrentUser() u: AuthUser, @Body(zbody(wellnessLogSchema)) b: z.infer<typeof wellnessLogSchema>) { return this.svc.logWellness(u, b); }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('bsq/link') link(@CurrentUser() u: AuthUser, @Body(zbody(linkBody)) b: z.infer<typeof linkBody>) { return this.svc.link(u, b); }
  @Post('bsq/invites/:id/decline') decline(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.declineInvite(u, id); }
  @Delete('bsq/children/:id/schools/:eid') unlink(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('eid') eid: string) { return this.svc.unlink(u, id, eid); }
  @Get('bsq/calendar') calendar(@CurrentUser() u: AuthUser) { return this.svc.calendar(u); }
  @Get('bsq/messages') messages(@CurrentUser() u: AuthUser) { return this.svc.messages(u); }

  @Get('bsq/children/:id/shares') shares(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.shares(u, id); }
  @Post('bsq/children/:id/shares') share(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.createShare(u, id); }
  @Delete('bsq/children/:id/shares/:sid') revokeShare(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('sid') sid: string) { return this.svc.revokeShare(u, id, sid); }
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('bsq/expert-view') expertView(@CurrentUser() u: AuthUser, @Body(zbody(codeBody)) b: z.infer<typeof codeBody>) { return this.svc.expertView(u, b.code); }

  @Get('bsq/children/:id/privacy') privacy(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.privacy(u, id); }
  @Get('bsq/children/:id/export') exportData(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.exportData(u, id); }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('bsq/safeguarding') parentConcern(@CurrentUser() u: AuthUser, @Body(zbody(parentConcernBody)) b: z.infer<typeof parentConcernBody>) { return this.svc.reportConcern(u, b); }

  /* ---------- Schools ---------- */
  @Get('schools/:orgId/overview') overview(@CurrentUser() u: AuthUser, @Param('orgId') o: string) { return this.schools.overview(u, o); }
  @Get('schools/:orgId/profile') profile(@CurrentUser() u: AuthUser, @Param('orgId') o: string) { return this.schools.profile(u, o); }
  @Put('schools/:orgId/profile') saveProfile(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Body(zbody(schoolProfileSchema)) b: z.infer<typeof schoolProfileSchema>) { return this.schools.saveProfile(u, o, b); }
  @Get('schools/:orgId/students') students(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Query() q: Record<string, string>) { return this.schools.students(u, o, q); }
  @Post('schools/:orgId/students') addStudents(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Body(zbody(studentBulkSchema)) b: z.infer<typeof studentBulkSchema>) { return this.schools.addStudents(u, o, b.rows); }
  @Post('schools/:orgId/students/:id/reinvite') reinvite(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Param('id') id: string) { return this.schools.reinvite(u, o, id); }
  @Post('schools/:orgId/students/:id/withdraw') withdrawStudent(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Param('id') id: string) { return this.schools.withdrawStudent(u, o, id); }
  @Get('schools/:orgId/consents') consentSummary(@CurrentUser() u: AuthUser, @Param('orgId') o: string) { return this.schools.consentSummary(u, o); }
  @Get('schools/:orgId/camp-providers') campProviders(@CurrentUser() u: AuthUser, @Param('orgId') o: string) { return this.schools.campProviders(u, o); }
  @Get('schools/:orgId/camps') camps(@CurrentUser() u: AuthUser, @Param('orgId') o: string) { return this.schools.camps(u, o); }
  @Post('schools/:orgId/camps') createCamp(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Body(zbody(campSchema)) b: z.infer<typeof campSchema>) { return this.schools.createCamp(u, o, b); }
  @Post('schools/:orgId/camps/:id/cancel') cancelCamp(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Param('id') id: string) { return this.schools.cancelCamp(u, o, id); }
  @Get('schools/:orgId/camps/:id/roster') roster(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Param('id') id: string) { return this.schools.roster(u, o, id); }
  @Put('schools/:orgId/camps/:id/attendance') attendance(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Param('id') id: string, @Body(zbody(attendanceBody)) b: z.infer<typeof attendanceBody>) { return this.schools.markAttendance(u, o, id, b.entries); }
  @Post('schools/:orgId/camps/:id/card') card2(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Param('id') id: string, @Body(zbody(cardBody)) b: z.infer<typeof cardBody>) { return this.schools.lookupCard(u, o, id, b.qrToken); }
  @Get('schools/:orgId/reports') reports(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Query('campId') c?: string) { return this.schools.reports(u, o, c || undefined); }
  @Get('schools/:orgId/notices') notices(@CurrentUser() u: AuthUser, @Param('orgId') o: string) { return this.schools.notices(u, o); }
  @Post('schools/:orgId/notices') postNotice(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Body(zbody(noticeSchema)) b: z.infer<typeof noticeSchema>) { return this.schools.postNotice(u, o, b); }
  @Get('schools/:orgId/safeguarding') concerns(@CurrentUser() u: AuthUser, @Param('orgId') o: string) { return this.schools.concerns(u, o); }
  @Post('schools/:orgId/safeguarding') schoolConcern(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Body(zbody(safeguardingSchema)) b: z.infer<typeof safeguardingSchema>) { return this.schools.schoolConcern(u, o, b); }
  @Post('schools/:orgId/safeguarding/:id') updateSchoolConcern(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Param('id') id: string, @Body(zbody(safeguardingUpdateSchema)) b: z.infer<typeof safeguardingUpdateSchema>) { return this.schools.updateConcern(u, id, b, o); }

  /* ---------- Camp providers (hospitals, doctor practices, labs) ---------- */
  @Get('providers/:orgId/camps') providerCamps(@CurrentUser() u: AuthUser, @Param('orgId') o: string) { return this.schools.providerCamps(u, o); }
  @Post('providers/:orgId/camps/:id/decide') decide(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Param('id') id: string, @Body(zbody(decideBody)) b: z.infer<typeof decideBody>) { return this.schools.decideCamp(u, o, id, b.accept, b.note); }
  @Get('providers/:orgId/camps/:id/children') attendees(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Param('id') id: string) { return this.schools.attendees(u, o, id); }
  @Post('providers/:orgId/camps/:id/screenings') record(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Param('id') id: string, @Body(zbody(screeningBody)) b: z.infer<typeof screeningBody>) { return this.schools.recordScreening(u, o, id, b); }
  @Post('providers/:orgId/camps/:id/release') release(@CurrentUser() u: AuthUser, @Param('orgId') o: string, @Param('id') id: string) { return this.schools.releaseCamp(u, o, id); }

  /* ---------- Admin ---------- */
  @Can('providers.view') @Get('admin/schools') adminSchools(@CurrentUser() u: AuthUser) { return this.schools.adminSchools(u); }
  @Can('providers.manage') @Get('admin/safeguarding') adminConcerns(@CurrentUser() u: AuthUser, @Query('status') s?: string) { return this.schools.adminConcerns(u, s); }
  @Can('providers.manage') @Post('admin/safeguarding/:id') adminUpdate(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(safeguardingUpdateSchema)) b: z.infer<typeof safeguardingUpdateSchema>) { return this.schools.updateConcern(u, id, b); }
}
