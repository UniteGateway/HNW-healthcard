'use client';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ArrowRight, History, Star } from 'lucide-react';
import { Card, EmptyState, ErrorState, LoadingBlock, PageHeader, Tabs, buttonClass } from '@hnw/ui';
import { RequireAuth } from '@/lib/session';
import { useRealtime } from '@/lib/realtime';
import { fmtDateTime, formatINR } from '@/lib/format';
import { KIND_LABEL, MODE_LABEL, hasRx, isActive, useMyConsults } from '@/lib/tele';
import { Avatar, ConsultBadge, ModeIcon } from '@/components/tele-ui';

function Inner() {
  useRealtime();
  const initial = useSearchParams().get('tab') === 'feedback' ? 'feedback' : 'all';
  const [tab, setTab] = useState<'all' | 'active' | 'done' | 'feedback'>(initial);
  const q = useMyConsults();
  const all = q.data ?? [];
  const rows = all.filter((c) => (tab === 'active' ? isActive(c.status) : tab === 'done' ? c.status === 'COMPLETED' : tab === 'feedback' ? c.status === 'COMPLETED' && !c.feedback : true));
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <PageHeader eyebrow="Telemedicine" title="My consultations" description="Every teleconsultation, with notes, prescriptions and shared reports." actions={<Link href="/telemedicine/available-doctors" className={buttonClass({ variant: 'accent' })}>New consultation</Link>} />
      <Tabs value={tab} onChange={setTab} items={[
        { value: 'all', label: 'All', count: all.length },
        { value: 'active', label: 'Active', count: all.filter((c) => isActive(c.status)).length },
        { value: 'done', label: 'Completed', count: all.filter((c) => c.status === 'COMPLETED').length },
        { value: 'feedback', label: 'To rate', count: all.filter((c) => c.status === 'COMPLETED' && !c.feedback).length },
      ]} />
      {q.isLoading ? <LoadingBlock rows={5} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : rows.length === 0 ? (
        <EmptyState icon={<History className="h-8 w-8" />} title={tab === 'feedback' ? 'Nothing to rate' : 'No consultations yet'} description="Consult a verified doctor by video, audio or chat." action={<Link href="/telemedicine" className={buttonClass({ variant: 'secondary' })}>Go to telemedicine</Link>} />
      ) : (
        <div className="space-y-3">
          {rows.map((c) => (
            <Card key={c.id} className="transition hover:shadow-lift">
              <Link href={`/telemedicine/consultations/${c.id}`} className="flex flex-wrap items-center gap-4 p-4 sm:flex-nowrap">
                <Avatar name={c.doctor.name} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-navy">{c.doctor.name} <span className="font-normal text-slate-500">· {c.doctor.specialtyLabel}</span></p>
                  <p className="flex flex-wrap items-center gap-x-3 text-sm text-slate-500">
                    <span>{KIND_LABEL[c.kind]}</span>
                    <span className="inline-flex items-center gap-1"><ModeIcon mode={c.mode} className="h-3.5 w-3.5" />{MODE_LABEL[c.mode]}</span>
                    <span>{fmtDateTime(c.completedAt ?? c.scheduledFor ?? c.queuedAt)}</span>
                    {hasRx(c.prescription) && <span className="text-orange-600">℞ {c.prescription.code}</span>}
                    {c.notes && <span className="truncate text-navy">{c.notes.provisionalDiagnosis}</span>}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  {c.feedback && <span className="inline-flex items-center gap-1 text-sm text-slate-600"><Star className="h-4 w-4 fill-gold text-gold" aria-hidden />{c.feedback.rating}</span>}
                  <span className="text-sm text-slate-500">{c.feePaise > 0 ? formatINR(c.feePaise) : c.covered ? 'Covered' : ''}</span>
                  <ConsultBadge status={c.status} />
                  <ArrowRight className="h-4 w-4 text-slate-400" aria-hidden />
                </div>
              </Link>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export default function ConsultationHistory() {
  return <RequireAuth>{() => <Suspense fallback={<LoadingBlock rows={5} />}><Inner /></Suspense>}</RequireAuth>;
}
