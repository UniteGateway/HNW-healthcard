'use client';
import { AppQueue, FinHeader } from '@/components/finance-partner-ui';

export default function FinUnderwriting() {
  return (
    <div>
      <FinHeader title="Underwriting" description="KYC-verified applications ready for a decision. Offers must stay within the APR range you published; declining needs a reason the member can read." />
      <AppQueue status="KYC_VERIFIED" empty="Nothing is waiting for an underwriting decision." />
      <h2 className="mb-3 mt-8 text-lg font-semibold text-navy">Offers waiting for the member</h2>
      <AppQueue status="OFFERED" empty="No offers are outstanding." extra={(a) => a.offerExpiresAt ? <span className="mt-1 block text-xs text-slate-500">until {new Date(a.offerExpiresAt).toLocaleDateString('en-IN')}</span> : null} />
    </div>
  );
}
