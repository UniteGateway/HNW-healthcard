'use client';
import Link from 'next/link';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FileText, Minus, Plus, ShoppingCart, Trash2 } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Notice, buttonClass } from '@hnw/ui';
import { PHARMACY_MAX_QTY } from '@hnw/validation';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { formatINR } from '@/lib/format';
import { pct, useCart, type Cart } from '@/lib/pharmacy';
import { DeliveryNote, PharmacySafety, PharmacyShell, PriceSummary, ScheduleBadge, formLabel } from '@/components/pharmacy-ui';

function CartView() {
  const cart = useCart(true);
  const qc = useQueryClient();
  const set = useMutation({
    mutationFn: ({ productId, qty }: { productId: string; qty: number }) => api<Cart>(`/pharmacy/cart/${productId}`, { method: 'PATCH', body: { qty } }),
    onSuccess: (c) => { qc.setQueryData(['pharmacy', 'cart', 'HOME_DELIVERY'], c); qc.invalidateQueries({ queryKey: ['pharmacy', 'cart'] }); },
  });
  const clear = useMutation({ mutationFn: () => api<Cart>('/pharmacy/cart', { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['pharmacy', 'cart'] }) });
  if (cart.isLoading) return <LoadingBlock rows={5} />;
  if (cart.error) return <ErrorState error={cart.error} onRetry={() => cart.refetch()} />;
  const c = cart.data!;
  if (!c.lines.length) return <EmptyState icon={<ShoppingCart className="h-8 w-8" />} title="Your cart is empty" description="Search for a medicine and add it from a pharmacy near you." action={<Link href="/pharmacy/medicine-search" className={buttonClass({ variant: 'accent' })}>Search medicines</Link>} />;
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px] [&>*]:min-w-0">
      <Card>
        <CardHeader title={c.org!.displayName} description={`${c.org!.addressLine}, ${c.org!.city} · one order comes from one pharmacy`} action={<Button variant="ghost" size="sm" onClick={() => clear.mutate()} disabled={clear.isPending}>Empty cart</Button>} />
        <CardBody className="divide-y divide-navy-100/60 p-0">
          {c.lines.map((l) => (
            <div key={l.productId} className="flex flex-wrap items-center gap-4 px-6 py-4">
              <div className="min-w-0 flex-1">
                <Link href={`/pharmacy/product-details?id=${l.medicine.id}`} className="font-semibold text-navy hover:underline">{l.medicine.name} {l.medicine.strength}</Link>
                <p className="text-sm text-slate-500">{l.medicine.genericName} · {formLabel(l.medicine.form)} · {l.medicine.packSize}</p>
                <div className="mt-1 flex flex-wrap gap-2"><ScheduleBadge schedule={l.medicine.schedule} />{l.offer && <span className="text-xs font-medium text-emerald-700">{pct(l.offer.percentBps)} off · {l.offer.name}</span>}</div>
              </div>
              <div className="flex items-center gap-1 rounded-full bg-soft p-1" role="group" aria-label={`Quantity of ${l.medicine.name}`}>
                <button type="button" aria-label="One less" className="grid h-8 w-8 place-items-center rounded-full hover:bg-white" disabled={set.isPending} onClick={() => set.mutate({ productId: l.productId, qty: l.qty - 1 })}>{l.qty === 1 ? <Trash2 className="h-4 w-4 text-rose-600" /> : <Minus className="h-4 w-4" />}</button>
                <span className="w-8 text-center font-semibold" aria-live="polite">{l.qty}</span>
                <button type="button" aria-label="One more" className="grid h-8 w-8 place-items-center rounded-full hover:bg-white disabled:opacity-40" disabled={set.isPending || l.qty >= Math.min(PHARMACY_MAX_QTY, l.stock)} onClick={() => set.mutate({ productId: l.productId, qty: l.qty + 1 })}><Plus className="h-4 w-4" /></button>
              </div>
              <div className="w-28 text-right">
                <p className="font-semibold text-navy">{formatINR(l.lineTotal)}</p>
                {l.discountPaise > 0 && <p className="text-xs text-slate-400 line-through">{formatINR(l.pricePaise * l.qty)}</p>}
              </div>
            </div>
          ))}
        </CardBody>
      </Card>
      <aside className="space-y-4">
        {c.problems.length > 0 && <Notice tone="warning" title="Please check your cart">{c.problems.join('. ')}.</Notice>}
        {c.rxRequired && <Notice tone="warning" title="Prescription needed"><span className="flex gap-2"><FileText className="mt-0.5 h-4 w-4 shrink-0" />Some medicines need a prescription. You’ll attach one at checkout, and the pharmacist checks it before your order is accepted.</span></Notice>}
        {!c.salesEnabled && <Notice tone="danger">Online medicine orders are paused right now.</Notice>}
        <Card><CardBody className="space-y-4">
          <PriceSummary t={c.totals} />
          <Link href="/pharmacy/checkout" aria-disabled={!!c.problems.length || !c.salesEnabled} className={buttonClass({ variant: 'accent', className: `w-full ${c.problems.length || !c.salesEnabled ? 'pointer-events-none opacity-50' : ''}` })}>Continue to checkout</Link>
          <DeliveryNote />
        </CardBody></Card>
      </aside>
    </div>
  );
}
export default function CartPage() {
  return <PharmacyShell title="Your cart"><RequireAuth>{() => <><CartView /><PharmacySafety compact /></>}</RequireAuth></PharmacyShell>;
}
