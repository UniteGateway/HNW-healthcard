import { describe, expect, it } from 'vitest';
import { ADMIN_PERMISSIONS, accountState, can, daysUntil, disableProblem, roleChangeProblem } from './admin';

const base = { actorId: 'a', actorRole: 'SUPER_ADMIN', targetId: 'b', targetRole: 'MEMBER', newRole: 'SUPPORT_AGENT', targetHas2fa: false, targetDeleted: false, activeSuperAdmins: 2 };

describe('permissions', () => {
  it('gives members nothing and only super admins role management', () => {
    for (const p of Object.keys(ADMIN_PERMISSIONS) as Array<keyof typeof ADMIN_PERMISSIONS>) expect(can('MEMBER', p)).toBe(false);
    expect(can('SUPER_ADMIN', 'roles.manage')).toBe(true);
    expect(can('PLATFORM_ADMIN', 'roles.manage')).toBe(false);
    expect(can('SUPPORT_AGENT', 'payments.view')).toBe(false);
    expect(can('SUPPORT_AGENT', 'members.view')).toBe(true);
    expect(can(undefined, 'members.view')).toBe(false);
  });
});

describe('role changes', () => {
  it('allows a super admin to make a support agent', () => expect(roleChangeProblem(base)).toBeNull());
  it('refuses non-super admins, self changes and no-ops', () => {
    expect(roleChangeProblem({ ...base, actorRole: 'PLATFORM_ADMIN' })).toMatch(/super administrator/);
    expect(roleChangeProblem({ ...base, targetId: 'a' })).toMatch(/own role/);
    expect(roleChangeProblem({ ...base, newRole: 'MEMBER' })).toMatch(/already/);
  });
  it('keeps at least one super admin', () => expect(roleChangeProblem({ ...base, targetRole: 'SUPER_ADMIN', newRole: 'MEMBER', activeSuperAdmins: 1 })).toMatch(/at least one/));
  it('needs two-factor sign-in before granting an admin role', () => {
    expect(roleChangeProblem({ ...base, newRole: 'PLATFORM_ADMIN' })).toMatch(/two-factor/);
    expect(roleChangeProblem({ ...base, newRole: 'PLATFORM_ADMIN', targetHas2fa: true })).toBeNull();
  });
});

describe('disabling accounts', () => {
  const d = { actorId: 'a', actorRole: 'PLATFORM_ADMIN', targetId: 'b', targetRole: 'MEMBER' };
  it('lets admins disable members but not themselves or staff', () => {
    expect(disableProblem(d)).toBeNull();
    expect(disableProblem({ ...d, targetId: 'a' })).toMatch(/own/);
    expect(disableProblem({ ...d, targetRole: 'SUPPORT_AGENT' })).toMatch(/super/);
    expect(disableProblem({ ...d, actorRole: 'SUPER_ADMIN', targetRole: 'SUPPORT_AGENT' })).toBeNull();
    expect(disableProblem({ ...d, actorRole: 'SUPPORT_AGENT' })).toMatch(/Administrators/);
  });
});

describe('helpers', () => {
  it('derives account state with deletion taking priority', () => {
    expect(accountState({})).toBe('ACTIVE');
    expect(accountState({ deactivatedAt: new Date() })).toBe('DEACTIVATED');
    expect(accountState({ disabledAt: new Date(), deactivatedAt: new Date() })).toBe('DISABLED');
    expect(accountState({ disabledAt: new Date(), deletedAt: new Date() })).toBe('DELETED');
  });
  it('counts days until a date', () => {
    const now = new Date('2026-01-01T00:00:00Z');
    expect(daysUntil('2026-01-31T00:00:00Z', now)).toBe(30);
    expect(daysUntil('2025-12-31T00:00:00Z', now)).toBe(-1);
  });
});
