'use client';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PackageX } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, LoadingBlock, Notice, Select, Textarea, buttonClass } from '@hnw/ui';
import { RETURN_REASONS, RETURN_REASON_LABEL, returnAllowed, type ReturnReason } from '@hnw/validation';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDate, formatINR } from '@/lib/format';
import type { MyReturn, Order } from '@/lib/pharmacy';
import { PharmacyShell } from '@/components/pharmacy-ui';

const TONE: Record<string, 'warning' | 'success' | 'danger' | 'neutral'> = { REQUESTED: 'warning', APPROVED: 'success', REJECTED: 'danger' };

function NewReturn({ id }: { id: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const o = useQuery({ queryKey: ['pharmacy', 'order', id], queryFn: () => api<Order>(`/pharmacy/orders/${id}`) });
  const [qty, setQty] = useState<Record<string, number>>({});
  const [reason, setReason] = useState<ReturnReason>('DAMAGED');
  const [note, setNote] = useState('');
  const m = useMutation({
    mutationFn: () => api('/pharmacy/orders/' + id + '/returns', { body: { reason, note: note || undefined, items: Object.entries(qty).filter(([, n]) => n > 0).map(([itemId, n]) => ({ itemId, qty: n })) } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['pharmacy'] }); router.replace('/pharmacy/returns?sent=1'); },
  });
  if (o.isLoading) return <LoadingBlock rows={4} />;
  if (o.error) return <ErrorState error={o.error} />;
  const d = o.data!;
  if (!d.canReturn) return <Notice tone="warning">This order can’t be returned. Returns are accepted within 7 days of delivery. <Link href={`/pharmacy/delivery-tracking?order=${d.id}`} className="underline">Back to the order</Link></Notice>;
  const chosen = Object.values(qty).some((n) => n > 0);
  return (
    <Card>
      <CardHeader title={`Return items from ${d.code}`} description={`${d.returnDaysLeft} day${d.returnDaysLeft === 1 ? '' : 's'} left to return`} />
      <CardBody className="space-y-4">
        <Field label="Reason" htmlFor="rr" required><Select id="rr" value={reason} onChange={(e) => setReason(e.target.value as ReturnReason)}>{RETURN_REASONS.map((r) => <option key={r} value={r}>{RETURN_REASON_LABEL[r]}</option>)}</Select></Field>
        <div className="space-y-2">
          {d.items.map((i) => {
            const left = i.qty - i.returnedQty;
            const ok = returnAllowed(i.schedule, reason);
            return (
              <div key={i.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-soft p-3">
                <span className="min-w-0"><span className="block font-medium text-navy">{i.name} {i.strength}</span><span className="text-xs text-slate-500">{left} of {i.qty} can be returned{!ok ? ' · prescription medicines can only be returned if damaged, wrong or near expiry' : ''}</span></span>
                <Select aria-label={`Quantity of ${i.name} to return`} className="w-24" disabled={!ok || left < 1} value={ok ? qty[i.id] ?? 0 : 0} onChange={(e) => setQty({ ...qty, [i.id]: Number(e.target.value) })}>{Array.from({ length: left + 1 }, (_, n) => <option key={n} value={n}>{n}</option>)}</Select>
              </div>
            );
          })}
        </div>
        <Field label="Details" htmlFor="rn" hint="e.g. the strip was torn or the batch expires next month"><Textarea id="rn" rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <Notice tone="info">Keep the medicines in their original pack. The pharmacy checks the return. Damaged or expired medicines are never resold.</Notice>
        {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
        <Button variant="accent" disabled={!chosen} loading={m.isPending} onClick={() => m.mutate()}>Request return</Button>
      </CardBody>
    </Card>
  );
}

function Mine() {
  const sent = useSearchParams().get('sent');
  const q = useQuery({ queryKey: ['pharmacy', 'returns'], queryFn: () => api<MyReturn[]>('/pharmacy/returns') });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  return (
    <div className="space-y-4">
      {sent && <Notice tone="success">Return requested. The pharmacy will review it, and an approved return is refunded to your payment method.</Notice>}
      {!q.data!.length ? <EmptyState icon={<PackageX className="h-8 w-8" />} title="No returns" description="To return something, open a delivered order within 7 days." action={<Link href="/pharmacy/order-history" className={buttonClass({ variant: 'secondary' })}>My orders</Link>} /> : q.data!.map((r) => (
        <div key={r.id} className="rounded-3xl bg-white p-5 shadow-card ring-1 ring-navy-100/60">
          <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-semibold text-navy">{r.code} · {r.order.code}</span><Badge tone={TONE[r.status] ?? 'neutral'}>{r.status === 'REQUESTED' ? 'Waiting for the pharmacy' : r.status === 'APPROVED' ? 'Approved · refunded' : 'Declined'}</Badge></div>
          <p className="mt-1 text-sm text-slate-600">{r.order.pharmacy} · {RETURN_REASON_LABEL[r.reason as ReturnReason] ?? r.reason} · {fmtDate(r.createdAt)}</p>
          <p className="text-sm text-slate-700">{r.items.map((i) => `${i.name} × ${i.qty}`).join(', ')} · {formatINR(r.amountPaise)}</p>
          {r.decisionNote && <p className="mt-1 text-sm text-slate-600">Pharmacy: “{r.decisionNote}”</p>}
        </div>
      ))}
    </div>
  );
}

function Inner() {
  const id = useSearchParams().get('order');
  return id ? <NewReturn id={id} /> : <Mine />;
}
export default function Returns() {
  return <PharmacyShell title="Returns" description="Return within 7 days of delivery. Prescription medicines can only be returned if they are damaged, wrong or close to expiry."><RequireAuth>{() => <Suspense fallback={<LoadingBlock rows={4} />}><Inner /></Suspense>}</RequireAuth></PharmacyShell>;
}
