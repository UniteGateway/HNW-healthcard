'use client';
import { useQuery } from '@tanstack/react-query';
import { BadgePercent, CreditCard, FlaskConical, RotateCcw, Store, Video } from 'lucide-react';
import { Card, CardBody, CardHeader, ErrorState, LoadingBlock, Notice, Stat } from '@hnw/ui';
import { formatINR } from '@hnw/validation';
import { api } from '@/lib/api';
import { SpendChart } from '@/components/charts';
import { MemberPage } from '@/components/member-ui';

interface Wealth { note: string; spent: { membership: number; teleconsultations: number; labTests: number; marketplace: number }; refunded: number; monthly: Array<{ month: string; paise: number }>; benefitsUsed: Array<{ title: string; count: number }> }

function Inner() {
  const q = useQuery({ queryKey: ['wealth-summary'], queryFn: () => api<Wealth>('/member/wealth-summary') });
  if (q.isLoading) return <LoadingBlock rows={5} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const w = q.data!;
  const total = w.spent.membership + w.spent.teleconsultations + w.spent.labTests + w.spent.marketplace;
  const parts = [
    { label: 'Membership', v: w.spent.membership, icon: CreditCard },
    { label: 'Video consultations', v: w.spent.teleconsultations, icon: Video },
    { label: 'Lab tests', v: w.spent.labTests, icon: FlaskConical },
    { label: 'Marketplace bookings', v: w.spent.marketplace, icon: Store },
  ];
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Stat label="Spent, last 12 months" value={formatINR(total)} icon={<CreditCard className="h-5 w-5" />} />
        <Stat label="Refunded to you" value={formatINR(w.refunded)} icon={<RotateCcw className="h-5 w-5" />} />
        <Stat label="Benefits used" value={w.benefitsUsed.reduce((a, b) => a + b.count, 0)} hint="free or discounted services" icon={<BadgePercent className="h-5 w-5" />} />
      </div>
      <Card><CardHeader title="Spending by month" /><CardBody><SpendChart data={w.monthly} /></CardBody></Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Where it went" />
          <CardBody>
            <ul className="space-y-3">{parts.map((p) => (
              <li key={p.label}>
                <div className="flex items-center justify-between text-sm"><span className="flex items-center gap-2 text-navy"><p.icon className="h-4 w-4 text-slate-400" />{p.label}</span><span className="font-semibold">{formatINR(p.v)}</span></div>
                <div className="mt-1 h-2 rounded-full bg-navy-50" aria-hidden><div className="h-2 rounded-full bg-orange" style={{ width: `${total ? Math.round((p.v / total) * 100) : 0}%` }} /></div>
              </li>
            ))}</ul>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Membership benefits used" />
          <CardBody>
            {!w.benefitsUsed.length ? <p className="text-sm text-slate-500">You haven&apos;t used a benefit yet. Show your card at a partner to use one.</p> : (
              <ul className="divide-y divide-navy-50 text-sm">{w.benefitsUsed.map((b) => <li key={b.title} className="flex justify-between py-2"><span>{b.title}</span><span className="font-semibold text-navy">×{b.count}</span></li>)}</ul>
            )}
          </CardBody>
        </Card>
      </div>
      <Notice tone="info">{w.note}</Notice>
    </div>
  );
}

export default function WealthSummaryPage() {
  return <MemberPage title="Spending & savings" description="What you’ve paid, what came back, and the benefits you’ve used.">{() => <Inner />}</MemberPage>;
}
