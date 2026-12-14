'use client';
import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Package, Phone, RotateCcw, Store, Truck } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Modal, Notice, Table, Td, Textarea, buttonClass } from '@hnw/ui';
import { PHARMACY_ACTIVE } from '@hnw/validation';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDate, fmtDateTime, formatINR } from '@/lib/format';
import { useMyOrders, type Cart, type Order } from '@/lib/pharmacy';
import { OrderBadge, OrderProgress, OrderTimeline, PharmacyShell, PriceSummary, RxReviewBadge } from '@/components/pharmacy-ui';

function OrderView({ id }: { id: string }) {
  const sp = useSearchParams();
  const router = useRouter();
  const qc = useQueryClient();
  const o = useQuery({ queryKey: ['pharmacy', 'order', id], queryFn: () => api<Order>(`/pharmacy/orders/${id}`), refetchInterval: (q) => (q.state.data && PHARMACY_ACTIVE.includes(q.state.data.status) ? 15_000 : false) });
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState('');
  const cancel = useMutation({ mutationFn: () => api<Order>(`/pharmacy/orders/${id}/cancel`, { body: { reason } }), onSuccess: (d) => { qc.setQueryData(['pharmacy', 'order', id], d); qc.invalidateQueries({ queryKey: ['pharmacy', 'orders'] }); setCancelOpen(false); } });
  const reorder = useMutation({ mutationFn: () => api<{ added: number; skipped: string[]; cart: Cart }>(`/pharmacy/orders/${id}/reorder`, { body: {} }), onSuccess: (r) => { qc.invalidateQueries({ queryKey: ['pharmacy', 'cart'] }); if (r.added) router.push('/pharmacy/cart'); } });
  if (o.isLoading) return <LoadingBlock rows={6} />;
  if (o.error) return <ErrorState error={o.error} onRetry={() => o.refetch()} />;
  const d = o.data!;
  return (
    <div className="space-y-6">
      {sp.get('placed') && <Notice tone="success" title={`Order ${d.code} placed`}>{d.rxStatus === 'PENDING' ? 'The pharmacist will check your prescription first. You’ll be notified when it’s accepted.' : 'The pharmacy will accept and pack it shortly.'} Payment was taken in test mode.</Notice>}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-white p-5 shadow-card ring-1 ring-navy-100/60">
        <div><p className="text-xs uppercase tracking-wider text-slate-500">Order</p><p className="text-xl font-semibold text-navy">{d.code}</p><p className="text-sm text-slate-600">Placed {fmtDateTime(d.createdAt)} · {d.org.displayName}</p></div>
        <div className="flex flex-wrap gap-2"><OrderBadge status={d.status} /><RxReviewBadge status={d.rxStatus} />{d.isDemo && <Badge tone="neutral">Sample</Badge>}</div>
      </div>
      <OrderProgress order={d} />
      {d.otp && (
        <div className="flex flex-wrap items-center gap-4 rounded-3xl bg-navy p-5 text-white shadow-card">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-orange"><KeyRound className="h-6 w-6" /></span>
          <div className="flex-1"><p className="text-sm text-white/70">{d.mode === 'STORE_PICKUP' ? 'Show this code at the counter' : 'Give this code to the delivery person only when you have the medicines'}</p><p className="text-3xl font-bold tracking-[0.4em]" aria-label={`Hand-over code ${d.otp.split('').join(' ')}`}>{d.otp}</p></div>
          {d.rider && <a href={`tel:${d.rider.phone}`} className="flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm ring-1 ring-white/30"><Phone className="h-4 w-4" /> {d.rider.name}</a>}
        </div>
      )}
      {d.rxStatus === 'REJECTED' && d.rxNote && <Notice tone="danger" title="Pharmacist’s note">{d.rxNote}</Notice>}
      <div className="grid gap-6 lg:grid-cols-[1fr_340px] [&>*]:min-w-0">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Medicines" />
            <CardBody className="p-0">
              <Table head={['Medicine', 'Qty', 'Batch · expiry', 'Amount']}>
                {d.items.map((i) => (
                  <tr key={i.id}>
                    <Td><span className="font-medium text-navy">{i.name} {i.strength}</span><p className="text-xs text-slate-500">{i.packSize}{i.rxRequired ? ' · prescription medicine' : ''}</p>{i.returnedQty > 0 && <Badge tone="neutral">{i.returnedQty} returned</Badge>}</Td>
                    <Td>{i.qty}</Td>
                    <Td className="text-xs text-slate-600">{i.batches.map((b) => `${b.batchNo} · ${fmtDate(b.expiresOn)}`).join(', ') || '—'}</Td>
                    <Td className="whitespace-nowrap">{formatINR(i.lineTotalPaise)}</Td>
                  </tr>
                ))}
              </Table>
            </CardBody>
          </Card>
          <Card><CardHeader title="Updates" /><CardBody><OrderTimeline events={d.events} /></CardBody></Card>
        </div>
        <aside className="space-y-4">
          <Card><CardBody className="space-y-4">
            <PriceSummary t={d} refunded={d.refundedPaise} />
            <div className="space-y-1 border-t border-navy-100 pt-3 text-sm text-slate-600">
              {d.mode === 'STORE_PICKUP' ? <p className="flex gap-2"><Store className="h-4 w-4 shrink-0 text-orange" /> Pickup at {d.org.addressLine}, {d.org.city}</p> : d.delivery && <p className="flex gap-2"><Truck className="h-4 w-4 shrink-0 text-orange" /> {d.delivery.line1}{d.delivery.line2 ? `, ${d.delivery.line2}` : ''}, {d.delivery.city} {d.delivery.pincode}</p>}
              {d.delivery && <p>For {d.delivery.patientName} · {d.delivery.phone}</p>}
              <p className="flex gap-2"><Phone className="h-4 w-4 shrink-0 text-orange" /> Pharmacy: {d.org.contactPhone}</p>
              {d.rx && <p>Prescription: <Link className="text-orange-600 hover:underline" href={`/pharmacy/prescription-validation?rx=${d.rx.id}`}>{d.rx.code}</Link></p>}
            </div>
          </CardBody></Card>
          {d.canCancel && <Button variant="secondary" className="w-full" onClick={() => setCancelOpen(true)}>Cancel order</Button>}
          {d.canReturn && <Link href={`/pharmacy/returns?order=${d.id}`} className={buttonClass({ variant: 'secondary', className: 'w-full' })}><Package className="h-4 w-4" /> Return items ({d.returnDaysLeft} day{d.returnDaysLeft === 1 ? '' : 's'} left)</Link>}
          {!PHARMACY_ACTIVE.includes(d.status) && <Button variant="accent" className="w-full" loading={reorder.isPending} onClick={() => reorder.mutate()}><RotateCcw className="h-4 w-4" /> Order again</Button>}
          {reorder.data && !reorder.data.added && <Notice tone="warning">None of these medicines are available right now.</Notice>}
          {reorder.data && reorder.data.skipped.length > 0 && reorder.data.added > 0 && <Notice tone="warning">Not available: {reorder.data.skipped.join(', ')}</Notice>}
          <p className="text-xs text-slate-500">Delivery times are the pharmacy’s estimate, not a guarantee. For an emergency call 112 or 108.</p>
        </aside>
      </div>
      <Modal open={cancelOpen} onClose={() => setCancelOpen(false)} title="Cancel this order?" footer={<><Button variant="ghost" onClick={() => setCancelOpen(false)}>Keep order</Button><Button variant="danger" disabled={reason.trim().length < 3} loading={cancel.isPending} onClick={() => cancel.mutate()}>Cancel and refund</Button></>}>
        <p className="mb-3 text-sm text-slate-600">You’ll get a full refund of {formatINR(d.totalPaise)}.</p>
        <Textarea aria-label="Reason" rows={3} placeholder="Why are you cancelling?" value={reason} onChange={(e) => setReason(e.target.value)} />
        {cancel.error && <p role="alert" className="mt-2 text-sm text-rose-700">{(cancel.error as Error).message}</p>}
      </Modal>
    </div>
  );
}

