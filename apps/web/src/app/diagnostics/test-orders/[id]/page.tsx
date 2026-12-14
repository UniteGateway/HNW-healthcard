'use client';
import Link from 'next/link';
import { use } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, CardBody, ErrorState, LoadingBlock, Notice, PageHeader, buttonClass } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { TestOrderCard } from '@/components/test-order-ui';
import type { TestOrder } from '@/app/portal/doctor/console-data';

function Inner({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['member', 'test-orders', id], queryFn: () => api<TestOrder>(`/member/test-orders/${id}`) });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const o = q.data!;
  return (
    <div className="space-y-4">
      <Card><CardBody><TestOrderCard order={o} bookHref="/diagnostics/labs" /></CardBody></Card>
      {o.status === 'ISSUED' && (
        <ol className="list-decimal space-y-1 rounded-2xl bg-soft p-4 pl-8 text-sm text-slate-700">
          <li>Find a lab that offers these tests{o.imaging ? ' and scans' : ''}.</li>
          <li>Choose the tests and a time.</li>
          <li>At the prescription step, choose <span className="font-mono">{o.code}</span>. The lab checks it before your test.</li>
        </ol>
      )}
      {o.status === 'EXPIRED' && <Notice tone="warning">This order has expired. Book a follow-up with your doctor if you still need the tests.</Notice>}
      <Link href="/diagnostics/test-orders" className={buttonClass({ variant: 'ghost', size: 'sm' })}>All test orders</Link>
    </div>
  );
}

export default function MemberTestOrder({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      <PageHeader eyebrow="Diagnostics" title="Test order" />
      <RequireAuth>{() => <Inner id={id} />}</RequireAuth>
    </div>
  );
}
