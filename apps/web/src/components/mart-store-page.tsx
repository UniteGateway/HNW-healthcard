'use client';
import Image from 'next/image';
import Link from 'next/link';
import { Suspense } from 'react';
import { LoadingBlock } from '@hnw/ui';
import { MART_STORE_LABEL, categoriesOf, type MartStore } from '@hnw/validation';
import { MartNav, MartTrust, STORE_BLURB, STORE_ICON } from './mart-ui';
import { CATEGORY_IMAGE, STORE_IMAGE } from './visuals';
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
      <section className="relative isolate overflow-hidden rounded-3xl p-8 text-white shadow-card sm:p-10">
        <Image src={STORE_IMAGE[store]} alt="" fill priority sizes="(min-width: 1280px) 1240px, 100vw" className="-z-20 object-cover" />
        <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-navy-900/95 via-navy-900/75 to-navy-900/20" />
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-orange-300"><Icon className="h-4 w-4" aria-hidden /> HNWmart</p>
        <h1 className="mt-1 text-4xl font-semibold tracking-tight">{MART_STORE_LABEL[store]}</h1>
        <p className="mt-2 max-w-xl text-white/85">{STORE_BLURB[store]}</p>
        <div className="mt-5 flex flex-wrap gap-2">
          {categoriesOf(store).map((c) => <Link key={c.name} href={`/mart/listings?store=${store}&category=${encodeURIComponent(c.name)}`} className="rounded-full bg-white/90 px-4 py-1.5 text-sm font-medium text-navy shadow-sm hover:bg-white">{c.name}</Link>)}
        </div>
      </section>
      <div className="grid gap-3 sm:grid-cols-3">
        {categoriesOf(store).map((c) => (
          <Link key={c.name} href={`/mart/listings?store=${store}&category=${encodeURIComponent(c.name)}`} className="group relative isolate flex h-32 items-end overflow-hidden rounded-2xl p-4 text-white shadow-card">
            <Image src={CATEGORY_IMAGE[c.name] ?? STORE_IMAGE[store]} alt="" fill sizes="(min-width: 640px) 33vw, 100vw" className="-z-20 object-cover transition duration-500 group-hover:scale-105" />
            <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-navy-900/85 to-navy-900/10" />
            <span className="font-semibold">{c.name}</span>
          </Link>
        ))}
      </div>
      {NOTE[store] && <p className="rounded-2xl bg-white p-4 text-sm text-slate-600 ring-1 ring-navy-100">{NOTE[store]}</p>}
      <Suspense fallback={<LoadingBlock rows={6} />}><ProductBrowser fixedStore={store} showStore={false} /></Suspense>
      <MartTrust />
    </div>
  );
}
