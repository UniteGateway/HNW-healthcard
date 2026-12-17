'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PhoneCall } from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorState, Input, LoadingBlock, Notice, Table, Td } from '@hnw/ui';
import { api, ApiError } from '@/lib/api';
import { ago, fmtDate } from '@/lib/format';
import { FinHeader, useFinOrg } from '@/components/finance-partner-ui';
import { STATUS_TONE, type Product } from '@/components/wealth-ui';

interface Lead { id: string; code: string; status: string; createdAt: string; expiresAt: string; note: string | null; product: Product | null; contact: { name: string; phone: string; email: string; preferredTime: string; message?: string } | null }

export default function FinLeads() {
  const { org } = useFinOrg();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['fin', org.id, 'leads'], queryFn: () => api<Lead[]>(`/orgs/${org.id}/finance/leads`) });
  const [note, setNote] = useState<Record<string, string>>({});
  const m = useMutation({ mutationFn: ({ id, status }: { id: string; status: 'CONTACTED' | 'CONVERTED' | 'CLOSED' }) => api(`/orgs/${org.id}/finance/leads/${id}`, { method: 'POST', body: { status, note: note[id] || undefined } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['fin', org.id] }) });
  return (
    <div>
      <FinHeader title="Consented leads" description="Members who asked you to call them about a product. Contact details disappear when you close the lead, when the member withdraws, or after 30 days." />
      <Notice tone="info" className="mb-4">Call only about the product the member asked about, at their preferred time. Don’t add them to marketing lists — they consented to one callback, not to promotions.</Notice>
      {m.error && <Notice tone="danger" className="mb-4">{(m.error as ApiError).message}</Notice>}
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} /> : !q.data!.length ? <EmptyState icon={<PhoneCall className="h-8 w-8" />} title="No leads yet" /> : (
        <Card><Table head={['Lead', 'Member', 'Product', 'Status', 'Note', '']}>
          {q.data!.map((l) => (
            <tr key={l.id}>
              <Td className="font-mono text-xs">{l.code}<span className="block font-sans text-slate-500">{ago(l.createdAt)} · until {fmtDate(l.expiresAt)}</span></Td>
              <Td>{l.contact ? <><span className="font-medium">{l.contact.name}</span><span className="block text-xs">{l.contact.phone} · {l.contact.preferredTime.toLowerCase()}</span>{l.contact.message && <span className="block max-w-[220px] text-xs text-slate-500">“{l.contact.message}”</span>}</> : <span className="text-xs text-slate-400">Details removed</span>}</Td>
              <Td>{l.product?.name ?? '—'}</Td>
              <Td><Badge tone={STATUS_TONE[l.status]}>{l.status.toLowerCase()}</Badge></Td>
              <Td>{['NEW', 'CONTACTED'].includes(l.status) ? <Input aria-label="Note" value={note[l.id] ?? ''} onChange={(e) => setNote({ ...note, [l.id]: e.target.value })} placeholder={l.note ?? 'Optional'} className="w-40" /> : <span className="text-xs text-slate-500">{l.note}</span>}</Td>
              <Td>{['NEW', 'CONTACTED'].includes(l.status) && <span className="flex flex-wrap gap-1">
                {l.status === 'NEW' && <Button size="sm" variant="secondary" onClick={() => m.mutate({ id: l.id, status: 'CONTACTED' })}>Called</Button>}
                <Button size="sm" variant="accent" onClick={() => m.mutate({ id: l.id, status: 'CONVERTED' })}>Converted</Button>
                <Button size="sm" variant="ghost" onClick={() => m.mutate({ id: l.id, status: 'CLOSED' })}>Close</Button>
              </span>}</Td>
            </tr>
          ))}
        </Table></Card>
      )}
    </div>
  );
}
