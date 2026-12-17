import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { OrgRole, OrgType, PlatformRole } from '@prisma/client';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  platformRole: PlatformRole;
  sessionId: string;
  memberships: Array<{ orgId: string; role: OrgRole; orgType: OrgType; orgName: string }>;
}

export const IS_PUBLIC = 'isPublic';
/** Route is reachable without a session; the user is still attached when a valid session exists. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const PLATFORM_ROLES = 'platformRoles';
export const PlatformRoles = (...roles: PlatformRole[]) => SetMetadata(PLATFORM_ROLES, roles);
export const AdminOnly = () => PlatformRoles('PLATFORM_ADMIN', 'SUPER_ADMIN');

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest().user;
});
