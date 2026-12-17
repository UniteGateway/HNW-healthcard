'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { FlaskConical } from 'lucide-react';
import { Card, CardBody, EmptyState, ErrorState, LoadingBlock, Notice, PageHeader } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { TestOrderCard } from '@/components/test-order-ui';
import type { TestOrder } from '@/app/portal/doctor/console-data';

function Inner() {
  const q = useQuery({ queryKey: ['member', 'test-orders'], queryFn: () => api<TestOrder[]>('/member/test-orders') });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (q.data!.length === 0) return <EmptyState icon={<FlaskConical className="h-8 w-8" />} title="No test orders" description="When a doctor orders tests after an HNW consultation or OPD visit, they appear here." />;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {q.data!.map((o) => <Card key={o.id}><CardBody><TestOrderCard order={o} bookHref="/diagnostics/labs" /><Link href={`/diagnostics/test-orders/${o.id}`} className="mt-3 block text-xs font-semibold text-navy underline">Details</Link></CardBody></Card>)}
    </div>
  );
}

export default function MemberTestOrders() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <PageHeader eyebrow="Diagnostics" title="Tests ordered by your doctor" description="Book them at any HNW lab you choose. At the prescription step, pick the order from the list." />
      <Notice tone="info">Your doctor doesn’t choose the lab, and HNW doesn’t pay doctors for ordering tests. Compare labs on price, distance and ratings.</Notice>
      <RequireAuth>{() => <Inner />}</RequireAuth>
    </div>
  );
}
