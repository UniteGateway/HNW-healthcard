'use client';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, SlidersHorizontal } from 'lucide-react';
import { Button, EmptyState, ErrorState, Input, LoadingBlock, Select } from '@hnw/ui';
import { MART_CATEGORIES, MART_STORE_LABEL, MART_STORES, type MartStore } from '@hnw/validation';
import { api, qs } from '@/lib/api';
import type { ProductCard } from '@/lib/mart';
import { CompareBar, ProductTile, useCompare } from './mart-ui';

const SORTS: Array<[string, string]> = [['', 'Popular'], ['rating', 'Top rated'], ['price_asc', 'Price: low to high'], ['price_desc', 'Price: high to low'], ['discount', 'Biggest discount'], ['new', 'Newest']];

/** Search, filter and sort products. Filters live in the URL so results can be shared and the back button works. */
export function ProductBrowser({ fixedStore, fixedSeller, showSearch = true, showStore = true }: { fixedStore?: MartStore; fixedSeller?: string; showSearch?: boolean; showStore?: boolean }) {
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const compare = useCompare();
  const get = (k: string) => sp.get(k) ?? '';
  const f = { q: get('q'), store: fixedStore ?? get('store'), category: get('category'), sort: get('sort'), min: get('min'), max: get('max'), inStock: get('inStock'), seller: fixedSeller ?? get('seller'), page: get('page') };
  const [text, setText] = useState(f.q);
  useEffect(() => setText(f.q), [f.q]);
  const set = (patch: Partial<typeof f>) => {
    const next = { ...f, ...patch, page: patch.page ?? '' };
    if (fixedStore) next.store = '';
    if (fixedSeller) next.seller = '';
    const clean = Object.fromEntries(Object.entries(next).filter(([, v]) => v));
    router.replace(`${path}${qs(clean)}`, { scroll: false });
  };
  const query = {
    q: f.q, store: f.store, category: f.category, sort: f.sort, seller: f.seller, inStock: f.inStock,
    min: f.min ? String(Number(f.min) * 100) : '', max: f.max ? String(Number(f.max) * 100) : '', page: f.page,
  };
  const r = useQuery({ queryKey: ['mart', 'products', query], queryFn: () => api<{ total: number; page: number; pageSize: number; items: ProductCard[] }>(`/mart/products${qs(query)}`) });
  const cats = MART_CATEGORIES.filter((c) => !f.store || c.store === f.store);
  const page = Number(f.page || 1);
  const pages = r.data ? Math.ceil(r.data.total / r.data.pageSize) : 1;
  return (
    <div className="space-y-5">
      {showSearch && (
        <form role="search" className="flex gap-2" onSubmit={(e) => { e.preventDefault(); set({ q: text.trim() }); }}>
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <Input aria-label="Search HNWmart" placeholder="Search products, brands or categories" className="pl-10" value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <Button type="submit" variant="accent">Search</Button>
        </form>
      )}
      <div className="flex flex-wrap items-end gap-3 rounded-3xl bg-white p-4 shadow-card ring-1 ring-navy-100/60">
        <SlidersHorizontal className="mb-3 h-4 w-4 text-slate-400" aria-hidden />
        {showStore && !fixedStore && (
          <label className="text-xs font-medium text-slate-600">Store
            <Select value={f.store} onChange={(e) => set({ store: e.target.value, category: '' })} className="mt-1 min-w-[150px]"><option value="">All stores</option>{MART_STORES.map((s) => <option key={s} value={s}>{MART_STORE_LABEL[s]}</option>)}</Select>
          </label>
        )}
        <label className="text-xs font-medium text-slate-600">Category
          <Select value={f.category} onChange={(e) => set({ category: e.target.value })} className="mt-1 min-w-[170px]"><option value="">All categories</option>{cats.map((c) => <option key={c.name}>{c.name}</option>)}</Select>
        </label>
        <label className="text-xs font-medium text-slate-600">Min ₹
          <Input type="number" min={0} inputMode="numeric" defaultValue={f.min} onBlur={(e) => set({ min: e.target.value })} className="mt-1 w-24" />
        </label>
        <label className="text-xs font-medium text-slate-600">Max ₹
          <Input type="number" min={0} inputMode="numeric" defaultValue={f.max} onBlur={(e) => set({ max: e.target.value })} className="mt-1 w-24" />
        </label>
        <label className="text-xs font-medium text-slate-600">Sort by
          <Select value={f.sort} onChange={(e) => set({ sort: e.target.value })} className="mt-1 min-w-[160px]">{SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
        </label>
        <label className="mb-2 flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={f.inStock === '1'} onChange={(e) => set({ inStock: e.target.checked ? '1' : '' })} className="h-4 w-4 rounded border-slate-300 text-orange focus:ring-orange" /> In stock only
        </label>
      </div>
      {r.isLoading ? <LoadingBlock rows={6} /> : r.error ? <ErrorState error={r.error} onRetry={() => r.refetch()} /> : !r.data!.items.length ? (
        <EmptyState title="No products match" description="Try another word, or clear the filters." action={<Button variant="secondary" onClick={() => router.replace(path)}>Clear filters</Button>} />
      ) : (
        <>
          <p className="text-sm text-slate-500" aria-live="polite">{r.data!.total} product{r.data!.total === 1 ? '' : 's'}{f.q ? ` for “${f.q}”` : ''}</p>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 [&>*]:min-w-0">{r.data!.items.map((p) => <ProductTile key={p.id} p={p} compare={compare} />)}</div>
          {pages > 1 && (
            <nav aria-label="Pages" className="flex items-center justify-center gap-3">
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => set({ page: String(page - 1) })}>Previous</Button>
              <span className="text-sm text-slate-600">Page {page} of {pages}</span>
              <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => set({ page: String(page + 1) })}>Next</Button>
            </nav>
          )}
        </>
      )}
      <CompareBar compare={compare} />
    </div>
  );
}
