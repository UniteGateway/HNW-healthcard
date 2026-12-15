'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, BadgePercent, Search, ShieldCheck, Truck } from 'lucide-react';
import { Button, ErrorState, Input, LoadingBlock } from '@hnw/ui';
import { MART_STORES } from '@hnw/validation';
import { api } from '@/lib/api';
import { couponLabel, type Coupon, type ProductCard } from '@/lib/mart';
import { formatINR } from '@/lib/format';
import { IMG, PageHero } from '@/components/visuals';
import { MartNav, MartTrust, ProductTile, StoreTile } from '@/components/mart-ui';

interface Home { stores: Array<{ store: (typeof MART_STORES)[number]; products: number }>; categories: Array<{ store: string; category: string; products: number }>; featured: ProductCard[]; newArrivals: ProductCard[]; deals: ProductCard[]; coupons: Coupon[] }

function Row({ title, href, items }: { title: string; href: string; items: ProductCard[] }) {
  if (!items.length) return null;
  return (
    <section aria-labelledby={title} className="space-y-3">
      <div className="flex items-end justify-between"><h2 id={title} className="text-xl font-semibold text-navy">{title}</h2><Link href={href} className="inline-flex items-center gap-1 text-sm font-medium text-orange-600 hover:underline">See all <ArrowRight className="h-4 w-4" /></Link></div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 [&>*]:min-w-0">{items.slice(0, 8).map((p) => <ProductTile key={p.id} p={p} />)}</div>
    </section>
  );
}

export default function MartHome() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const h = useQuery({ queryKey: ['mart', 'home'], queryFn: () => api<Home>('/mart/home') });
  const total = h.data?.stores.reduce((s, x) => s + x.products, 0) ?? 0;
  return (
    <div>
      <PageHero image={IMG.hnwmart} priority eyebrow="HNWmart" title={<>Wellness shopping,<br className="hidden sm:block" /> from verified sellers</>} description="Organic staples, nutrition, fitness gear and everyday care. Every seller is verified and listings carry no miracle health claims.">
        <form role="search" className="mt-6 flex max-w-xl gap-2" onSubmit={(e) => { e.preventDefault(); router.push(`/mart/search?q=${encodeURIComponent(q.trim())}`); }}>
          <div className="relative flex-1"><Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden /><Input aria-label="Search HNWmart" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search makhana, yoga mat, whey…" className="pl-10 text-navy" /></div>
          <Button type="submit" variant="accent">Search</Button>
        </form>
        <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/80">
          <span className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-gold" /> Verified sellers</span>
          <span className="inline-flex items-center gap-2"><Truck className="h-4 w-4 text-gold" /> Ships across India</span>
          <span className="inline-flex items-center gap-2"><BadgePercent className="h-4 w-4 text-gold" /> Member coupons</span>
          {total > 0 && <span>{total} products</span>}
        </div>
      </PageHero>
      <div className="mx-auto max-w-7xl space-y-10 px-4 py-8 sm:px-6">
        <MartNav />
        {h.isLoading ? <LoadingBlock rows={8} /> : h.error ? <ErrorState error={h.error} onRetry={() => h.refetch()} /> : (
          <>
            <section aria-label="Stores" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{h.data!.stores.map((s) => <StoreTile key={s.store} store={s.store} products={s.products} />)}</section>
            {h.data!.coupons.length > 0 && (
              <section aria-labelledby="offers" className="rounded-3xl bg-navy p-6 text-white shadow-card">
                <div className="flex flex-wrap items-end justify-between gap-2"><h2 id="offers" className="text-xl font-semibold">Coupons for you</h2><Link href="/mart/coupons" className="text-sm text-gold hover:underline">All coupons</Link></div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {h.data!.coupons.map((c) => (
                    <div key={c.id} className="rounded-2xl border border-dashed border-white/30 bg-white/5 p-4">
                      <p className="font-mono text-lg font-bold tracking-wider text-gold">{c.code}</p>
                      <p className="text-sm">{couponLabel(c)}</p>
                      <p className="mt-1 text-xs text-white/60">{c.minOrderPaise ? `On orders over ${formatINR(c.minOrderPaise)}` : 'No minimum'} · {c.fundedBy === 'HNW' ? 'From HNW' : c.seller}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}
            <Row title="Today’s best deals" href="/mart/search?sort=discount" items={h.data!.deals} />
            <Row title="Top rated" href="/mart/search?sort=rating" items={h.data!.featured} />
            <Row title="New arrivals" href="/mart/search?sort=new" items={h.data!.newArrivals} />
            <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-gradient-to-r from-orange-50 to-amber-50 p-6 ring-1 ring-orange-100">
              <div><h2 className="text-lg font-semibold text-navy">Picked for you</h2><p className="text-sm text-slate-600">Suggestions from your wishlist and orders. Never from your health records.</p></div>
              <Link href="/mart/recommendations" className="inline-flex items-center gap-2 rounded-full bg-navy px-5 py-2.5 text-sm font-semibold text-white hover:bg-navy-800">See suggestions <ArrowRight className="h-4 w-4" /></Link>
            </section>
            <MartTrust />
            <p className="text-center text-sm text-slate-500">Want to sell on HNWmart? <Link href="/partner/register?type=SELLER" className="font-medium text-orange-600 hover:underline">Register as a seller</Link></p>
          </>
        )}
      </div>
    </div>
  );
}
