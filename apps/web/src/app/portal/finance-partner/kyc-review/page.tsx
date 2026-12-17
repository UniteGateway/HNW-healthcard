'use client';
import { Notice } from '@hnw/ui';
import { AppQueue, FinHeader } from '@/components/finance-partner-ui';

export default function FinKyc() {
  return (
    <div>
      <FinHeader title="KYC review" description="New applications. Check documents, run your own KYC and bureau checks, then verify, ask for more or reject." />
      <Notice tone="info" className="mb-4">Aadhaar: members share only the last 4 digits and masked copies. Use your own licensed eKYC flow if you need full verification.</Notice>
      <AppQueue status="OPEN" statuses={['SUBMITTED', 'INFO_REQUESTED']} empty="No applications are waiting for KYC." />
    </div>
  );
}
