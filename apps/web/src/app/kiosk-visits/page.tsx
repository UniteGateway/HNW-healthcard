'use client';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MonitorSmartphone, Stethoscope } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Notice } from '@hnw/ui';
import { REFERRAL_URGENCY_LABELS, type ReferralUrgency } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { RequireAuth } from '@/lib/session';
import { ReadingList, type Bmi, type Reading } from '@/components/kiosk-ui';

interface Visit { id: string; code: string; kiosk: { name: string; city: string; code: string }; completedAt: string; readings: Reading[]; bmi: Bmi | null; referral: { specialty: string; specialtyLabel: string; urgency: string; status: string; note: string | null } | null }
interface Data { note: string; visits: Visit[] }

function Suggestion({ v }: { v: Visit }) {
  const qc = useQueryClient();
  const m = useMutation({ mutationFn: (status: 'BOOKED' | 'DISMISSED') => api(`/kiosk/my-visits/${v.id}/referral`, { method: 'PATCH', body: { status } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['kiosk', 'my-visits'] }) });
  const r = v.referral!;
  const urgent = r.urgency === 'URGENT';
  return (
    <div className={`rounded-2xl p-4 ring-1 ${urgent ? 'bg-red-50 ring-red-200' : 'bg-orange-50 ring-orange-200'}`}>
      <p className="flex items-center gap-2 font-semibold text-navy"><Stethoscope className="h-4 w-4 text-orange-600" aria-hidden /> {urgent ? 'Emergency care was advised' : `See a ${r.specialtyLabel} doctor — ${REFERRAL_URGENCY_LABELS[r.urgency as ReferralUrgency].toLowerCase()}`}</p>
      {r.note && <p className="mt-1 text-sm text-slate-700">Kiosk note: {r.note}</p>}
      {urgent && <p className="mt-1 text-sm text-red-800">If you haven’t been seen yet and feel unwell, call 108 now.</p>}
      {r.status === 'SUGGESTED' ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/telemedicine" className="inline-flex items-center rounded-xl bg-orange px-3 py-1.5 text-sm font-semibold text-white hover:bg-orange-600">Talk to a doctor online</Link>
          <Link href="/hospitals" className="inline-flex items-center rounded-xl bg-white px-3 py-1.5 text-sm font-semibold text-navy ring-1 ring-navy-100 hover:ring-navy-300">Book an OPD visit</Link>
          <Button size="sm" variant="ghost" loading={m.isPending} onClick={() => m.mutate('BOOKED')}>I’ve seen a doctor</Button>
          <Button size="sm" variant="ghost" loading={m.isPending} onClick={() => m.mutate('DISMISSED')}>Not needed</Button>
        </div>
      ) : <p className="mt-2 text-xs text-slate-500">{r.status === 'BOOKED' ? 'You told us you’ve seen a doctor.' : 'You marked this as not needed.'}</p>}
    </div>
  );
}

function Visits() {
  const q = useQuery({ queryKey: ['kiosk', 'my-visits'], queryFn: () => api<Data>('/kiosk/my-visits') });
  if (q.isLoading) return <LoadingBlock rows={5} />;
  if (q.error) return <ErrorState error={q.error} />;
  const { visits, note } = q.data!;
  return (
    <div className="space-y-6">
      <Notice tone="info" title="These are screening checks">{note}</Notice>
      {visits.length ? visits.map((v) => (
        <Card key={v.id}>
          <CardHeader title={v.kiosk.name.replace(' (Sample)', '')} description={`${v.kiosk.city} · ${fmtDateTime(v.completedAt)} · visit ${v.code}`} action={v.readings.some((r) => r.flag !== 'NORMAL') ? <Badge tone="warning">Some readings outside range</Badge> : <Badge tone="success">All in range</Badge>} />
          <CardBody className="space-y-4">
            <ReadingList readings={v.readings} bmi={v.bmi} />
            {v.referral && <Suggestion v={v} />}
          </CardBody>
        </Card>
      )) : <EmptyState icon={<MonitorSmartphone className="h-8 w-8" />} title="No kiosk visits yet" description="Visit an HNW health kiosk with your membership card for a free BP, sugar, oxygen, temperature and BMI check." />}
    </div>
  );
}

export default function KioskVisitsPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange">Health</p>
      <h1 className="text-3xl font-bold tracking-tight text-navy">Kiosk health checks</h1>
      <p className="mb-6 mt-1 text-sm text-slate-600">Readings from HNW health kiosks. Only you can see them; the kiosk can’t after 12 hours.</p>
      <RequireAuth>{() => <Visits />}</RequireAuth>
    </div>
  );
}
