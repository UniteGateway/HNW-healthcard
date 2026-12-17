import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { z } from 'zod';
import { ADMIN_PERMISSIONS, ROLE_LABEL, STAFF_ROLES, accountActionSchema, fraudReviewSchema, providerActionSchema, roleChangeSchema, rolesFor } from '@hnw/validation';
import { zbody } from '../common/zod.pipe';
import { AuthUser, CurrentUser, PlatformRoles } from '../common/auth.decorators';
import { SuperAdminService } from './superadmin.service';
import { FraudService } from './fraud.service';

/** Every route names the permission it needs; the table lives in @hnw/validation (ADMIN_PERMISSIONS). */
const Can = (p: keyof typeof ADMIN_PERMISSIONS) => PlatformRoles(...rolesFor(p));
type Reason = z.infer<typeof accountActionSchema>;

@ApiTags('super-admin')
@Controller('admin')
export class SuperAdminController {
  constructor(private readonly svc: SuperAdminService, private readonly fraud: FraudService) {}

  @Get('executive') @Can('dashboard.view')
  executive() { return this.svc.executive(); }

  @Get('platform-analytics') @Can('dashboard.view')
  analytics() { return this.svc.analytics(); }

  @Get('members') @Can('members.view')
  members(@Query() q: Record<string, string>) { return this.svc.members(q); }

  @Get('members/:id') @Can('members.view')
  member(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.svc.member(u, id); }

  @Post('members/:id/disable') @HttpCode(200) @Can('members.manage')
  disable(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(accountActionSchema)) b: Reason) { return this.svc.disable(u, id, b.reason); }

  @Post('members/:id/enable') @HttpCode(200) @Can('members.manage')
  enable(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(accountActionSchema)) b: Reason) { return this.svc.enable(u, id, b.reason); }

  @Post('members/:id/sessions/revoke') @HttpCode(200) @Can('members.manage')
  revoke(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(accountActionSchema)) b: Reason) { return this.svc.revokeSessions(u, id, b.reason); }

  @Post('members/:id/role') @HttpCode(200) @Can('roles.manage')
  role(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(roleChangeSchema)) b: z.infer<typeof roleChangeSchema>) { return this.svc.setRole(u, id, b.role, b.reason); }

  @Get('permissions') @Can('members.view')
  permissions() {
    return {
      roles: STAFF_ROLES.map((r) => ({ code: r, label: ROLE_LABEL[r] })),
      permissions: Object.entries(ADMIN_PERMISSIONS).map(([code, p]) => ({ code, label: p.label, roles: p.roles })),
    };
  }

  @Get('staff') @Can('members.view')
  staff() { return this.svc.staff(); }

  @Get('providers/:type') @Can('providers.view')
  providers(@Param('type') type: string, @Query() q: Record<string, string>) {
    const t = ({ hospitals: 'HOSPITAL', labs: 'DIAGNOSTIC_LAB' } as const)[type as 'hospitals'];
    if (!t) return [];
    return this.svc.providers(t, q);
  }

  @Post('providers/:id/action') @HttpCode(200) @Can('providers.manage')
  providerAction(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(providerActionSchema)) b: z.infer<typeof providerActionSchema>) { return this.svc.providerAction(u, id, b.action, b.reason); }

  @Get('doctors') @Can('providers.view')
  doctors(@Query() q: Record<string, string>) { return this.svc.doctors(q); }

  @Post('doctors/:id/action') @HttpCode(200) @Can('providers.manage')
  doctorAction(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(zbody(providerActionSchema)) b: z.infer<typeof providerActionSchema>) { return this.svc.doctorAction(u, id, b.action, b.reason); }

  @Get('activity') @Can('activity.view')
  activity(@Query() q: Record<string, string>) { return this.svc.activity(q); }

  @Get('orders') @Can('payments.view')
  orders(@Query() q: Record<string, string>) { return this.svc.orders(q); }

  @Get('payments') @Can('payments.view')
  payments(@Query() q: Record<string, string>) { return this.svc.payments(q); }

  @Get('fraud') @Can('fraud.review')
  signals() { return this.fraud.signals(); }

  @Post('fraud/review') @HttpCode(201) @Can('fraud.review')
  review(@CurrentUser() u: AuthUser, @Body(zbody(fraudReviewSchema)) b: z.infer<typeof fraudReviewSchema>) {
    return this.fraud.review(u, b.fingerprint, b.outcome, b.note);
  }

  @Get('compliance') @Can('compliance.view')
  compliance() { return this.svc.compliance(); }
}
