import { Body, Controller, Get, HttpCode, Ip, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { contentSchema, contentStatusSchema, enquirySchema, enquiryStatusSchema, rolesFor, type ContentInput, type EnquiryInput } from '@hnw/validation';
import type { z } from 'zod';
import { zbody } from '../common/zod.pipe';
import { AuthUser, CurrentUser, PlatformRoles, Public } from '../common/auth.decorators';
import { SiteService } from './site.service';

const Can = (p: Parameters<typeof rolesFor>[0]) => PlatformRoles(...rolesFor(p));

@ApiTags('site')
@Controller()
export class SiteController {
  constructor(private readonly svc: SiteService) {}

  @Public() @Get('site/content') list(@Query() q: Record<string, string>) { return this.svc.list(q); }
  @Public() @Get('site/content/:slug') bySlug(@Param('slug') slug: string) { return this.svc.bySlug(slug); }
  @Public() @Get('site/network') network() { return this.svc.network(); }
  @Public() @Get('site/doctors') doctors(@Query() q: Record<string, string>) { return this.svc.doctors(q); }

  @Public() @Throttle({ default: { limit: process.env.NODE_ENV === 'test' ? 1000 : 5, ttl: 60_000 } })
  @Post('site/enquiries')
  enquire(@Body(zbody(enquirySchema)) b: EnquiryInput, @Ip() ip: string) { return this.svc.enquire(b, { ip }); }

  @Get('admin/content') @Can('content.manage') adminList(@Query() q: Record<string, string>) { return this.svc.adminList(q); }
  @Get('admin/content/:id') @Can('content.manage') adminGet(@Param('id') id: string) { return this.svc.adminGet(id); }
  @Post('admin/content') @Can('content.manage') create(@CurrentUser() u: AuthUser, @Body(zbody(contentSchema)) b: ContentInput) { return this.svc.create(u, b); }
  @Patch('admin/content/:id') @Can('content.manage') update(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(contentSchema)) b: ContentInput) { return this.svc.update(u, id, b); }
  @Post('admin/content/:id/status') @HttpCode(200) @Can('content.manage')
  status(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(contentStatusSchema)) b: z.infer<typeof contentStatusSchema>) { return this.svc.setStatus(u, id, b.status); }

  @Get('admin/enquiries') @Can('enquiries.handle') enquiries(@Query() q: Record<string, string>) { return this.svc.enquiries(q); }
  @Get('admin/enquiries/:id') @Can('enquiries.handle') enquiry(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.enquiry(u, id); }
  @Post('admin/enquiries/:id/status') @HttpCode(200) @Can('enquiries.handle')
  enquiryStatus(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(enquiryStatusSchema)) b: z.infer<typeof enquiryStatusSchema>) { return this.svc.setEnquiryStatus(u, id, b.status, b.note); }
}
