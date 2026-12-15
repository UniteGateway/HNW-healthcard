'use client';
import Link from 'next/link';
import { Suspense } from 'react';
import { LoadingBlock, cn } from '@hnw/ui';
import { MART_STORE_LABEL, categoriesOf, type MartStore } from '@hnw/validation';
import { MartNav, MartTrust, STORE_BLURB, STORE_ICON, STORE_TINT } from './mart-ui';
import { ProductBrowser } from './mart-browser';

const NOTE: Partial<Record<MartStore, string>> = {
  ORGANIC: 'Food products are sold only by sellers with a verified FSSAI licence. “Organic” claims are the seller’s; look for the certification listed on each product.',
  NUTRITION: 'Supplements here are foods, not medicines. They do not diagnose, treat or prevent disease. Check with your doctor if you take regular medicines or are pregnant.',
  FITNESS: 'Start new exercise gently. If you have a heart condition, recent surgery or pain, speak to your doctor first.',
};

export function StorePage({ store }: { store: MartStore }) {
  const Icon = STORE_ICON[store];
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <MartNav />
      <section className={cn('relative overflow-hidden rounded-3xl bg-gradient-to-br p-8 ring-1 ring-navy-100/60', STORE_TINT[store])}>
        <Icon className="absolute -right-6 -top-6 h-48 w-48 opacity-10" aria-hidden />
        <p className="text-xs font-semibold uppercase tracking-wider">HNWmart</p>
        <h1 className="mt-1 text-4xl font-semibold tracking-tight text-navy">{MART_STORE_LABEL[store]}</h1>
        <p className="mt-2 max-w-xl text-slate-700">{STORE_BLURB[store]}</p>
        <div className="mt-5 flex flex-wrap gap-2">
          {categoriesOf(store).map((c) => <Link key={c.name} href={`/mart/listings?store=${store}&category=${encodeURIComponent(c.name)}`} className="rounded-full bg-white/80 px-4 py-1.5 text-sm font-medium text-navy shadow-sm hover:bg-white">{c.name}</Link>)}
        </div>
      </section>
      {NOTE[store] && <p className="rounded-2xl bg-white p-4 text-sm text-slate-600 ring-1 ring-navy-100">{NOTE[store]}</p>}
      <Suspense fallback={<LoadingBlock rows={6} />}><ProductBrowser fixedStore={store} showStore={false} /></Suspense>
      <MartTrust />
    </div>
  );
}
