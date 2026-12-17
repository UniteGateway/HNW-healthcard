import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import {
  ADMIN_PERMISSIONS, DIET_PREFERENCES, assessmentSchema, challengeSchema, measurementSchema, mindfulSchema, moodCheckSchema, moodLogSchema,
  nutritionSchema, offerInterestSchema, rolesFor, sleepSchema, wearableSchema, weightGoalSchema, workoutSchema,
} from '@hnw/validation';
import { zbody } from '../common/zod.pipe';
import { AuthUser, CurrentUser, PlatformRoles } from '../common/auth.decorators';
import { WellnessService } from './wellness.service';

const Can = (p: keyof typeof ADMIN_PERMISSIONS) => PlatformRoles(...rolesFor(p));
const dietBody = z.object({ diet: z.enum(DIET_PREFERENCES) });
const disconnectBody = z.object({ removeData: z.boolean().default(false) });
const statusBody = z.object({ status: z.enum(['ACTIVE', 'ENDED']) });

@ApiTags('wellness')
@Controller()
export class WellnessController {
  constructor(private readonly svc: WellnessService) {}

  @Get('wellness/dashboard') dashboard(@CurrentUser() u: AuthUser) { return this.svc.dashboard(u); }
  @Get('wellness/profile') profile(@CurrentUser() u: AuthUser) { return this.svc.profile(u); }
  @Post('wellness/assessment') assess(@CurrentUser() u: AuthUser, @Body(zbody(assessmentSchema)) b: z.infer<typeof assessmentSchema>) { return this.svc.assess(u, b); }
  @Get('wellness/plan') plan(@CurrentUser() u: AuthUser) { return this.svc.plan(u); }
  @Put('wellness/diet') diet(@CurrentUser() u: AuthUser, @Body(zbody(dietBody)) b: z.infer<typeof dietBody>) { return this.svc.setDiet(u, b.diet); }
  @Post('wellness/nutrition') nutrition(@CurrentUser() u: AuthUser, @Body(zbody(nutritionSchema)) b: z.infer<typeof nutritionSchema>) { return this.svc.nutrition(u, b); }

  @Get('wellness/workouts') workouts(@CurrentUser() u: AuthUser) { return this.svc.workouts(u); }
  @Post('wellness/workouts') addWorkout(@CurrentUser() u: AuthUser, @Body(zbody(workoutSchema)) b: z.infer<typeof workoutSchema>) { return this.svc.addWorkout(u, b); }
  @Delete('wellness/workouts/:id') removeWorkout(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.removeWorkout(u, id); }

  @Get('wellness/measurements') measurements(@CurrentUser() u: AuthUser) { return this.svc.measurements(u); }
  @Post('wellness/measurements') addMeasurement(@CurrentUser() u: AuthUser, @Body(zbody(measurementSchema)) b: z.infer<typeof measurementSchema>) { return this.svc.addMeasurement(u, b); }
  @Delete('wellness/measurements/:id') removeMeasurement(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.removeMeasurement(u, id); }
  @Put('wellness/goal') goal(@CurrentUser() u: AuthUser, @Body(zbody(weightGoalSchema)) b: z.infer<typeof weightGoalSchema>) { return this.svc.setGoal(u, b); }
  @Delete('wellness/goal') clearGoal(@CurrentUser() u: AuthUser) { return this.svc.clearGoal(u); }

  @Get('wellness/sleep') sleep(@CurrentUser() u: AuthUser) { return this.svc.sleep(u); }
  @Post('wellness/sleep') addSleep(@CurrentUser() u: AuthUser, @Body(zbody(sleepSchema)) b: z.infer<typeof sleepSchema>) { return this.svc.addSleep(u, b); }

  @Get('wellness/mood') mood(@CurrentUser() u: AuthUser) { return this.svc.mood(u); }
  @Post('wellness/mood') logMood(@CurrentUser() u: AuthUser, @Body(zbody(moodLogSchema)) b: z.infer<typeof moodLogSchema>) { return this.svc.logMood(u, b); }
  @Post('wellness/mood-check') moodCheck(@CurrentUser() u: AuthUser, @Body(zbody(moodCheckSchema)) b: z.infer<typeof moodCheckSchema>) { return this.svc.moodCheck(u, b); }
  @Get('wellness/mindful') mindful(@CurrentUser() u: AuthUser) { return this.svc.mindful(u); }
  @Post('wellness/mindful') addMindful(@CurrentUser() u: AuthUser, @Body(zbody(mindfulSchema)) b: z.infer<typeof mindfulSchema>) { return this.svc.addMindful(u, b); }

  @Get('wellness/wearables') wearables(@CurrentUser() u: AuthUser) { return this.svc.wearables(u); }
  @Post('wellness/wearables') connect(@CurrentUser() u: AuthUser, @Body(zbody(wearableSchema)) b: z.infer<typeof wearableSchema>) { return this.svc.connect(u, b); }
  @Post('wellness/wearables/:id/sync') sync(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.sync(u, id); }
  @Post('wellness/wearables/:id/disconnect') disconnect(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(disconnectBody)) b: z.infer<typeof disconnectBody>) { return this.svc.disconnect(u, id, b.removeData); }

  @Get('wellness/challenges') challenges(@CurrentUser() u: AuthUser) { return this.svc.challenges(u); }
  @Post('wellness/challenges/:id/join') join(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.join(u, id); }
  @Post('wellness/challenges/:id/leave') leave(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.leave(u, id); }

  @Get('wellness/offers') offers(@CurrentUser() u: AuthUser, @Query('kind') kind?: string) { return this.svc.offers(u, kind); }
  @Post('wellness/offers/:id/interest') interest(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(offerInterestSchema)) b: z.infer<typeof offerInterestSchema>) { return this.svc.interest(u, id, b); }
  @Delete('wellness/offers/:id/interest') withdraw(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.withdrawInterest(u, id); }

  @Can('wellness.manage') @Get('admin/wellness/challenges') adminChallenges() { return this.svc.adminChallenges(); }
  @Can('wellness.manage') @Post('admin/wellness/challenges') createChallenge(@CurrentUser() u: AuthUser, @Body(zbody(challengeSchema)) b: z.infer<typeof challengeSchema>) { return this.svc.createChallenge(u, b); }
  @Can('wellness.manage') @Post('admin/wellness/challenges/:id/status') challengeStatus(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(statusBody)) b: z.infer<typeof statusBody>) { return this.svc.setChallengeStatus(u, id, b.status); }
}
