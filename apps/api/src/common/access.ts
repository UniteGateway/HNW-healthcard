import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { OrgRole } from '@prisma/client';
import type { AuthUser } from './auth.decorators';

const RANK: Record<OrgRole, number> = { VIEWER: 1, STAFF: 2, ADMIN: 3, OWNER: 4 };

export const isAdmin = (u?: AuthUser | null) => !!u && (u.platformRole === 'PLATFORM_ADMIN' || u.platformRole === 'SUPER_ADMIN');
export const isSupport = (u?: AuthUser | null) => !!u && (isAdmin(u) || u.platformRole === 'SUPPORT_AGENT');

export function orgRole(user: AuthUser, orgId: string): OrgRole | null {
  return user.memberships.find((m) => m.orgId === orgId)?.role ?? null;
}

/**
 * Organisation-level data isolation: callers must be members of the organisation with at least `min` role.
 * Platform admins may read (`adminRead`) but never act on behalf of a provider.
 */
export function requireOrgRole(user: AuthUser, orgId: string, min: OrgRole, opts: { adminRead?: boolean } = {}) {
  const role = orgRole(user, orgId);
  if (role && RANK[role] >= RANK[min]) return role;
  if (opts.adminRead && isSupport(user)) return 'VIEWER' as OrgRole;
  // Do not reveal whether the organisation exists.
  if (!role) throw new NotFoundException('Organisation not found');
  throw new ForbiddenException(`Requires ${min} role in this organisation`);
}
