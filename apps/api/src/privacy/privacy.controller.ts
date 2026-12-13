import { Body, Controller, Get, HttpCode, Param, Post, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { deletionRequestSchema } from '@hnw/validation';
import { zbody } from '../common/zod.pipe';
import { AuthUser, CurrentUser } from '../common/auth.decorators';
import { PrivacyService } from './privacy.service';

@ApiTags('privacy')
@Controller()
export class PrivacyController {
  constructor(private readonly svc: PrivacyService) {}

  @Get('me/privacy')
  dashboard(@CurrentUser() u: AuthUser) {
    return this.svc.dashboard(u);
  }

  @Get('me/exports')
  exports(@CurrentUser() u: AuthUser) {
    return this.svc.exports(u);
  }

  @Post('me/exports')
  createExport(@CurrentUser() u: AuthUser) {
    return this.svc.createExport(u);
  }

  @Get('me/exports/:id/file')
  async file(@CurrentUser() u: AuthUser, @Param('id') id: string, @Res() res: Response) {
    const f = await this.svc.exportFile(u, id);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${f.file.name.replace(/"/g, '')}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(f.bytes);
  }

  @HttpCode(200)
  @Post('me/deletion')
  requestDeletion(@CurrentUser() u: AuthUser, @Body(zbody(deletionRequestSchema)) b: { reason?: string }) {
    return this.svc.requestDeletion(u, b.reason);
  }

  @HttpCode(200)
  @Post('me/deletion/cancel')
  cancelDeletion(@CurrentUser() u: AuthUser) {
    return this.svc.cancelDeletion(u);
  }

  @Get('admin/privacy/deletions')
  queue(@CurrentUser() u: AuthUser) {
    return this.svc.deletionQueue(u);
  }

  @HttpCode(200)
  @Post('admin/privacy/deletions/process')
  process(@CurrentUser() u: AuthUser) {
    return this.svc.processDue(u);
  }
}
