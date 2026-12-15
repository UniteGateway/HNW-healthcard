'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { CreditCard } from 'lucide-react';
import { Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Stat } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDateTime, formatINR } from '@/lib/format';
import type { MartOrderStatus } from '@hnw/validation';
import { MartShell, OrderBadge, TestModeNotice } from '@/components/mart-ui';

interface Pay { id: string; code: string; paidAt: string | null; totalPaise: number; couponPaise: number; coupon: string | null; gateway: string; gatewayRef: string | null; refundedPaise: number; orders: Array<{ id: string; code: string; status: MartOrderStatus; totalPaise: number; refundedPaise: number; org: { displayName: string } }> }

function Inner() {
  const q = useQuery({ queryKey: ['mart', 'payments'], queryFn: () => api<Pay[]>('/mart/payments') });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const rows = q.data!;
  const paid = rows.reduce((s, r) => s + r.totalPaise, 0);
  const refunded = rows.reduce((s, r) => s + r.refundedPaise, 0);
  const saved = rows.reduce((s, r) => s + r.couponPaise, 0);
  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-3"><Stat label="Paid" value={formatINR(paid)} accent="navy" /><Stat label="Refunded" value={formatINR(refunded)} accent="green" /><Stat label="Saved with coupons" value={formatINR(saved)} accent="gold" /></div>
      {!rows.length ? <EmptyState icon={<CreditCard className="h-8 w-8" />} title="No payments yet" description="Payments for HNWmart orders appear here." /> : rows.map((p) => (
        <Card key={p.id}><CardHeader title={`${formatINR(p.totalPaise)} · ${p.code}`} description={`${p.paidAt ? fmtDateTime(p.paidAt) : 'Pending'} · ${p.gateway === 'sandbox' ? 'Test payment' : p.gateway}${p.coupon ? ` · coupon ${p.coupon} saved ${formatINR(p.couponPaise)}` : ''}`} />
          <CardBody className="space-y-2 text-sm">{p.orders.map((o) => <div key={o.id} className="flex flex-wrap items-center justify-between gap-2"><Link href={`/mart/tracking?order=${o.id}`} className="text-navy hover:underline">{o.org.displayName} · {o.code}</Link><span className="flex items-center gap-2"><OrderBadge status={o.status} /> {formatINR(o.totalPaise)}{o.refundedPaise > 0 && <span className="text-emerald-700">−{formatINR(o.refundedPaise)}</span>}</span></div>)}</CardBody>
        </Card>
      ))}
      <TestModeNotice />
      <p className="text-xs text-slate-500">HNWmart takes card, UPI and net-banking payments through a licensed payment provider. HNW does not keep a wallet or stored balance.</p>
    </div>
  );
}

export default function Payments() {
  return <MartShell title="Payments & refunds" description="Every HNWmart payment and refund in one place."><RequireAuth>{() => <Inner />}</RequireAuth></MartShell>;
}
