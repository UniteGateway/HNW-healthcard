'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ClipboardList } from 'lucide-react';
import { EmptyState, ErrorState, LoadingBlock, Table, Td, cn } from '@hnw/ui';
import type { MartOrderStatus } from '@hnw/validation';
import { api } from '@/lib/api';
import { ago, formatINR } from '@/lib/format';
import type { MartOrder } from '@/lib/mart';
import { OrderBadge } from '@/components/mart-ui';

export interface SellerOverview {
  org: { id: string; displayName: string; verificationStatus: string; ratingAvg: number; ratingCount: number; commissionBps: number; isDemo: boolean };
  live: boolean; problems: string[]; fssai: boolean;
  queues: { toAccept: number; toPack: number; toShip: number; inTransit: number; returnsOpen: number; reviewsToReply: number };
  sales30Paise: number; orders30: number; products: number;
  lowStock: Array<{ id: string; name: string; stock: number; unit: string }>;
  awaitingSettlementPaise: number;
  recent: Array<{ id: string; code: string; status: MartOrderStatus; totalPaise: number; items: number; createdAt: string; city: string | null }>;
}
export interface SellerProduct {
  id: string; slug: string; name: string; brand: string; category: string; store: string; food: boolean; description: string; highlights: string[]; attributes: Array<{ key: string; value: string }>;
  unit: string; mrpPaise: number; pricePaise: number; gstRateBps: number; hsnCode: string; returnDays: number; subscribeBps: number; stock: number; shelfLifeMonths: number | null;
  imageFileId: string | null; imageKey: string | null; active: boolean; takenDownAt: string | null; takedownReason: string | null; ratingAvg: number; ratingCount: number; soldCount: number; isDemo: boolean; updatedAt: string;
}

export const sellerKey = (orgId: string, ...rest: string[]) => ['seller-ws', orgId, ...rest];
export const useSellerOverview = (orgId: string) => useQuery({ queryKey: sellerKey(orgId, 'overview'), queryFn: () => api<SellerOverview>(`/orgs/${orgId}/mart/overview`) });
export const pct = (bps: number) => `${(bps / 100).toFixed(bps % 100 ? 1 : 0)}%`;

export function SellerTabs({ orgId }: { orgId: string }) {
  const path = usePathname();
  const ov = useSellerOverview(orgId).data;
  const base = `/partner/${orgId}/seller`;
  const k = ov?.queues;
  const items: Array<[string, string, number?]> = [
    [base, 'Overview'],
    [`${base}/orders`, 'Orders', k ? k.toAccept + k.toPack : undefined],
    [`${base}/shipping`, 'Shipping', k?.toShip],
    [`${base}/catalogue`, 'Catalogue'],
    [`${base}/inventory`, 'Inventory', ov?.lowStock.filter((l) => l.stock === 0).length],
    [`${base}/returns`, 'Returns', k?.returnsOpen],
    [`${base}/promotions`, 'Promotions'],
    [`${base}/settlements`, 'Payouts'],
    [`${base}/analytics`, 'Analytics'],
    [`${base}/reviews`, 'Reviews', k?.reviewsToReply],
    [`${base}/support`, 'Help'],
    [`${base}/settings`, 'Store settings'],
  ];
  return (
    <nav aria-label="Seller" className="mb-5 flex gap-1 overflow-x-auto rounded-full bg-navy-50 p-1">
      {items.map(([href, label, n]) => {
        const active = href === base ? path === base : path.startsWith(href) || (href.endsWith('/catalogue') && path.startsWith(`${base}/products`));
        return <Link key={href} href={href} aria-current={active ? 'page' : undefined} className={cn('flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium transition', active ? 'bg-white text-navy shadow-sm' : 'text-slate-600 hover:text-navy')}>{label}{!!n && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-orange px-1 text-[11px] font-bold text-white">{n}</span>}</Link>;
      })}
    </nav>
  );
}

export function SellerOrderTable({ orgId, queue, status, empty }: { orgId: string; queue?: string; status?: string; empty: string }) {
  const q = useQuery({ queryKey: sellerKey(orgId, 'orders', queue ?? '', status ?? ''), queryFn: () => api<MartOrder[]>(`/orgs/${orgId}/mart/orders?${queue ? `queue=${queue}` : status ? `status=${status}` : ''}`), refetchInterval: 30_000 });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data!.length) return <EmptyState icon={<ClipboardList className="h-8 w-8" />} title="Nothing here" description={empty} />;
  return (
    <Table head={['Order', 'Ship to', 'Items', 'Status', 'Value']}>
      {q.data!.map((o) => (
        <tr key={o.id}>
          <Td><Link href={`/partner/${orgId}/seller/orders/${o.id}`} className="font-semibold text-navy underline">{o.code}</Link><p className="text-xs text-slate-500">{ago(o.createdAt)}{o.isDemo ? ' · sample' : ''}</p></Td>
          <Td>{o.city ?? '—'}{o.pincode && <p className="text-xs text-slate-500">PIN {o.pincode}</p>}</Td>
          <Td><p className="max-w-[280px] truncate">{o.items.map((i) => `${i.qty} × ${i.name}`).join(', ')}</p></Td>
          <Td><OrderBadge status={o.status} /></Td>
          <Td className="font-medium">{formatINR(o.goodsPaise - o.sellerCouponPaise + o.shippingPaise)}</Td>
        </tr>
      ))}
    </Table>
  );
}
