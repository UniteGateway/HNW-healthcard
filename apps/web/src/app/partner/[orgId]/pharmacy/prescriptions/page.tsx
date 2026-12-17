'use client';
import { Notice, PageHeader } from '@hnw/ui';
import { useOrg } from '../../org-context';
import { OrderQueue, PharmacyTabs, useOverview } from '../shared';

export default function RxQueue() {
  const { org } = useOrg();
  const ov = useOverview(org.id).data;
  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Pharmacy" title="Prescription verification" description="Orders with prescription medicines wait here until your registered pharmacist checks the prescription. Open an order to review it." />
      <PharmacyTabs orgId={org.id} />
      {ov && !ov.iAmPharmacist && <Notice tone="info">You can see this queue, but only a registered pharmacist linked to their own HNW account can approve or decline.</Notice>}
      <OrderQueue orgId={org.id} queue="rx" empty="No prescriptions are waiting to be checked." />
      <Notice tone="warning" title="Check before approving">Doctor’s name and registration, date, patient, each medicine, strength and quantity. Schedule H1 sales are entered in the register automatically. Don’t approve a prescription that is unclear, altered, expired or not for this patient.</Notice>
    </div>
  );
}
