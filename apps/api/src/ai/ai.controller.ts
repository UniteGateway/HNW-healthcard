import { Body, Controller, Delete, Get, Headers, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { aiAskSchema, aiConsentSchema, alertReviewSchema, iotDeviceSchema, iotManualReadingSchema, iotReadingSchema, symptomGuidanceSchema } from '@hnw/validation';
import { zbody } from '../common/zod.pipe';
import { AuthUser, CurrentUser, Public } from '../common/auth.decorators';
import { AiService } from './ai.service';
import { IotService } from './iot.service';

const querySchema = z.object({ query: z.string().trim().min(2).max(200) });
const concernSchema = z.object({ concern: z.string().trim().min(2).max(500) });

@ApiTags('ai')
@Controller()
export class AiController {
  constructor(private readonly ai: AiService, private readonly iot: IotService) {}

  @Get('ai/settings') settings(@CurrentUser() u: AuthUser) { return this.ai.settings(u); }
  @Put('ai/settings') updateSettings(@CurrentUser() u: AuthUser, @Body(zbody(aiConsentSchema)) b: z.infer<typeof aiConsentSchema>) { return this.ai.updateSettings(u, b); }
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('ai/ask') @HttpCode(200) ask(@CurrentUser() u: AuthUser, @Body(zbody(aiAskSchema)) b: z.infer<typeof aiAskSchema>) { return this.ai.ask(u, b); }
  @Get('ai/health-summary') healthSummary(@CurrentUser() u: AuthUser) { return this.ai.healthSummary(u); }
  @Get('ai/wellness') wellness(@CurrentUser() u: AuthUser) { return this.ai.wellnessIdeas(u); }
  @Post('ai/symptom-guidance') @HttpCode(200) symptoms(@CurrentUser() u: AuthUser, @Body(zbody(symptomGuidanceSchema)) b: z.infer<typeof symptomGuidanceSchema>) { return this.ai.symptomGuidance(u, b); }
  @Get('ai/reports') reports(@CurrentUser() u: AuthUser) { return this.ai.reports(u); }
  @Get('ai/reports/:id/explain') explain(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.ai.explainReport(u, id); }
  @Post('ai/discover') @HttpCode(200) discover(@CurrentUser() u: AuthUser, @Body(zbody(querySchema)) b: z.infer<typeof querySchema>) { return this.ai.discover(u, b.query); }
  @Post('ai/doctor-match') @HttpCode(200) match(@CurrentUser() u: AuthUser, @Body(zbody(concernSchema)) b: z.infer<typeof concernSchema>) { return this.ai.matchDoctors(u, b.concern); }
  @Get('ai/transparency') transparency(@CurrentUser() u: AuthUser) { return this.ai.transparency(u); }
  @Delete('ai/history') clear(@CurrentUser() u: AuthUser) { return this.ai.clearHistory(u); }

  @Get('iot/devices') devices(@CurrentUser() u: AuthUser) { return this.iot.devices(u); }
  @Post('iot/devices') addDevice(@CurrentUser() u: AuthUser, @Body(zbody(iotDeviceSchema)) b: z.infer<typeof iotDeviceSchema>) { return this.iot.addDevice(u, b); }
  @Post('iot/devices/:id/revoke') @HttpCode(200) revoke(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.iot.revokeDevice(u, id); }
  @Public() @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('iot/readings') ingest(@Headers('x-device-token') token: string | undefined, @Body(zbody(iotReadingSchema)) b: z.infer<typeof iotReadingSchema>) { return this.iot.ingest(token, b); }
  @Post('iot/readings/manual') manual(@CurrentUser() u: AuthUser, @Body(zbody(iotManualReadingSchema)) b: z.infer<typeof iotManualReadingSchema>) { return this.iot.manual(u, b); }
  @Get('iot/readings') readings(@CurrentUser() u: AuthUser, @Query('type') type?: string, @Query('days') days?: string) { return this.iot.readings(u, { type, days: days ? Number(days) : undefined }); }
  @Get('iot/alerts') alerts(@CurrentUser() u: AuthUser, @Query('status') status?: string) { return this.iot.alerts(u, status); }
  @Post('iot/alerts/:id/review') @HttpCode(200) review(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(alertReviewSchema)) b: z.infer<typeof alertReviewSchema>) { return this.iot.reviewAlert(u, id, b); }
}
