'use client';
import { useState } from 'react';
import { PLATFORM_ROLES, ROLE_LABEL, type PlatformRoleCode } from '@hnw/validation';
import { Field, Select } from '@hnw/ui';
import { ReasonAction } from './admin-ui';

/** Super-administrator-only role change. The server re-checks every rule (2FA, last super admin, self). */
export function RoleChange({ userId, current, name }: { userId: string; current: PlatformRoleCode; name: string }) {
  const [role, setRole] = useState<PlatformRoleCode>(current);
  return (
    <ReasonAction label="Change role" title={`Change ${name}'s role`} endpoint={`/admin/members/${userId}/role`} body={{ role }} invalidate={[['admin', 'member', userId], ['admin', 'staff'], ['admin', 'members']]} confirmLabel="Change role"
      description="The person is signed out everywhere and told about the change. Administrator roles need two-factor sign-in switched on first.">
      <Field label="New role" htmlFor="rc-role"><Select id="rc-role" value={role} onChange={(e) => setRole(e.target.value as PlatformRoleCode)}>{PLATFORM_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select></Field>
    </ReasonAction>
  );
}
