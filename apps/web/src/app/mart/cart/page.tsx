'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Minus, Plus, ShoppingCart, Trash2 } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Input, LoadingBlock, Notice } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { formatINR } from '@/lib/format';
import { useMartCart } from '@/lib/mart';
import { MART_MAX_QTY } from '@hnw/validation';
import { LinkButton } from '@/components/link-button';
import { MartShell, MoneyRows, ProductImage } from '@/components/mart-ui';

function Inner() {
  const [code, setCode] = useState('');
  const [applied, setApplied] = useState('');
  const cart = useMartCart(true, applied);
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ['mart', 'cart'] });
  const setQty = useMutation({ mutationFn: (v: { productId: string; qty?: number; subscribe?: boolean }) => api(`/mart/cart/${v.productId}`, { method: 'PATCH', body: { qty: v.qty, subscribe: v.subscribe } }), onSuccess: refresh });
  const clear = useMutation({ mutationFn: () => api('/mart/cart', { method: 'DELETE' }), onSuccess: refresh });
  if (cart.isLoading) return <LoadingBlock rows={6} />;
  if (cart.error) return <ErrorState error={cart.error} onRetry={() => cart.refetch()} />;
  const c = cart.data!;
  if (!c.items.length) return <EmptyState icon={<ShoppingCart className="h-8 w-8" />} title="Your cart is empty" description="Add organic food, nutrition and fitness products from verified sellers." action={<LinkButton href="/mart" variant="accent">Start shopping</LinkButton>} />;
  const bySeller = c.sellers.map((s) => ({ ...s, items: c.items.filter((i) => i.product.orgId === s.orgId) }));
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="space-y-4">
        {!c.salesEnabled && <Notice tone="warning">HNWmart orders are paused right now. Your cart is saved.</Notice>}
        {bySeller.map((s) => (
          <Card key={s.orgId}>
            <CardHeader title={<Link href={`/mart/vendor-storefront?id=${s.orgId}`} className="hover:underline">{s.seller}</Link>} description={`Ships in about ${s.dispatchDays} day${s.dispatchDays === 1 ? '' : 's'} · delivered as a separate parcel`} />
            <CardBody className="divide-y divide-navy-50 p-0">
              {s.items.map((i) => {
                const line = s.lines.find((l) => l.productId === i.productId);
                return (
                  <div key={i.id} className="flex gap-3 p-4">
                    <Link href={`/mart/product-details?id=${i.productId}`} className="w-20 shrink-0"><ProductImage p={i.product} /></Link>
                    <div className="min-w-0 flex-1 space-y-1">
                      <Link href={`/mart/product-details?id=${i.productId}`} className="line-clamp-2 font-medium text-navy hover:underline">{i.product.name}</Link>
                      <p className="text-xs text-slate-500">{i.product.brand} · {i.product.unit}</p>
                      {i.problem && <p role="alert" className="text-xs font-medium text-rose-700">{i.problem}</p>}
                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        <div className="inline-flex items-center rounded-full ring-1 ring-navy-100">
                          <button type="button" aria-label="Decrease quantity" className="p-2 disabled:opacity-40" disabled={i.qty <= 1 || setQty.isPending} onClick={() => setQty.mutate({ productId: i.productId, qty: i.qty - 1 })}><Minus className="h-3.5 w-3.5" /></button>
                          <span className="w-6 text-center text-sm" aria-live="polite">{i.qty}</span>
                          <button type="button" aria-label="Increase quantity" className="p-2 disabled:opacity-40" disabled={i.qty >= MART_MAX_QTY || i.qty >= i.product.stock || setQty.isPending} onClick={() => setQty.mutate({ productId: i.productId, qty: i.qty + 1 })}><Plus className="h-3.5 w-3.5" /></button>
                        </div>
                        {i.product.subscribeBps > 0 && (
                          <label className="inline-flex items-center gap-2 text-xs text-slate-700"><input type="checkbox" checked={i.subscribe} onChange={(e) => setQty.mutate({ productId: i.productId, qty: i.qty, subscribe: e.target.checked })} /> Subscribe & save {i.product.subscribeBps / 100}%</label>
                        )}
                        <button type="button" className="inline-flex items-center gap-1 text-xs text-rose-700 hover:underline" onClick={() => setQty.mutate({ productId: i.productId, qty: 0 })}><Trash2 className="h-3.5 w-3.5" /> Remove</button>
                      </div>
                    </div>
                    <div className="shrink-0 text-right text-sm">
                      <p className="font-semibold text-navy">{formatINR(line?.total ?? i.product.pricePaise * i.qty)}</p>
                      {(line?.subscribeDiscount ?? 0) > 0 && <p className="text-xs text-emerald-700">−{formatINR(line!.subscribeDiscount)} subscribe</p>}
                    </div>
                  </div>
                );
              })}
            </CardBody>
          </Card>
        ))}
        <button type="button" className="text-sm text-slate-500 hover:underline" onClick={() => clear.mutate()}>Empty cart</button>
      </div>
      <div className="space-y-4">
        <Card><CardHeader title="Coupon" /><CardBody className="space-y-2">
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setApplied(code.trim().toUpperCase()); }}>
            <label htmlFor="coupon" className="sr-only">Coupon code</label>
            <Input id="coupon" placeholder="e.g. WELCOME10" value={code} onChange={(e) => setCode(e.target.value)} />
            <Button type="submit" variant="secondary">Apply</Button>
          </form>
          {c.coupon && <p className="text-sm text-emerald-700"><Badge tone="success">{c.coupon.code}</Badge> applied · funded by {c.coupon.fundedBy === 'HNW' ? 'HNW' : 'the seller'}</p>}
          {c.couponMessage && <p role="alert" className="text-sm text-rose-700">{c.couponMessage}</p>}
          <Link href="/mart/coupons" className="text-xs text-orange-600 hover:underline">See all coupons</Link>
        </CardBody></Card>
        <Card><CardHeader title="Order summary" /><CardBody className="space-y-4">
          <MoneyRows rows={[['Items', c.goodsPaise], ['Coupon', c.couponPaise, 'minus'], ['Delivery', c.shippingPaise, 'plus']]} total={c.totalPaise} />
          {c.shippingPaise === 0 && <p className="text-xs text-emerald-700">Free delivery</p>}
          {c.mrpSavingsPaise > 0 && <p className="text-xs text-emerald-700">You save {formatINR(c.mrpSavingsPaise)} on MRP</p>}
          <LinkButton href={`/mart/checkout${applied ? `?coupon=${applied}` : ''}`} variant="accent" className="w-full" aria-disabled={!c.canCheckout}>{c.canCheckout ? 'Proceed to checkout' : 'Fix the items above to continue'}</LinkButton>
        </CardBody></Card>
      </div>
    </div>
  );
}

export default function Cart() {
  return <MartShell title="Your cart" description="Items from different sellers ship as separate parcels."><RequireAuth>{() => <Inner />}</RequireAuth></MartShell>;
}
