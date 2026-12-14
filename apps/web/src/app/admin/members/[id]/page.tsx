'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Lock } from 'lucide-react';
import { Badge, Card, CardBody, CardHeader, ErrorState, LoadingBlock, Notice, PageHeader, Stat } from '@hnw/ui';
import { TIER_LABELS, type MembershipTier, type PlatformRoleCode } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime, humanize } from '@/lib/format';
import { useMe } from '@/lib/session';
import { ReasonAction, StateBadge, useCan } from '@/components/admin-ui';
import { RoleChange } from '@/components/role-change';

interface M {
  id: string; name: string; email: string; emailVerified: boolean; phone: string | null; phoneVerified: boolean; city: string | null;
  role: PlatformRoleCode; roleLabel: string; state: string; disabledAt: string | null; deactivatedAt: string | null; deletedAt: string | null;
  twoFactor: boolean; isDemo: boolean; createdAt: string; lastSeenAt: string | null; activeSessions: number;
  membership: { plan: string; tier: MembershipTier; status: string; cardLast4: string; endsAt: string; city: string } | null;
  organizations: Array<{ id: string; name: string; type: string; role: string }>;
  counts: Record<string, number>;
  consents: Array<{ purpose: string; granted: boolean; at: string }>;
  events: Array<{ action: string; at: string; by: string }>;
  privacyNote: string;
}

const EVENT_LABEL: Record<string, string> = {
  'auth.login': 'Signed in with password', 'auth.login_otp': 'Signed in with mobile code', 'auth.login_passkey': 'Signed in with passkey', 'auth.login_2fa': 'Completed two-factor sign-in',
  'auth.login_failed': 'Failed sign-in', 'auth.password_reset': 'Reset password', 'account.reactivated': 'Reactivated account', 'admin.member.disabled': 'Disabled by HNW',
  'admin.member.enabled': 'Re-enabled by HNW', 'admin.member.sessions_revoked': 'Signed out by HNW', 'admin.member.role_changed': 'Role changed', 'privacy.deletion_requested': 'Asked for deletion',
  'privacy.account_erased': 'Account erased', 'security.2fa_enabled': 'Turned on two-factor', 'security.2fa_disabled': 'Turned off two-factor',
};
const COUNT_LABEL: Record<string, string> = { opdAppointments: 'OPD appointments', teleconsultations: 'Teleconsultations', labBookings: 'Lab bookings', marketplaceBookings: 'Marketplace bookings', supportRequests: 'Support requests', familyMembers: 'Family members' };

