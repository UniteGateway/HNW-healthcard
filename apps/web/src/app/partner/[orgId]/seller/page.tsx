'use client';
import Link from 'next/link';
import { AlertTriangle, ClipboardCheck, IndianRupee, MessageSquareReply, Package, PackageX, ShoppingBag, Star, Truck } from 'lucide-react';
import { Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Notice, Stat, Table, Td } from '@hnw/ui';
import { ago, formatINR } from '@/lib/format';
import { GlassStat, IMG, WelcomeBanner } from '@/components/visuals';
import { LinkButton } from '@/components/link-button';
import { OrderBadge } from '@/components/mart-ui';
import { useOrg } from '../org-context';
import { SellerTabs, pct, useSellerOverview } from './shared';

export default function SellerOverviewPage() {
  const { org } = useOrg();
  const q = useSellerOverview(org.id);
  const base = `/partner/${org.id}/seller`;
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data!;
  const k = d.queues;
  return (
    <div className="space-y-6">
      <WelcomeBanner image={IMG.hnwmart} eyebrow="HNWmart seller" title={d.org.displayName} description={`HNW commission ${pct(d.org.commissionBps)} · ${d.org.ratingCount ? `${d.org.ratingAvg.toFixed(1)}★ from ${d.org.ratingCount} reviews` : 'No reviews yet'}`}
        actions={<>{k.toAccept > 0 && <LinkButton href={`${base}/orders`} variant="accent">Accept {k.toAccept} new order{k.toAccept === 1 ? '' : 's'}</LinkButton>}<Link href={`${base}/products/new`} className="inline-flex h-10 items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-medium text-white ring-1 ring-white/25 hover:bg-white/20">Add a product</Link></>}
        aside={<div className="flex flex-wrap gap-3"><GlassStat label="Sales, 30 days" value={formatINR(d.sales30Paise)} /><GlassStat label="Orders, 30 days" value={d.orders30} /><GlassStat label="Live products" value={d.products} /></div>} />
      <SellerTabs orgId={org.id} />
      {!d.live && <Notice tone="warning" title="Your store isn’t live yet">Members can’t see your products until HNW verifies your business and GST registration.{d.problems.length > 0 && ` Outstanding: ${d.problems.join('; ')}.`} <Link href={`/partner/${org.id}/verification`} className="font-semibold underline">Finish verification</Link></Notice>}
      {d.live && !d.fssai && <Notice tone="info">Add a verified FSSAI licence under <Link href={`/partner/${org.id}/verification`} className="underline">Verification</Link> to sell food and nutrition products.</Notice>}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat icon={<ClipboardCheck />} label="New orders to accept" value={k.toAccept} tone={k.toAccept ? 'alert' : 'default'} accent="orange" />
        <Stat icon={<Package />} label="To pack" value={k.toPack} accent="gold" />
        <Stat icon={<Truck />} label="Ready to ship" value={k.toShip} hint={`${k.inTransit} in transit`} />
        <Stat icon={<PackageX />} label="Return requests" value={k.returnsOpen} tone={k.returnsOpen ? 'alert' : 'default'} />
        <Stat icon={<IndianRupee />} label="Awaiting payout" value={formatINR(d.awaitingSettlementPaise)} hint="Paid after the return window" accent="green" />
        <Stat icon={<ShoppingBag />} label="Live products" value={d.products} />
        <Stat icon={<Star />} label="Store rating" value={d.org.ratingCount ? d.org.ratingAvg.toFixed(1) : '—'} hint={`${d.org.ratingCount} reviews`} accent="gold" />
        <Stat icon={<MessageSquareReply />} label="Reviews to reply" value={k.reviewsToReply} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <Card><CardHeader title="Recent orders" action={<Link href={`${base}/orders`} className="text-sm text-orange-600 hover:underline">All orders</Link>} /><CardBody className="p-0">
          {!d.recent.length ? <div className="p-5"><EmptyState title="No orders yet" description="Orders appear here as soon as a member buys." /></div> : (
            <Table head={['Order', 'City', 'Status', 'Value']}>{d.recent.map((o) => <tr key={o.id}><Td><Link href={`${base}/orders/${o.id}`} className="font-medium text-navy underline">{o.code}</Link><p className="text-xs text-slate-500">{ago(o.createdAt)} · {o.items} item{o.items === 1 ? '' : 's'}</p></Td><Td>{o.city ?? '—'}</Td><Td><OrderBadge status={o.status} /></Td><Td>{formatINR(o.totalPaise)}</Td></tr>)}</Table>
          )}
        </CardBody></Card>
        <Card><CardHeader title="Low stock" description="Products with 5 or fewer units" action={<Link href={`${base}/inventory`} className="text-sm text-orange-600 hover:underline">Inventory</Link>} /><CardBody>
          {!d.lowStock.length ? <p className="text-sm text-slate-600">All products are well stocked.</p> : <ul className="space-y-2">{d.lowStock.map((p) => <li key={p.id} className="flex items-center justify-between gap-2 text-sm"><Link href={`${base}/products/${p.id}`} className="truncate text-navy hover:underline">{p.name}</Link><span className={p.stock === 0 ? 'inline-flex items-center gap-1 font-semibold text-rose-700' : 'font-medium text-amber-700'}>{p.stock === 0 && <AlertTriangle className="h-4 w-4" />}{p.stock} left</span></li>)}</ul>}
        </CardBody></Card>
      </div>
    </div>
  );
}
