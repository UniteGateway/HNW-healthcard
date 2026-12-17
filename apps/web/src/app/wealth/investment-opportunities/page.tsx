'use client';
import Link from 'next/link';
import { Notice } from '@hnw/ui';
import { ProductActions } from '@/components/wealth-forms';
import { ProductGrid, WealthPage } from '@/components/wealth-ui';

export default function Investments() {
  return (
    <WealthPage open title="Savings & investing" description="Deposits from banks and mutual funds through AMFI-registered distributors. Each shows its SEBI riskometer level.">
      <div className="space-y-6">
        <Notice tone="warning" title="Returns are never guaranteed">Mutual fund investments are subject to market risks; read all scheme-related documents carefully. Deposits are insured by DICGC up to ₹5 lakh per bank. HNW doesn’t recommend products or hold your money — the partner calls you, and you invest with them directly. New to this? Start with <Link href="/wealth/investment-education" className="underline">Learn</Link>.</Notice>
        <ProductGrid category="INVESTMENT" empty="No registered partner offers savings products on HNW yet." actions={(p) => <ProductActions p={p} />} />
      </div>
    </WealthPage>
  );
}
