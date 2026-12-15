'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Ticket } from 'lucide-react';
import { Badge, Button, EmptyState, ErrorState, LoadingBlock, PageHeader, Table, Td } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtDate, formatINR } from '@/lib/format';
import { couponLabel } from '@/lib/mart';
import { CouponModal, type CouponRow } from '@/components/coupon-modal';
import { useOrg } from '../../org-context';
import { SellerTabs, sellerKey } from '../shared';

export default function Promotions() {
  const { org, canAdmin } = useOrg();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: sellerKey(org.id, 'coupons'), queryFn: () => api<CouponRow[]>(`/orgs/${org.id}/mart/coupons`) });
  const [edit, setEdit] = useState<CouponRow | 'new' | null>(null);
  const toggle = useMutation({ mutationFn: (c: CouponRow) => api(`/orgs/${org.id}/mart/coupons/${c.id}`, { method: 'PUT', body: { ...c, active: !c.active } }), onSuccess: () => qc.invalidateQueries({ queryKey: sellerKey(org.id, 'coupons') }) });
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="HNWmart seller" title="Promotions" description="Coupons you fund apply only to your products. The discount is taken from your order value, not HNW’s commission." actions={canAdmin && <Button variant="accent" onClick={() => setEdit('new')}><Plus className="h-4 w-4" /> New coupon</Button>} />
      <SellerTabs orgId={org.id} />
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.length ? <EmptyState icon={<Ticket className="h-8 w-8" />} title="No coupons yet" description="Create a coupon to reward members who buy from your store." /> : (
        <Table head={['Code', 'Offer', 'Minimum', 'Used', 'Dates', 'Status', '']}>
          {q.data!.map((c) => <tr key={c.id}><Td className="font-mono font-semibold">{c.code}</Td><Td>{couponLabel(c)}<p className="text-xs text-slate-500">{c.title}</p></Td><Td>{c.minOrderPaise ? formatINR(c.minOrderPaise) : '—'}</Td><Td>{c.usedCount}{c.usageLimit ? ` / ${c.usageLimit}` : ''}</Td><Td className="text-xs">{c.startsAt ? fmtDate(c.startsAt) : 'Now'} – {c.endsAt ? fmtDate(c.endsAt) : 'no end'}</Td><Td>{c.active ? <Badge tone="success">Active</Badge> : <Badge tone="neutral">Off</Badge>}</Td><Td>{canAdmin && <div className="flex gap-2"><Button size="sm" variant="secondary" onClick={() => setEdit(c)}>Edit</Button><Button size="sm" variant="ghost" onClick={() => toggle.mutate(c)}>{c.active ? 'Switch off' : 'Switch on'}</Button></div>}</Td></tr>)}
        </Table>
      )}
      {edit && <CouponModal coupon={edit === 'new' ? undefined : edit} path={`/orgs/${org.id}/mart/coupons`} onClose={() => setEdit(null)} onSaved={() => qc.invalidateQueries({ queryKey: sellerKey(org.id, 'coupons') })} />}
    </div>
  );
}
