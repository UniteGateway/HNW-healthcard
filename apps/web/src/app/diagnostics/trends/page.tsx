'use client';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LineChart as LineIcon, TrendingDown, TrendingUp } from 'lucide-react';
import { Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, PageHeader, cn } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import type { ResultPoint } from '@/lib/labs';
import { ClinicalNotice, FlagPill, rangeText } from '@/components/lab-ui';
import { TrendChart } from '@/components/trend-chart';

function Inner() {
  const q = useQuery({ queryKey: ['labs', 'results'], queryFn: () => api<ResultPoint[]>('/diagnostics/results') });
  const series = useMemo(() => {
    const m = new Map<string, ResultPoint[]>();
    for (const r of q.data ?? []) if (r.numeric !== null) m.set(r.key, [...(m.get(r.key) ?? []), r]);
    return [...m.values()].sort((a, b) => b.length - a.length);
  }, [q.data]);
  const [only, setOnly] = useState<'all' | 'repeat'>('repeat');
  const shown = series.filter((s) => only === 'all' || s.length > 1);
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <PageHeader eyebrow="Labs & diagnostics" title="Trends" description="How your results have changed. The shaded band is the lab’s reference range." />
      <div role="tablist" className="inline-flex gap-1 rounded-full bg-navy-50 p-1">
        {(['repeat', 'all'] as const).map((v) => <button key={v} role="tab" aria-selected={only === v} onClick={() => setOnly(v)} className={cn('rounded-full px-4 py-1.5 text-sm font-medium', only === v ? 'bg-white text-navy shadow-sm' : 'text-slate-600')}>{v === 'repeat' ? 'Tested more than once' : 'All results'}</button>)}
      </div>
      {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : shown.length === 0 ? (
        <EmptyState icon={<LineIcon className="h-8 w-8" />} title="Not enough results yet" description="Trends appear once you have the same test done more than once." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {shown.map((s) => {
            const last = s[s.length - 1];
            const prev = s.length > 1 ? s[s.length - 2] : null;
            const delta = prev ? last.numeric! - prev.numeric! : 0;
            return (
              <Card key={last.key}>
                <CardHeader title={last.name} description={`${s.length} result${s.length > 1 ? 's' : ''} · range ${rangeText(last.low, last.high)} ${last.unit ?? ''}`} action={<FlagPill flag={last.flag as never} />} />
                <CardBody>
                  <div className="mb-2 flex items-baseline gap-3">
                    <span className="text-3xl font-bold text-navy">{last.value}</span><span className="text-sm text-slate-500">{last.unit} · {fmtDate(last.at)}</span>
                    {prev && delta !== 0 && <span className={cn('ml-auto flex items-center gap-1 text-sm font-medium', delta > 0 ? 'text-rose-700' : 'text-emerald-700')}>{delta > 0 ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}{delta > 0 ? '+' : ''}{Math.round(delta * 10) / 10} since {fmtDate(prev.at)}</span>}
                  </div>
                  <TrendChart points={s.map((p) => ({ at: p.at, numeric: p.numeric! }))} low={last.low} high={last.high} unit={last.unit} name={last.name} />
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
      <ClinicalNotice />
    </div>
  );
}
export default function TrendsPage() {
  return <RequireAuth>{() => <Inner />}</RequireAuth>;
}
