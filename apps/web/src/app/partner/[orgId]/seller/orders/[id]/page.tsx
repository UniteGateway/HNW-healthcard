'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Modal, Notice, PageHeader, Textarea } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime, formatINR } from '@/lib/format';
import type { MartOrder } from '@/lib/mart';
import { MartProgress, MartTimeline, MoneyRows, OrderBadge } from '@/components/mart-ui';
import { useOrg } from '../../../org-context';
import { SellerTabs, sellerKey } from '../../shared';

export default function SellerOrderDetail() {
  const { id } = useParams<{ id: string }>();
  const { org, canOperate } = useOrg();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: sellerKey(org.id, 'order', id), queryFn: () => api<MartOrder>(`/mart/seller/orders/${id}`) });
  const [ship, setShip] = useState(false);
  const [reject, setReject] = useState(false);
  const [s, setS] = useState({ courier: '', trackingNo: '', expectedOn: '' });
  const [why, setWhy] = useState('');
  const done = () => { qc.invalidateQueries({ queryKey: sellerKey(org.id) }); setShip(false); setReject(false); };
  const act = useMutation({ mutationFn: (v: { path: string; body?: unknown }) => api(`/mart/seller/orders/${id}/${v.path}`, { method: 'POST', body: v.body }), onSuccess: done });
  if (q.isLoading) return <LoadingBlock rows={8} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const o = q.data!;
  const sellerTotal = o.goodsPaise - o.sellerCouponPaise + o.shippingPaise;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow={`Order ${o.code}`} title={o.delivery ? `For ${o.delivery.name}` : 'Order'} description={`Placed ${fmtDateTime(o.createdAt)}${o.isDemo ? ' · sample order' : ''}`} actions={<OrderBadge status={o.status} />} />
      <SellerTabs orgId={org.id} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          <Card><CardBody className="space-y-4">
            <MartProgress o={o} />
            {canOperate && (
              <div className="flex flex-wrap gap-2">
                {o.status === 'PLACED' && <Button variant="accent" disabled={act.isPending} onClick={() => act.mutate({ path: 'accept' })}>Accept order</Button>}
                {o.status === 'ACCEPTED' && <Button variant="accent" disabled={act.isPending} onClick={() => act.mutate({ path: 'pack' })}>Mark packed</Button>}
                {o.status === 'PACKED' && <Button variant="accent" onClick={() => setShip(true)}>Ship with tracking</Button>}
                {o.status === 'SHIPPED' && <Button variant="accent" disabled={act.isPending} onClick={() => act.mutate({ path: 'delivered' })}>Mark delivered</Button>}
                {['PLACED', 'ACCEPTED', 'PACKED'].includes(o.status) && <Button variant="danger" onClick={() => setReject(true)}>Can’t fulfil</Button>}
              </div>
            )}
            {o.status === 'SHIPPED' && <p className="text-sm text-slate-600">{o.courier} · {o.trackingNo}{o.expectedOn ? ` · expected ${fmtDate(o.expectedOn)}` : ''}</p>}
            {o.cancelReason && <Notice tone="info">{o.status === 'REJECTED' ? 'You declined this order' : 'Cancelled by the member'}: {o.cancelReason}. The member was refunded in full.</Notice>}
            {act.error && <p role="alert" className="text-sm text-rose-700">{(act.error as Error).message}</p>}
          </CardBody></Card>
          <Card><CardHeader title="Items to pack" /><CardBody className="divide-y divide-navy-50 p-0">{o.items.map((i) => <div key={i.id} className="flex justify-between gap-2 p-4 text-sm"><div><p className="font-medium text-navy">{i.qty} × {i.name}</p><p className="text-xs text-slate-500">{i.brand} · {i.unit}{i.returnedQty ? ` · ${i.returnedQty} returned` : ''}</p></div><span>{formatINR(i.lineTotalPaise)}</span></div>)}</CardBody></Card>
          {o.returns.length > 0 && <Card><CardHeader title="Returns" action={<Link href={`/partner/${org.id}/seller/returns`} className="text-sm text-orange-600 hover:underline">Decide</Link>} /><CardBody className="space-y-1 text-sm">{o.returns.map((r) => <p key={r.id}>{r.code} · {r.qty} unit{r.qty === 1 ? '' : 's'} · {r.reason.toLowerCase().replace('_', ' ')} · {r.status.toLowerCase()}</p>)}</CardBody></Card>}
          <Card><CardHeader title="History" /><CardBody><MartTimeline events={o.events} /></CardBody></Card>
        </div>
        <div className="space-y-4">
          {o.delivery ? <Card><CardHeader title="Ship to" description="Use only to deliver this order." /><CardBody className="text-sm text-slate-700"><p className="font-medium">{o.delivery.name}</p><p>{o.delivery.phone}</p><p>{o.delivery.line1}{o.delivery.line2 ? `, ${o.delivery.line2}` : ''}</p>{o.delivery.landmark && <p>{o.delivery.landmark}</p>}<p>{o.delivery.city}, {o.delivery.state} {o.delivery.pincode}</p></CardBody></Card> : <Notice tone="info">Delivery details are hidden in this view.</Notice>}
          <Card><CardHeader title="Money" /><CardBody className="space-y-2">
            <MoneyRows rows={[['Items', o.goodsPaise], ['Your coupon', o.sellerCouponPaise, 'minus'], ['Delivery', o.shippingPaise, 'plus']]} total={sellerTotal} totalLabel="Order value to you" />
            {o.platformCouponPaise > 0 && <p className="text-xs text-slate-500">HNW paid {formatINR(o.platformCouponPaise)} of the member’s coupon; it doesn’t reduce your earnings.</p>}
            <p className="text-xs text-slate-500">HNW commission {((o.commissionBps ?? 0) / 100).toFixed(1)}% + GST, TCS and TDS are deducted at payout. {o.settledAt ? `Settled ${fmtDate(o.settledAt)}.` : o.settleAfter ? `Payout after ${fmtDate(o.settleAfter)}.` : 'Payout after delivery and the return window.'}</p>
          </CardBody></Card>
        </div>
      </div>
      <Modal open={ship} onClose={() => setShip(false)} title="Ship this order" footer={<><Button variant="ghost" onClick={() => setShip(false)}>Cancel</Button><Button variant="accent" disabled={s.courier.trim().length < 2 || s.trackingNo.trim().length < 4 || act.isPending} onClick={() => act.mutate({ path: 'ship', body: { courier: s.courier, trackingNo: s.trackingNo, expectedOn: s.expectedOn || undefined } })}>Mark shipped</Button></>}>
        <div className="grid gap-3">
          <Field label="Courier" htmlFor="c" required><Input id="c" value={s.courier} onChange={(e) => setS({ ...s, courier: e.target.value })} placeholder="e.g. Delhivery" /></Field>
          <Field label="Tracking number" htmlFor="t" required><Input id="t" value={s.trackingNo} onChange={(e) => setS({ ...s, trackingNo: e.target.value })} /></Field>
          <Field label="Expected delivery" htmlFor="e"><Input id="e" type="date" value={s.expectedOn} onChange={(e) => setS({ ...s, expectedOn: e.target.value })} /></Field>
          {act.error && <p role="alert" className="text-sm text-rose-700">{(act.error as Error).message}</p>}
        </div>
      </Modal>
      <Modal open={reject} onClose={() => setReject(false)} title="Decline this order?" footer={<><Button variant="ghost" onClick={() => setReject(false)}>Keep order</Button><Button variant="danger" disabled={why.trim().length < 3 || act.isPending} onClick={() => act.mutate({ path: 'reject', body: { reason: why } })}>Decline and refund member</Button></>}>
        <p className="text-sm text-slate-600">The member gets a full refund and the stock is put back. Declining often lowers your store’s standing.</p>
        <Field label="Reason shown to the member" htmlFor="w" className="mt-3"><Textarea id="w" rows={2} value={why} onChange={(e) => setWhy(e.target.value)} maxLength={300} /></Field>
      </Modal>
    </div>
  );
}
