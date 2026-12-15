'use client';
import Link from 'next/link';
import { Suspense, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, ErrorState, LoadingBlock, Notice } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { formatINR } from '@/lib/format';
import { useMartCart } from '@/lib/mart';
import { AddressBook } from '@/components/address-book';
import { MartShell, MoneyRows, TestModeNotice } from '@/components/mart-ui';

function Inner() {
  const coupon = useSearchParams().get('coupon') ?? '';
  const cart = useMartCart(true, coupon);
  const router = useRouter();
  const [addressId, setAddressId] = useState('');
  const key = useMemo(() => `mart-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`, []);
  const pay = useMutation({
    mutationFn: () => api<{ code: string }>('/mart/checkout', { body: { addressId, couponCode: cart.data?.coupon?.code, idempotencyKey: key } }),
    onSuccess: (r) => router.push(`/mart/confirmation?checkout=${r.code}`),
  });
  if (cart.isLoading) return <LoadingBlock rows={6} />;
  if (cart.error) return <ErrorState error={cart.error} onRetry={() => cart.refetch()} />;
  const c = cart.data!;
  if (!c.items.length) return <Notice tone="info">Your cart is empty. <Link href="/mart" className="underline">Continue shopping</Link></Notice>;
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="space-y-4">
        <Card><CardHeader title="1. Delivery address" description="Sellers see this address only to ship your order." /><CardBody><AddressBook selected={addressId} onSelect={setAddressId} /></CardBody></Card>
        <Card><CardHeader title="2. Review parcels" description={`${c.sellers.length} seller${c.sellers.length === 1 ? '' : 's'} · each ships separately`} /><CardBody className="space-y-3">
          {c.sellers.map((s) => (
            <div key={s.orgId} className="rounded-2xl bg-navy-50/60 p-4">
              <div className="flex justify-between gap-2 text-sm"><span className="font-medium text-navy">{s.seller}</span><span className="font-semibold">{formatINR(s.totalPaise)}</span></div>
              <ul className="mt-2 space-y-1 text-xs text-slate-600">{c.items.filter((i) => i.product.orgId === s.orgId).map((i) => <li key={i.id}>{i.qty} × {i.product.name}{i.subscribe ? ' · subscribe' : ''}</li>)}</ul>
              <p className="mt-2 text-xs text-slate-500">Ships in about {s.dispatchDays} day{s.dispatchDays === 1 ? '' : 's'}{s.shippingPaise ? ` · delivery ${formatINR(s.shippingPaise)}` : ' · free delivery'}</p>
            </div>
          ))}
          <Link href="/mart/cart" className="text-sm text-orange-600 hover:underline">Edit cart</Link>
        </CardBody></Card>
      </div>
      <Card className="h-fit lg:sticky lg:top-24"><CardHeader title="3. Pay" /><CardBody className="space-y-4">
        <MoneyRows rows={[['Items', c.goodsPaise], [c.coupon ? `Coupon ${c.coupon.code}` : 'Coupon', c.couponPaise, 'minus'], ['Delivery', c.shippingPaise, 'plus']]} total={c.totalPaise} totalLabel="Pay now" />
        <p className="text-xs text-slate-500">Prices include GST. A tax invoice comes from each seller.</p>
        {c.couponMessage && <p role="alert" className="text-sm text-rose-700">{c.couponMessage}</p>}
        {!c.canCheckout && <Notice tone="warning">Some items can’t be ordered. <Link href="/mart/cart" className="underline">Fix your cart</Link></Notice>}
        {pay.error && <p role="alert" className="text-sm text-rose-700">{(pay.error as Error).message}</p>}
        <Button variant="accent" size="lg" className="w-full" disabled={!addressId || !c.canCheckout || pay.isPending} onClick={() => pay.mutate()}><Lock className="h-4 w-4" /> {pay.isPending ? 'Paying…' : `Pay ${formatINR(c.totalPaise)}`}</Button>
        {!addressId && <p className="text-xs text-slate-500">Choose or add an address to continue.</p>}
        <TestModeNotice />
        <p className="text-xs text-slate-500">If any part of the payment fails, nothing is charged. Cancel free of charge until the seller ships.</p>
      </CardBody></Card>
    </div>
  );
}

export default function Checkout() {
  return <MartShell title="Checkout" description="One payment, split safely between sellers. HNW holds the money until delivery."><Suspense fallback={<LoadingBlock rows={6} />}><RequireAuth>{() => <Inner />}</RequireAuth></Suspense></MartShell>;
}
