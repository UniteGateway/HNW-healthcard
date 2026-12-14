'use client';
import { Notice, PageHeader } from '@hnw/ui';
import { useOrg } from '../../org-context';
import { OrderQueue, PharmacyTabs } from '../shared';

export default function Fulfillment() {
  const { org } = useOrg();
  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Pharmacy" title="Fulfilment" description="Accepted orders to pick and pack. Stock was reserved from the earliest-expiring batches when the order was placed; the batch numbers are on each order." />
      <PharmacyTabs orgId={org.id} />
      <h2 className="text-lg font-semibold text-navy">Accept</h2>
      <OrderQueue orgId={org.id} queue="accept" empty="No new orders to accept." />
      <h2 className="text-lg font-semibold text-navy">Pack</h2>
      <OrderQueue orgId={org.id} queue="pack" empty="Nothing to pack." />
      <Notice tone="info">An order holding a recalled batch can’t be packed. Decline it so the member is refunded, or contact HNW support.</Notice>
    </div>
  );
}
