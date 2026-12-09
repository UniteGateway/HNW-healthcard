'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Activity, Gift, Percent } from 'lucide-react';
import { Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Stat, buttonClass } from '@hnw/ui';
import { BENEFIT_CATEGORY_LABELS, type BenefitCategory } from '@hnw/validation';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { useMyMembership } from '@/lib/membership';

interface Usage { id: string; usedAt: string; quantity: number; benefit: { title: string; category: string } }

function Analytics() {
  const m = useMyMembership();
  const u = useQuery({ queryKey: ['membership', 'usage'], queryFn: () => api<Usage[]>('/membership/usage') });
  if (m.isLoading || u.isLoading) return <LoadingBlock rows={5} />;
  if (m.error || u.error) return <ErrorState error={m.error ?? u.error} />;
  if (!m.data) return <EmptyState title="No membership yet" action={<Link href="/membership/card-comparison" className={buttonClass()}>Choose a plan</Link>} />;
  const limited = m.data.benefits.filter((b) => b.limitCount != null);
  const allowance = limited.reduce((s, b) => s + (b.limitCount ?? 0), 0);
  const used = limited.reduce((s, b) => s + b.used, 0);
  const byCat = new Map<string, number>();
  for (const r of u.data!) byCat.set(r.benefit.category, (byCat.get(r.benefit.category) ?? 0) + r.quantity);
  const max = Math.max(1, ...byCat.values());
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat icon={<Activity />} label="Benefits used (all time)" value={u.data!.reduce((s, r) => s + r.quantity, 0)} />
        <Stat icon={<Gift />} accent="orange" label="Used this period" value={`${used} of ${allowance}`} hint="Counted benefits only" />
        <Stat icon={<Percent />} accent="green" label="Allowance used" value={`${allowance ? Math.round((used / allowance) * 100) : 0}%`} />
      </div>
      <Card>
        <CardHeader title="Use by category" description="All benefits recorded on your card." />
        <CardBody>
          {byCat.size === 0 ? <p className="py-6 text-center text-sm text-slate-500">No usage yet.</p> : (
            <ul className="space-y-3">
              {[...byCat.entries()].sort((a, b) => b[1] - a[1]).map(([c, n]) => (
                <li key={c} className="grid grid-cols-[140px_1fr_40px] items-center gap-3 text-sm">
                  <span className="font-medium text-navy">{BENEFIT_CATEGORY_LABELS[c as BenefitCategory]}</span>
                  <span className="h-3 overflow-hidden rounded-full bg-navy-50"><span className="block h-full rounded-full bg-gradient-to-r from-navy to-navy-400" style={{ width: `${(n / max) * 100}%` }} /></span>
                  <span className="text-right font-semibold text-navy">{n}</span>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

export default function UsageAnalyticsPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange">Membership</p>
      <h1 className="mb-6 text-3xl font-bold tracking-tight text-navy">Usage analytics</h1>
      <RequireAuth>{() => <Analytics />}</RequireAuth>
    </div>
  );
}
