'use client';
import Link from 'next/link';
import { useState } from 'react';
import { ArrowRight, FlaskConical } from 'lucide-react';
import { Badge, EmptyState, ErrorState, LoadingBlock, PageHeader, Tabs, buttonClass } from '@hnw/ui';
import { LAB_ACTIVE, LAB_SLOT_LABEL } from '@hnw/validation';
import { RequireAuth } from '@/lib/session';
import { useRealtime } from '@/lib/realtime';
import { fmtDateTime, formatINR } from '@/lib/format';
import { useMyLabBookings } from '@/lib/labs';
import { LabBookingBadge, RxBadge } from '@/components/lab-ui';

function Inner() {
  useRealtime();
  const q = useMyLabBookings();
  const [tab, setTab] = useState<'active' | 'reports' | 'all'>('active');
  const all = q.data ?? [];
  const isActive = (s: string) => (LAB_ACTIVE as string[]).includes(s);
  const rows = all.filter((b) => (tab === 'active' ? isActive(b.status) : tab === 'reports' ? b.hasReport : true));
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <PageHeader eyebrow="Labs & diagnostics" title="My lab bookings" description="Track each sample from collection to report." actions={<Link href="/diagnostics/labs" className={buttonClass({ variant: 'accent' })}>Book a test</Link>} />
      <Tabs value={tab} onChange={setTab} items={[{ value: 'active', label: 'In progress', count: all.filter((b) => isActive(b.status)).length }, { value: 'reports', label: 'Reports', count: all.filter((b) => b.hasReport).length }, { value: 'all', label: 'All', count: all.length }]} />
      {q.isLoading ? <LoadingBlock rows={5} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : rows.length === 0 ? (
        <EmptyState icon={<FlaskConical className="h-8 w-8" />} title={tab === 'active' ? 'Nothing in progress' : 'No bookings yet'} description="Book a lab test or a scan at a verified lab." action={<Link href="/diagnostics" className={buttonClass({ variant: 'secondary' })}>Go to diagnostics</Link>} />
      ) : (
        <ul className="space-y-3">
          {rows.map((b) => (
            <li key={b.id}>
              <Link href={b.hasReport ? `/diagnostics/reports/${b.id}` : `/diagnostics/bookings/${b.id}`} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-card ring-1 ring-navy-100/60 transition hover:shadow-lift">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-navy">{b.tests.join(', ')}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{b.code} · {LAB_SLOT_LABEL[b.kind]} · {fmtDateTime(b.startsAt)} · {b.lab.displayName}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5"><LabBookingBadge status={b.status} /><RxBadge status={b.rxStatus} />{b.covered && <Badge tone="gold">Membership</Badge>}</div>
                </div>
                <span className="flex items-center gap-2 text-sm"><span className="font-medium text-navy">{b.covered && b.feePaise === 0 ? 'Covered' : formatINR(b.feePaise)}</span><ArrowRight className="h-4 w-4 text-slate-400" /></span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
export default function MyLabBookings() {
  return <RequireAuth>{() => <Inner />}</RequireAuth>;
}
