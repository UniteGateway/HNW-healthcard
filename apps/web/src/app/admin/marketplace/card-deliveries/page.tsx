'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, EmptyState, ErrorState, LoadingBlock, Notice, PageHeader, Select, Table, Td } from '@hnw/ui';
import { CARD_DELIVERY_LABEL, CARD_DELIVERY_STATUSES, canCardDeliveryMove, TIER_LABELS, type CardDeliveryStatus, type MembershipTier } from '@hnw/validation';
import { api } from '@/lib/api';
import { ago, humanize } from '@/lib/format';
import { isAdmin, useMe } from '@/lib/session';

interface Row { id: string; code: string; kind: string; reason: string | null; status: CardDeliveryStatus; city: string; pincode: string; trackingNumber: string | null; createdAt: string; member: string; cardLast4: string; tier: string; isDemo: boolean }

export default function AdminCardDeliveries() {
  const qc = useQueryClient();
  const me = useMe();
  const [status, setStatus] = useState('');
  const q = useQuery({ queryKey: ['admin', 'card-deliveries', status], queryFn: () => api<Row[]>(`/admin/card-deliveries${status ? `?status=${status}` : ''}`) });
  const move = useMutation({ mutationFn: (v: { id: string; status: CardDeliveryStatus }) => api(`/admin/card-deliveries/${v.id}/status`, { method: 'POST', body: { status: v.status } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'card-deliveries'] }) });
  const admin = isAdmin(me.data);
  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Membership" title="Printed card deliveries" description="Requests for printed and replacement cards. With the test courier, an administrator records each step; the member is notified." />
      <Notice tone="warning">Test mode: no print vendor or courier is connected. Only the city and PIN code are shown here; the full address is released to the print vendor once one is contracted.</Notice>
      <Card className="flex flex-wrap items-center gap-3 p-4">
        <label htmlFor="cd-s" className="text-sm font-medium text-navy">Show</label>
        <Select id="cd-s" value={status} onChange={(e) => setStatus(e.target.value)} className="w-56"><option value="">Open requests</option>{CARD_DELIVERY_STATUSES.map((s) => <option key={s} value={s}>{CARD_DELIVERY_LABEL[s]}</option>)}</Select>
        {!admin && <span className="text-xs text-slate-500">Support agents can view; only administrators change status.</span>}
      </Card>
      {move.error && <Notice tone="danger">{(move.error as Error).message}</Notice>}
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.length ? <EmptyState title="Nothing in this queue" /> : (
        <Table head={['Request', 'Member', 'Deliver to', 'Status', 'Next step']}>
          {q.data!.map((r) => {
            const next = CARD_DELIVERY_STATUSES.filter((s) => canCardDeliveryMove(r.status, s));
            return (
              <tr key={r.id}>
                <Td><span className="font-mono text-xs">{r.code}</span><span className="block text-xs text-slate-500">{r.kind === 'FIRST' ? 'First card' : `Replacement · ${humanize(r.reason)}`} · {ago(r.createdAt)}</span></Td>
                <Td>{r.member} {r.isDemo && <Badge tone="neutral">Sample</Badge>}<span className="block text-xs text-slate-500">{TIER_LABELS[r.tier as MembershipTier]} · •••• {r.cardLast4}</span></Td>
                <Td>{r.city} {r.pincode}</Td>
                <Td><Badge tone={r.status === 'DELIVERED' ? 'success' : r.status === 'CANCELLED' || r.status === 'RETURNED' ? 'danger' : 'info'}>{CARD_DELIVERY_LABEL[r.status]}</Badge>{r.trackingNumber && <span className="block font-mono text-xs text-slate-500">{r.trackingNumber}</span>}</Td>
                <Td>{admin && <div className="flex flex-wrap gap-1">{next.map((s) => <Button key={s} size="sm" variant={s === 'CANCELLED' || s === 'RETURNED' ? 'ghost' : 'secondary'} loading={move.isPending && move.variables?.id === r.id && move.variables.status === s} onClick={() => move.mutate({ id: r.id, status: s })}>{CARD_DELIVERY_LABEL[s]}</Button>)}</div>}</Td>
              </tr>
            );
          })}
        </Table>
      )}
    </div>
  );
}
