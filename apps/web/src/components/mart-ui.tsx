'use client';
import Image from 'next/image';
import { STORE_IMAGE, sampleProductImage } from './visuals';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Apple, CheckCircle2, Circle, Dumbbell, GitCompare, Heart, Leaf, Package, ShoppingBag, Sparkles, Star, Truck } from 'lucide-react';
import { Badge, Button, cn } from '@hnw/ui';
import { MART_ORDER_STATUS_LABEL, MART_STORE_LABEL, MART_STORE_SLUG, type MartOrderStatus, type MartStore } from '@hnw/validation';
import { ApiError, api } from '@/lib/api';
import { useMe } from '@/lib/session';
import { formatINR, fmtDateTime } from '@/lib/format';
import { ORDER_TONE, compareIds, setCompareIds, useMartCart, type MartOrder, type ProductCard } from '@/lib/mart';

export const STORE_ICON: Record<MartStore, typeof Leaf> = { ORGANIC: Leaf, NUTRITION: Apple, FITNESS: Dumbbell, EVERYDAY: Sparkles };
export const STORE_TINT: Record<MartStore, string> = {
  ORGANIC: 'from-emerald-50 via-lime-50 to-amber-50 text-emerald-700',
  NUTRITION: 'from-orange-50 via-amber-50 to-rose-50 text-orange-700',
  FITNESS: 'from-sky-50 via-indigo-50 to-violet-50 text-indigo-700',
  EVERYDAY: 'from-slate-50 via-navy-50 to-sky-50 text-navy',
};
export const STORE_BLURB: Record<MartStore, string> = {
  ORGANIC: 'Staples, snacks and natural care from small producers.',
  NUTRITION: 'Protein, healthy snacks, teas and superfoods.',
  FITNESS: 'Home gym, yoga and activewear.',
  EVERYDAY: 'Home, hygiene and baby care.',
};
export const storeHref = (s: MartStore) => (s === 'EVERYDAY' ? '/mart/listings?store=EVERYDAY' : `/mart/${MART_STORE_SLUG[s]}`);

const NAV: Array<[string, string]> = [
  ['/mart', 'Home'],
  ['/mart/categories', 'Categories'],
  ['/mart/search', 'Search'],
  ['/mart/coupons', 'Coupons'],
  ['/mart/orders', 'Orders'],
  ['/mart/subscriptions', 'Subscriptions'],
  ['/mart/support', 'Help'],
];

