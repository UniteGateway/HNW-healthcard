'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Badge, Button, EmptyState, ErrorState, Input, LoadingBlock, PageHeader, Select, Table, Td } from '@hnw/ui';
import { api, qs } from '@/lib/api';
import { fmtDate, humanize } from '@/lib/format';
import { ReasonAction, StateBadge, useCan } from '@/components/admin-ui';

interface Row {
  id: string; name: string; role: string; specialty: string | null; org: { id: string; displayName: string; type: string; city: string }; status: string; isDemo: boolean;
  registration: { council: string | null; number: string | null; expiresAt: string | null; status: string };
  credentials: { ok: boolean; missing: string[]; expired: string[]; expiringSoon: string[] };
  tele: { status: string; active: boolean; trainingDeclared: boolean; ratingAvg: number | null; ratingCount: number; consults: number } | null;
}

export default function AdminDoctors() {
  const manage = useCan('providers.manage');
  const [text, setText] = useState('');
  const [f, setF] = useState({ q: '', status: '' });
  const q = useQuery({ queryKey: ['admin', 'doctors', f], queryFn: () => api<Row[]>(`/admin/doctors${qs(f)}`) });
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="HNW administration · providers" title="Doctors" description="Medical registration, credential expiry and telemedicine status. Doctor pay never depends on prescriptions or referrals." />
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); setF((o) => ({ ...o, q: text.trim() })); }}>
        <Input aria-label="Search by name or registration number" placeholder="Name or registration number" value={text} onChange={(e) => setText(e.target.value)} className="min-w-[220px] flex-1" />
        <Select aria-label="Status" value={f.status} onChange={(e) => setF((o) => ({ ...o, status: e.target.value }))}><option value="">Any status</option><option value="VERIFIED">Verified</option><option value="PENDING">Waiting</option><option value="SUSPENDED">Suspended</option></Select>
        <Button type="submit">Search</Button>
      </form>
      {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.length ? <EmptyState title="No doctors match" description="Clear the filters to see everyone." /> : (
        <Table head={['Doctor', 'Works at', 'Registration', 'Credentials', 'Telemedicine', 'Status', '']}>
          {q.data!.map((d) => (
            <tr key={d.id}>
              <Td><div className="font-medium text-navy">{d.name}</div><div className="text-xs text-slate-500">{d.specialty ?? humanize(d.role)}</div>{d.isDemo && <Badge tone="neutral">Sample</Badge>}</Td>
              <Td>{d.org.displayName}<div className="text-xs text-slate-500">{d.org.city}</div></Td>
              <Td className="text-xs">{d.registration.number ?? '—'}<div className="text-slate-500">{d.registration.council ?? ''}</div>{d.registration.expiresAt && <div className="text-slate-500">valid to {fmtDate(d.registration.expiresAt)}</div>}</Td>
              <Td>{d.credentials.ok ? <Badge tone="success">Valid</Badge> : <Badge tone="danger">Not valid</Badge>}{[...d.credentials.expired.map((x) => `${humanize(x)} expired`), ...d.credentials.missing.map((x) => `${humanize(x)} missing`), ...d.credentials.expiringSoon.map((x) => `${humanize(x)} expiring`)].map((t) => <div key={t} className="mt-1 text-xs text-slate-600">{t}</div>)}</Td>
              <Td className="text-xs">{d.tele ? <><Badge tone={d.tele.status === 'ONLINE' ? 'success' : d.tele.status === 'BUSY' ? 'warning' : 'neutral'}>{humanize(d.tele.status)}</Badge><div className="mt-1 text-slate-500">{d.tele.consults} consults{d.tele.ratingCount ? ` · ${(d.tele.ratingAvg ?? 0).toFixed(1)} ★` : ''}</div>{!d.tele.trainingDeclared && <div className="text-orange-600">Training not declared</div>}</> : <span className="text-slate-400">Not offered</span>}</Td>
              <Td><StateBadge state={d.status} /></Td>
              <Td>{manage && (d.status === 'VERIFIED'
                ? <ReasonAction label="Suspend" variant="danger" title={`Suspend ${d.name}`} endpoint={`/admin/doctors/${d.id}/action`} body={{ action: 'SUSPEND' }} invalidate={[['admin', 'doctors']]} confirmLabel="Suspend" description="The doctor is taken offline for telemedicine and can't be booked." />
                : d.status === 'SUSPENDED' ? <ReasonAction label="Reinstate" title={`Reinstate ${d.name}`} endpoint={`/admin/doctors/${d.id}/action`} body={{ action: 'REINSTATE' }} invalidate={[['admin', 'doctors']]} confirmLabel="Reinstate" description="Only possible while the medical registration and other required credentials are valid." /> : null)}</Td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}
