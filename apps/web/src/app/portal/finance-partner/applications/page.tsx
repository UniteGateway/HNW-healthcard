'use client';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { LoadingBlock, cn } from '@hnw/ui';
import { AppQueue, FinHeader } from '@/components/finance-partner-ui';
import { FinanceAppDetail } from '@/components/finance-app-detail';

const FILTERS = [['OPEN', 'Open'], ['', 'All'], ['COMPLETED', 'Completed'], ['REJECTED', 'Rejected'], ['WITHDRAWN', 'Withdrawn']] as const;

function Body() {
  const sp = useSearchParams();
  const id = sp.get('id');
  const [status, setStatus] = useState<string>(sp.get('status') ?? 'OPEN');
  if (id) return (
    <div>
      <Link href="/portal/finance-partner/applications" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-600 hover:text-navy"><ArrowLeft className="h-4 w-4" /> All applications</Link>
      <FinanceAppDetail id={id} />
    </div>
  );
  return (
    <div>
      <FinHeader title="Applications" description="Every application members sent you with their consent. Each one you open is recorded in the member’s access history." />
      <div role="tablist" className="mb-4 flex flex-wrap gap-2">{FILTERS.map(([v, l]) => <button key={l} role="tab" aria-selected={status === v} onClick={() => setStatus(v)} className={cn('rounded-full px-3.5 py-1.5 text-sm', status === v ? 'bg-navy text-white' : 'bg-white ring-1 ring-navy-100')}>{l}</button>)}</div>
      <AppQueue status={status || undefined} empty="No applications in this view." />
    </div>
  );
}

export default function FinApplications() {
  return <Suspense fallback={<LoadingBlock rows={4} />}><Body /></Suspense>;
}
