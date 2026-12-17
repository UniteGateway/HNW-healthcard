'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ShieldAlert } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, Field, Input, Notice, Select } from '@hnw/ui';
import { ACTIVITY_LEVELS, ACTIVITY_LEVEL_LABEL, BMI_BAND_LABEL, DIET_LABEL, DIET_PREFERENCES, FITNESS_GOALS, FITNESS_GOAL_LABEL, READINESS_QUESTIONS, type BmiBand } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { BAND_TONE, WellPage, WellSafety, useData } from '@/components/wellness-ui';

interface Profile { heightCm: number; activityLevel: string; goal: string; diet: string; answers: Record<string, boolean>; weightKg: number | null; fitness: { restingPulse?: number | null; pushUps?: number | null; walkMinutes?: number | null } }
interface Result { readiness: { status: 'CLEARED' | 'DOCTOR_FIRST'; flagged: string[] }; bmi: number; bmiBand: BmiBand }

function Form() {
  const qc = useQueryClient();
  const prev = useData<Profile | null>('/wellness/profile');
  const [f, setF] = useState({ heightCm: '', weightKg: '', activityLevel: 'LIGHT', goal: 'GENERAL', diet: 'VEG', restingPulse: '', pushUps: '', walkMinutes: '' });
  const [ans, setAns] = useState<Record<string, boolean | undefined>>({});
  useEffect(() => {
    const p = prev.data;
    if (p) {
      setF((x) => ({ ...x, heightCm: String(p.heightCm), weightKg: p.weightKg ? String(p.weightKg) : '', activityLevel: p.activityLevel, goal: p.goal, diet: p.diet, restingPulse: p.fitness.restingPulse ? String(p.fitness.restingPulse) : '', pushUps: p.fitness.pushUps != null ? String(p.fitness.pushUps) : '', walkMinutes: p.fitness.walkMinutes ? String(p.fitness.walkMinutes) : '' }));
      setAns(Object.fromEntries(READINESS_QUESTIONS.map((q) => [q.key, !!p.answers[q.key]])));
    }
  }, [prev.data]);
  const m = useMutation({
    mutationFn: () => api<Result>('/wellness/assessment', { method: 'POST', body: {
      heightCm: Number(f.heightCm), weightKg: Number(f.weightKg), activityLevel: f.activityLevel, goal: f.goal, diet: f.diet, answers: ans,
      ...(f.restingPulse ? { restingPulse: Number(f.restingPulse) } : {}), ...(f.pushUps ? { pushUps: Number(f.pushUps) } : {}), ...(f.walkMinutes ? { walkMinutes: Number(f.walkMinutes) } : {}),
    } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['well'] }),
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const answered = READINESS_QUESTIONS.every((q) => ans[q.key] !== undefined);
  if (m.data) {
    const r = m.data;
    return (
      <Card><CardBody className="space-y-4">
        {r.readiness.status === 'CLEARED'
          ? <p className="flex items-center gap-2 text-lg font-semibold text-emerald-700"><CheckCircle2 className="h-6 w-6" /> You’re ready to build up gradually</p>
          : <p className="flex items-center gap-2 text-lg font-semibold text-amber-700"><ShieldAlert className="h-6 w-6" /> Please check with a doctor before stepping up</p>}
        {r.readiness.status === 'DOCTOR_FIRST' && <p className="text-sm text-slate-600">You answered yes to {r.readiness.flagged.length} question{r.readiness.flagged.length > 1 ? 's' : ''}. That doesn’t mean something is wrong — a doctor can tell you what’s right for you. Your plan keeps to light activity until then.</p>}
        <p className="flex items-center gap-2 text-sm text-slate-700">Your BMI is <span className="font-semibold">{r.bmi}</span> <Badge tone={BAND_TONE[r.bmiBand]}>{BMI_BAND_LABEL[r.bmiBand]}</Badge></p>
        <div className="flex flex-wrap gap-2">
          <Link href="/wellness/fitness-plan" className="rounded-full bg-emerald-700 px-4 py-2 text-sm font-semibold text-white">See your plan</Link>
          {r.readiness.status === 'DOCTOR_FIRST' && <Link href="/telemedicine/available-doctors?specialty=general-medicine" className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-navy ring-1 ring-navy-100">Talk to a doctor</Link>}
          <Button variant="ghost" onClick={() => m.reset()}>Edit answers</Button>
        </div>
      </CardBody></Card>
    );
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-6">
      <Card>
        <CardHeader title="1. Health check before activity" description="Based on the PAR-Q+ questionnaire. Answer honestly — your answers are encrypted and only you see them." />
        <CardBody className="space-y-3">
          {READINESS_QUESTIONS.map((q, i) => (
            <fieldset key={q.key} className="flex flex-col gap-2 rounded-2xl bg-soft p-3 sm:flex-row sm:items-center sm:justify-between">
              <legend className="sr-only">{q.text}</legend>
              <p className="text-sm text-slate-800"><span className="mr-1 text-slate-400">{i + 1}.</span>{q.text}</p>
              <div className="flex shrink-0 gap-2" role="radiogroup" aria-label={q.text}>
                {[true, false].map((v) => (
                  <button type="button" key={String(v)} role="radio" aria-checked={ans[q.key] === v} onClick={() => setAns({ ...ans, [q.key]: v })} className={`rounded-full px-4 py-1.5 text-sm font-medium ring-1 ${ans[q.key] === v ? (v ? 'bg-amber-500 text-white ring-amber-500' : 'bg-emerald-700 text-white ring-emerald-700') : 'bg-white text-slate-700 ring-navy-100'}`}>{v ? 'Yes' : 'No'}</button>
                ))}
              </div>
            </fieldset>
          ))}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="2. About you" />
        <CardBody className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Height (cm)" htmlFor="h" required><Input id="h" type="number" step="0.1" min={120} max={230} value={f.heightCm} onChange={set('heightCm')} required /></Field>
          <Field label="Weight (kg)" htmlFor="w" required><Input id="w" type="number" step="0.1" min={30} max={250} value={f.weightKg} onChange={set('weightKg')} required /></Field>
          <Field label="How active are you now?" htmlFor="a"><Select id="a" value={f.activityLevel} onChange={set('activityLevel')}>{ACTIVITY_LEVELS.map((l) => <option key={l} value={l}>{ACTIVITY_LEVEL_LABEL[l]}</option>)}</Select></Field>
          <Field label="Main goal" htmlFor="g"><Select id="g" value={f.goal} onChange={set('goal')}>{FITNESS_GOALS.map((l) => <option key={l} value={l}>{FITNESS_GOAL_LABEL[l]}</option>)}</Select></Field>
          <Field label="Diet" htmlFor="di"><Select id="di" value={f.diet} onChange={set('diet')}>{DIET_PREFERENCES.map((l) => <option key={l} value={l}>{DIET_LABEL[l]}</option>)}</Select></Field>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="3. Simple fitness checks (optional)" description="Skip any you’re unsure about. Stop if anything hurts." />
        <CardBody className="grid gap-4 sm:grid-cols-3">
          <Field label="Resting pulse (beats/min)" htmlFor="p" hint="Count for 30 seconds after sitting quietly, then double it."><Input id="p" type="number" min={35} max={140} value={f.restingPulse} onChange={set('restingPulse')} /></Field>
          <Field label="Push-ups in a row" htmlFor="pu" hint="Wall or knee push-ups are fine."><Input id="pu" type="number" min={0} max={200} value={f.pushUps} onChange={set('pushUps')} /></Field>
          <Field label="Comfortable brisk walk (minutes)" htmlFor="wm"><Input id="wm" type="number" min={5} max={60} value={f.walkMinutes} onChange={set('walkMinutes')} /></Field>
        </CardBody>
      </Card>
      {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
      <div className="flex items-center gap-3">
        <Button type="submit" variant="accent" loading={m.isPending} disabled={!answered}>See my results</Button>
        {!answered && <p className="text-sm text-slate-500">Answer all {READINESS_QUESTIONS.length} health questions to continue.</p>}
      </div>
    </form>
  );
}

export default function FitnessAssessment() {
  return (
    <WellPage title="Fitness assessment" description="A few questions to check it’s safe to be more active, and to shape your plan. Takes about 3 minutes.">
      <Form />
      <WellSafety />
    </WellPage>
  );
}
