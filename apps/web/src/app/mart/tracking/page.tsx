'use client';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Truck } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, LoadingBlock, Modal, Notice, Textarea } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDate, formatINR } from '@/lib/format';
import { useMartOrders, type MartOrder } from '@/lib/mart';
import { MART_RETURN_REASON_LABEL } from '@hnw/validation';
import { MartProgress, MartShell, MartTimeline, MoneyRows, OrderBadge } from '@/components/mart-ui';

function Detail({ id }: { id: string }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['mart', 'order', id], queryFn: () => api<MartOrder>(`/mart/orders/${id}`) });
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState('');
  const done = () => { qc.invalidateQueries({ queryKey: ['mart'] }); setCancelOpen(false); };
  const cancel = useMutation({ mutationFn: () => api(`/mart/orders/${id}/cancel`, { body: { reason: reason || 'Changed my mind' } }), onSuccess: done });
  const received = useMutation({ mutationFn: () => api(`/mart/orders/${id}/received`, { method: 'POST' }), onSuccess: done });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const o = q.data!;
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-4">
        <Card><CardBody className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div><p className="text-xs uppercase tracking-wider text-slate-500">Order {o.code}</p><p className="text-lg font-semibold text-navy">{o.seller.displayName}</p><p className="text-xs text-slate-500">Placed {fmtDate(o.createdAt)}</p></div>
            <OrderBadge status={o.status} />
          </div>
          <MartProgress o={o} />
          {o.status === 'SHIPPED' && (
            <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-orange/10 p-4 text-sm">
              <Truck className="h-5 w-5 text-orange-600" aria-hidden />
              <span className="flex-1">{o.courier ?? 'Courier'} · tracking {o.trackingNo ?? '—'}{o.expectedOn ? ` · expected ${fmtDate(o.expectedOn)}` : ''}</span>
              <Button size="sm" variant="accent" disabled={received.isPending} onClick={() => received.mutate()}>I’ve received it</Button>
            </div>
          )}
          {o.cancelReason && <Notice tone="info">{o.status === 'REJECTED' ? 'The seller could not fulfil this order' : 'Cancelled'}: {o.cancelReason}. {o.refundedPaise > 0 && `${formatINR(o.refundedPaise)} refunded to your original payment method.`}</Notice>}
          {received.error && <p role="alert" className="text-sm text-rose-700">{(received.error as Error).message}</p>}
        </CardBody></Card>
        <Card><CardHeader title="Items" /><CardBody className="divide-y divide-navy-50 p-0">
          {o.items.map((i) => (
            <div key={i.id} className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
              <div className="min-w-0"><Link href={`/mart/product-details?id=${i.productId}`} className="font-medium text-navy hover:underline">{i.name}</Link><p className="text-xs text-slate-500">{i.qty} × {formatINR(i.unitPricePaise)} · {i.unit}{i.returnedQty ? ` · ${i.returnedQty} returned` : ''}</p></div>
              <div className="flex items-center gap-3"><span className="font-semibold">{formatINR(i.lineTotalPaise)}</span>{i.canReturn && <Link href={`/mart/returns?order=${o.id}&item=${i.id}`} className="text-xs text-orange-600 hover:underline">Return</Link>}</div>
            </div>
          ))}
        </CardBody></Card>
        {o.returns.length > 0 && <Card><CardHeader title="Returns" /><CardBody className="space-y-2 text-sm">{o.returns.map((r) => <p key={r.id}>{r.code} · {MART_RETURN_REASON_LABEL[r.reason as keyof typeof MART_RETURN_REASON_LABEL] ?? r.reason} · <span className="font-medium">{r.status.toLowerCase()}</span>{r.status === 'APPROVED' ? ` · ${formatINR(r.amountPaise)} refunded` : ''}{r.decisionNote ? ` · “${r.decisionNote}”` : ''}</p>)}</CardBody></Card>}
        <Card><CardHeader title="Updates" /><CardBody><MartTimeline events={o.events} /></CardBody></Card>
      </div>
      <div className="space-y-4">
        <Card><CardHeader title="Payment" /><CardBody className="space-y-3">
          <MoneyRows rows={[['Items', o.goodsPaise], ['Coupon', o.sellerCouponPaise + o.platformCouponPaise, 'minus'], ['Delivery', o.shippingPaise, 'plus'], ['Refunded', o.refundedPaise, 'minus']]} total={o.totalPaise} totalLabel="Paid" />
          <Link href="/mart/payments" className="text-xs text-orange-600 hover:underline">All payments</Link>
        </CardBody></Card>
        {o.delivery && <Card><CardHeader title="Delivering to" /><CardBody className="text-sm text-slate-700"><p className="font-medium">{o.delivery.name}</p><p>{o.delivery.line1}{o.delivery.line2 ? `, ${o.delivery.line2}` : ''}</p><p>{o.delivery.city}, {o.delivery.state} {o.delivery.pincode}</p></CardBody></Card>}
        <Card><CardBody className="space-y-2 text-sm">
          {o.canCancel && <Button variant="danger" className="w-full" onClick={() => setCancelOpen(true)}>Cancel order</Button>}
          {o.returnWindowEndsAt && o.status === 'DELIVERED' && <p className="text-xs text-slate-500">Returns open until {fmtDate(o.returnWindowEndsAt)} for eligible items.</p>}
          <Link href={`/mart/support?order=${o.code}`} className="block text-orange-600 hover:underline">Get help with this order</Link>
        </CardBody></Card>
      </div>
      <Modal open={cancelOpen} onClose={() => setCancelOpen(false)} title="Cancel this order?" footer={<><Button variant="ghost" onClick={() => setCancelOpen(false)}>Keep order</Button><Button variant="danger" disabled={cancel.isPending} onClick={() => cancel.mutate()}>Cancel and refund {formatINR(o.totalPaise)}</Button></>}>
        <p className="text-sm text-slate-600">The full amount goes back to your original payment method. Coupons used on this order are restored only if still valid.</p>
        <Field label="Reason (optional)" htmlFor="why" className="mt-3"><Textarea id="why" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} /></Field>
        {cancel.error && <p role="alert" className="mt-2 text-sm text-rose-700">{(cancel.error as Error).message}</p>}
      </Modal>
    </div>
  );
}

function Inner() {
  const id = useSearchParams().get('order');
  const orders = useMartOrders(!id);
  if (id) return <Detail id={id} />;
  if (orders.isLoading) return <LoadingBlock rows={4} />;
  const active = (orders.data ?? []).filter((o) => ['PLACED', 'ACCEPTED', 'PACKED', 'SHIPPED'].includes(o.status));
  if (!active.length) return <EmptyState icon={<Truck className="h-8 w-8" />} title="Nothing on the way" description="Parcels in progress show here." />;
  return <div className="space-y-3">{active.map((o) => <Card key={o.id}><CardBody className="space-y-3"><div className="flex justify-between gap-2"><Link href={`/mart/tracking?order=${o.id}`} className="font-medium text-navy hover:underline">{o.seller.displayName} · {o.code}</Link><OrderBadge status={o.status} /></div><MartProgress o={o} /></CardBody></Card>)}</div>;
}

export default function Tracking() {
  return <MartShell title="Track your order" description="Live status from the seller and courier."><Suspense fallback={<LoadingBlock rows={5} />}><RequireAuth>{() => <Inner />}</RequireAuth></Suspense></MartShell>;
}
