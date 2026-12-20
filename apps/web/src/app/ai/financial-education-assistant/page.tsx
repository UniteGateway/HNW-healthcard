'use client';
import Link from 'next/link';
import { Calculator, Landmark, PiggyBank } from 'lucide-react';
import { Card, CardBody, Notice } from '@hnw/ui';
import { AiChat } from '@/components/ai-chat';
import { AiShell, useAiSettings } from '@/components/ai-ui';

export default function FinanceEducationPage() {
  const s = useAiSettings();
  return (
    <AiShell title="Money basics" description="Learn how budgeting, saving, loans, insurance and investing work. Education only, never a recommendation to buy a product.">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-4">
          <Notice tone="warning" title="Not financial advice">HNW is not a lender, insurer or investment adviser. Products are offered only by licensed partners. For personal advice, speak to a SEBI-registered investment adviser or an IRDAI-licensed agent.</Notice>
          <AiChat mode="FINANCE" placeholder="e.g. What is an emergency fund?" suggestions={['What is an emergency fund?', 'How is an EMI calculated?', 'What does a health insurance waiting period mean?', 'How does a SIP work?']} />
        </div>
        <div className="grid content-start gap-3">
          <Card><CardBody className="space-y-2 text-sm">
            <p className="font-semibold text-navy">Personal context</p>
            <p className="text-slate-600">{s.data?.useFinanceProfile ? 'Your financial profile (income, EMIs, dependants, goals) is used to make examples relevant.' : 'Answers are general. You can let the assistant use your financial profile to make examples relevant.'}</p>
            <Link href="/ai/ai-transparency" className="font-medium text-orange-700 underline">Change this</Link>
          </CardBody></Card>
          <Link href="/wealth/calculators" className="flex items-center gap-2 rounded-2xl bg-white p-3 text-sm ring-1 ring-navy-100 hover:bg-navy-50"><Calculator className="h-4 w-4 text-orange-600" /> EMI and savings calculators</Link>
          <Link href="/wealth/savings-goals" className="flex items-center gap-2 rounded-2xl bg-white p-3 text-sm ring-1 ring-navy-100 hover:bg-navy-50"><PiggyBank className="h-4 w-4 text-orange-600" /> Savings goals</Link>
          <Link href="/wealth/investment-education" className="flex items-center gap-2 rounded-2xl bg-white p-3 text-sm ring-1 ring-navy-100 hover:bg-navy-50"><Landmark className="h-4 w-4 text-orange-600" /> Investment education</Link>
        </div>
      </div>
    </AiShell>
  );
}
