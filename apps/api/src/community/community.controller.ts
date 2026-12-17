import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { ADMIN_PERMISSIONS, commentSchema, eventRegisterSchema, moderationSchema, postSchema, reportSchema, rolesFor, safetyReportSchema, safetyUpdateSchema, volunteerSchema } from '@hnw/validation';
import { zbody } from '../common/zod.pipe';
import { AuthUser, CurrentUser, PlatformRoles } from '../common/auth.decorators';
import { CommunityService } from './community.service';

const Can = (p: keyof typeof ADMIN_PERMISSIONS) => PlatformRoles(...rolesFor(p));
const onBody = z.object({ on: z.boolean() });

@ApiTags('community')
@Controller()
export class CommunityController {
  constructor(private readonly svc: CommunityService) {}

  @Get('community/home') home(@CurrentUser() u: AuthUser) { return this.svc.home(u); }
  @Get('community/groups') groups(@CurrentUser() u: AuthUser) { return this.svc.groups(u); }
  @Post('community/groups/:slug/membership') join(@CurrentUser() u: AuthUser, @Param('slug') slug: string, @Body(zbody(onBody)) b: z.infer<typeof onBody>) { return this.svc.join(u, slug, b.on); }

  @Get('community/posts') feed(@CurrentUser() u: AuthUser, @Query() q: { group?: string; q?: string; mine?: string }) { return this.svc.feed(u, q); }
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('community/posts') create(@CurrentUser() u: AuthUser, @Body(zbody(postSchema)) b: z.infer<typeof postSchema>) { return this.svc.create(u, b); }
  @Get('community/posts/:code') post(@CurrentUser() u: AuthUser, @Param('code') code: string) { return this.svc.post(u, code); }
  @Delete('community/posts/:code') remove(@CurrentUser() u: AuthUser, @Param('code') code: string) { return this.svc.removeOwn(u, code); }
  @Post('community/posts/:code/comments') comment(@CurrentUser() u: AuthUser, @Param('code') code: string, @Body(zbody(commentSchema)) b: z.infer<typeof commentSchema>) { return this.svc.comment(u, code, b); }
  @Delete('community/comments/:id') removeComment(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.removeComment(u, id); }
  @Post('community/posts/:code/helpful') helpful(@CurrentUser() u: AuthUser, @Param('code') code: string, @Body(zbody(onBody)) b: z.infer<typeof onBody>) { return this.svc.helpful(u, code, b.on); }
  @Post('community/posts/:code/report') report(@CurrentUser() u: AuthUser, @Param('code') code: string, @Body(zbody(reportSchema)) b: z.infer<typeof reportSchema>) { return this.svc.report(u, code, b); }

  @Get('community/events') events(@CurrentUser() u: AuthUser, @Query('camps') camps?: string) { return this.svc.events(u, camps === '1'); }
  @Post('community/events/:id/register') register(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(eventRegisterSchema)) _b: z.infer<typeof eventRegisterSchema>) { return this.svc.register(u, id); }
  @Get('community/tickets') tickets(@CurrentUser() u: AuthUser) { return this.svc.tickets(u); }
  @Get('community/tickets/:code') ticket(@CurrentUser() u: AuthUser, @Param('code') code: string) { return this.svc.ticket(u, code); }
  @Post('community/tickets/:code/cancel') cancel(@CurrentUser() u: AuthUser, @Param('code') code: string) { return this.svc.cancelTicket(u, code); }

  @Get('community/volunteering') opportunities(@CurrentUser() u: AuthUser) { return this.svc.opportunities(u); }
  @Post('community/volunteering/:id') volunteer(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(volunteerSchema)) b: z.infer<typeof volunteerSchema>) { return this.svc.volunteer(u, id, b); }
  @Delete('community/volunteering/:id') withdraw(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.withdrawVolunteer(u, id); }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('community/safety-reports') safety(@CurrentUser() u: AuthUser, @Body(zbody(safetyReportSchema)) b: z.infer<typeof safetyReportSchema>) { return this.svc.safetyReport(u, b); }
  @Get('community/safety-reports') mySafety(@CurrentUser() u: AuthUser) { return this.svc.mySafetyReports(u); }

  @Can('community.moderate') @Get('admin/community/moderation') queue(@Query('status') s?: string) { return this.svc.queue(s === 'DONE' ? 'DONE' : 'OPEN'); }
  @Can('community.moderate') @Post('admin/community/posts/:id/moderate') moderate(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(moderationSchema)) b: z.infer<typeof moderationSchema>) { return this.svc.moderate(u, id, b); }
  @Can('community.moderate') @Get('admin/community/safety') adminSafety(@CurrentUser() u: AuthUser, @Query('status') s?: string) { return this.svc.adminSafety(u, s); }
  @Can('community.moderate') @Post('admin/community/safety/:id') updateSafety(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(safetyUpdateSchema)) b: z.infer<typeof safetyUpdateSchema>) { return this.svc.updateSafety(u, id, b); }
}
