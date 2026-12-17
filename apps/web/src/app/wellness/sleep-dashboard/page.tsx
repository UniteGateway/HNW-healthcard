'use client';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Moon, Star } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Notice, Table, Td } from '@hnw/ui';
import { api, ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { TrendLine, WellPage, WellSafety, useData } from '@/components/wellness-ui';

interface Sleep { id: string; sleptOn: string; hours: number; quality: number; bedtime: string | null; source: string }
interface Data { items: Sleep[]; guide: { min: number; max: number; note: string }; avg: number | null; inRange: number; nights: number }
const yesterday = () => new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);

function Body() {
  const qc = useQueryClient();
  const q = useData<Data>('/wellness/sleep');
  const [f, setF] = useState({ sleptOn: yesterday(), hours: '7', quality: 3, bedtime: '23:00' });
  const add = useMutation({ mutationFn: () => api('/wellness/sleep', { method: 'POST', body: { sleptOn: f.sleptOn, hours: Number(f.hours), quality: f.quality, bedtime: f.bedtime || undefined } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['well'] }) });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data!;
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <Card><CardBody><p className="text-sm text-slate-500">Average (14 nights)</p><p className="text-3xl font-bold text-navy">{d.avg ?? '—'}<span className="text-base font-medium text-slate-400"> h</span></p></CardBody></Card>
        <Card><CardBody><p className="text-sm text-slate-500">Nights in the 7–9 h range</p><p className="text-3xl font-bold text-navy">{d.inRange}<span className="text-base font-medium text-slate-400"> / {d.nights}</span></p></CardBody></Card>
        <Card><CardBody className="text-sm text-slate-600"><Moon className="mb-1 h-5 w-5 text-indigo-500" />{d.guide.note}</CardBody></Card>
      </div>
      <Card>
        <CardHeader title="Log last night" />
        <CardBody>
          <form onSubmit={(e) => { e.preventDefault(); add.mutate(); }} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
            <Field label="Night of" htmlFor="d"><Input id="d" type="date" max={new Date().toISOString().slice(0, 10)} value={f.sleptOn} onChange={(e) => setF({ ...f, sleptOn: e.target.value })} required /></Field>
            <Field label="Hours slept" htmlFor="h"><Input id="h" type="number" step="0.5" min={0} max={16} value={f.hours} onChange={(e) => setF({ ...f, hours: e.target.value })} required /></Field>
            <Field label="Bedtime" htmlFor="b"><Input id="b" type="time" value={f.bedtime} onChange={(e) => setF({ ...f, bedtime: e.target.value })} /></Field>
            <fieldset><legend className="mb-1.5 text-sm font-medium text-slate-700">How rested?</legend>
              <div className="flex gap-1">{[1, 2, 3, 4, 5].map((n) => <button type="button" key={n} aria-label={`${n} of 5`} aria-pressed={f.quality === n} onClick={() => setF({ ...f, quality: n })}><Star className={`h-6 w-6 ${n <= f.quality ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} /></button>)}</div>
            </fieldset>
            <Button type="submit" variant="accent" loading={add.isPending}>Save</Button>
          </form>
          {add.error && <Notice tone="danger" className="mt-3">{(add.error as ApiError).message}</Notice>}
        </CardBody>
      </Card>
      <Card><CardHeader title="Hours of sleep" /><CardBody><TrendLine name="Sleep" unit="h" color="#6366f1" data={[...d.items].reverse().map((s) => ({ date: s.sleptOn, value: s.hours }))} target={7} /></CardBody></Card>
      <Card><CardHeader title="Recent nights" /><CardBody>
        {!d.items.length ? <EmptyState title="No nights logged" description="Log last night’s sleep above." /> : (
          <Table head={['Night of', 'Hours', 'Rested', 'Bedtime']}>
            {d.items.slice(0, 14).map((s) => <tr key={s.id}><Td>{fmtDate(s.sleptOn)} {s.source !== 'MANUAL' && <Badge tone="info">Device</Badge>}</Td><Td>{s.hours} h</Td><Td>{'★'.repeat(s.quality)}<span className="text-slate-300">{'★'.repeat(5 - s.quality)}</span></Td><Td>{s.bedtime ?? '—'}</Td></tr>)}
          </Table>
        )}
      </CardBody></Card>
    </div>
  );
}

export default function SleepDashboard() {
  return <WellPage title="Sleep" description="Good sleep supports mood, weight and heart health."><Body /><WellSafety /></WellPage>;
}
