'use client';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Notice, Select, Table, Td } from '@hnw/ui';
import { INTENSITIES, INTENSITY_LABEL, WORKOUT_LABEL, WORKOUT_TYPES, type WorkoutType } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { WeeklyBars, WellPage, WellSafety, useData, type Workout } from '@/components/wellness-ui';

const today = () => new Date().toISOString().slice(0, 10);

function Body() {
  const qc = useQueryClient();
  const q = useData<{ items: Workout[]; weeks: Array<{ week: string; minutes: number }>; target: number }>('/wellness/workouts');
  const [f, setF] = useState({ loggedOn: today(), type: 'WALK', minutes: '30', intensity: 'MODERATE', steps: '', note: '' });
  const add = useMutation({
    mutationFn: () => api('/wellness/workouts', { method: 'POST', body: { loggedOn: f.loggedOn, type: f.type, minutes: Number(f.minutes), intensity: f.intensity, ...(f.steps ? { steps: Number(f.steps) } : {}), ...(f.note ? { note: f.note } : {}) } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['well'] }); setF({ ...f, steps: '', note: '' }); },
  });
  const del = useMutation({ mutationFn: (id: string) => api(`/wellness/workouts/${id}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['well'] }) });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Log a workout" />
        <CardBody>
          <form onSubmit={(e) => { e.preventDefault(); add.mutate(); }} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6 lg:items-end">
            <Field label="Date" htmlFor="d"><Input id="d" type="date" max={today()} value={f.loggedOn} onChange={set('loggedOn')} required /></Field>
            <Field label="Activity" htmlFor="t"><Select id="t" value={f.type} onChange={set('type')}>{WORKOUT_TYPES.map((t) => <option key={t} value={t}>{WORKOUT_LABEL[t]}</option>)}</Select></Field>
            <Field label="Minutes" htmlFor="m"><Input id="m" type="number" min={5} max={300} value={f.minutes} onChange={set('minutes')} required /></Field>
            <Field label="Effort" htmlFor="i"><Select id="i" value={f.intensity} onChange={set('intensity')}>{INTENSITIES.map((t) => <option key={t} value={t}>{INTENSITY_LABEL[t]}</option>)}</Select></Field>
            <Field label="Steps (optional)" htmlFor="s"><Input id="s" type="number" min={0} max={80000} value={f.steps} onChange={set('steps')} /></Field>
            <Button type="submit" variant="accent" loading={add.isPending}><Plus className="h-4 w-4" /> Save</Button>
          </form>
          {add.error && <Notice tone="danger" className="mt-3">{(add.error as ApiError).message}</Notice>}
          {add.isSuccess && <p className="mt-3 text-sm text-emerald-700">Saved. Nice work!</p>}
        </CardBody>
      </Card>
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (
        <>
          <Card><CardHeader title="Active minutes per week" description="Moderate minutes count once, vigorous minutes twice; light activity isn’t counted towards the goal." /><CardBody><WeeklyBars data={q.data!.weeks} target={q.data!.target} /></CardBody></Card>
          <Card>
            <CardHeader title="History" />
            <CardBody>
              {!q.data!.items.length ? <EmptyState title="No workouts yet" description="Every walk counts. Log your first one above." /> : (
                <Table head={['Date', 'Activity', 'Minutes', 'Effort', 'Steps', '']}>
                  {q.data!.items.slice(0, 40).map((w) => (
                    <tr key={w.id}>
                      <Td>{fmtDate(w.loggedOn)}</Td>
                      <Td>{WORKOUT_LABEL[w.type as WorkoutType]} {w.source !== 'MANUAL' && <Badge tone="info">Device</Badge>}</Td>
                      <Td>{w.minutes}</Td><Td className="capitalize">{w.intensity.toLowerCase()}</Td><Td>{w.steps?.toLocaleString('en-IN') ?? '—'}</Td>
                      <Td>{w.source === 'MANUAL' && <button aria-label={`Delete ${WORKOUT_LABEL[w.type as WorkoutType]} on ${fmtDate(w.loggedOn)}`} onClick={() => del.mutate(w.id)} className="text-slate-400 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>}</Td>
                    </tr>
                  ))}
                </Table>
              )}
            </CardBody>
          </Card>
        </>
      )}
    </div>
  );
}

export default function WorkoutTracker() {
  return <WellPage title="Workout tracker" description="Log walks, yoga, sport — anything that gets you moving."><Body /><WellSafety /></WellPage>;
}
