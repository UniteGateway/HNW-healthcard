import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  availabilityWindowSchema,
  censusUpdateSchema,
  recurringAvailabilitySchema,
  resourceSchema,
  resourceUpdateSchema,
  type ResourceInput,
} from '@hnw/validation';
import type { z } from 'zod';
import { zbody } from '../common/zod.pipe';
import { AuthUser, CurrentUser } from '../common/auth.decorators';
import { ResourcesService } from './resources.service';


@ApiTags('provider listings')
@Controller('orgs/:orgId/resources')
export class ResourcesController {
  constructor(private readonly svc: ResourcesService) {}

  @Get()
  list(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string) {
    return this.svc.list(u, orgId);
  }

  @Post()
  create(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Body(zbody(resourceSchema)) body: ResourceInput) {
    return this.svc.create(u, orgId, body);
  }

  @Get(':id')
  detail(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Param('id') id: string) {
    return this.svc.detail(u, orgId, id);
  }

  @Patch(':id')
  update(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Param('id') id: string, @Body(zbody(resourceUpdateSchema)) body: Partial<ResourceInput>) {
    return this.svc.update(u, orgId, id, body);
  }

  @HttpCode(200)
  @Post(':id/submit')
  submit(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Param('id') id: string) {
    return this.svc.submit(u, orgId, id);
  }

  @HttpCode(200)
  @Post(':id/pause')
  pause(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Param('id') id: string) {
    return this.svc.setPaused(u, orgId, id, true);
  }

  @HttpCode(200)
  @Post(':id/resume')
  resume(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Param('id') id: string) {
    return this.svc.setPaused(u, orgId, id, false);
  }

  @Post(':id/availability')
  addWindow(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Param('id') id: string, @Body(zbody(availabilityWindowSchema)) body: z.infer<typeof availabilityWindowSchema>) {
    return this.svc.addWindow(u, orgId, id, body);
  }

  @Post(':id/availability/recurring')
  recurring(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Param('id') id: string, @Body(zbody(recurringAvailabilitySchema)) body: z.infer<typeof recurringAvailabilitySchema>) {
    return this.svc.addRecurring(u, orgId, id, body);
  }

  @Delete(':id/availability/:windowId')
  deleteWindow(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Param('id') id: string, @Param('windowId') windowId: string) {
    return this.svc.deleteWindow(u, orgId, id, windowId);
  }

  @HttpCode(200)
  @Post(':id/census')
  census(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Param('id') id: string, @Body(zbody(censusUpdateSchema)) body: z.infer<typeof censusUpdateSchema>) {
    return this.svc.updateCensus(u, orgId, id, body.availableUnits, body.note);
  }
}