export function MartNav() {
  const path = usePathname();
  const me = useMe().data;
  const cart = useMartCart(!!me);
  const n = cart.data?.items.reduce((s, l) => s + l.qty, 0) ?? 0;
  return (
    <div className="flex items-center gap-2">
      <nav aria-label="HNWmart" className="flex min-w-0 flex-1 gap-1 overflow-x-auto rounded-full bg-navy-50 p-1">
        {NAV.map(([href, label]) => {
          const active = href === '/mart' ? path === href : path.startsWith(href);
          return <Link key={href} href={href} aria-current={active ? 'page' : undefined} className={cn('shrink-0 rounded-full px-4 py-2 text-sm font-medium transition', active ? 'bg-white text-navy shadow-sm' : 'text-slate-600 hover:text-navy')}>{label}</Link>;
        })}
      </nav>
      <Link href="/mart/wishlist" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white text-navy shadow-card ring-1 ring-navy-100 hover:text-orange" aria-label="Wishlist"><Heart className="h-5 w-5" /></Link>
      <Link href="/mart/cart" className="relative grid h-11 w-11 shrink-0 place-items-center rounded-full bg-orange text-white shadow-card hover:bg-orange-600" aria-label={`Cart, ${n} item${n === 1 ? '' : 's'}`}>
        <ShoppingBag className="h-5 w-5" />
        {n > 0 && <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-navy px-1 text-[11px] font-bold">{n}</span>}
      </Link>
    </div>
  );
}

export function MartShell({ title, eyebrow = 'HNWmart', description, children, actions }: { title: ReactNode; eyebrow?: ReactNode; description?: ReactNode; children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <MartNav />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-orange-600">{eyebrow}</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-navy">{title}</h1>
          {description && <p className="mt-2 max-w-2xl text-slate-600">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </div>
  );
}

/** A seller's photo when uploaded; otherwise a calm category tile (no stock photo pretending to be the product). */
export function ProductImage({ p, className, big }: { p: Pick<ProductCard, 'id' | 'imageFileId' | 'store' | 'brand' | 'name'> & { category?: string }; className?: string; big?: boolean }) {
  if (p.imageFileId) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={`/api/mart/images/${p.id}`} alt={p.name} className={cn('aspect-square w-full rounded-2xl bg-white object-cover', className)} />;
  }
  return (
    <div className={cn('relative aspect-square w-full overflow-hidden rounded-2xl bg-soft', className)}>
      <Image src={sampleProductImage(p.id, p.category, p.store)} alt={`${p.name}: sample image, not the actual product`} fill sizes={big ? '(min-width: 1024px) 40vw, 90vw' : '(min-width: 1024px) 20vw, 45vw'} className="object-cover" />
      <span className={cn('absolute bottom-2 left-2 rounded-full bg-white/90 font-semibold uppercase tracking-wider text-navy shadow-sm', big ? 'px-3 py-1 text-xs' : 'px-2 py-0.5 text-[9px]')}>Sample image</span>
    </div>
  );
}

export function Stars({ value, count, size = 'sm' }: { value: number; count?: number; size?: 'sm' | 'md' }) {
  if (!count) return <span className="text-xs text-slate-400">No reviews yet</span>;
  return (
    <span className="inline-flex items-center gap-1 text-xs text-slate-600" aria-label={`${value.toFixed(1)} out of 5 from ${count} review${count === 1 ? '' : 's'}`}>
      <span className="inline-flex">{[1, 2, 3, 4, 5].map((i) => <Star key={i} className={cn(size === 'md' ? 'h-4 w-4' : 'h-3.5 w-3.5', i <= Math.round(value) ? 'fill-gold text-gold' : 'text-slate-300')} aria-hidden />)}</span>
      <span className="font-medium text-navy">{value.toFixed(1)}</span>
      <span>({count})</span>
    </span>
  );
}

export const OrderBadge = ({ status }: { status: MartOrderStatus }) => <Badge tone={ORDER_TONE[status]}>{MART_ORDER_STATUS_LABEL[status]}</Badge>;

export function Price({ price, mrp, size = 'md' }: { price: number; mrp: number; size?: 'sm' | 'md' | 'lg' }) {
  const off = mrp > price ? Math.round(((mrp - price) * 100) / mrp) : 0;
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2">
      <span className={cn('font-semibold text-navy', size === 'lg' ? 'text-3xl' : size === 'md' ? 'text-lg' : 'text-base')}>{formatINR(price)}</span>
      {off > 0 && <><span className="text-xs text-slate-400 line-through">{formatINR(mrp)}</span><span className="text-xs font-semibold text-emerald-700">{off}% off</span></>}
    </span>
  );
}

export function useCompare() {
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => {
    const sync = () => setIds(compareIds());
    sync();
    window.addEventListener('hnw-compare', sync);
    return () => window.removeEventListener('hnw-compare', sync);
  }, []);
  const toggle = (id: string) => setCompareIds(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id].slice(-4));
  return { ids, toggle, clear: () => setCompareIds([]) };
}

export function WishButton({ productId, wished: initial, className }: { productId: string; wished?: boolean; className?: string }) {
  const me = useMe().data;
  const router = useRouter();
  const path = usePathname();
  const qc = useQueryClient();
  const [on, setOn] = useState(!!initial);
  useEffect(() => setOn(!!initial), [initial]);
  const m = useMutation({
    mutationFn: (add: boolean) => (add ? api('/mart/wishlist', { body: { productId } }) : api(`/mart/wishlist/${productId}`, { method: 'DELETE' })),
    onSuccess: (_d, add) => { setOn(add); qc.invalidateQueries({ queryKey: ['mart', 'wishlist'] }); },
  });
  return (
    <button type="button" aria-pressed={on} aria-label={on ? 'Remove from wishlist' : 'Save to wishlist'} disabled={m.isPending}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); if (!me) router.push(`/login?next=${encodeURIComponent(path)}`); else m.mutate(!on); }}
      className={cn('grid h-9 w-9 place-items-center rounded-full bg-white/90 text-slate-500 shadow-sm ring-1 ring-navy-100 transition hover:text-rose-600', on && 'text-rose-600', className)}>
      <Heart className={cn('h-4 w-4', on && 'fill-rose-600')} />
    </button>
  );
}

