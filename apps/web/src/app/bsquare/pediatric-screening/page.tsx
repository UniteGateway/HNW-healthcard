'use client';
import Link from 'next/link';
import { Eye, Info, Stethoscope } from 'lucide-react';
import { Card, CardBody, CardHeader, EmptyState, LoadingBlock } from '@hnw/ui';
import { SCREENING_KIND_LABEL, SCREENING_OUTCOME_HELP } from '@hnw/validation';
import { fmtDate } from '@/lib/format';
import { useChildPart, type ChildView, type Screening } from '@/lib/bsquare';
import { BsqPage, ChildSafety, OutcomeBadge } from '@/components/bsquare-ui';

function List({ child }: { child: ChildView }) {
  const q = useChildPart<{ screenings: Screening[] }>(child.id, 'screenings');
  if (q.isLoading || !q.data) return <LoadingBlock rows={4} />;
  const rows = q.data.screenings;
  return (
    <div className="space-y-6">
      {rows.length ? rows.map((s) => (
        <Card key={s.id}>
          <CardHeader title={<span className="flex items-center gap-2"><Eye className="h-4 w-4 text-sky-600" aria-hidden />{SCREENING_KIND_LABEL[s.kind]}</span>} description={`${s.provider}${s.camp ? ` · ${s.camp.title}, ${s.camp.school}` : ''} · released ${fmtDate(s.releasedAt)}`} action={<OutcomeBadge outcome={s.outcome} />} />
          <CardBody className="space-y-3 text-sm">
            <p className="rounded-2xl bg-soft p-3 text-slate-600">{SCREENING_OUTCOME_HELP[s.outcome]}</p>
            <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">What was observed</p><p className="mt-1 text-slate-700">{s.observations}</p></div>
            {s.advice && <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Advice</p><p className="mt-1 text-slate-700">{s.advice}</p></div>}
            {s.professionalName && <p className="text-xs text-slate-500">Recorded by {s.professionalName}</p>}
            {s.outcome !== 'NO_CONCERN' && <Link href={`/bsquare/expert-booking?child=${child.id}`} className="inline-flex items-center gap-1 text-sm font-semibold text-orange-600 hover:underline"><Stethoscope className="h-4 w-4" aria-hidden /> Book a follow-up</Link>}
          </CardBody>
        </Card>
      )) : <EmptyState icon={<Eye className="h-8 w-8" />} title="No screening results yet" description="Results appear here after a school health camp you consented to, once the doctor releases them." />}
      <p className="flex gap-2 text-sm text-slate-500"><Info className="h-4 w-4 shrink-0" aria-hidden /> A screening checks for signs that need a closer look. It isn’t a diagnosis, and HNW never predicts illness.</p>
      <ChildSafety />
    </div>
  );
}

export default function ScreeningPage() {
  return <BsqPage title="Health screening results" description="Vision, hearing, dental and growth checks by verified doctors at school camps.">{(c) => c && <List child={c} />}</BsqPage>;
}
