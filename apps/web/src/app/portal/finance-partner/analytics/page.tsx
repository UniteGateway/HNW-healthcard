'use client';
import { useQuery } from '@tanstack/react-query';
import { Card, CardBody, CardHeader, ErrorState, LoadingBlock, Stat } from '@hnw/ui';
import { PRODUCT_CATEGORY_LABEL, type ProductCategory } from '@hnw/validation';
import { api } from '@/lib/api';
import { formatINR } from '@/lib/format';
import { CountChart, StackedMonthlyChart } from '@/components/charts';
import { FinHeader, useFinOrg } from '@/components/finance-partner-ui';
import { inrShort } from '@/components/wealth-ui';

interface A { funnel: { leads: number; leadsConverted: number; applications: number; decided: number; approved: number; completed: number }; approvalRatePct: number | null; avgDaysToDecision: number | null;
  byCategory: Array<{ category: ProductCategory; count: number }>; months: Array<{ month: string; disbursedPaise: number; premiumPaise: number; claimsPaidPaise: number; applications: number }>;
  claims: { total: number; settled: number; decided: number; rejected: number; paidPaise: number } }

export default function FinAnalytics() {
  const { org } = useFinOrg();
  const q = useQuery({ queryKey: ['fin', org.id, 'analytics'], queryFn: () => api<A>(`/orgs/${org.id}/finance/analytics`) });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} />;
  const d = q.data!, f = d.funnel;
  const label = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleString('en-IN', { month: 'short', timeZone: 'UTC' });
  const months = d.months.map((m) => ({ ...m, month: label(m.month) }));
  const steps = [['Callback requests', f.leads], ['Applications', f.applications], ['Decided', f.decided], ['Offered', f.approved], ['Completed', f.completed]] as const;
  const max = Math.max(1, ...steps.map((s) => s[1]));
  return (
    <div>
      <FinHeader title="Analytics" description="The last 12 months, from your own records. Counts only — no member details." />
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Applications" value={f.applications} />
          <Stat label="Approval rate" value={d.approvalRatePct != null ? `${d.approvalRatePct}%` : '—'} hint={`${f.approved} of ${f.decided} decided`} />
          <Stat label="Days to decision" value={d.avgDaysToDecision ?? '—'} hint="Average, submit to offer or decline" />
          <Stat label="Claims paid" value={inrShort(d.claims.paidPaise)} hint={`${d.claims.settled} settled · ${d.claims.rejected} rejected`} />
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <Card><CardHeader title="Funnel" /><CardBody className="space-y-3">
            {steps.map(([l, v]) => (
              <div key={l}>
                <div className="flex justify-between text-sm"><span className="text-slate-600">{l}</span><span className="font-semibold tabular-nums text-navy">{v}</span></div>
                <div className="mt-1 h-2.5 rounded-full bg-navy-50"><div className="h-full rounded-full bg-navy" style={{ width: `${(v / max) * 100}%` }} /></div>
              </div>
            ))}
            <p className="pt-1 text-xs text-slate-500">{f.leadsConverted} callback request{f.leadsConverted === 1 ? '' : 's'} marked converted.</p>
          </CardBody></Card>
          <Card><CardHeader title="Applications by month" /><CardBody><CountChart data={months} dataKey="applications" label="Applications" /></CardBody>
            <CardBody className="border-t border-navy-50 pt-3 text-sm text-slate-600">{d.byCategory.map((c) => `${PRODUCT_CATEGORY_LABEL[c.category]}: ${c.count}`).join(' · ') || 'No applications yet.'}</CardBody>
          </Card>
        </div>
        <Card><CardHeader title="Money moved, by month" description="Disbursals, premiums received and claims paid, as you recorded them." /><CardBody>
          <StackedMonthlyChart data={months} series={[{ key: 'disbursedPaise', label: 'Loans disbursed' }, { key: 'premiumPaise', label: 'Premiums received' }, { key: 'claimsPaidPaise', label: 'Claims paid' }]} format={formatINR} label="Money moved by month" />
        </CardBody></Card>
      </div>
    </div>
  );
}
