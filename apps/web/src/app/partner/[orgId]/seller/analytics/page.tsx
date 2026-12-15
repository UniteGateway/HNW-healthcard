'use client';
import { useQuery } from '@tanstack/react-query';
import { Card, CardBody, CardHeader, ErrorState, LoadingBlock, PageHeader, Stat, Table, Td } from '@hnw/ui';
import { MART_RETURN_REASON_LABEL, type MartReturnReason } from '@hnw/validation';
import { api } from '@/lib/api';
import { formatINR } from '@/lib/format';
import { CountChart, RevenueChart } from '@/components/charts';
import { useOrg } from '../../org-context';
import { SellerTabs, sellerKey } from '../shared';

interface A { monthly: Array<{ month: string; orders: number; salesRupees: number }>; topProducts: Array<{ productId: string; name: string; units: number; salesPaise: number }>; ratings: Array<{ rating: number; count: number }>; byState: Array<{ state: string; orders: number }>; cancelRate: number; wishlistAdds: number; returnsByReason: Array<{ reason: MartReturnReason; count: number }> }

export default function SellerAnalytics() {
  const { org } = useOrg();
  const q = useQuery({ queryKey: sellerKey(org.id, 'analytics'), queryFn: () => api<A>(`/orgs/${org.id}/mart/analytics`) });
  if (q.isLoading) return <LoadingBlock rows={8} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const a = q.data!;
  const sales = a.monthly.reduce((s, m) => s + m.salesRupees, 0);
  const orders = a.monthly.reduce((s, m) => s + m.orders, 0);
  const totalRatings = a.ratings.reduce((s, r) => s + r.count, 0);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="HNWmart seller" title="Analytics" description="Last six months. Figures exclude cancelled and declined orders." />
      <SellerTabs orgId={org.id} />
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="Sales" value={formatINR(sales * 100)} accent="gold" />
        <Stat label="Orders" value={orders} />
        <Stat label="Cancelled or declined" value={`${a.cancelRate}%`} tone={a.cancelRate > 10 ? 'alert' : 'default'} />
        <Stat label="Saved to wishlists" value={a.wishlistAdds} accent="orange" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <Card><CardHeader title="Sales by month" /><CardBody><RevenueChart data={a.monthly.map((m) => ({ month: m.month, revenuePaise: m.salesRupees * 100 }))} /></CardBody></Card>
        <Card><CardHeader title="Orders by month" /><CardBody><CountChart data={a.monthly} dataKey="orders" label="Orders by month" /></CardBody></Card>
      </div>
      <div className="grid gap-6 lg:grid-cols-3 [&>*]:min-w-0">
        <Card className="lg:col-span-2"><CardHeader title="Best sellers" /><CardBody className="p-0"><Table head={['Product', 'Units', 'Sales']}>{a.topProducts.map((p) => <tr key={p.productId}><Td>{p.name}</Td><Td>{p.units}</Td><Td>{formatINR(p.salesPaise)}</Td></tr>)}</Table></CardBody></Card>
        <Card><CardHeader title="Ratings" description={`${totalRatings} reviews`} /><CardBody className="space-y-2">{a.ratings.map((r) => <div key={r.rating} className="flex items-center gap-2 text-sm"><span className="w-6">{r.rating}★</span><div className="h-2 flex-1 overflow-hidden rounded-full bg-navy-50"><div className="h-full rounded-full bg-gold" style={{ width: `${totalRatings ? (r.count / totalRatings) * 100 : 0}%` }} /></div><span className="w-8 text-right text-slate-600">{r.count}</span></div>)}</CardBody></Card>
      </div>
      <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <Card><CardHeader title="Where orders go" /><CardBody className="p-0"><Table head={['State', 'Orders']}>{a.byState.map((s) => <tr key={s.state}><Td>{s.state}</Td><Td>{s.orders}</Td></tr>)}</Table></CardBody></Card>
        <Card><CardHeader title="Return reasons" /><CardBody>{!a.returnsByReason.length ? <p className="text-sm text-slate-600">No returns.</p> : <ul className="space-y-1 text-sm">{a.returnsByReason.map((r) => <li key={r.reason} className="flex justify-between"><span>{MART_RETURN_REASON_LABEL[r.reason]}</span><span className="font-medium">{r.count}</span></li>)}</ul>}</CardBody></Card>
      </div>
    </div>
  );
}
