'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Check, Minus } from 'lucide-react';
import { Badge, Card, CardBody, CardHeader, ErrorState, LoadingBlock, Notice, PageHeader, Table, Td } from '@hnw/ui';
import { ROLE_LABEL, type PlatformRoleCode } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { useMe } from '@/lib/session';
import { useCan } from '@/components/admin-ui';
import { RoleChange } from '@/components/role-change';

interface P { roles: Array<{ code: PlatformRoleCode; label: string }>; permissions: Array<{ code: string; label: string; roles: PlatformRoleCode[] }> }
interface S {
  staff: Array<{ id: string; name: string; email: string; role: PlatformRoleCode; twoFactor: boolean; disabled: boolean; isDemo: boolean; since: string }>;
  history: Array<{ at: string; by: string; target: string; from?: PlatformRoleCode; to?: PlatformRoleCode; reason?: string }>;
}

export default function AdminPermissions() {
  const me = useMe();
  const roles = useCan('roles.manage');
  const p = useQuery({ queryKey: ['admin', 'permissions'], queryFn: () => api<P>('/admin/permissions') });
  const s = useQuery({ queryKey: ['admin', 'staff'], queryFn: () => api<S>('/admin/staff') });
  if (p.isLoading || s.isLoading) return <LoadingBlock rows={8} />;
  if (p.error || s.error) return <ErrorState error={p.error ?? s.error} onRetry={() => { p.refetch(); s.refetch(); }} />;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="HNW administration" title="Staff & permissions" description="What each HNW staff role can do, who holds each role, and every role change." />
      {!roles && <Notice tone="info">Only a super administrator can change roles.</Notice>}
      <Card>
        <CardHeader title="Permission matrix" description="The server checks these on every request; this table is generated from the same rules." />
        <CardBody className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs uppercase tracking-wide text-slate-500"><th className="px-5 py-2 font-medium">Permission</th>{p.data!.roles.map((r) => <th key={r.code} className="px-3 py-2 text-center font-medium">{r.label}</th>)}</tr></thead>
            <tbody>
              {p.data!.permissions.map((x) => (
                <tr key={x.code} className="border-t border-slate-100">
                  <td className="px-5 py-2">{x.label}</td>
                  {p.data!.roles.map((r) => <td key={r.code} className="px-3 py-2 text-center">{x.roles.includes(r.code) ? <Check className="mx-auto h-4 w-4 text-emerald-600" aria-label="Allowed" /> : <Minus className="mx-auto h-4 w-4 text-slate-300" aria-label="Not allowed" />}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="HNW staff" description="Administrator roles need two-factor sign-in." />
        <CardBody className="p-0">
          <Table head={['Name', 'Role', 'Two-factor', 'Since', '']} className="rounded-none ring-0">
            {s.data!.staff.map((u) => (
              <tr key={u.id}>
                <Td><Link href={`/admin/members/${u.id}`} className="font-medium text-navy hover:underline">{u.name}</Link><div className="text-xs text-slate-500">{u.email}</div>{u.disabled && <Badge tone="danger">Disabled</Badge>}{u.isDemo && <Badge tone="neutral">Sample</Badge>}</Td>
                <Td>{ROLE_LABEL[u.role]}</Td>
                <Td>{u.twoFactor ? <Badge tone="success">On</Badge> : <Badge tone="warning">Off</Badge>}</Td>
                <Td className="whitespace-nowrap">{fmtDate(u.since)}</Td>
                <Td>{roles && me.data?.id !== u.id && <RoleChange userId={u.id} current={u.role} name={u.name} />}</Td>
              </tr>
            ))}
          </Table>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Role changes" description="The last 30, newest first." />
        <CardBody className="p-0">
          {s.data!.history.length === 0 ? <p className="px-5 py-4 text-sm text-slate-500">No role changes yet.</p> : (
            <ul className="divide-y divide-slate-100 text-sm">{s.data!.history.map((h, i) => (
              <li key={i} className="px-5 py-3"><div><span className="font-medium text-navy">{h.target}</span>: {h.from ? ROLE_LABEL[h.from] : '?'} → {h.to ? ROLE_LABEL[h.to] : '?'}</div><div className="text-xs text-slate-500">By {h.by} · {fmtDateTime(h.at)}{h.reason ? ` · “${h.reason}”` : ''}</div></li>
            ))}</ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