function Inner() {
  const id = useSearchParams().get('order');
  const list = useMyOrders(!id);
  const router = useRouter();
  const active = (list.data ?? []).filter((o) => PHARMACY_ACTIVE.includes(o.status));
  useEffect(() => { if (!id && active.length === 1) router.replace(`/pharmacy/delivery-tracking?order=${active[0].id}`); }, [id, active, router]);
  if (id) return <OrderView id={id} />;
  if (list.isLoading) return <LoadingBlock rows={4} />;
  if (list.error) return <ErrorState error={list.error} onRetry={() => list.refetch()} />;
  if (!active.length) return <EmptyState icon={<Truck className="h-8 w-8" />} title="Nothing on the way" description="Orders in progress show here." action={<Link href="/pharmacy/order-history" className={buttonClass({ variant: 'secondary' })}>Past orders</Link>} />;
  return <div className="grid gap-3 md:grid-cols-2">{active.map((o) => <Link key={o.id} href={`/pharmacy/delivery-tracking?order=${o.id}`} className="rounded-3xl bg-white p-5 shadow-card ring-1 ring-navy-100/60 hover:shadow-lift"><div className="flex justify-between gap-2"><span className="font-semibold text-navy">{o.code}</span><OrderBadge status={o.status} /></div><p className="mt-1 truncate text-sm text-slate-600">{o.items.join(', ')}</p></Link>)}</div>;
}
export default function DeliveryTracking() {
  return <PharmacyShell title="Track your order"><RequireAuth>{() => <Suspense fallback={<LoadingBlock rows={5} />}><Inner /></Suspense>}</RequireAuth></PharmacyShell>;
}
