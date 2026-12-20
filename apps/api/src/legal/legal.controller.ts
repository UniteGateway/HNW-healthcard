import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { legalAcceptSchema, legalDraftSchema, legalDraftUpdateSchema, rolesFor } from '@hnw/validation';
import type { z } from 'zod';
import { zbody } from '../common/zod.pipe';
import { AuthUser, CurrentUser, PlatformRoles, Public } from '../common/auth.decorators';
import { LegalService } from './legal.service';

const Can = (p: Parameters<typeof rolesFor>[0]) => PlatformRoles(...rolesFor(p));

@ApiTags('legal')
@Controller()
export class LegalController {
  constructor(private readonly svc: LegalService) {}

  @Public() @Get('legal') list() { return this.svc.list(); }
  @Public() @Get('legal/:slug') bySlug(@Param('slug') slug: string, @Query('version') v?: string) { return this.svc.bySlug(slug, v ? Number(v) : undefined); }
  @Get('me/legal') mine(@CurrentUser() u: AuthUser) { return this.svc.mine(u); }
  @Post('me/legal/accept') @HttpCode(200) accept(@CurrentUser() u: AuthUser, @Body(zbody(legalAcceptSchema)) b: z.infer<typeof legalAcceptSchema>) { return this.svc.accept(u, b); }

  @Get('admin/legal') @Can('content.manage') adminList() { return this.svc.adminList(); }
  @Get('admin/legal/:id') @Can('content.manage') adminGet(@Param('id') id: string) { return this.svc.adminGet(id); }
  @Post('admin/legal') @Can('content.manage') create(@CurrentUser() u: AuthUser, @Body(zbody(legalDraftSchema)) b: z.infer<typeof legalDraftSchema>) { return this.svc.createDraft(u, b); }
  @Patch('admin/legal/:id') @Can('content.manage') update(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(legalDraftUpdateSchema)) b: z.infer<typeof legalDraftUpdateSchema>) { return this.svc.updateDraft(u, id, b); }
  @Post('admin/legal/:id/publish') @HttpCode(200) @Can('content.manage') publish(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.publish(u, id); }
  @Delete('admin/legal/:id') @Can('content.manage') discard(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.discard(u, id); }
}
