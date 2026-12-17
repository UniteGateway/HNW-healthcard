'use client';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Info, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, Field, Input, LoadingBlock, Notice, Table, Td } from '@hnw/ui';
import { GROWTH_SOURCE_LABEL, ageLabel } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { useChildPart, type ChildView, type Growth } from '@/lib/bsquare';
import { BsqPage, ChildSafety, ConsentGate } from '@/components/bsquare-ui';
import { GrowthChart } from '@/components/growth-chart';

interface GrowthData { child: ChildView; canAdd: boolean; entries: Growth[] }

function AddEntry({ child }: { child: ChildView }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ measuredOn: new Date().toISOString().slice(0, 10), heightCm: '', weightKg: '', headCm: '' });
  const m = useMutation({
    mutationFn: () => api<{ warning: string | null; bmi: number | null }>(`/bsq/children/${child.id}/growth`, { method: 'POST', body: { measuredOn: f.measuredOn, ...(f.heightCm ? { heightCm: Number(f.heightCm) } : {}), ...(f.weightKg ? { weightKg: Number(f.weightKg) } : {}), ...(f.headCm ? { headCm: Number(f.headCm) } : {}) } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['bsq'] }); setF({ ...f, heightCm: '', weightKg: '', headCm: '' }); },
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <Card>
      <CardHeader title="Add a measurement" description="Measure height without shoes, against a wall, and weight on a level floor." />
      <CardBody>
        <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
          <Field label="Date" htmlFor="d"><Input id="d" type="date" value={f.measuredOn} max={new Date().toISOString().slice(0, 10)} onChange={set('measuredOn')} required /></Field>
          <Field label="Height (cm)" htmlFor="h"><Input id="h" type="number" step="0.1" min={40} max={210} value={f.heightCm} onChange={set('heightCm')} /></Field>
          <Field label="Weight (kg)" htmlFor="w"><Input id="w" type="number" step="0.1" min={1.5} max={160} value={f.weightKg} onChange={set('weightKg')} /></Field>
          {child.ageMonths < 36 ? <Field label="Head (cm)" htmlFor="hc"><Input id="hc" type="number" step="0.1" min={30} max={60} value={f.headCm} onChange={set('headCm')} /></Field> : <span className="hidden lg:block" />}
          <Button type="submit" variant="accent" loading={m.isPending} disabled={!f.heightCm && !f.weightKg && !f.headCm}><Plus className="h-4 w-4" /> Save</Button>
        </form>
        {m.data?.warning && <Notice tone="warning" className="mt-3">{m.data.warning}</Notice>}
        {m.isSuccess && !m.data?.warning && <p className="mt-3 text-sm text-emerald-700">Saved{m.data?.bmi ? `. BMI ${m.data.bmi}` : ''}.</p>}
        {m.error && <Notice tone="danger" className="mt-3">{(m.error as ApiError).message}</Notice>}
      </CardBody>
    </Card>
  );
}

function GrowthPanel({ child }: { child: ChildView }) {
  const qc = useQueryClient();
  const q = useChildPart<GrowthData>(child.id, 'growth');
  const del = useMutation({ mutationFn: (id: string) => api(`/bsq/children/${child.id}/growth/${id}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['bsq'] }) });
  if (q.isLoading || !q.data) return <LoadingBlock rows={5} />;
  const entries = q.data.entries;
  const withPct = entries.filter((e) => e.heightPercentile != null || e.weightPercentile != null || e.bmiPercentile != null);
  return (
    <div className="space-y-6">
      <ConsentGate child={child} purpose="GROWTH_TRACKING"><AddEntry child={child} /></ConsentGate>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader title="Height by age" description="Centimetres, from your child’s own measurements" /><CardBody><GrowthChart entries={entries} field="heightCm" unit="cm" name="Height" /></CardBody></Card>
        <Card><CardHeader title="Weight by age" description="Kilograms, from your child’s own measurements" /><CardBody><GrowthChart entries={entries} field="weightKg" unit="kg" name="Weight" /></CardBody></Card>
      </div>
      <Card>
        <CardHeader title="Percentiles" description="Read by a qualified professional from the IAP or WHO growth charts they use." />
        <CardBody className="space-y-3 text-sm">
          {withPct.length ? (
            <ul className="divide-y divide-navy-50">{withPct.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span><span className="font-medium text-navy">{fmtDate(e.measuredOn)}</span> <span className="text-slate-500">· age {ageLabel(e.ageMonths)} · {GROWTH_SOURCE_LABEL[e.source]}</span>{e.percentileNote && <span className="block text-xs text-slate-500">{e.percentileNote}</span>}</span>
                <span className="flex flex-wrap gap-1.5">
                  {e.heightPercentile != null && <Badge tone="info">Height: {e.heightPercentile}th</Badge>}
                  {e.weightPercentile != null && <Badge tone="info">Weight: {e.weightPercentile}th</Badge>}
                  {e.bmiPercentile != null && <Badge tone="info">BMI: {e.bmiPercentile}th</Badge>}
                </span>
              </li>
            ))}</ul>
          ) : <p className="text-slate-500">No percentiles recorded yet. A paediatrician or a school camp doctor can add them when they measure your child.</p>}
          <p className="flex gap-2 rounded-2xl bg-soft p-3 text-slate-600"><Info className="h-4 w-4 shrink-0" /> HNW doesn’t calculate percentiles or label growth as normal or abnormal. A single number says little on its own; the trend over time, read by a doctor, matters most.</p>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="All entries" />
        {entries.length ? (
          <Table head={['Date', 'Age', 'Height', 'Weight', 'BMI', 'Source', '']}>
            {[...entries].reverse().map((e) => (
              <tr key={e.id}>
                <Td>{fmtDate(e.measuredOn)}</Td><Td>{ageLabel(e.ageMonths)}</Td><Td>{e.heightCm != null ? `${e.heightCm} cm` : '—'}</Td><Td>{e.weightKg != null ? `${e.weightKg} kg` : '—'}</Td><Td>{e.bmi ?? '—'}</Td>
                <Td><Badge tone={e.source === 'PARENT' ? 'neutral' : 'info'}>{GROWTH_SOURCE_LABEL[e.source]}</Badge></Td>
                <Td>{e.source === 'PARENT' && <button aria-label={`Delete entry from ${fmtDate(e.measuredOn)}`} onClick={() => del.mutate(e.id)} className="rounded-full p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 className="h-4 w-4" /></button>}</Td>
              </tr>
            ))}
          </Table>
        ) : <CardBody><p className="text-sm text-slate-500">No entries yet.</p></CardBody>}
      </Card>
      <ChildSafety />
    </div>
  );
}

export default function GrowthPage() {
  return <BsqPage title="Growth" description="Height and weight over time, from you, your doctor and school camps.">{(c) => c && <GrowthPanel child={c} />}</BsqPage>;
}
