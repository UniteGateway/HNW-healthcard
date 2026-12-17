'use client';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RotateCcw } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, LoadingBlock, Notice, Select, Textarea } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDate, formatINR } from '@/lib/format';
import { type MartOrder } from '@/lib/mart';
import { MART_RETURN_REASONS, MART_RETURN_REASON_LABEL } from '@hnw/validation';
import { MartShell } from '@/components/mart-ui';

interface Ret { id: string; code: string; qty: number; reason: keyof typeof MART_RETURN_REASON_LABEL; status: string; amountPaise: number; decisionNote: string | null; createdAt: string; decidedAt: string | null; item: { name: string; unit: string }; order: { id: string; code: string; org: { displayName: string } } }
const TONE: Record<string, 'info' | 'success' | 'danger' | 'neutral'> = { REQUESTED: 'info', APPROVED: 'success', REJECTED: 'danger' };

function NewReturn({ orderId, itemId }: { orderId: string; itemId?: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['mart', 'order', orderId], queryFn: () => api<MartOrder>(`/mart/orders/${orderId}`) });
  const [item, setItem] = useState(itemId ?? '');
  const [qty, setQty] = useState(1);
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const m = useMutation({ mutationFn: () => api(`/mart/orders/${orderId}/returns`, { body: { itemId: item, qty, reason, details: details || undefined } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['mart'] }); router.push('/mart/returns'); } });
  if (q.isLoading) return <LoadingBlock rows={3} />;
  if (q.error) return <ErrorState error={q.error} />;
  const o = q.data!;
  const items = o.items.filter((i) => i.canReturn);
  const it = o.items.find((i) => i.id === item);
  if (!items.length) return <Notice tone="info">No items in order {o.code} can be returned now. Food and items past their return window can be returned only if damaged, wrong or expired — <Link href={`/mart/support?order=${o.code}`} className="underline">contact support</Link>.</Notice>;
  return (
    <Card><CardHeader title={`Return from order ${o.code}`} description={o.seller.displayName} /><CardBody>
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
        <Field label="Item" htmlFor="it" required><Select id="it" value={item} onChange={(e) => { setItem(e.target.value); setQty(1); }}><option value="">Choose an item</option>{items.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.qty - i.returnedQty} left)</option>)}</Select></Field>
        <Field label="Quantity" htmlFor="q" required><Select id="q" value={qty} onChange={(e) => setQty(Number(e.target.value))}>{Array.from({ length: it ? it.qty - it.returnedQty : 1 }, (_, n) => <option key={n} value={n + 1}>{n + 1}</option>)}</Select></Field>
        <Field label="Reason" htmlFor="r" required className="sm:col-span-2"><Select id="r" value={reason} onChange={(e) => setReason(e.target.value)}><option value="">Choose a reason</option>{MART_RETURN_REASONS.filter((r) => !(it?.food && ['SIZE_FIT', 'NOT_NEEDED'].includes(r))).map((r) => <option key={r} value={r}>{MART_RETURN_REASON_LABEL[r]}</option>)}</Select></Field>
        <Field label="What happened?" htmlFor="d" className="sm:col-span-2" hint="Helps the seller decide quickly."><Textarea id="d" rows={3} value={details} onChange={(e) => setDetails(e.target.value)} maxLength={500} /></Field>
        {it && <p className="text-sm text-slate-600 sm:col-span-2">Refund if approved: about {formatINR(Math.round((it.lineTotalPaise - it.sellerCouponSharePaise - it.platformCouponSharePaise) / it.qty) * qty)}, to your original payment method.</p>}
        {m.error && <p role="alert" className="text-sm text-rose-700 sm:col-span-2">{(m.error as Error).message}</p>}
        <div className="sm:col-span-2"><Button type="submit" variant="accent" disabled={!item || !reason || m.isPending}>Request return</Button></div>
      </form>
    </CardBody></Card>
  );
}

function Inner() {
  const sp = useSearchParams();
  const order = sp.get('order');
  const q = useQuery({ queryKey: ['mart', 'returns'], queryFn: () => api<Ret[]>('/mart/returns') });
  return (
    <div className="space-y-5">
      {order && <NewReturn orderId={order} itemId={sp.get('item') ?? undefined} />}
      <Card><CardHeader title="Your returns" description="Sellers decide within 3 working days. Refunds go to your original payment method." /><CardBody>
        {q.isLoading ? <LoadingBlock rows={3} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.length ? <EmptyState icon={<RotateCcw className="h-8 w-8" />} title="No returns" description="Start a return from any delivered order." /> : (
          <ul className="divide-y divide-navy-50">{q.data!.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
              <div className="min-w-0"><p className="font-medium text-navy">{r.qty} × {r.item.name}</p><p className="text-xs text-slate-500">{r.code} · <Link href={`/mart/tracking?order=${r.order.id}`} className="hover:underline">order {r.order.code}</Link> · {r.order.org.displayName} · {MART_RETURN_REASON_LABEL[r.reason] ?? r.reason} · {fmtDate(r.createdAt)}</p>{r.decisionNote && <p className="text-xs text-slate-600">Seller: “{r.decisionNote}”</p>}</div>
              <div className="text-right"><Badge tone={TONE[r.status] ?? 'neutral'}>{r.status.toLowerCase()}</Badge>{r.status === 'APPROVED' && <p className="text-xs text-emerald-700">{formatINR(r.amountPaise)} refunded</p>}</div>
            </li>
          ))}</ul>
        )}
      </CardBody></Card>
      <Notice tone="info">Most items can be returned within their return window. Food and supplements can be returned only if they arrive damaged, wrong or expired. Return policy is shown on every product page.</Notice>
    </div>
  );
}

export default function Returns() {
  return <MartShell title="Returns & refunds" description="Clear, published rules for every product."><Suspense fallback={<LoadingBlock rows={4} />}><RequireAuth>{() => <Inner />}</RequireAuth></Suspense></MartShell>;
}
