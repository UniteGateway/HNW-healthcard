'use client';
import Link from 'next/link';
import { Suspense, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { EmptyState, ErrorState, LoadingBlock } from '@hnw/ui';
import { api } from '@/lib/api';
import { formatINR } from '@/lib/format';
import { setCompareIds, type ProductCard } from '@/lib/mart';
import { AddToCartButton, MartShell, ProductImage, Stars, useCompare } from '@/components/mart-ui';

type Cmp = ProductCard & { description: string; highlights: string[]; attributes: Array<{ key: string; value: string }>; gstRateBps: number; shelfLifeMonths: number | null };

function Inner() {
  const sp = useSearchParams();
  const compare = useCompare();
  const fromUrl = (sp.get('ids') ?? '').split(',').filter(Boolean);
  useEffect(() => { if (fromUrl.length) setCompareIds(fromUrl); }, [sp]); // eslint-disable-line react-hooks/exhaustive-deps
  const ids = fromUrl.length ? fromUrl : compare.ids;
  const q = useQuery({ queryKey: ['mart', 'compare', ids.join(',')], queryFn: () => api<Cmp[]>(`/mart/compare?ids=${ids.join(',')}`), enabled: ids.length > 0 });
  if (!ids.length) return <EmptyState title="Nothing to compare yet" description="Tick Compare on up to four products while you browse." action={<Link href="/mart/search" className="rounded-full bg-orange px-5 py-2 text-sm font-semibold text-white">Browse products</Link>} />;
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const ps = q.data!;
  const keys = [...new Set(ps.flatMap((p) => p.attributes.map((a) => a.key)))];
  const rows: Array<[string, (p: Cmp) => React.ReactNode]> = [
    ['Price', (p) => <span className="font-semibold text-navy">{formatINR(p.pricePaise)}{p.offPct > 0 && <span className="ml-1 text-xs text-emerald-700">{p.offPct}% off</span>}</span>],
    ['MRP', (p) => formatINR(p.mrpPaise)],
    ['Rating', (p) => <Stars value={p.ratingAvg} count={p.ratingCount} />],
    ['Pack', (p) => p.unit],
    ['Category', (p) => p.category],
    ['Seller', (p) => p.org?.displayName],
    ['Returns', (p) => (p.returnDays ? `${p.returnDays} days` : 'Only if damaged, wrong or expired')],
    ['Shelf life', (p) => (p.shelfLifeMonths ? `${p.shelfLifeMonths} months` : '—')],
    ['Highlights', (p) => <ul className="list-disc pl-4 text-left">{p.highlights.map((h) => <li key={h}>{h}</li>)}</ul>],
    ...keys.map((k) => [k, (p: Cmp) => p.attributes.find((a) => a.key === k)?.value ?? '—'] as [string, (p: Cmp) => React.ReactNode]),
  ];
  const remove = (id: string) => setCompareIds(ids.filter((x) => x !== id));
  return (
    <div className="overflow-x-auto rounded-3xl bg-white shadow-card ring-1 ring-navy-100/60">
      <table className="w-full min-w-[640px] text-sm">
        <caption className="sr-only">Product comparison</caption>
        <thead>
          <tr>
            <th scope="col" className="w-36 p-4 text-left align-bottom text-xs font-semibold uppercase tracking-wider text-slate-500">Product</th>
            {ps.map((p) => (
              <th key={p.id} scope="col" className="p-4 align-top font-normal">
                <div className="relative">
                  <button type="button" aria-label={`Remove ${p.name}`} onClick={() => remove(p.id)} className="absolute right-1 top-1 z-10 grid h-7 w-7 place-items-center rounded-full bg-white text-slate-500 shadow ring-1 ring-navy-100 hover:text-rose-600"><X className="h-4 w-4" /></button>
                  <Link href={`/mart/product-details?id=${p.id}`}><ProductImage p={p} className="mx-auto max-w-[140px]" /></Link>
                  <p className="mt-2 text-xs uppercase text-slate-500">{p.brand}</p>
                  <Link href={`/mart/product-details?id=${p.id}`} className="font-medium text-navy hover:underline">{p.name}</Link>
                  <AddToCartButton productId={p.id} size="sm" disabled={!p.inStock} label={p.inStock ? 'Add to cart' : 'Out of stock'} className="mt-3" />
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-navy-50">
          {rows.map(([label, f]) => <tr key={label}><th scope="row" className="bg-navy-50/50 p-4 text-left text-xs font-semibold text-slate-600">{label}</th>{ps.map((p) => <td key={p.id} className="p-4 text-center text-slate-700">{f(p)}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  );
}

export default function Comparison() {
  return <MartShell title="Compare products" description="Up to four products side by side."><Suspense fallback={<LoadingBlock rows={6} />}><Inner /></Suspense></MartShell>;
}
