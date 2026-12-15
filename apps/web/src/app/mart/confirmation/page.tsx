'use client';
import Link from 'next/link';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import { Card, CardBody, ErrorState, LoadingBlock } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDateTime, formatINR } from '@/lib/format';
import { LinkButton } from '@/components/link-button';
import { MartShell, TestModeNotice } from '@/components/mart-ui';

interface Co { code: string; totalPaise: number; couponPaise: number; paidAt: string | null; createdAt: string; coupon: { code: string } | null; orders: Array<{ id: string; code: string; totalPaise: number; status: string; org: { displayName: string }; items: Array<{ name: string; qty: number; lineTotalPaise: number }> }> }

function Inner() {
  const code = useSearchParams().get('checkout') ?? '';
  const q = useQuery({ queryKey: ['mart', 'checkout', code], queryFn: () => api<Co>(`/mart/checkouts/${code}`), enabled: !!code });
  if (!code) return <ErrorState error={new Error('No order reference in the link.')} />;
  if (q.isLoading) return <LoadingBlock rows={5} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const c = q.data!;
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="rounded-3xl bg-gradient-to-br from-emerald-600 to-emerald-800 p-6 text-white shadow-lift">
        <CheckCircle2 className="h-10 w-10" aria-hidden />
        <h2 className="mt-3 text-2xl font-semibold">Order placed</h2>
        <p className="mt-1 text-emerald-50">Payment {c.code} · {formatINR(c.totalPaise)} · {fmtDateTime(c.paidAt ?? c.createdAt)}</p>
        <p className="mt-2 text-sm text-emerald-50">Sellers have been told. You’ll get an update as each parcel moves.</p>
      </div>
      {c.orders.map((o) => (
        <Card key={o.id}><CardBody>
          <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="font-medium text-navy">{o.org.displayName}</p><p className="text-xs text-slate-500">Order {o.code}</p></div><span className="font-semibold">{formatINR(o.totalPaise)}</span></div>
          <ul className="mt-2 space-y-1 text-sm text-slate-600">{o.items.map((i, n) => <li key={n}>{i.qty} × {i.name}</li>)}</ul>
          <Link href={`/mart/tracking?order=${o.id}`} className="mt-3 inline-block text-sm font-medium text-orange-600 hover:underline">Track this parcel →</Link>
        </CardBody></Card>
      ))}
      <div className="flex flex-wrap gap-3"><LinkButton href="/mart/orders" variant="primary">My orders</LinkButton><LinkButton href="/mart" variant="secondary">Keep shopping</LinkButton></div>
      <TestModeNotice />
    </div>
  );
}

export default function Confirmation() {
  return <MartShell title="Thank you" description="Your HNWmart order is confirmed."><Suspense fallback={<LoadingBlock rows={5} />}><RequireAuth>{() => <Inner />}</RequireAuth></Suspense></MartShell>;
}
