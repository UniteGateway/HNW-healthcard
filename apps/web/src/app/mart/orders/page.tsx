'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Package } from 'lucide-react';
import { Card, CardBody, EmptyState, ErrorState, LoadingBlock, Tabs } from '@hnw/ui';
import { RequireAuth } from '@/lib/session';
import { fmtDate, formatINR } from '@/lib/format';
import { useMartOrders } from '@/lib/mart';
import { MART_ACTIVE } from '@hnw/validation';
import { LinkButton } from '@/components/link-button';
import { MartShell, MartProgress, OrderBadge } from '@/components/mart-ui';

function Inner() {
  const q = useMartOrders();
  const [tab, setTab] = useState('active');
  if (q.isLoading) return <LoadingBlock rows={5} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const all = q.data!;
  const list = all.filter((o) => (tab === 'active' ? (MART_ACTIVE as readonly string[]).includes(o.status) : tab === 'delivered' ? o.status === 'DELIVERED' : tab === 'closed' ? ['CANCELLED', 'REJECTED'].includes(o.status) : true));
  return (
    <div className="space-y-4">
      <Tabs value={tab} onChange={setTab} items={[{ value: 'active', label: `In progress (${all.filter((o) => (MART_ACTIVE as readonly string[]).includes(o.status)).length})` }, { value: 'delivered', label: 'Delivered' }, { value: 'closed', label: 'Cancelled' }, { value: 'all', label: 'All' }]} />
      {!list.length ? <EmptyState icon={<Package className="h-8 w-8" />} title="No orders here" description="Orders you place on HNWmart appear here." action={<LinkButton href="/mart" variant="accent">Shop now</LinkButton>} /> : list.map((o) => (
        <Card key={o.id}><CardBody className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div><p className="font-medium text-navy">{o.seller.displayName}</p><p className="text-xs text-slate-500">Order {o.code} · {fmtDate(o.createdAt)}</p></div>
            <div className="text-right"><OrderBadge status={o.status} /><p className="mt-1 text-sm font-semibold">{formatINR(o.totalPaise)}</p></div>
          </div>
          <p className="text-sm text-slate-600">{o.items.map((i) => `${i.qty} × ${i.name}`).join(' · ')}</p>
          <MartProgress o={o} />
          <div className="flex flex-wrap gap-4 text-sm">
            <Link href={`/mart/tracking?order=${o.id}`} className="font-medium text-orange-600 hover:underline">Track & details</Link>
            {o.status === 'DELIVERED' && o.items.some((i) => !i.reviewed) && <Link href="/mart/reviews" className="text-slate-600 hover:underline">Write a review</Link>}
            {o.items.some((i) => i.canReturn) && <Link href={`/mart/returns?order=${o.id}`} className="text-slate-600 hover:underline">Return an item</Link>}
            {o.refundedPaise > 0 && <span className="text-emerald-700">Refunded {formatINR(o.refundedPaise)}</span>}
          </div>
        </CardBody></Card>
      ))}
    </div>
  );
}

export default function Orders() {
  return <MartShell title="My orders" description="Every HNWmart parcel, from placed to delivered."><RequireAuth>{() => <Inner />}</RequireAuth></MartShell>;
}
