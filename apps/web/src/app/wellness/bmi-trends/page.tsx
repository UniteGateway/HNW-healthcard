'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Notice, Table, Td } from '@hnw/ui';
import { BMI_BANDS, BMI_BAND_LABEL, BMI_NOTE, type BmiBand } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { BAND_TONE, TrendLine, WellPage, WellSafety, useData, type Measurement } from '@/components/wellness-ui';

const today = () => new Date().toISOString().slice(0, 10);
interface Data { heightCm: number | null; items: Measurement[]; targetKg: number | null }
const BAND_NAME: Record<BmiBand, string> = { UNDER: 'Underweight', NORMAL: 'Healthy range', OVER: 'Overweight', OBESE: 'Obesity range' };

function Body() {
  const qc = useQueryClient();
  const q = useData<Data>('/wellness/measurements');
  const [f, setF] = useState({ measuredOn: today(), weightKg: '', waistCm: '' });
  const add = useMutation({
    mutationFn: () => api('/wellness/measurements', { method: 'POST', body: { measuredOn: f.measuredOn, weightKg: Number(f.weightKg), ...(f.waistCm ? { waistCm: Number(f.waistCm) } : {}) } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['well'] }); setF({ ...f, weightKg: '', waistCm: '' }); },
  });
  const del = useMutation({ mutationFn: (id: string) => api(`/wellness/measurements/${id}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['well'] }) });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data!;
  if (!d.heightCm) return <EmptyState title="We need your height first" description="Take the fitness assessment to record your height, then track weight and BMI here." action={<Link href="/wellness/fitness-assessment" className="font-semibold text-orange-600 underline">Take the assessment</Link>} />;
  const last = d.items.at(-1);
  return (
    <div className="space-y-6">
      <div className="grid gap-4 lg:grid-cols-3">
        <Card><CardBody className="space-y-2">
          <p className="text-sm text-slate-500">Latest BMI</p>
          <p className="text-3xl font-bold text-navy">{last?.bmi ?? '—'}</p>
          {last?.band && <Badge tone={BAND_TONE[last.band]}>{BAND_NAME[last.band as BmiBand]}</Badge>}
          {last?.waistHigh && <p className="text-sm text-amber-700">Waist is above the Indian guideline (90 cm men, 80 cm women). Worth discussing with a doctor.</p>}
        </CardBody></Card>
        <Card className="lg:col-span-2"><CardBody>
          <p className="mb-3 text-sm font-semibold text-navy">BMI bands for Indian adults</p>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {BMI_BANDS.map((b) => <li key={b} className={`rounded-xl p-3 text-sm ring-1 ${last?.band === b ? 'bg-emerald-50 ring-emerald-300' : 'bg-soft ring-navy-50'}`}><p className="font-semibold text-navy">{BAND_NAME[b]}</p><p className="text-slate-500">{BMI_BAND_LABEL[b]}</p></li>)}
          </ul>
          <p className="mt-3 text-xs text-slate-500">{BMI_NOTE}</p>
        </CardBody></Card>
      </div>
      <Card>
        <CardHeader title="Add a weigh-in" description="Weigh at the same time of day, ideally in the morning." />
        <CardBody>
          <form onSubmit={(e) => { e.preventDefault(); add.mutate(); }} className="grid gap-3 sm:grid-cols-4 sm:items-end">
            <Field label="Date" htmlFor="d"><Input id="d" type="date" max={today()} value={f.measuredOn} onChange={(e) => setF({ ...f, measuredOn: e.target.value })} required /></Field>
            <Field label="Weight (kg)" htmlFor="w"><Input id="w" type="number" step="0.1" min={30} max={250} value={f.weightKg} onChange={(e) => setF({ ...f, weightKg: e.target.value })} required /></Field>
            <Field label="Waist (cm, optional)" htmlFor="wc"><Input id="wc" type="number" step="0.5" min={40} max={200} value={f.waistCm} onChange={(e) => setF({ ...f, waistCm: e.target.value })} /></Field>
            <Button type="submit" variant="accent" loading={add.isPending}><Plus className="h-4 w-4" /> Save</Button>
          </form>
          {add.error && <Notice tone="danger" className="mt-3">{(add.error as ApiError).message}</Notice>}
        </CardBody>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardHeader title="Weight (kg)" /><CardBody><TrendLine name="Weight" unit="kg" data={d.items.map((i) => ({ date: i.measuredOn, value: i.weightKg }))} target={d.targetKg} /></CardBody></Card>
        <Card><CardHeader title="BMI" /><CardBody><TrendLine name="BMI" unit="" color="#059669" data={d.items.filter((i) => i.bmi).map((i) => ({ date: i.measuredOn, value: i.bmi! }))} /></CardBody></Card>
      </div>
      <Card><CardHeader title="All entries" /><CardBody>
        <Table head={['Date', 'Weight', 'Waist', 'BMI', '']}>
          {[...d.items].reverse().map((i) => <tr key={i.id}><Td>{fmtDate(i.measuredOn)}</Td><Td>{i.weightKg} kg</Td><Td>{i.waistCm ? `${i.waistCm} cm` : '—'}</Td><Td>{i.bmi}</Td><Td><button aria-label={`Delete weigh-in on ${fmtDate(i.measuredOn)}`} onClick={() => del.mutate(i.id)} className="text-slate-400 hover:text-red-600"><Trash2 className="h-4 w-4" /></button></Td></tr>)}
        </Table>
      </CardBody></Card>
    </div>
  );
}

export default function BmiTrends() {
  return <WellPage title="BMI & weight trends" description="Weight, waist and BMI over time, read with the lower cut-offs recommended for Asian adults."><Body /><WellSafety /></WellPage>;
}
