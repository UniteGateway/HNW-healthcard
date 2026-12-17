'use client';
import { useState } from 'react';
import { PageHeader, Tabs } from '@hnw/ui';
import { useOrg } from '../../org-context';
import { OrderQueue, PharmacyTabs, useOverview } from '../shared';

type T = 'accept' | 'rx' | 'pack' | 'dispatch' | 'out' | 'DELIVERED' | 'CANCELLED' | 'REJECTED';
export default function Orders() {
  const { org } = useOrg();
  const k = useOverview(org.id).data?.queue;
  const [t, setT] = useState<T>('accept');
  const isQueue = ['accept', 'rx', 'pack', 'dispatch', 'out'].includes(t);
  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Pharmacy" title="Orders" description="Accept orders, then pack, send and hand them over. Patient names are shortened here; open an order to see the details you need." />
      <PharmacyTabs orgId={org.id} />
      <Tabs value={t} onChange={setT} items={[
        { value: 'accept', label: 'To accept', count: k?.toAccept }, { value: 'rx', label: 'Prescription check', count: k?.rxPending }, { value: 'pack', label: 'To pack', count: k?.toPack },
        { value: 'dispatch', label: 'To send', count: k?.toDispatch }, { value: 'out', label: 'On the way', count: k?.onTheWay }, { value: 'DELIVERED', label: 'Delivered' }, { value: 'CANCELLED', label: 'Cancelled' }, { value: 'REJECTED', label: 'Declined' },
      ]} />
      <OrderQueue orgId={org.id} queue={isQueue ? t : undefined} status={isQueue ? undefined : t} empty="No orders in this list." />
    </div>
  );
}
