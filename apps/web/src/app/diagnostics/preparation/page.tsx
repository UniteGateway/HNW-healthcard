'use client';
import Link from 'next/link';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Droplets, Pill, Shirt, Utensils } from 'lucide-react';
import { Card, CardBody, CardHeader, ErrorState, LoadingBlock, PageHeader } from '@hnw/ui';
import { api } from '@/lib/api';
import { useMe } from '@/lib/session';
import { fmtDateTime } from '@/lib/format';
import type { LabBookingDetail } from '@/lib/labs';
import { ClinicalNotice } from '@/components/lab-ui';

const GENERAL = [
  { icon: Utensils, t: 'Fasting', d: 'For fasting tests, eat nothing for the hours stated (usually 8–12). Plain water is fine. Book an early slot.' },
  { icon: Pill, t: 'Medicines', d: 'Keep taking regular medicines unless your doctor says otherwise. Tell the lab about blood thinners or diabetes medicines.' },
  { icon: Droplets, t: 'Urine samples', d: 'Use the sterile container. Collect a mid-stream sample, ideally the first of the morning.' },
  { icon: Shirt, t: 'Scans', d: 'Wear loose clothes without metal. Tell the centre about implants, pregnancy or kidney problems.' },
];

function Inner() {
  const id = useSearchParams().get('booking');
  const me = useMe().data;
  const b = useQuery({ queryKey: ['labs', 'booking', id], queryFn: () => api<LabBookingDetail>(`/diagnostics/bookings/${id}`), enabled: !!id && !!me });
  return (
    <div className="space-y-6">
      {id && (b.isLoading ? <LoadingBlock rows={3} /> : b.error ? <ErrorState error={b.error} /> : b.data && (
        <Card>
          <CardHeader title={`For your booking ${b.data.code}`} description={fmtDateTime(b.data.slot.startsAt)} action={<Link href={`/diagnostics/bookings/${b.data.id}`} className="text-sm font-medium text-orange-600 hover:underline">Back to booking</Link>} />
          <CardBody className="space-y-3">
            {b.data.tests.map((t) => (
              <div key={t.id} className="rounded-2xl bg-soft p-4 text-sm">
                <p className="font-semibold text-navy">{t.name}</p>
                {t.fastingHours > 0 ? <p className="text-amber-800">Fast for {t.fastingHours} hours — no food from {fmtDateTime(new Date(new Date(b.data!.slot.startsAt).getTime() - t.fastingHours * 3_600_000))}. Water is fine.</p> : <p className="text-slate-600">No fasting needed.</p>}
                {t.preparation && <p className="text-slate-700">{t.preparation}</p>}
              </div>
            ))}
          </CardBody>
        </Card>
      ))}
      <div className="grid gap-4 sm:grid-cols-2">{GENERAL.map((g) => <div key={g.t} className="rounded-2xl bg-white p-5 shadow-card ring-1 ring-navy-100/60"><g.icon className="h-5 w-5 text-orange" /><p className="mt-2 font-semibold text-navy">{g.t}</p><p className="text-sm text-slate-600">{g.d}</p></div>)}</div>
      <ClinicalNotice />
    </div>
  );
}
export default function Preparation() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <PageHeader eyebrow="Labs & diagnostics" title="Preparing for your test" description="Simple steps so your results are accurate." />
      <Suspense fallback={<LoadingBlock rows={4} />}><Inner /></Suspense>
    </div>
  );
}
