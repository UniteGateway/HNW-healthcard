'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ShoppingBag } from 'lucide-react';
import { Badge, EmptyState, ErrorState, LoadingBlock } from '@hnw/ui';
import type { MartStore } from '@hnw/validation';
import { api } from '@/lib/api';
import { formatINR } from '@/lib/format';
import { pctLabel, type RewardCampaignView } from '@/lib/rewards';
import { ProductImage } from '@/components/mart-ui';
import { BudgetLine, RewardsShell } from '@/components/rewards-ui';

interface Row { campaign: RewardCampaignView; products: Array<{ id: string; slug: string; name: string; brand: string; category: string; store: MartStore; unit: string; pricePaise: number; mrpPaise: number; estCashbackPaise: number; isDemo: boolean; seller: string; imageFileId: string | null }> }

export default function CashbackProducts() {
  const q = useQuery({ queryKey: ['rewards', 'cashback-products'], queryFn: () => api<Row[]>('/rewards/cashback-products') });
  return (
    <RewardsShell title="Products with cashback" description="HNWmart products that earn cashback in a running campaign. Cashback is worked out on what you pay after coupons and is paid after the return window.">
      {q.isLoading ? <LoadingBlock rows={5} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.length ? (
        <EmptyState icon={<ShoppingBag className="h-8 w-8" />} title="No cashback campaigns right now" description="When HNW runs a cashback campaign, eligible products appear here." />
      ) : q.data!.map(({ campaign: c, products }) => (
        <section key={c.id} className="space-y-4 rounded-3xl bg-white p-5 shadow-card ring-1 ring-navy-100">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-xl">
              <div className="flex flex-wrap gap-2"><Badge tone={c.kind === 'CASHBACK' ? 'success' : 'gold'}>{pctLabel(c.cashbackBps)} back</Badge>{c.category && <Badge tone="info">{c.category}</Badge>}{c.isDemo && <Badge tone="neutral">Sample</Badge>}</div>
              <h2 className="mt-2 text-lg font-semibold text-navy">{c.name}</h2>
              <p className="text-sm text-slate-600">{c.headline}</p>
              {c.kind === 'REFERRAL_UNLOCK' && <p className="mt-1 text-sm text-amber-700">Only paid if you reach the referral target. <Link href={`/rewards/campaign-details?id=${c.code}`} className="font-semibold underline">Join and see terms</Link></p>}
            </div>
            <div className="w-full sm:w-72"><BudgetLine c={c} /></div>
          </div>
          {!products.length ? <p className="text-sm text-slate-600">No products in stock for this campaign right now.</p> : (
            <ul className="grid grid-cols-2 gap-4 md:grid-cols-4 lg:grid-cols-6">
              {products.map((p) => (
                <li key={p.id}>
                  <Link href={`/mart/product-details?id=${p.id}`} className="group block">
                    <ProductImage p={{ id: p.id, imageFileId: p.imageFileId, store: p.store, brand: p.brand, name: p.name, category: p.category }} />
                    <p className="mt-2 line-clamp-2 text-sm font-medium text-navy group-hover:underline">{p.name}</p>
                    <p className="text-xs text-slate-500">{p.unit} · {p.seller}</p>
                    <p className="mt-1 text-sm font-semibold">{formatINR(p.pricePaise)}</p>
                    <p className="text-xs font-semibold text-emerald-700">Up to {formatINR(p.estCashbackPaise)} back</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
      <p className="text-xs text-slate-500">Estimates use today’s price and your cap in the campaign. Delivery charges don’t earn cashback, and returned items don’t either.</p>
    </RewardsShell>
  );
}
