'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, CircleAlert, CircleX } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, EmptyState, LoadingBlock, Notice, Select, buttonClass, cn } from '@hnw/ui';
import { SCREENING_QUESTIONS } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { useDonor } from '@/lib/blood';
import { MemberPage } from '@/components/blood-ui';

interface Result { outcome: 'ELIGIBLE' | 'DEFER' | 'NOT_ELIGIBLE'; until: string | null; reasons: string[]; note: string; kind: string }

function Screening() {
  const qc = useQueryClient();
  const q = useDonor();
  const [kind, setKind] = useState('WHOLE_BLOOD');
  const [answers, setAnswers] = useState<Record<string, boolean | undefined>>({});
  const m = useMutation({ mutationFn: () => api<Result>('/blood/donor/screening', { method: 'POST', body: { kind, answers } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['blood', 'donor'] }) });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  const d = q.data?.donor;
  if (!d) return <EmptyState title="Register as a donor first" description="We need your age, weight and sex to check the rules." action={<Link href="/blood-bank/donor-registration" className={buttonClass({ variant: 'accent', size: 'sm' })}>Register</Link>} />;
  const questions = SCREENING_QUESTIONS.filter((x) => !('femaleOnly' in x && x.femaleOnly) || d.sex !== 'MALE');
  const answered = questions.every((x) => answers[x.key] !== undefined);
  const r = m.data;
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
        <Card><CardHeader title="Quick health questions" description="Answer honestly — it protects you and the patient. Answers are encrypted." action={
          <Select aria-label="Donation type" value={kind} onChange={(e) => setKind(e.target.value)} className="w-auto"><option value="WHOLE_BLOOD">Whole blood</option><option value="APHERESIS">Platelets (apheresis)</option></Select>
        } />
          <CardBody className="divide-y divide-navy-50 p-0">
            {questions.map((x, i) => (
              <fieldset key={x.key} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <legend className="sr-only">{x.text}</legend>
                <p className="text-sm text-slate-700"><span className="mr-2 text-slate-400">{i + 1}.</span>{x.text}</p>
                <div className="flex shrink-0 gap-2" role="radiogroup" aria-label={x.text}>
                  {[{ v: false, l: 'No' }, { v: true, l: 'Yes' }].map((o) => (
                    <button key={o.l} type="button" role="radio" aria-checked={answers[x.key] === o.v} onClick={() => setAnswers({ ...answers, [x.key]: o.v })} className={cn('min-w-16 rounded-full px-4 py-1.5 text-sm font-medium ring-1 transition', answers[x.key] === o.v ? (o.v ? 'bg-amber-500 text-white ring-amber-500' : 'bg-navy text-white ring-navy') : 'bg-white text-slate-700 ring-slate-200 hover:bg-slate-50')}>{o.l}</button>
                  ))}
                </div>
              </fieldset>
            ))}
          </CardBody>
          <div className="flex items-center justify-between gap-3 border-t border-navy-50 p-5">
            <p className="text-xs text-slate-500">{questions.filter((x) => answers[x.key] !== undefined).length} of {questions.length} answered</p>
            <Button type="submit" variant="accent" disabled={!answered || m.isPending}>{m.isPending ? 'Checking…' : 'Check my eligibility'}</Button>
          </div>
        </Card>
      </form>
      <aside className="space-y-4">
        {m.error && <Notice tone="danger">{m.error instanceof ApiError ? m.error.message : 'Could not check'}</Notice>}
        {r ? (
          <Card className={cn('ring-2', r.outcome === 'ELIGIBLE' ? 'ring-emerald-500' : r.outcome === 'DEFER' ? 'ring-amber-400' : 'ring-slate-400')}><CardBody className="space-y-3">
            {r.outcome === 'ELIGIBLE' ? <CheckCircle2 className="h-9 w-9 text-emerald-600" /> : r.outcome === 'DEFER' ? <CircleAlert className="h-9 w-9 text-amber-500" /> : <CircleX className="h-9 w-9 text-slate-500" />}
            <h2 className="text-lg font-semibold text-navy">{r.outcome === 'ELIGIBLE' ? 'You can book a donation' : r.outcome === 'DEFER' ? `Please wait until ${r.until ? fmtDate(r.until) : 'later'}` : 'Please don’t donate'}</h2>
            {r.reasons.length > 0 && <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">{r.reasons.map((x) => <li key={x}>{x}</li>)}</ul>}
            <p className="text-xs text-slate-500">{r.note}</p>
            {r.outcome === 'ELIGIBLE' && <Link href="/blood-bank/donation-appointment" className={buttonClass({ variant: 'accent', size: 'sm' })}>Book a donation</Link>}
            {r.outcome === 'NOT_ELIGIBLE' && <p className="text-sm text-slate-600">Thank you for wanting to help. You can still support patients by sharing blood drives with friends and family.</p>}
          </CardBody></Card>
        ) : d.screening ? (
          <Notice title="Last check">On {fmtDate(d.screening.at)}: {d.screening.outcome === 'ELIGIBLE' ? 'eligible' : d.screening.outcome === 'DEFER' ? `wait until ${d.screening.until ? fmtDate(d.screening.until) : 'later'}` : 'not eligible'}. A check is valid for 30 days.</Notice>
        ) : <Notice title="Why we ask">These are the standard questions blood centres in India ask under national blood transfusion guidelines.</Notice>}
        <p className="text-xs text-slate-500">This is guidance, not a medical decision. On the day, a doctor checks your haemoglobin, pulse and blood pressure.</p>
      </aside>
    </div>
  );
}
export default function EligibilityScreening() {
  return <MemberPage title="Can I donate?" description="Eleven quick questions, then we tell you whether you can book now."><RequireAuth>{() => <Screening />}</RequireAuth></MemberPage>;
}
