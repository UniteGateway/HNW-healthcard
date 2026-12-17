'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Package } from 'lucide-react';
import { EmptyState, ErrorState, LoadingBlock, Tabs, buttonClass } from '@hnw/ui';
import { PHARMACY_ACTIVE } from '@hnw/validation';
import { RequireAuth } from '@/lib/session';
import { fmtDate, formatINR } from '@/lib/format';
import { useMyOrders } from '@/lib/pharmacy';
import { OrderBadge, PharmacyShell, RxReviewBadge } from '@/components/pharmacy-ui';

function List() {
  const q = useMyOrders(true);
  const [tab, setTab] = useState<'all' | 'active' | 'done'>('all');
  if (q.isLoading) return <LoadingBlock rows={5} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const all = q.data!;
  const rows = all.filter((o) => tab === 'all' || (tab === 'active') === PHARMACY_ACTIVE.includes(o.status));
  return (
    <div className="space-y-4">
      <Tabs value={tab} onChange={setTab} items={[{ value: 'all', label: 'All', count: all.length }, { value: 'active', label: 'In progress', count: all.filter((o) => PHARMACY_ACTIVE.includes(o.status)).length }, { value: 'done', label: 'Completed & cancelled' }]} />
      {!rows.length ? <EmptyState icon={<Package className="h-8 w-8" />} title="No orders here" description="Your medicine orders appear here." action={<Link href="/pharmacy/medicine-search" className={buttonClass({ variant: 'accent' })}>Search medicines</Link>} /> : (
        <div className="space-y-3">
          {rows.map((o) => (
            <Link key={o.id} href={`/pharmacy/delivery-tracking?order=${o.id}`} className="flex flex-wrap items-center gap-4 rounded-3xl bg-white p-5 shadow-card ring-1 ring-navy-100/60 transition hover:shadow-lift">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-orange-50 text-orange-600"><Package className="h-5 w-5" /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-navy">{o.code} · {o.org.displayName}</span>
                <span className="block truncate text-sm text-slate-600">{o.items.join(', ')}</span>
                <span className="text-xs text-slate-500">{fmtDate(o.createdAt)} · {o.mode === 'STORE_PICKUP' ? 'Store pickup' : 'Home delivery'}{o.isDemo ? ' · Sample' : ''}</span>
              </span>
              <span className="flex flex-col items-end gap-1"><span className="font-semibold text-navy">{formatINR(o.totalPaise)}</span><span className="flex flex-wrap justify-end gap-1"><OrderBadge status={o.status} /><RxReviewBadge status={o.rxStatus} /></span>{o.refundedPaise > 0 && <span className="text-xs text-emerald-700">{formatINR(o.refundedPaise)} refunded</span>}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
export default function OrderHistory() {
  return <PharmacyShell title="My medicine orders" description="Track, reorder or return within 7 days of delivery."><RequireAuth>{() => <List />}</RequireAuth></PharmacyShell>;
}
