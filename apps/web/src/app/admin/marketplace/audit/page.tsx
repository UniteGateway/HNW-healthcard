'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { EmptyState, ErrorState, Input, LoadingBlock, PageHeader, Table, Td } from '@hnw/ui';
import { api, qs } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';

interface A { id: string; action: string; entityType: string; entityId: string | null; actorUserId: string | null; orgId: string | null; metadata: unknown; createdAt: string }

export default function Audit() {
  const [f, setF] = useState({ action: '', entityType: '', entityId: '' });
  const q = useQuery({ queryKey: ['admin', 'audit', f], queryFn: () => api<A[]>(`/admin/audit${qs(f)}`) });
  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Security" title="Audit log" description="Append-only record of approvals, contract acceptance, payments, patient-information access and admin decisions." />
      <div className="flex flex-wrap gap-2">
        <Input aria-label="Action prefix" placeholder="Action prefix (e.g. booking.)" value={f.action} onChange={(e) => setF({ ...f, action: e.target.value })} className="w-56" />
        <Input aria-label="Entity type" placeholder="Entity type (e.g. Booking)" value={f.entityType} onChange={(e) => setF({ ...f, entityType: e.target.value })} className="w-48" />
        <Input aria-label="Entity id" placeholder="Entity id" value={f.entityId} onChange={(e) => setF({ ...f, entityId: e.target.value })} className="w-64" />
      </div>
      {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} /> : !q.data?.length ? <EmptyState title="No events" /> : (
        <Table head={['When', 'Action', 'Entity', 'Actor', 'Details']}>
          {q.data.map((e) => <tr key={e.id}><Td className="whitespace-nowrap text-xs">{fmtDateTime(e.createdAt)}</Td><Td className="font-mono text-xs">{e.action}</Td><Td className="text-xs">{e.entityType}<br /><span className="font-mono text-slate-500">{e.entityId}</span></Td><Td className="font-mono text-xs">{e.actorUserId ?? 'system'}</Td><Td className="max-w-xs truncate font-mono text-[11px] text-slate-500">{e.metadata ? JSON.stringify(e.metadata) : ''}</Td></tr>)}
        </Table>
      )}
    </div>
  );
}
