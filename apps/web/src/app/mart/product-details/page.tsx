'use client';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, CalendarClock, Leaf, RotateCcw, ShieldCheck, Truck } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, LoadingBlock, Notice, Select } from '@hnw/ui';
import { MART_STORE_LABEL, SUBSCRIBE_EVERY_DAYS } from '@hnw/validation';
import { api } from '@/lib/api';
import { useMe } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import type { ProductDetail } from '@/lib/mart';
import { AddToCartButton, MartShell, Price, ProductImage, ProductTile, Stars, WishButton, storeHref, useCompare, CompareBar } from '@/components/mart-ui';

function Subscribe({ p }: { p: ProductDetail }) {
  const me = useMe().data;
  const qc = useQueryClient();
  const [every, setEvery] = useState(30);
  const m = useMutation({ mutationFn: () => api('/mart/subscriptions', { body: { productId: p.id, qty: 1, everyDays: every } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['mart', 'product', p.id] }) });
  if (!p.subscribeBps) return null;
  return (
    <div className="rounded-2xl bg-emerald-50 p-4 ring-1 ring-emerald-100">
      <p className="flex items-center gap-2 font-medium text-emerald-800"><CalendarClock className="h-4 w-4" /> Subscribe & save {p.subscribeBps / 100}%</p>
      {p.subscription ? (
        <p className="mt-1 text-sm text-emerald-800">You are subscribed: every {p.subscription.everyDays} days, next reminder {fmtDate(p.subscription.nextOn)}. <Link href="/mart/subscriptions" className="underline">Manage</Link></p>
      ) : (
        <>
          <p className="mt-1 text-sm text-emerald-800">We remind you when it is time to reorder and keep the discount. Nothing is charged automatically.</p>
          {me && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Select aria-label="How often" value={every} onChange={(e) => setEvery(Number(e.target.value))} className="w-40">{SUBSCRIBE_EVERY_DAYS.map((d) => <option key={d} value={d}>Every {d} days</option>)}</Select>
              <Button size="sm" variant="secondary" disabled={m.isPending} onClick={() => m.mutate()}>Subscribe</Button>
            </div>
          )}
        </>
      )}
      {m.error && <p role="alert" className="mt-1 text-xs text-rose-700">{(m.error as Error).message}</p>}
    </div>
  );
}

