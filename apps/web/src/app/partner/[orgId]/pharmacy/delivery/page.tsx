'use client';
import { Notice, PageHeader } from '@hnw/ui';
import { useOrg } from '../../org-context';
import { OrderQueue, PharmacyTabs } from '../shared';

export default function Delivery() {
  const { org } = useOrg();
  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Pharmacy" title="Delivery assignment" description="Assign your own delivery person to packed orders. The member gets a 4-digit code; the order is complete only when the code is entered at hand-over." />
      <PharmacyTabs orgId={org.id} />
      <h2 className="text-lg font-semibold text-navy">Packed, ready to send</h2>
      <OrderQueue orgId={org.id} queue="dispatch" empty="No packed orders waiting." />
      <h2 className="text-lg font-semibold text-navy">On the way or waiting for pickup</h2>
      <OrderQueue orgId={org.id} queue="out" empty="Nothing out right now." />
      <Notice tone="info">Delivery is free for members for now. Delivery times you show are estimates, not guarantees.</Notice>
    </div>
  );
}
