'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CalendarCheck2, FileCheck2, FileWarning, FlaskConical, Gauge, Home, ScanLine, Building2 } from 'lucide-react';
import { Badge, EmptyState, ErrorState, Input, LoadingBlock, PageHeader, Select, Stat } from '@hnw/ui';
import { LAB_SLOT_LABEL } from '@hnw/validation';
import { api, qs } from '@/lib/api';
import { fmtTime, formatINR } from '@/lib/format';
import { LabBookingBadge, RxBadge } from '@/components/lab-ui';
import { WelcomeBanner, GlassStat, IMG } from '@/components/visuals';
import { useOrg } from '../org-context';
import { LabTabs } from './lab-tabs';
import { istToday, type LabOverview, type LabQueueItem } from './lab-data';

const KIND_ICON = { HOME_COLLECTION: Home, LAB_VISIT: Building2, IMAGING: ScanLine } as const;

export default function LabToday() {
  const { org } = useOrg();
  const [date, setDate] = useState(istToday());
  const [filter, setFilter] = useState('open');
  const ov = useQuery({ queryKey: ['lab', org.id, 'overview'], queryFn: () => api<LabOverview>(`/orgs/${org.id}/lab/overview`), refetchInterval: 30_000 });
  const q = useQuery({ queryKey: ['lab', org.id, 'bookings', date, filter], queryFn: () => api<LabQueueItem[]>(`/orgs/${org.id}/lab/bookings${qs(filter === 'rx' ? { rx: 'PENDING' } : filter === 'open' ? { status: 'BOOKED,COLLECTED,PROCESSING' } : { date, status: filter })}`), refetchInterval: 20_000 });
  if (org.type !== 'DIAGNOSTIC_LAB') return <EmptyState title="Lab tools are for diagnostic labs" />;
  const o = ov.data;
  const util = o && o.week.capacity ? Math.round((o.week.booked / o.week.capacity) * 100) : 0;
  return (
    <div>
      <WelcomeBanner image={IMG.labs} eyebrow="Laboratory" title={org.displayName} description="Bookings, prescriptions to check, samples and reports — in one place. Patient details are visible to your lab team only." aside={<div className="flex gap-3"><GlassStat value={o?.today ?? '—'} label="Bookings today" /><GlassStat value={`${util}%`} label="Next 7 days booked" /></div>} />
      <div className="mt-6"><LabTabs orgId={org.id} /></div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat icon={<FileWarning />} accent="orange" label="Prescriptions to check" value={o?.rxPending ?? '—'} tone={o && o.rxPending > 0 ? 'alert' : undefined} hint="Before the test can be done" />
        <Stat icon={<CalendarCheck2 />} label="To collect today" value={o?.toCollect ?? '—'} hint="Booked, not yet collected" />
        <Stat icon={<FlaskConical />} accent="gold" label="In the lab" value={o?.inLab ?? '—'} hint="Collected or processing" />
        <Stat icon={<FileCheck2 />} accent="green" label="Reports released" value={o?.ready30 ?? '—'} hint="Last 30 days" />
      </div>
      <div className="mt-6 flex flex-wrap items-end gap-3">
        <label className="text-sm"><span className="mb-1 block text-slate-500">Date</span><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} disabled={filter === 'rx' || filter === 'open'} className="h-10 w-44" /></label>
        <label className="text-sm"><span className="mb-1 block text-slate-500">Show</span><Select value={filter} onChange={(e) => setFilter(e.target.value)} className="h-10 w-60"><option value="open">Open work (all days)</option><option value="">All bookings that day</option><option value="BOOKED">To collect</option><option value="COLLECTED,PROCESSING">In the lab</option><option value="REPORT_READY">Report released</option><option value="rx">Prescriptions to check (all days)</option></Select></label>
      </div>
      <div className="mt-4 space-y-2">
        {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : q.data!.length === 0 ? (
          <EmptyState icon={<Gauge className="h-8 w-8" />} title="Nothing here" description="No bookings match this view. Open more slots so members can book." action={<Link href={`/partner/${org.id}/lab/slots`} className="text-sm font-semibold text-orange-600 underline">Open slots</Link>} />
        ) : q.data!.map((b) => {
          const Icon = KIND_ICON[b.kind];
          return (
            <Link key={b.id} href={`/partner/${org.id}/lab/bookings/${b.id}`} className="flex flex-wrap items-center gap-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-navy-100/60 transition hover:shadow-lift">
              <span className="w-16 text-center"><span className="block text-lg font-bold text-navy">{fmtTime(b.startsAt)}</span><Icon className="mx-auto h-4 w-4 text-orange" aria-label={LAB_SLOT_LABEL[b.kind]} /></span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-navy">{b.patient ? `${b.patient.name} · ${b.patient.age} yrs` : 'Patient'} <span className="font-mono text-xs font-normal text-slate-500">{b.code}</span></p>
                <p className="truncate text-sm text-slate-600">{b.tests.join(', ')}</p>
                <div className="mt-1 flex flex-wrap gap-1.5"><LabBookingBadge status={b.status} /><RxBadge status={b.rxStatus} />{b.covered && <Badge tone="gold">Member benefit</Badge>}</div>
              </div>
              <span className="flex items-center gap-2 text-sm text-slate-600">{b.covered && b.feePaise === 0 ? 'Covered' : formatINR(b.feePaise)}<ArrowRight className="h-4 w-4" /></span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
