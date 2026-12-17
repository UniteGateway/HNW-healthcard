'use client';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, EyeOff } from 'lucide-react';
import { Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Notice, PageHeader, Stat, Table, Td } from '@hnw/ui';
import { api } from '@/lib/api';
import { BENEFIT_CATEGORY_LABELS } from '@hnw/validation';
import { humanize } from '@/lib/format';
import { PrivacyPromise, useCorp } from '@/components/corporate-ui';

interface Util { minGroup: number; activated: number; shown: boolean; peopleUsingBenefits: number | null; categories: Array<{ category: string; uses: number | null; people: number | null }>; monthly: Array<{ month: string; people: number | null }> }
const HIDDEN = <span className="inline-flex items-center gap-1 text-slate-400"><EyeOff className="h-3.5 w-3.5" /> fewer than 5</span>;

export default function BenefitUtilization() {
  const { org } = useCorp();
  const q = useQuery({ queryKey: ['corp', org.id, 'util'], queryFn: () => api<Util>(`/corporate/${org.id}/utilization`) });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const u = q.data!;
  const max = Math.max(1, ...u.monthly.map((m) => m.people ?? 0));
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Benefit use" title="How your team uses HNW" description="Counts across everyone whose card you paid for. Individual use is never shown." />
      <PrivacyPromise className="flex" />
      {!u.shown ? (
        <Notice tone="info" title="Not enough people yet">Reports appear once at least {u.minGroup} employees have activated their cards, so nobody can be identified. {u.activated} activated so far.</Notice>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4">
            <Stat label="Activated memberships" value={u.activated} icon={<BarChart3 className="h-5 w-5" />} accent="navy" />
            <Stat label="People who used a benefit" value={u.peopleUsingBenefits ?? '—'} accent="green" hint={u.peopleUsingBenefits == null ? 'Hidden: fewer than 5' : `${Math.round(((u.peopleUsingBenefits) / u.activated) * 100)}% of activated`} />
          </div>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="By benefit type" description="Rows with fewer than 5 people are hidden." />
              <CardBody>{!u.categories.length ? <EmptyState title="No benefits used yet" /> : (
                <Table head={['Benefit type', 'People', 'Times used']}>
                  {u.categories.map((c) => <tr key={c.category}><Td>{BENEFIT_CATEGORY_LABELS[c.category as keyof typeof BENEFIT_CATEGORY_LABELS] ?? humanize(c.category)}</Td><Td>{c.people ?? HIDDEN}</Td><Td>{c.uses ?? HIDDEN}</Td></tr>)}
                </Table>
              )}</CardBody>
            </Card>
            <Card>
              <CardHeader title="People using benefits each month" />
              <CardBody>{!u.monthly.length ? <p className="text-sm text-slate-500">No use recorded yet.</p> : (
                <ul className="space-y-2 text-sm">{u.monthly.map((m) => (
                  <li key={m.month} className="grid grid-cols-[72px_1fr_88px] items-center gap-3">
                    <span className="text-slate-600">{new Date(`${m.month}-01`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}</span>
                    <span className="h-2.5 rounded-full bg-slate-100"><span className="block h-2.5 rounded-full bg-navy" style={{ width: `${((m.people ?? 0) / max) * 100}%` }} /></span>
                    <span className="text-right">{m.people ?? HIDDEN}</span>
                  </li>
                ))}</ul>
              )}</CardBody>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
