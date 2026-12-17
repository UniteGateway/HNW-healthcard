'use client';
import { ShieldCheck } from 'lucide-react';
import { Notice } from '@hnw/ui';
import { ProductActions } from '@/components/wealth-forms';
import { ProductGrid, WealthPage } from '@/components/wealth-ui';

export default function InsuranceMarketplace() {
  return (
    <WealthPage open title="Insurance marketplace" description="Health, term life, personal accident and critical illness cover from IRDAI-registered insurers.">
      <div className="space-y-6">
        <Notice tone="info" title="HNW is not an insurer">
          <span className="flex gap-2"><ShieldCheck className="h-4 w-4 shrink-0" /> Every policy here is issued, priced and serviced by the insurer named on it. HNW does not sell insurance itself, and HNW membership is not an insurance policy. The proposed ₹1 crore HNWmart insurance benefit is not available: it needs an insurer’s approval first.</span>
        </Notice>
        <ProductGrid category="INSURANCE" empty="No IRDAI-registered insurer offers cover on HNW yet." actions={(p) => <ProductActions p={p} />} />
      </div>
    </WealthPage>
  );
}
