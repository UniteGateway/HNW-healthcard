'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ErrorState, LoadingBlock } from '@hnw/ui';
import { MART_STORE_LABEL, MART_STORES, categoriesOf } from '@hnw/validation';
import { api } from '@/lib/api';
import { formatINR } from '@/lib/format';
import Image from 'next/image';
import { MartShell, STORE_ICON, storeHref } from '@/components/mart-ui';
import { CATEGORY_IMAGE, STORE_IMAGE } from '@/components/visuals';

export default function Categories() {
  const c = useQuery({ queryKey: ['mart', 'categories'], queryFn: () => api<Array<{ store: string; category: string; products: number; fromPaise: number }>>('/mart/categories') });
  return (
    <MartShell title="Shop by category" description="Four stores, eleven categories. Photos show the kind of products in each category, not specific listings. Medicines are in the HNW Pharmacy, not here.">
      {c.isLoading ? <LoadingBlock rows={6} /> : c.error ? <ErrorState error={c.error} onRetry={() => c.refetch()} /> : (
        <div className="space-y-8">
          {MART_STORES.map((s) => {
            const Icon = STORE_ICON[s];
            return (
              <section key={s} aria-labelledby={`st-${s}`}>
                <div className="mb-3 flex items-center justify-between"><h2 id={`st-${s}`} className="flex items-center gap-2 text-xl font-semibold text-navy"><Icon className="h-5 w-5 text-orange-600" aria-hidden /> {MART_STORE_LABEL[s]}</h2><Link href={storeHref(s)} className="text-sm font-medium text-orange-600 hover:underline">Visit store</Link></div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {categoriesOf(s).map((cat) => {
                    const row = c.data!.find((x) => x.category === cat.name);
                    return (
                      <Link key={cat.name} href={`/mart/listings?store=${s}&category=${encodeURIComponent(cat.name)}`} className="group flex overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-navy-100/60 transition hover:-translate-y-0.5 hover:shadow-lift">
                        <span className="relative w-28 shrink-0 overflow-hidden sm:w-32"><Image src={CATEGORY_IMAGE[cat.name] ?? STORE_IMAGE[s]} alt="" fill sizes="128px" className="object-cover transition duration-500 group-hover:scale-105" /></span>
                        <span className="flex min-w-0 flex-1 items-center justify-between gap-2 p-4"><span><span className="block font-medium text-navy">{cat.name}</span><span className="text-xs text-slate-600">{row ? `${row.products} products · from ${formatINR(row.fromPaise)}` : 'Coming soon'}{cat.food ? ' · FSSAI-licensed sellers' : ''}</span></span><Icon className="h-5 w-5 shrink-0 text-orange-600 opacity-70" aria-hidden /></span>
                      </Link>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </MartShell>
  );
}