export function AddToCartButton({ productId, qty = 1, subscribe, disabled, label = 'Add to cart', size = 'md', className }: { productId: string; qty?: number; subscribe?: boolean; disabled?: boolean; label?: string; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const me = useMe().data;
  const router = useRouter();
  const path = usePathname();
  const qc = useQueryClient();
  const [done, setDone] = useState(false);
  const m = useMutation({
    mutationFn: () => api('/mart/cart', { body: { productId, qty, subscribe } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['mart', 'cart'] }); setDone(true); setTimeout(() => setDone(false), 2500); },
  });
  return (
    <div className={className}>
      <Button size={size} variant={done ? 'secondary' : 'accent'} className="w-full" disabled={disabled || m.isPending} onClick={() => (me ? m.mutate() : router.push(`/login?next=${encodeURIComponent(path)}`))}>
        {done ? <><CheckCircle2 className="h-4 w-4" /> Added</> : <><ShoppingBag className="h-4 w-4" /> {label}</>}
      </Button>
      {m.error && <p role="alert" className="mt-1 text-xs text-rose-700">{m.error instanceof ApiError ? m.error.message : 'Could not add to cart'}</p>}
    </div>
  );
}

export function ProductTile({ p, compare }: { p: ProductCard; compare?: ReturnType<typeof useCompare> }) {
  const inCompare = compare?.ids.includes(p.id);
  return (
    <div className="group relative flex flex-col rounded-3xl bg-white p-3 shadow-card ring-1 ring-navy-100/60 transition hover:-translate-y-0.5 hover:shadow-lift">
      <Link href={`/mart/product-details?id=${p.id}`} className="flex flex-1 flex-col focus:outline-none">
        <div className="relative">
          <ProductImage p={p} />
          {p.offPct > 0 && <span className="absolute left-2 top-2 rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white">{p.offPct}% off</span>}
          {!p.inStock && <span className="absolute inset-0 grid place-items-center rounded-2xl bg-white/70 text-sm font-semibold text-slate-600">Out of stock</span>}
        </div>
        <p className="mt-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{p.brand}</p>
        <p className="line-clamp-2 font-medium text-navy group-hover:text-orange-600">{p.name}</p>
        <p className="text-xs text-slate-500">{p.unit}</p>
        <div className="mt-1"><Stars value={p.ratingAvg} count={p.ratingCount} /></div>
        <div className="mt-auto pt-2"><Price price={p.pricePaise} mrp={p.mrpPaise} size="sm" /></div>
        {p.lowStock && <p className="text-[11px] font-medium text-orange-700">Only {p.stock} left</p>}
        {p.isDemo && <p className="mt-1 text-[10px] text-slate-400">Sample listing</p>}
      </Link>
      <WishButton productId={p.id} className="absolute right-5 top-5" />
      {compare && (
        <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs text-slate-600">
          <input type="checkbox" checked={!!inCompare} onChange={() => compare.toggle(p.id)} className="h-4 w-4 rounded border-slate-300 text-orange focus:ring-orange" />
          <GitCompare className="h-3.5 w-3.5" aria-hidden /> Compare
        </label>
      )}
    </div>
  );
}

export function CompareBar({ compare }: { compare: ReturnType<typeof useCompare> }) {
  if (compare.ids.length < 1) return null;
  return (
    <div className="sticky bottom-4 z-20 mx-auto flex max-w-xl items-center justify-between gap-3 rounded-full bg-navy px-5 py-3 text-white shadow-lift">
      <span className="text-sm">{compare.ids.length} of 4 selected to compare</span>
      <span className="flex gap-2">
        <button type="button" onClick={compare.clear} className="rounded-full px-3 py-1.5 text-sm text-white/80 hover:text-white">Clear</button>
        <Link href={`/mart/comparison?ids=${compare.ids.join(',')}`} className="rounded-full bg-orange px-4 py-1.5 text-sm font-semibold hover:bg-orange-600">Compare</Link>
      </span>
    </div>
  );
}

