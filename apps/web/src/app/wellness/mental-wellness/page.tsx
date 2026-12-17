'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Field, LoadingBlock, Notice, Textarea } from '@hnw/ui';
import { MOOD_LABEL, PHQ4, PHQ_OPTIONS } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { CrisisHelp, WellPage, useData } from '@/components/wellness-ui';

interface Entry { id: string; kind: 'MOOD' | 'PHQ4'; loggedOn: string; mood: number | null; score: number | null; band: string | null; crisis: boolean; note: string | null }
interface Result { total: number; band: string; crisis: boolean; followUp: boolean; message: string }
const FACES = ['', '😞', '🙁', '😐', '🙂', '😄'];

function MoodLog() {
  const qc = useQueryClient();
  const [mood, setMood] = useState(0); const [note, setNote] = useState('');
  const m = useMutation({ mutationFn: () => api('/wellness/mood', { method: 'POST', body: { loggedOn: new Date().toISOString().slice(0, 10), mood, note: note || undefined } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['well'] }); setNote(''); } });
  return (
    <Card>
      <CardHeader title="How are you feeling today?" />
      <CardBody className="space-y-3">
        <div role="radiogroup" aria-label="Mood" className="flex flex-wrap gap-2">
          {[1, 2, 3, 4, 5].map((n) => <button key={n} role="radio" aria-checked={mood === n} onClick={() => setMood(n)} className={`flex flex-col items-center rounded-2xl px-3 py-2 text-xs ring-1 ${mood === n ? 'bg-emerald-50 ring-emerald-400' : 'bg-white ring-navy-100'}`}><span className="text-2xl" aria-hidden>{FACES[n]}</span>{MOOD_LABEL[n]}</button>)}
        </div>
        <Field label="A note for yourself (optional, private)" htmlFor="n"><Textarea id="n" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <Button variant="accent" disabled={!mood} loading={m.isPending} onClick={() => m.mutate()}>Save check-in</Button>
        {m.isSuccess && <p className="text-sm text-emerald-700">Saved.</p>}
        {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
      </CardBody>
    </Card>
  );
}

function SelfCheck() {
  const qc = useQueryClient();
  const [a, setA] = useState<Record<string, number>>({});
  const [selfHarm, setSelfHarm] = useState<boolean | null>(null);
  const m = useMutation({ mutationFn: () => api<Result>('/wellness/mood-check', { method: 'POST', body: { answers: a, selfHarm } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['well'] }) });
  const done = PHQ4.every((q) => a[q.key] !== undefined) && selfHarm !== null;
  if (m.data) return (
    <Card className={m.data.crisis ? 'ring-2 ring-rose-300' : ''}><CardHeader title="Your self-check" /><CardBody className="space-y-3">
      {m.data.crisis ? <CrisisHelp title="Please reach out now" /> : <p className="text-sm text-slate-700">{m.data.message}</p>}
      {m.data.followUp && <div className="flex flex-wrap gap-2"><Link href="/telemedicine/available-doctors?specialty=psychiatry" className="rounded-full bg-navy px-4 py-2 text-sm font-semibold text-white">Talk to a professional</Link><a href="tel:14416" className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-navy ring-1 ring-navy-100">Call Tele-MANAS 14416</a></div>}
      <p className="text-xs text-slate-500">This short check (PHQ-4) is a screening tool, not a diagnosis. Your answers are encrypted, only you can see them, and they’re never shared with employers, insurers or anyone else.</p>
      <Button variant="ghost" size="sm" onClick={() => { m.reset(); setA({}); setSelfHarm(null); }}>Done</Button>
    </CardBody></Card>
  );
  return (
    <Card>
      <CardHeader title="Two-minute self-check" description="Over the last two weeks, how often have you been bothered by the following?" />
      <CardBody className="space-y-4">
        {PHQ4.map((q) => (
          <fieldset key={q.key}><legend className="text-sm font-medium text-slate-800">{q.text}</legend>
            <div className="mt-2 flex flex-wrap gap-2">{PHQ_OPTIONS.map(([v, l]) => <label key={v} className={`cursor-pointer rounded-full px-3 py-1.5 text-sm ring-1 ${a[q.key] === v ? 'bg-navy text-white ring-navy' : 'bg-white text-slate-700 ring-navy-100'}`}><input type="radio" className="sr-only" name={q.key} checked={a[q.key] === v} onChange={() => setA({ ...a, [q.key]: v })} />{l}</label>)}</div>
          </fieldset>
        ))}
        <fieldset><legend className="text-sm font-medium text-slate-800">Have you had thoughts that you would be better off dead, or of hurting yourself?</legend>
          <div className="mt-2 flex gap-2">{[[true, 'Yes'], [false, 'No']].map(([v, l]) => <label key={String(v)} className={`cursor-pointer rounded-full px-4 py-1.5 text-sm ring-1 ${selfHarm === v ? 'bg-navy text-white ring-navy' : 'bg-white text-slate-700 ring-navy-100'}`}><input type="radio" className="sr-only" name="sh" checked={selfHarm === v} onChange={() => setSelfHarm(v as boolean)} />{l as string}</label>)}</div>
        </fieldset>
        {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
        <Button variant="accent" disabled={!done} loading={m.isPending} onClick={() => m.mutate()}>See result</Button>
      </CardBody>
    </Card>
  );
}

function History() {
  const q = useData<Entry[]>('/wellness/mood');
  if (q.isLoading) return <LoadingBlock rows={3} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const rows = q.data!.slice(0, 12);
  return (
    <Card><CardHeader title="Recent check-ins" description="Private to you." /><CardBody>
      {!rows.length ? <p className="text-sm text-slate-500">No check-ins yet.</p> : (
        <ul className="divide-y divide-navy-50">
          {rows.map((r) => <li key={r.id} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span className="text-slate-500">{fmtDate(r.loggedOn)}</span>
            {r.kind === 'MOOD' ? <span><span aria-hidden>{FACES[r.mood!]}</span> {MOOD_LABEL[r.mood!]}{r.note && <span className="ml-2 text-slate-400">“{r.note}”</span>}</span> : <Badge tone={r.crisis ? 'danger' : r.band === 'NONE' || r.band === 'MILD' ? 'neutral' : 'warning'}>Self-check{r.crisis ? ' — help shown' : ''}</Badge>}
          </li>)}
        </ul>
      )}
    </CardBody></Card>
  );
}

export default function MentalWellness() {
  return (
    <WellPage title="Mental wellness" description="Check in with yourself, notice patterns, and get support when you need it.">
      <CrisisHelp />
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-6"><MoodLog /><History /></div>
        <div className="space-y-6"><SelfCheck />
          <Card><CardBody className="space-y-2 text-sm text-slate-600">
            <p className="flex items-center gap-2 font-semibold text-navy"><Lock className="h-4 w-4" /> Private by design</p>
            <p>Mood notes and self-checks are encrypted and only visible to you. HNW staff, doctors and employers can’t see them unless you choose to share in a consultation.</p>
            <p>Try a <Link href="/wellness/meditation" className="font-semibold text-orange-600 underline">breathing exercise</Link> or join the <Link href="/community/groups" className="font-semibold text-orange-600 underline">Calm minds</Link> peer group.</p>
          </CardBody></Card>
        </div>
      </div>
    </WellPage>
  );
}
