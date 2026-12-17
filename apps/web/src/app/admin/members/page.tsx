'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { Badge, Button, EmptyState, ErrorState, Input, LoadingBlock, PageHeader, Select, Table, Td } from '@hnw/ui';
import { ROLE_LABEL, TIER_LABELS, type MembershipTier, type PlatformRoleCode } from '@hnw/validation';
import { api, qs } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { StateBadge } from '@/components/admin-ui';

interface Row { id: string; name: string; email: string; phone: string | null; city: string | null; role: PlatformRoleCode; state: string; tier: MembershipTier | null; twoFactor: boolean; isDemo: boolean; createdAt: string }
interface Res { total: number; page: number; pages: number; rows: Row[] }

export default function AdminMembers() {
  const [text, setText] = useState('');
  const [f, setF] = useState({ q: '', role: '', state: '', tier: '', page: 1 });
  const q = useQuery({ queryKey: ['admin', 'members', f], queryFn: () => api<Res>(`/admin/members${qs(f)}`), placeholderData: keepPreviousData });
  const set = (k: keyof typeof f, v: string) => setF((o) => ({ ...o, [k]: v, page: 1 }));
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="HNW administration" title="Members" description="Find an account to help with sign-in, cards or security. Health records are never shown in the admin console." />
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); set('q', text.trim()); }}>
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <Input aria-label="Search by name, email or last digits of mobile" placeholder="Name, email or mobile" value={text} onChange={(e) => setText(e.target.value)} className="pl-9" />
        </div>
        <Select aria-label="Role" value={f.role} onChange={(e) => set('role', e.target.value)}><option value="">All roles</option>{Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        <Select aria-label="Account state" value={f.state} onChange={(e) => set('state', e.target.value)}><option value="">Any state</option><option value="ACTIVE">Active</option><option value="DEACTIVATED">Deactivated by member</option><option value="DISABLED">Disabled by HNW</option><option value="DELETED">Deleted</option></Select>
        <Select aria-label="Tier" value={f.tier} onChange={(e) => set('tier', e.target.value)}><option value="">Any tier</option>{Object.entries(TIER_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        <Button type="submit">Search</Button>
      </form>
      {q.isLoading ? <LoadingBlock rows={8} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.rows.length ? (
        <EmptyState title="No accounts match" description="Try a shorter search or clear the filters." />
      ) : (
        <>
          <p className="text-sm text-slate-500">{q.data!.total} account(s)</p>
          <Table head={['Name', 'Role', 'Tier', 'City', 'Mobile', 'State', 'Joined']}>
            {q.data!.rows.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50">
                <Td><Link href={`/admin/members/${r.id}`} className="font-medium text-navy hover:underline">{r.name}</Link><div className="text-xs text-slate-500">{r.email}</div>{r.isDemo && <Badge tone="neutral">Sample</Badge>}</Td>
                <Td>{ROLE_LABEL[r.role]}{r.role !== 'MEMBER' && !r.twoFactor && <div><Badge tone="warning">No 2FA</Badge></div>}</Td>
                <Td>{r.tier ? <Badge tone="gold">{TIER_LABELS[r.tier]}</Badge> : <span className="text-slate-400">—</span>}</Td>
                <Td>{r.city ?? '—'}</Td>
                <Td className="tabular-nums">{r.phone ?? '—'}</Td>
                <Td><StateBadge state={r.state} /></Td>
                <Td className="whitespace-nowrap">{fmtDate(r.createdAt)}</Td>
              </tr>
            ))}
          </Table>
          <div className="flex items-center justify-between text-sm">
            <span className="text-slate-500">Page {q.data!.page} of {q.data!.pages}</span>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" disabled={f.page <= 1} onClick={() => setF((o) => ({ ...o, page: o.page - 1 }))}>Previous</Button>
              <Button size="sm" variant="secondary" disabled={f.page >= q.data!.pages} onClick={() => setF((o) => ({ ...o, page: o.page + 1 }))}>Next</Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
