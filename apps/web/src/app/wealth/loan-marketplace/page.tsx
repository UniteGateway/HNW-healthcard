'use client';
import Link from 'next/link';
import { Calculator, HeartPulse, KeyRound, Wallet } from 'lucide-react';
import { Card, CardBody } from '@hnw/ui';
import { ProductGrid, WealthPage } from '@/components/wealth-ui';

const KINDS = [
  { href: '/wealth/personal-loans', icon: Wallet, title: 'Personal loans', text: 'Unsecured loans for planned needs.' },
  { href: '/wealth/medical-loans', icon: HeartPulse, title: 'Medical loans', text: 'Treatment costs, often paid to the hospital.' },
  { href: '/wealth/secured-loans', icon: KeyRound, title: 'Secured loans', text: 'Lower rates against gold or property.' },
  { href: '/wealth/calculators', icon: Calculator, title: 'EMI calculator', text: 'See the monthly cost before you apply.' },
];

export default function LoanMarketplace() {
  return (
    <WealthPage open title="Loan marketplace" description="Compare loans from RBI-regulated banks and NBFCs. Tick up to three to compare side by side.">
      <div className="space-y-6">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {KINDS.map((k) => <Link key={k.href} href={k.href}><Card className="h-full transition hover:shadow-lift"><CardBody className="space-y-1"><k.icon className="h-5 w-5 text-gold-700" /><p className="font-semibold text-navy">{k.title}</p><p className="text-sm text-slate-600">{k.text}</p></CardBody></Card></Link>)}
        </div>
        <ProductGrid category="LOAN" compare />
      </div>
    </WealthPage>
  );
}
