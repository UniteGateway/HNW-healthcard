'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ClipboardList } from 'lucide-react';
import { Badge, EmptyState, ErrorState, LoadingBlock, Table, Td, cn } from '@hnw/ui';
import type { DeliveryMode, DrugSchedule, PharmacyOrderStatus, RxReviewStatus } from '@hnw/validation';
import { api } from '@/lib/api';
import { ago, formatINR } from '@/lib/format';
import { OrderBadge, RxReviewBadge } from '@/components/pharmacy-ui';

export interface Overview {
  org: { id: string; displayName: string; city: string; verificationStatus: string; commissionBps: number; isDemo: boolean };
  profile: { homeDelivery: boolean; storePickup: boolean; servicePincodes: string[]; openingHours: string | null; deliveryEstimate: string | null } | null;
  queue: { rxPending: number; toAccept: number; toPack: number; toDispatch: number; onTheWay: number; returnsOpen: number; questionsOpen: number };
  sales30: { totalPaise: number; orders: number };
  products: number;
  lowStock: Array<{ productId: string; name: string; stock: number }>;
  expiring: Array<{ batchId: string; batchNo: string; name: string; expiresOn: string; qty: number; unsellable: boolean }>;
  iAmPharmacist: boolean;
  salesEnabled: boolean;
}
export interface StaffOrderRow { id: string; code: string; status: PharmacyOrderStatus; rxStatus: RxReviewStatus; mode: DeliveryMode; totalPaise: number; createdAt: string; pincode: string | null; maskedName: string; items: string[]; rxItems: number; riderName: string | null; isDemo: boolean }
export interface Product {
  id: string; pricePaise: number; mrpPaise: number; active: boolean; stock: number; onHand: number;
  medicine: { id: string; name: string; genericName: string; strength: string; form: string; packSize: string; manufacturer: string; schedule: DrugSchedule; category: string; mrpPaise: number };
  batches: Array<{ id: string; batchNo: string; expiresOn: string; qtyOnHand: number; purchasePricePaise: number | null; recalledAt: string | null; recallReason: string | null; expired: boolean; shortDated: boolean; expiringSoon: boolean }>;
}

export const useOverview = (orgId: string) => useQuery({ queryKey: ['pharmacy-ws', orgId, 'overview'], queryFn: () => api<Overview>(`/orgs/${orgId}/pharmacy/overview`) });

export function PharmacyTabs({ orgId }: { orgId: string }) {
  const path = usePathname();
  const ov = useOverview(orgId).data;
  const base = `/partner/${orgId}/pharmacy`;
  const items: Array<[string, string, number?]> = [
    [base, 'Overview'],
    [`${base}/prescriptions`, 'Prescriptions', ov?.queue.rxPending],
    [`${base}/orders`, 'Orders', ov?.queue.toAccept],
    [`${base}/fulfillment`, 'Packing', ov?.queue.toPack],
    [`${base}/delivery`, 'Delivery', ov?.queue.toDispatch],
    [`${base}/catalogue`, 'Catalogue'],
    [`${base}/inventory`, 'Inventory', ov?.expiring.filter((e) => e.unsellable).length],
    [`${base}/discounts`, 'Offers'],
    [`${base}/returns`, 'Returns', ov?.queue.returnsOpen],
    [`${base}/questions`, 'Questions', ov?.queue.questionsOpen],
    [`${base}/reports`, 'Reports'],
    [`${base}/settings`, 'Delivery settings'],
  ];
  return (
    <nav aria-label="Pharmacy" className="mb-5 flex gap-1 overflow-x-auto rounded-full bg-navy-50 p-1">
      {items.map(([href, label, n]) => {
        const active = href === base ? path === base : path.startsWith(href);
        return <Link key={href} href={href} aria-current={active ? 'page' : undefined} className={cn('flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium transition', active ? 'bg-white text-navy shadow-sm' : 'text-slate-600 hover:text-navy')}>{label}{!!n && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-orange px-1 text-[11px] font-bold text-white">{n}</span>}</Link>;
      })}
    </nav>
  );
}

export function OrderQueue({ orgId, queue, status, empty }: { orgId: string; queue?: string; status?: string; empty: string }) {
  const q = useQuery({ queryKey: ['pharmacy-ws', orgId, 'orders', queue ?? '', status ?? ''], queryFn: () => api<StaffOrderRow[]>(`/orgs/${orgId}/pharmacy/orders?${queue ? `queue=${queue}` : status ? `status=${status}` : ''}`), refetchInterval: 20_000 });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data!.length) return <EmptyState icon={<ClipboardList className="h-8 w-8" />} title="Nothing waiting" description={empty} />;
  return (
    <Table head={['Order', 'Patient', 'Medicines', 'Mode', 'Status', 'Total']}>
      {q.data!.map((o) => (
        <tr key={o.id}>
          <Td><Link href={`/partner/${orgId}/pharmacy/orders/${o.id}`} className="font-semibold text-navy underline">{o.code}</Link><p className="text-xs text-slate-500">{ago(o.createdAt)}{o.isDemo ? ' · sample' : ''}</p></Td>
          <Td>{o.maskedName}{o.pincode && <p className="text-xs text-slate-500">PIN {o.pincode}</p>}</Td>
          <Td className="max-w-xs"><p className="truncate text-sm">{o.items.join(', ')}</p>{o.rxItems > 0 && <Badge tone="warning">{o.rxItems} prescription item{o.rxItems === 1 ? '' : 's'}</Badge>}</Td>
          <Td className="text-sm">{o.mode === 'STORE_PICKUP' ? 'Pickup' : 'Delivery'}{o.riderName && <p className="text-xs text-slate-500">{o.riderName}</p>}</Td>
          <Td><div className="flex flex-col items-start gap-1"><OrderBadge status={o.status} /><RxReviewBadge status={o.rxStatus} /></div></Td>
          <Td className="whitespace-nowrap">{formatINR(o.totalPaise)}</Td>
        </tr>
      ))}
    </Table>
  );
}
