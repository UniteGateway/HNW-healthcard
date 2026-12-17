'use client';
import { useState } from 'react';
import { PageHeader, Tabs } from '@hnw/ui';
import { useOrg } from '../../org-context';
import { SellerOrderTable, SellerTabs, useSellerOverview } from '../shared';

export default function SellerOrders() {
  const { org } = useOrg();
  const k = useSellerOverview(org.id).data?.queues;
  const [tab, setTab] = useState('accept');
  const empty: Record<string, string> = { accept: 'No new orders. New orders appear here the moment a member pays.', pack: 'Nothing to pack.', open: 'No open orders.', DELIVERED: 'No delivered orders yet.', CANCELLED: 'No cancelled orders.', all: 'No orders yet.' };
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="HNWmart seller" title="Orders" description="Accept new orders within 24 hours, then pack and ship within your dispatch time. You see the delivery address only for orders you need to ship." />
      <SellerTabs orgId={org.id} />
      <Tabs value={tab} onChange={setTab} items={[{ value: 'accept', label: 'New', count: k?.toAccept }, { value: 'pack', label: 'To pack', count: k?.toPack }, { value: 'open', label: 'All open' }, { value: 'DELIVERED', label: 'Delivered' }, { value: 'CANCELLED', label: 'Cancelled' }, { value: 'all', label: 'All' }]} />
      <SellerOrderTable orgId={org.id} queue={['accept', 'pack', 'open'].includes(tab) ? tab : undefined} status={['DELIVERED', 'CANCELLED'].includes(tab) ? tab : undefined} empty={empty[tab]} />
    </div>
  );
}
