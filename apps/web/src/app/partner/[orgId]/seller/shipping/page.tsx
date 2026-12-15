'use client';
import Link from 'next/link';
import { PageHeader, Card, CardBody, CardHeader } from '@hnw/ui';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useOrg } from '../../org-context';
import { SellerOrderTable, SellerTabs, sellerKey } from '../shared';

export default function SellerShipping() {
  const { org } = useOrg();
  const prof = useQuery({ queryKey: sellerKey(org.id, 'profile'), queryFn: () => api<{ dispatchDays: number; shipsTo: string; states: string[] }>(`/orgs/${org.id}/mart/profile`) });
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="HNWmart seller" title="Shipping" description="Hand packed orders to your courier and enter the tracking number so the member can follow the parcel." />
      <SellerTabs orgId={org.id} />
      {prof.data && <p className="text-sm text-slate-600">You promise dispatch within <span className="font-semibold text-navy">{prof.data.dispatchDays} day{prof.data.dispatchDays === 1 ? '' : 's'}</span> and ship to {prof.data.shipsTo === 'ALL_INDIA' ? 'all of India' : prof.data.states.join(', ')}. <Link href={`/partner/${org.id}/seller/settings`} className="text-orange-600 underline">Change</Link></p>}
      <Card><CardHeader title="Packed, ready to ship" /><CardBody className="p-0"><SellerOrderTable orgId={org.id} queue="ship" empty="Nothing waiting to ship." /></CardBody></Card>
      <Card><CardHeader title="In transit" description="Mark delivered when the courier confirms, or the member confirms receipt." /><CardBody className="p-0"><SellerOrderTable orgId={org.id} queue="transit" empty="No parcels in transit." /></CardBody></Card>
    </div>
  );
}