function Inner() {
  const id = useSearchParams().get('id') ?? '';
  const [qty, setQty] = useState(1);
  const compare = useCompare();
  const q = useQuery({ queryKey: ['mart', 'product', id], queryFn: () => api<ProductDetail>(`/mart/products/${encodeURIComponent(id)}`), enabled: !!id });
  if (!id) return <Notice tone="info">Choose a product from <Link href="/mart" className="underline">HNWmart</Link>.</Notice>;
  if (q.isLoading) return <LoadingBlock rows={8} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const p = q.data!;
  const total = p.ratingDistribution.reduce((s, r) => s + r.count, 0);
  return (
    <div className="space-y-8">
      <nav aria-label="Breadcrumb" className="text-sm text-slate-500"><Link href="/mart" className="hover:underline">HNWmart</Link> / <Link href={storeHref(p.store)} className="hover:underline">{MART_STORE_LABEL[p.store]}</Link> / <Link href={`/mart/listings?category=${encodeURIComponent(p.category)}`} className="hover:underline">{p.category}</Link></nav>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="relative"><ProductImage p={p} big className="rounded-3xl" /><WishButton productId={p.id} wished={p.wished} className="absolute right-4 top-4 h-11 w-11" /></div>
        <div className="space-y-5">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-slate-500">{p.brand}</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight text-navy">{p.name}</h1>
            <p className="mt-1 text-slate-600">{p.unit}</p>
            <div className="mt-2 flex flex-wrap items-center gap-3"><Stars value={p.ratingAvg} count={p.ratingCount} size="md" />{p.ratingCount > 0 && <Link href={`/mart/reviews?product=${p.id}`} className="text-sm text-orange-600 hover:underline">Read reviews</Link>}{p.isDemo && <Badge tone="neutral">Sample listing</Badge>}</div>
          </div>
          <div><Price price={p.pricePaise} mrp={p.mrpPaise} size="lg" /><p className="text-xs text-slate-500">MRP inclusive of all taxes (GST {p.gstRateBps / 100}%)</p></div>
          {p.inStock ? (
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-sm text-slate-600">Quantity<Select value={qty} onChange={(e) => setQty(Number(e.target.value))} className="mt-1 w-24">{Array.from({ length: Math.min(10, p.stock) }, (_, i) => i + 1).map((n) => <option key={n}>{n}</option>)}</Select></label>
              <AddToCartButton productId={p.id} qty={qty} size="lg" className="min-w-[200px] flex-1" />
            </div>
          ) : <Notice tone="warning">Out of stock. Save it to your wishlist and check back soon.</Notice>}
          {p.lowStock && <p className="text-sm font-medium text-orange-700">Only {p.stock} left in stock</p>}
          <Subscribe p={p} />
          <div className="grid gap-3 text-sm sm:grid-cols-2">
            <p className="flex gap-2"><Truck className="h-4 w-4 shrink-0 text-orange-600" /> Ships in {p.seller.dispatchDays} day{p.seller.dispatchDays > 1 ? 's' : ''}{p.seller.shipsTo === 'LISTED_STATES' ? ` · ships to ${p.seller.states.join(', ')}` : ' · all India'}</p>
            <p className="flex gap-2"><RotateCcw className="h-4 w-4 shrink-0 text-orange-600" /> {p.returnPolicy}</p>
            {p.food && <p className="flex gap-2"><Leaf className="h-4 w-4 shrink-0 text-orange-600" /> Food product · seller holds a verified FSSAI licence{p.shelfLifeMonths ? ` · shelf life ${p.shelfLifeMonths} months` : ''}</p>}
            <p className="flex gap-2"><ShieldCheck className="h-4 w-4 shrink-0 text-orange-600" /> Sold by <Link href={`/mart/vendor-storefront?id=${p.seller.id}`} className="font-medium text-navy hover:underline">{p.seller.displayName}</Link> <BadgeCheck className="h-4 w-4 text-emerald-600" aria-label="Verified seller" /></p>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={compare.ids.includes(p.id)} onChange={() => compare.toggle(p.id)} className="h-4 w-4 rounded border-slate-300 text-orange focus:ring-orange" /> Add to compare</label>
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader title="About this product" /><CardBody className="space-y-3">
          <p className="whitespace-pre-line text-slate-700">{p.description}</p>
          {p.highlights.length > 0 && <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">{p.highlights.map((h) => <li key={h}>{h}</li>)}</ul>}
          <p className="text-xs text-slate-500">Product descriptions are the seller’s. HNW does not allow claims that a product cures, treats or prevents disease.</p>
        </CardBody></Card>
        <Card><CardHeader title="Details" /><CardBody>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            {p.attributes.map((a) => <div key={a.key} className="contents"><dt className="text-slate-500">{a.key}</dt><dd className="text-navy">{a.value}</dd></div>)}
            <dt className="text-slate-500">Category</dt><dd className="text-navy">{p.category}</dd>
            <dt className="text-slate-500">HSN code</dt><dd className="text-navy">{p.hsnCode}</dd>
          </dl>
          {total > 0 && (
            <div className="mt-5 space-y-1.5" aria-label="Rating breakdown">
              {p.ratingDistribution.map((r) => (
                <div key={r.rating} className="flex items-center gap-2 text-xs"><span className="w-8 text-slate-600">{r.rating}★</span><span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-gold" style={{ width: `${(r.count * 100) / total}%` }} /></span><span className="w-6 text-right text-slate-500">{r.count}</span></div>
              ))}
            </div>
          )}
        </CardBody></Card>
      </div>
      {p.similar.length > 0 && (
        <section className="space-y-3"><h2 className="text-xl font-semibold text-navy">Similar products</h2><div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6 [&>*]:min-w-0">{p.similar.map((s) => <ProductTile key={s.id} p={s} />)}</div></section>
      )}
      <CompareBar compare={compare} />
    </div>
  );
}

export default function ProductDetails() {
  return <MartShell title="Product details"><Suspense fallback={<LoadingBlock rows={8} />}><Inner /></Suspense></MartShell>;
}
