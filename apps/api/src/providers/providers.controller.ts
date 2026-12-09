import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  credentialSchema,
  professionalSchema,
  providerRegistrationSchema,
  type CredentialInput,
  type ProfessionalInput,
  type ProviderRegistrationInput,
} from '@hnw/validation';
import { zbody } from '../common/zod.pipe';
import { AuthUser, CurrentUser } from '../common/auth.decorators';
import { ProvidersService } from './providers.service';

@ApiTags('providers')
@Controller()
export class ProvidersController {
  constructor(private readonly svc: ProvidersService) {}

  @Post('providers')
  register(@CurrentUser() u: AuthUser, @Body(zbody(providerRegistrationSchema)) body: ProviderRegistrationInput) {
    return this.svc.register(u, body);
  }

  @Get('orgs/:orgId')
  get(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string) {
    return this.svc.getOrg(u, orgId);
  }

  @Get('orgs/:orgId/compliance')
  compliance(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string) {
    return this.svc.complianceSummary(u, orgId);
  }

  @Post('orgs/:orgId/credentials')
  addCredential(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Body(zbody(credentialSchema)) body: CredentialInput) {
    return this.svc.addCredential(u, orgId, body);
  }

  @HttpCode(200)
  @Post('orgs/:orgId/submit-verification')
  submit(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string) {
    return this.svc.submitForVerification(u, orgId);
  }

  @Get('orgs/:orgId/professionals')
  professionals(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string) {
    return this.svc.listProfessionals(u, orgId);
  }

  @Post('orgs/:orgId/professionals')
  addProfessional(@CurrentUser() u: AuthUser, @Param('orgId') orgId: string, @Body(zbody(professionalSchema)) body: ProfessionalInput) {
    return this.svc.addProfessional(u, orgId, body);
  }
}
