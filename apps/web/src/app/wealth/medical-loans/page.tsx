'use client';
import { Notice } from '@hnw/ui';
import { ProductGrid, WealthPage } from '@/components/wealth-ui';

export default function MedicalLoans() {
  return (
    <WealthPage open title="Medical loans" description="Finance planned treatment. You share only the hospital name and its estimate — never your diagnosis or records.">
      <div className="space-y-4">
        <Notice tone="info" title="Emergency? Don’t wait for a loan.">Hospitals must stabilise emergency patients first. Call <a href="tel:112" className="font-semibold underline">112</a> or <a href="tel:108" className="font-semibold underline">108</a>. Ask the hospital about cashless treatment under your insurance before borrowing.</Notice>
        <ProductGrid category="LOAN" subtypes={['MEDICAL']} compare />
      </div>
    </WealthPage>
  );
}
