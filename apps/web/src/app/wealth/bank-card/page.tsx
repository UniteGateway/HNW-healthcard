'use client';
import { CreditCard } from 'lucide-react';
import { Notice } from '@hnw/ui';
import { ProductActions } from '@/components/wealth-forms';
import { ProductGrid, WealthPage } from '@/components/wealth-ui';

export default function BankCards() {
  return (
    <WealthPage open title="Bank cards" description="Debit and credit cards issued by RBI-regulated banks.">
      <div className="space-y-6">
        <Notice tone="info"><span className="flex gap-2"><CreditCard className="h-4 w-4 shrink-0" /> The HNW membership card is not a payment card and holds no money. Bank cards here are issued by the bank named on them, which runs its own credit checks and sends the card to you.</span></Notice>
        <ProductGrid category="CARD" empty="No bank offers cards on HNW yet." actions={(p) => <ProductActions p={p} />} />
      </div>
    </WealthPage>
  );
}
