'use client';
import { Notice } from '@hnw/ui';
import { ProductGrid, WealthPage } from '@/components/wealth-ui';

export default function SecuredLoans() {
  return (
    <WealthPage open title="Secured loans" description="Borrow against gold or property at lower rates. Missing payments can mean losing the security, so borrow carefully.">
      <div className="space-y-4">
        <Notice tone="warning">RBI caps gold loans at 75% of the gold’s value. If you can’t repay, the lender may auction the security after due notice.</Notice>
        <ProductGrid category="LOAN" subtypes={['SECURED_GOLD','SECURED_PROPERTY']} compare />
      </div>
    </WealthPage>
  );
}
