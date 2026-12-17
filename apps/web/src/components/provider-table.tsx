'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Badge, Button, EmptyState, ErrorState, Input, LoadingBlock, PageHeader, Select, Table, Td } from '@hnw/ui';
import { api, qs } from '@/lib/api';
import { fmtDate, humanize } from '@/lib/format';
import { ReasonAction, StateBadge, useCan } from './admin-ui';

interface Row {
  id: string; name: string; legalName: string; city: string; state: string; status: string; verifiedAt: string | null; reviewNote: string | null;
  ratingAvg: number | null; ratingCount: number; platformFeeBps: number; isDemo: boolean;
  counts: { listings: number; departments: number; tests: number; professionals: number; appointments30: number; labBookings30: number; teleconsults30: number };
  licences: { ok: boolean; missing: string[]; expired: string[]; expiringSoon: string[]; nextExpiry: string | null };
}

/** Shared table for hospitals and labs: licence status, recent volume, suspend / reinstate. */
export function ProviderTable({ type, title, description }: { type: 'hospitals' | 'labs'; title: string; description: string }) {
  const manage = useCan('providers.manage');
  const [text, setText] = useState('');
  const [f, setF] = useState({ q: '', status: '' });
  const q = useQuery({ queryKey: ['admin', 'providers', type, f], queryFn: () => api<Row[]>(`/admin/providers/${type}${qs(f)}`) });
  const lab = type === 'labs';
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="HNW administration · providers" title={title} description={description} />
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); setF((o) => ({ ...o, q: text.trim() })); }}>
        <Input aria-label="Search by name or city" placeholder="Name or city" value={text} onChange={(e) => setText(e.target.value)} className="min-w-[220px] flex-1" />
        <Select aria-label="Status" value={f.status} onChange={(e) => setF((o) => ({ ...o, status: e.target.value }))}><option value="">Any status</option><option value="VERIFIED">Verified</option><option value="PENDING">Waiting</option><option value="SUSPENDED">Suspended</option><option value="REJECTED">Rejected</option></Select>
        <Button type="submit">Search</Button>
      </form>
      {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.length ? <EmptyState title="No providers match" description="Clear the filters to see everyone." /> : (
        <Table head={['Provider', 'Status', 'Licences', lab ? 'Tests' : 'Departments', 'Last 30 days', 'Rating', '']}>
          {q.data!.map((o) => (
            <tr key={o.id}>
              <Td><div className="font-medium text-navy">{o.name}</div><div className="text-xs text-slate-500">{o.city}, {o.state}</div>{o.isDemo && <Badge tone="neutral">Sample</Badge>}</Td>
              <Td><StateBadge state={o.status} />{o.verifiedAt && <div className="mt-1 text-xs text-slate-500">since {fmtDate(o.verifiedAt)}</div>}</Td>
              <Td>
                {o.licences.ok ? <Badge tone="success">Valid</Badge> : <Badge tone="danger">Not valid</Badge>}
                {[...o.licences.expired.map((x) => `${humanize(x)} expired`), ...o.licences.missing.map((x) => `${humanize(x)} missing`), ...o.licences.expiringSoon.map((x) => `${humanize(x)} expiring`)].map((t) => <div key={t} className="mt-1 text-xs text-slate-600">{t}</div>)}
              </Td>
              <Td className="tabular-nums">{lab ? o.counts.tests : o.counts.departments}{!lab && <div className="text-xs text-slate-500">{o.counts.professionals} clinicians</div>}</Td>
              <Td className="text-xs text-slate-600">{lab ? `${o.counts.labBookings30} lab bookings` : `${o.counts.appointments30} OPD visits`}{o.counts.teleconsults30 > 0 && <div>{o.counts.teleconsults30} teleconsults</div>}{o.counts.listings > 0 && <div>{o.counts.listings} marketplace listings</div>}</Td>
              <Td className="tabular-nums">{o.ratingCount ? `${(o.ratingAvg ?? 0).toFixed(1)} ★ (${o.ratingCount})` : '—'}</Td>
              <Td>{manage && (o.status === 'VERIFIED'
                ? <ReasonAction label="Suspend" variant="danger" title={`Suspend ${o.name}`} endpoint={`/admin/providers/${o.id}/action`} body={{ action: 'SUSPEND' }} invalidate={[['admin', 'providers']]} confirmLabel="Suspend"
                    description="Members can no longer find or book this provider. Existing bookings are not cancelled automatically." />
                : o.status === 'SUSPENDED' ? <ReasonAction label="Reinstate" title={`Reinstate ${o.name}`} endpoint={`/admin/providers/${o.id}/action`} body={{ action: 'REINSTATE' }} invalidate={[['admin', 'providers']]} confirmLabel="Reinstate"
                    description="Licences are checked again. A provider with an expired mandatory licence stays suspended." /> : null)}</Td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}
