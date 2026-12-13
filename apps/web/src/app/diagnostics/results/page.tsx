'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LineChart as LineIcon, TestTube2 } from 'lucide-react';
import { EmptyState, ErrorState, Input, LoadingBlock, PageHeader, buttonClass } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import type { ResultPoint } from '@/lib/labs';
import { ClinicalNotice, FlagPill, rangeText } from '@/components/lab-ui';

function Inner() {
  const q = useQuery({ queryKey: ['labs', 'results'], queryFn: () => api<ResultPoint[]>('/diagnostics/results') });
  const [filter, setFilter] = useState('');
  const rows = useMemo(() => [...(q.data ?? [])].reverse().filter((r) => !filter || `${r.name} ${r.test}`.toLowerCase().includes(filter.toLowerCase())), [q.data, filter]);
  const byDate = useMemo(() => {
    const m = new Map<string, ResultPoint[]>();
    for (const r of rows) m.set(r.bookingId, [...(m.get(r.bookingId) ?? []), r]);
    return [...m.values()];
  }, [rows]);
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <PageHeader eyebrow="Labs & diagnostics" title="My results" description="Every result from your HNW lab reports, newest first." actions={<Link href="/diagnostics/trends" className={buttonClass({ variant: 'accent' })}><LineIcon className="h-4 w-4" /> Trends</Link>} />
      <Input aria-label="Filter results" placeholder="Filter, e.g. cholesterol" value={filter} onChange={(e) => setFilter(e.target.value)} className="max-w-sm" />
      {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : byDate.length === 0 ? (
        <EmptyState icon={<TestTube2 className="h-8 w-8" />} title="No results yet" description="Results appear here when a lab releases your report." />
      ) : byDate.map((group) => (
        <section key={group[0].bookingId} className="overflow-hidden rounded-3xl bg-white shadow-card ring-1 ring-navy-100/60">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-navy-50 px-5 py-3">
            <p className="font-semibold text-navy">{fmtDate(group[0].at)} · {group[0].lab}</p>
            <Link href={`/diagnostics/reports/${group[0].bookingId}`} className="text-sm font-medium text-orange-600 hover:underline">Open report</Link>
          </header>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <tbody>
                {group.map((r) => (
                  <tr key={r.key + r.test} className="border-t border-navy-50 first:border-0">
                    <td className="px-3 py-2.5 sm:px-5"><span className="text-navy">{r.name}</span><span className="block text-xs text-slate-500">{r.test}</span></td>
                    <td className="px-3 py-2.5 font-semibold text-navy sm:px-5">{r.value} <span className="font-normal text-slate-500">{r.unit}</span><span className="block text-xs font-normal text-slate-500 sm:hidden">Range {rangeText(r.low, r.high)}</span></td>
                    <td className="hidden px-5 py-2.5 text-slate-500 sm:table-cell">{rangeText(r.low, r.high)}</td>
                    <td className="px-3 py-2.5 sm:px-5"><FlagPill flag={r.flag as never} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
      <ClinicalNotice />
    </div>
  );
}
export default function ResultsPage() {
  return <RequireAuth>{() => <Inner />}</RequireAuth>;
}