export default function AdminMember() {
  const { id } = useParams<{ id: string }>();
  const me = useMe();
  const manage = useCan('members.manage');
  const roles = useCan('roles.manage');
  const q = useQuery({ queryKey: ['admin', 'member', id], queryFn: () => api<M>(`/admin/members/${id}`) });
  if (q.isLoading) return <LoadingBlock rows={8} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const m = q.data!;
  const self = me.data?.id === m.id;
  const inv = [['admin', 'member', id], ['admin', 'members']];
  return (
    <div className="space-y-6">
      <Link href="/admin/members" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-navy"><ArrowLeft className="h-4 w-4" aria-hidden />All members</Link>
      <PageHeader eyebrow={m.roleLabel} title={m.name} description={m.email}
        actions={<div className="flex flex-wrap items-center gap-2">
          <StateBadge state={m.state} />{m.isDemo && <Badge tone="neutral">Sample data</Badge>}
          {manage && !self && m.state !== 'DELETED' && (<>
            {m.state === 'DISABLED'
              ? <ReasonAction label="Enable account" title={`Enable ${m.name}'s account`} endpoint={`/admin/members/${id}/enable`} invalidate={inv} variant="accent" confirmLabel="Enable" />
              : <ReasonAction label="Disable account" title={`Disable ${m.name}'s account`} endpoint={`/admin/members/${id}/disable`} invalidate={inv} variant="danger" confirmLabel="Disable"
                  description="They are signed out everywhere, can't sign in, and their cards stop working until the account is enabled again." />}
            {m.activeSessions > 0 && <ReasonAction label="Sign out everywhere" title="Sign out of every device" endpoint={`/admin/members/${id}/sessions/revoke`} invalidate={inv} confirmLabel="Sign out" />}
          </>)}
          {roles && !self && m.state !== 'DELETED' && <RoleChange userId={m.id} current={m.role} name={m.name} />}
        </div>} />
      <Notice tone="info"><span className="inline-flex items-center gap-1.5"><Lock className="h-4 w-4" aria-hidden />{m.privacyNote} Opening this page is recorded in the audit log.</span></Notice>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Mobile" value={<span className="text-lg">{m.phone ?? '—'}</span>} hint={m.phoneVerified ? 'Verified' : 'Not verified'} />
        <Stat label="Email" value={<span className="text-lg">{m.emailVerified ? 'Verified' : 'Not verified'}</span>} />
        <Stat label="Two-factor sign-in" value={<span className="text-lg">{m.twoFactor ? 'On' : 'Off'}</span>} accent={m.twoFactor ? 'green' : 'gold'} />
        <Stat label="Signed-in devices" value={m.activeSessions} hint={m.lastSeenAt ? `Last seen ${fmtDateTime(m.lastSeenAt)}` : 'Never signed in'} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Membership" />
          <CardBody>
            {m.membership ? (
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div><dt className="text-slate-500">Plan</dt><dd className="font-medium text-navy">{m.membership.plan} <Badge tone="gold">{TIER_LABELS[m.membership.tier]}</Badge></dd></div>
                <div><dt className="text-slate-500">Status</dt><dd><StateBadge state={m.membership.status} /></dd></div>
                <div><dt className="text-slate-500">Card</dt><dd className="tabular-nums">•••• {m.membership.cardLast4}</dd></div>
                <div><dt className="text-slate-500">Valid until</dt><dd>{fmtDate(m.membership.endsAt)}</dd></div>
                <div><dt className="text-slate-500">Card city</dt><dd>{m.membership.city}</dd></div>
                <div><dt className="text-slate-500">Joined HNW</dt><dd>{fmtDate(m.createdAt)}</dd></div>
              </dl>
            ) : <p className="text-sm text-slate-500">No membership. Joined {fmtDate(m.createdAt)}.</p>}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Activity counts" description="Numbers only; no details of any visit." />
          <CardBody className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
            {Object.entries(m.counts).map(([k, v]) => <div key={k} className="rounded-xl bg-slate-50 p-3"><div className="text-xl font-bold tabular-nums text-navy">{v}</div><div className="text-xs text-slate-500">{COUNT_LABEL[k] ?? humanize(k)}</div></div>)}
          </CardBody>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Consents" description="Latest choice for each purpose." />
          <CardBody className="p-0">
            {m.consents.length === 0 ? <p className="px-5 py-4 text-sm text-slate-500">No consent records.</p> : (
              <ul className="divide-y divide-slate-100 text-sm">{m.consents.map((c) => <li key={c.purpose} className="flex items-center justify-between px-5 py-2.5"><span>{humanize(c.purpose)}</span><span className="flex items-center gap-2"><Badge tone={c.granted ? 'success' : 'neutral'}>{c.granted ? 'Given' : 'Withdrawn'}</Badge><span className="text-xs text-slate-500">{fmtDate(c.at)}</span></span></li>)}</ul>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Account events" description="Sign-ins and security changes, newest first." />
          <CardBody className="p-0">
            {m.events.length === 0 ? <p className="px-5 py-4 text-sm text-slate-500">No events recorded.</p> : (
              <ul className="divide-y divide-slate-100 text-sm">{m.events.map((e, i) => <li key={i} className="flex items-center justify-between gap-3 px-5 py-2.5"><span>{EVENT_LABEL[e.action] ?? humanize(e.action)}{e.by !== 'member' && <span className="text-xs text-slate-500"> · by {e.by}</span>}</span><span className="whitespace-nowrap text-xs text-slate-500">{fmtDateTime(e.at)}</span></li>)}</ul>
            )}
          </CardBody>
        </Card>
      </div>

      {m.organizations.length > 0 && (
        <Card>
          <CardHeader title="Provider organisations" />
          <CardBody className="p-0"><ul className="divide-y divide-slate-100 text-sm">{m.organizations.map((o) => <li key={o.id} className="flex justify-between px-5 py-2.5"><span>{o.name} <span className="text-slate-500">· {humanize(o.type)}</span></span><span className="text-slate-600">{humanize(o.role)}</span></li>)}</ul></CardBody>
        </Card>
      )}
    </div>
  );
}
