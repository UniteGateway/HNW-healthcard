'use client';
import Link from 'next/link';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, Leaf, MapPin, Store, Truck } from 'lucide-react';
import { Badge, ErrorState, LoadingBlock, Notice } from '@hnw/ui';
import { api } from '@/lib/api';
import { formatINR, fmtDate } from '@/lib/format';
import { couponLabel, type Coupon } from '@/lib/mart';
import { MartShell, Stars } from '@/components/mart-ui';
import { ProductBrowser } from '@/components/mart-browser';

interface Front { id: string; displayName: string; city: string; state: string; ratingAvg: number; ratingCount: number; isDemo: boolean; createdAt: string; products: number; categories: Array<{ category: string; products: number }>; coupons: Coupon[]; fssai: boolean; sellerProfile: { tagline: string | null; about: string | null; dispatchDays: number; shipsTo: string; states: string[] } | null }

function Inner() {
  const id = useSearchParams().get('id') ?? '';
  const q = useQuery({ queryKey: ['mart', 'seller', id], queryFn: () => api<Front>(`/mart/sellers/${id}`), enabled: !!id });
  if (!id) return <Notice tone="info">Open a seller from a product page.</Notice>;
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const s = q.data!;
  const prof = s.sellerProfile;
  return (
    <div className="space-y-6">
      <section className="rounded-3xl bg-gradient-to-br from-navy to-navy-800 p-7 text-white shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <span className="grid h-16 w-16 place-items-center rounded-2xl bg-white/10 text-2xl font-bold text-gold">{s.displayName[0]}</span>
            <div>
              <h1 className="flex items-center gap-2 text-2xl font-semibold">{s.displayName} <BadgeCheck className="h-5 w-5 text-emerald-400" aria-label="Verified seller" /></h1>
              {prof?.tagline && <p className="text-white/80">{prof.tagline}</p>}
              <p className="mt-1 flex flex-wrap gap-x-4 text-sm text-white/70"><span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" /> {s.city}, {s.state}</span><span>Selling since {fmtDate(s.createdAt)}</span></p>
            </div>
          </div>
          <div className="rounded-2xl bg-white p-3 text-navy"><Stars value={s.ratingAvg} count={s.ratingCount} size="md" /></div>
        </div>
        <div className="mt-5 flex flex-wrap gap-3 text-sm">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1"><Store className="h-4 w-4" /> {s.products} products</span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1"><Truck className="h-4 w-4" /> Ships in {prof?.dispatchDays ?? 2} days · {prof?.shipsTo === 'LISTED_STATES' ? prof.states.join(', ') : 'all India'}</span>
          {s.fssai && <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1"><Leaf className="h-4 w-4" /> FSSAI licence verified</span>}
          {s.isDemo && <Badge tone="neutral">Sample seller</Badge>}
        </div>
      </section>
      {prof?.about && <p className="max-w-3xl text-slate-700">{prof.about}</p>}
      {s.coupons.length > 0 && (
        <div className="flex flex-wrap gap-3">{s.coupons.map((c) => <div key={c.id} className="rounded-2xl border border-dashed border-orange-300 bg-orange-50 px-4 py-2"><span className="font-mono font-bold text-orange-700">{c.code}</span> <span className="text-sm text-slate-700">· {couponLabel(c)}{c.minOrderPaise ? ` over ${formatINR(c.minOrderPaise)}` : ''}</span></div>)}</div>
      )}
      <ProductBrowser showStore fixedSeller={s.id} />
      <p className="text-sm text-slate-500">Questions about an order from this seller? <Link href="/mart/support" className="text-orange-600 hover:underline">Get help</Link></p>
    </div>
  );
}

export default function VendorStorefront() {
  return <MartShell title="Seller store" description="Every HNWmart seller has a verified business and GST registration."><Suspense fallback={<LoadingBlock rows={6} />}><Inner /></Suspense></MartShell>;
}
