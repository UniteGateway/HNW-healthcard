'use client';
import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { MessageCircleQuestion } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, LoadingBlock, Notice } from '@hnw/ui';
import { AGE_BAND_LABEL, type AgeBand, type MilestoneAnswer } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { useChildPart, type ChildView, type Followups } from '@/lib/bsquare';
import { BsqPage, ChildSafety, ConsentGate } from '@/components/bsquare-ui';
import { LinkButton } from '@/components/link-button';

interface Data { child: ChildView; items: Array<{ key: string; area: string; text: string }>; history: Array<Followups & { id: string; band: AgeBand; completedAt: string; answers: Record<string, MilestoneAnswer> }> }
const ANS: Array<[MilestoneAnswer, string]> = [['YES', 'Yes'], ['NOT_YET', 'Not yet'], ['UNSURE', 'Not sure']];

function Followup({ f }: { f: Followups }) {
  return (
    <div className="space-y-2 text-sm">
      <p className="text-slate-700">{f.message}</p>
      {f.discuss.length > 0 && <ul className="list-disc space-y-1 pl-5 text-slate-600">{f.discuss.map((d) => <li key={d.key}><span className="font-medium">{d.area}:</span> {d.text}</li>)}</ul>}
    </div>
  );
}

function Checklist({ child }: { child: ChildView }) {
  const qc = useQueryClient();
  const q = useChildPart<Data>(child.id, 'checklist');
  const [answers, setAnswers] = useState<Record<string, MilestoneAnswer>>({});
  useEffect(() => { setAnswers({}); }, [child.id]);
  const m = useMutation({ mutationFn: () => api<Followups>('/bsq/checklist', { method: 'POST', body: { childId: child.id, answers } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['bsq'] }) });
  if (q.isLoading || !q.data) return <LoadingBlock rows={5} />;
  const items = q.data.items;
  const done = items.every((i) => answers[i.key]);
  return (
    <div className="space-y-6">
      <Notice tone="info" title="A conversation starter, not a test">Children develop at different speeds. This list has no score. Anything marked “not yet” or “not sure” is simply worth mentioning to your paediatrician.</Notice>
      <ConsentGate child={child} purpose="GROWTH_TRACKING">
        <Card>
          <CardHeader title={`Milestones for ${AGE_BAND_LABEL[child.band].toLowerCase()}`} description={`${Object.keys(answers).length} of ${items.length} answered`} />
          <CardBody>
            <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
              <ul className="divide-y divide-navy-50">
                {items.map((i) => (
                  <li key={i.key} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <span className="text-sm"><span className="mr-2 rounded-full bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-700">{i.area}</span>{i.text}</span>
                    <span role="radiogroup" aria-label={i.text} className="flex shrink-0 gap-1.5">
                      {ANS.map(([v, l]) => <button type="button" key={v} role="radio" aria-checked={answers[i.key] === v} onClick={() => setAnswers({ ...answers, [i.key]: v })} className={`rounded-full px-3 py-1 text-xs font-medium ring-1 ${answers[i.key] === v ? (v === 'YES' ? 'bg-emerald-600 text-white ring-emerald-600' : 'bg-navy text-white ring-navy') : 'bg-white text-slate-600 ring-navy-100 hover:bg-navy-50'}`}>{l}</button>)}
                    </span>
                  </li>
                ))}
              </ul>
              {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
              <Button type="submit" variant="accent" disabled={!done} loading={m.isPending}>Save checklist</Button>
            </form>
            {m.data && <div className="mt-4 rounded-2xl bg-soft p-4"><Followup f={m.data} />{m.data.discuss.length > 0 && <LinkButton href={`/bsquare/expert-booking?child=${child.id}`} size="sm" variant="secondary" className="mt-3"><MessageCircleQuestion className="h-4 w-4" /> Talk to a paediatrician</LinkButton>}</div>}
          </CardBody>
        </Card>
      </ConsentGate>
      <Card>
        <CardHeader title="Earlier checklists" />
        <CardBody>
          {q.data.history.length ? <ul className="divide-y divide-navy-50">{q.data.history.map((h) => <li key={h.id} className="space-y-1 py-3"><p className="text-sm font-medium text-navy">{fmtDate(h.completedAt)} · {AGE_BAND_LABEL[h.band]} · {h.answered} of {h.total} answered</p><Followup f={h} /></li>)}</ul> : <p className="text-sm text-slate-500">None yet.</p>}
        </CardBody>
      </Card>
      <ChildSafety />
    </div>
  );
}

export default function DevelopmentPage() {
  return <BsqPage title="Development milestones" description="A simple checklist to notice what your child is doing and what to ask the doctor about.">{(c) => c && <Checklist child={c} />}</BsqPage>;
}
