'use client';
import { ProductGrid, WealthPage } from '@/components/wealth-ui';

export default function PersonalLoans() {
  return (
    <WealthPage open title="Personal loans" description="Unsecured loans from regulated lenders. The rate you get depends on the lender’s own checks.">
      <div className="space-y-4">

        <ProductGrid category="LOAN" subtypes={['PERSONAL']} compare />
      </div>
    </WealthPage>
  );
}
