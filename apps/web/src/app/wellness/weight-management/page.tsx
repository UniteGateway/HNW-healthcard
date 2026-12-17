'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Target } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Notice } from '@hnw/ui';
import { WELLNESS_LIMITS } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { TrendLine, WellPage, WellSafety, useData, type Measurement } from '@/components/wellness-ui';

interface Data { heightCm: number | null; items: Measurement[]; targetKg: number | null; targetDate: string | null }
const HABITS = ['Fill half your plate with vegetables and dal; keep rice and rotis to a quarter.', 'Swap sugary drinks for water, buttermilk or unsweetened tea.', 'Walk 10 minutes after each main meal.', 'Sleep 7–9 hours — short sleep makes hunger harder to manage.', 'Weigh once a week at the same time, not every day.'];

function Body() {
  const qc = useQueryClient();
  const q = useData<Data>('/wellness/measurements');
  const [f, setF] = useState({ targetKg: '', targetDate: '' });
  const save = useMutation({ mutationFn: () => api('/wellness/goal', { method: 'PUT', body: { targetKg: Number(f.targetKg), targetDate: f.targetDate } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['well'] }) });
  const clear = useMutation({ mutationFn: () => api('/wellness/goal', { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['well'] }) });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data!;
  if (!d.heightCm || !d.items.length) return <EmptyState title="Start with the assessment" description="We need your height and current weight to check a goal is safe." action={<Link href="/wellness/fitness-assessment" className="font-semibold text-orange-600 underline">Take the assessment</Link>} />;
  const first = d.items[0]!, last = d.items.at(-1)!;
  const change = Math.round((last.weightKg - first.weightKg) * 10) / 10;
  return (
    <div className="space-y-6">
      <div className="grid gap-4 lg:grid-cols-3">
        <Card><CardBody className="space-y-1"><p className="text-sm text-slate-500">Current weight</p><p className="text-3xl font-bold text-navy">{last.weightKg} kg</p><p className="text-sm text-slate-500">{change === 0 ? 'No change' : `${change > 0 ? '+' : ''}${change} kg`} since {fmtDate(first.measuredOn)}</p></CardBody></Card>
        <Card className="lg:col-span-2"><CardBody className="space-y-2">
          {d.targetKg ? (
            <>
              <p className="flex items-center gap-2 text-sm text-slate-500"><Target className="h-4 w-4 text-emerald-600" /> Your goal</p>
              <p className="text-xl font-semibold text-navy">{d.targetKg} kg by {fmtDate(d.targetDate!)}</p>
              <p className="text-sm text-slate-600">{Math.abs(Math.round((last.weightKg - d.targetKg) * 10) / 10)} kg to go.</p>
              <Button size="sm" variant="ghost" onClick={() => clear.mutate()} loading={clear.isPending}>Remove goal</Button>
            </>
          ) : <p className="text-sm text-slate-600">No goal set. A realistic goal for most adults is 5–10% of body weight over 3–6 months.</p>}
        </CardBody></Card>
      </div>
      <Card>
        <CardHeader title={d.targetKg ? 'Change your goal' : 'Set a goal'} description={`We check that it’s safe: no faster than ${WELLNESS_LIMITS.maxWeeklyLossKg} kg a week, and not below a healthy BMI of ${WELLNESS_LIMITS.minTargetBmi}.`} />
        <CardBody>
          <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="grid gap-3 sm:grid-cols-3 sm:items-end">
            <Field label="Target weight (kg)" htmlFor="t"><Input id="t" type="number" step="0.1" min={30} max={250} value={f.targetKg} onChange={(e) => setF({ ...f, targetKg: e.target.value })} required /></Field>
            <Field label="By" htmlFor="b"><Input id="b" type="date" min={new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10)} value={f.targetDate} onChange={(e) => setF({ ...f, targetDate: e.target.value })} required /></Field>
            <Button type="submit" variant="accent" loading={save.isPending}>Save goal</Button>
          </form>
          {save.error && <Notice tone="warning" className="mt-3">{(save.error as ApiError).message}</Notice>}
          {save.isSuccess && <p className="mt-3 text-sm text-emerald-700">Goal saved.</p>}
        </CardBody>
      </Card>
      <Card><CardHeader title="Progress" /><CardBody><TrendLine name="Weight" unit="kg" data={d.items.map((i) => ({ date: i.measuredOn, value: i.weightKg }))} target={d.targetKg} /></CardBody></Card>
      <Card><CardHeader title="Habits that help" /><CardBody><ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-700">{HABITS.map((h) => <li key={h}>{h}</li>)}</ul>
        <p className="mt-3 text-sm text-slate-600">Want personal advice? <Link href="/wellness/dietitian-booking" className="font-semibold text-orange-600 underline">See a dietitian or doctor</Link>. Weight-loss medicines and very low-calorie diets need a doctor’s supervision.</p></CardBody></Card>
    </div>
  );
}

export default function WeightManagement() {
  return <WellPage title="Weight goal" description="Set a safe, realistic goal and track steady progress."><Body /><WellSafety /></WellPage>;
}
