'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ShieldCheck, XCircle } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Input, LoadingBlock, Notice, PageHeader, Select, Table, Td } from '@hnw/ui';
import { ID_DOC_LABEL } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDateTime, humanize } from '@/lib/format';

interface Item {
  id: string; docType: keyof typeof ID_DOC_LABEL; last4: string; nameOnDoc: string; status: string; provider: string; note: string | null; createdAt: string; reviewedAt: string | null;
  member: { id: string; fullName: string; email: string; phone: string | null }; nameMatches: boolean;
}

function Decide({ item }: { item: Item }) {
  const qc = useQueryClient();
  const [note, setNote] = useState('');
  const m = useMutation({
    mutationFn: (decision: 'VERIFIED' | 'REJECTED') => api(`/admin/identity-checks/${item.id}/decide`, { method: 'POST', body: { decision, note } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'identity'] }),
  });
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input aria-label={`Note for ${item.member.fullName}`} placeholder="Reason (shown to the member)" value={note} onChange={(e) => setNote(e.target.value)} className="min-w-[200px] flex-1" />
      <Button size="sm" variant="accent" disabled={note.trim().length < 3} loading={m.isPending && m.variables === 'VERIFIED'} onClick={() => m.mutate('VERIFIED')}><CheckCircle2 className="h-4 w-4" /> Verify</Button>
      <Button size="sm" variant="secondary" disabled={note.trim().length < 3} loading={m.isPending && m.variables === 'REJECTED'} onClick={() => m.mutate('REJECTED')}><XCircle className="h-4 w-4" /> Reject</Button>
      {m.error && <p className="w-full text-xs text-red-700">{(m.error as Error).message}</p>}
    </div>
  );
}

export default function AdminIdentityPage() {
  const [status, setStatus] = useState('SUBMITTED');
  const q = useQuery({ queryKey: ['admin', 'identity', status], queryFn: () => api<{ counts: Record<string, number>; items: Item[] }>(`/admin/identity-checks?status=${status}`) });
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Members" title="Identity reviews" description="Checks the sandbox provider could not match automatically. Only the last 4 characters of each document are stored." />
      <Notice tone="info">The sandbox verifies when the name matches the account and sends mismatches here. Connect a licensed provider (DigiLocker or a CKYC partner) before relying on this as KYC.</Notice>
      <Card>
        <CardHeader title="Requests" action={
          <Select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className="w-44">
            {['SUBMITTED', 'VERIFIED', 'REJECTED', 'ALL'].map((s) => <option key={s} value={s}>{s === 'SUBMITTED' ? 'Waiting for review' : humanize(s)}{q.data?.counts[s] != null ? ` (${q.data.counts[s]})` : ''}</option>)}
          </Select>} />
        <CardBody>
          {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} /> : !q.data?.items.length ? (
            <EmptyState icon={<ShieldCheck />} title="Nothing here" description={status === 'SUBMITTED' ? 'No identity checks are waiting for review.' : 'No requests with this status.'} />
          ) : (
            <Table head={['Member', 'Document', 'Name on document', 'Submitted', status === 'SUBMITTED' ? 'Decision' : 'Outcome']}>
              {q.data.items.map((i) => (
                <tr key={i.id}>
                  <Td><p className="font-medium text-navy">{i.member.fullName}</p><p className="text-xs text-slate-500">{i.member.email}{i.member.phone ? ` · ${i.member.phone}` : ''}</p></Td>
                  <Td>{ID_DOC_LABEL[i.docType]} •••• {i.last4}<p className="text-xs text-slate-500">{i.provider}</p></Td>
                  <Td>{i.nameOnDoc}<div className="mt-1"><Badge tone={i.nameMatches ? 'success' : 'warning'}>{i.nameMatches ? 'Matches account' : 'Does not match'}</Badge></div></Td>
                  <Td className="whitespace-nowrap text-xs">{fmtDateTime(i.createdAt)}</Td>
                  <Td>{i.status === 'SUBMITTED' ? <Decide item={i} /> : (
                    <div className="text-xs"><Badge tone={i.status === 'VERIFIED' ? 'success' : 'danger'}>{humanize(i.status)}</Badge>{i.reviewedAt && <span className="ml-2 text-slate-500">{fmtDateTime(i.reviewedAt)}</span>}{i.note && <p className="mt-1 text-slate-600">{i.note}</p>}</div>
                  )}</Td>
                </tr>
              ))}
            </Table>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
