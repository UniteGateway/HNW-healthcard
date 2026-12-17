'use client';
import { AppQueue, FinHeader } from '@/components/finance-partner-ui';

export default function FinDisbursement() {
  return (
    <div>
      <FinHeader title="Disbursement & issue" description="Members who accepted your offer. Record the disbursal UTR, card dispatch or policy issue once it has actually happened — the member is told straight away." />
      <AppQueue status="ACCEPTED" empty="No accepted offers waiting to be completed." />
      <h2 className="mb-3 mt-8 text-lg font-semibold text-navy">Completed</h2>
      <AppQueue status="COMPLETED" empty="Nothing completed yet." />
    </div>
  );
}