const STEPS: Array<{ label: string; at: (o: MartOrder) => string | null }> = [
  { label: 'Placed & paid', at: (o) => o.createdAt },
  { label: 'Accepted', at: (o) => o.acceptedAt },
  { label: 'Packed', at: (o) => o.packedAt },
  { label: 'Shipped', at: (o) => o.shippedAt },
  { label: 'Delivered', at: (o) => o.deliveredAt },
];
export function MartProgress({ o }: { o: MartOrder }) {
  if (o.status === 'CANCELLED' || o.status === 'REJECTED') return null;
  return (
    <ol className="grid grid-cols-5 gap-1" aria-label="Order progress">
      {STEPS.map((s, i) => {
        const at = s.at(o);
        const current = !at && (i === 0 || STEPS[i - 1].at(o));
        return (
          <li key={s.label} className="flex flex-col items-center text-center">
            <span className={cn('grid h-9 w-9 place-items-center rounded-full', at ? 'bg-emerald-600 text-white' : current ? 'bg-orange-50 text-orange-600 ring-2 ring-orange' : 'bg-slate-100 text-slate-400')}>
              {at ? <CheckCircle2 className="h-5 w-5" /> : i === 3 ? <Truck className="h-4 w-4" /> : <Circle className="h-4 w-4" />}
            </span>
            <span className={cn('mt-2 text-xs font-medium', at ? 'text-navy' : 'text-slate-500')}>{s.label}</span>
            {at && <span className="text-[10px] text-slate-400">{fmtDateTime(at)}</span>}
          </li>
        );
      })}
    </ol>
  );
}

export function MartTimeline({ events }: { events: MartOrder['events'] }) {
  return (
    <ol className="space-y-3 border-l-2 border-navy-100 pl-4">
      {[...events].reverse().map((e) => (
        <li key={e.id} className="relative">
          <span className="absolute -left-[22px] top-1.5 h-2.5 w-2.5 rounded-full bg-orange" aria-hidden />
          <p className="text-sm font-medium text-navy">{e.label}</p>
          {e.note && <p className="text-xs text-slate-600">{e.note}</p>}
          <p className="text-[11px] text-slate-400">{fmtDateTime(e.at)}</p>
        </li>
      ))}
    </ol>
  );
}

export function MoneyRows({ rows, total, totalLabel = 'Total' }: { rows: Array<[string, number, ('minus' | 'plus')?]>; total: number; totalLabel?: string }) {
  return (
    <dl className="space-y-2 text-sm">
      {rows.filter(([, v]) => v !== 0).map(([k, v, sign]) => (
        <div key={k} className="flex justify-between gap-3"><dt className="text-slate-600">{k}</dt><dd className={cn('tabular-nums', sign === 'minus' ? 'text-emerald-700' : 'text-navy')}>{sign === 'minus' ? '− ' : ''}{formatINR(v)}</dd></div>
      ))}
      <div className="flex justify-between gap-3 border-t border-navy-100 pt-2 text-base font-semibold text-navy"><dt>{totalLabel}</dt><dd className="tabular-nums">{formatINR(total)}</dd></div>
    </dl>
  );
}

export function StoreTile({ store, products }: { store: MartStore; products: number }) {
  const Icon = STORE_ICON[store];
  return (
    <Link href={storeHref(store)} className="group relative isolate flex min-h-[200px] flex-col justify-end overflow-hidden rounded-3xl p-5 text-white shadow-card ring-1 ring-navy-100/60 transition hover:-translate-y-0.5 hover:shadow-lift">
      <Image src={STORE_IMAGE[store]} alt="" fill sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw" className="-z-20 object-cover transition duration-500 group-hover:scale-105" />
      <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-navy-900/90 via-navy-900/45 to-navy-900/5" />
      <span className="absolute left-5 top-5 grid h-11 w-11 place-items-center rounded-2xl bg-white/90 text-navy shadow-sm"><Icon className="h-5 w-5" aria-hidden /></span>
      <span>
        <span className="block text-lg font-semibold">{MART_STORE_LABEL[store]}</span>
        <span className="block text-sm text-white/85">{STORE_BLURB[store]}</span>
        <span className="mt-1 block text-xs font-medium text-gold">{products} products</span>
      </span>
    </Link>
  );
}

export function MartTrust() {
  return (
    <div className="grid gap-3 rounded-3xl bg-white p-5 text-sm text-slate-600 shadow-card ring-1 ring-navy-100/60 sm:grid-cols-3">
      <p><span className="font-semibold text-navy">Verified sellers.</span> Every seller’s business and GST registration is checked. Food sellers also need an FSSAI licence.</p>
      <p><span className="font-semibold text-navy">No miracle claims.</span> Listings may not claim to cure, treat or prevent disease. Medicines are sold only in the HNW Pharmacy.</p>
      <p><span className="font-semibold text-navy">Easy returns.</span> Damaged, wrong or expired items can be returned within 7 days. Other items follow the window shown on the product.</p>
    </div>
  );
}

export const TestModeNotice = () => <p className="text-xs text-slate-500">Payments run in test mode. No real money moves until HNW connects its payment provider.</p>;
