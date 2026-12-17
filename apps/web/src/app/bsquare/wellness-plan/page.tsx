'use client';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Apple, Bike, Monitor, Moon } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, Field, Input, LoadingBlock, Notice, Table, Td } from '@hnw/ui';
import type { WellnessFeedback } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { useChildPart, type ChildView, type Guide, type WellnessLog } from '@/lib/bsquare';
import { BsqPage, ConsentGate } from '@/components/bsquare-ui';

interface Data { canLog: boolean; guide: Guide; logs: WellnessLog[]; averages: { sleepHours: number | null; activeMinutes: number | null; screenMinutes: number | null; fruitVegServings: number | null }; feedback: Partial<Record<'sleep' | 'active' | 'screen', WellnessFeedback>> }
const FB: Record<WellnessFeedback, { t: string; tone: 'success' | 'warning' | 'info' }> = { WITHIN: { t: 'Within the guide', tone: 'success' }, BELOW: { t: 'Below the guide', tone: 'warning' }, ABOVE: { t: 'Above the guide', tone: 'warning' } };
const today = () => new Date().toISOString().slice(0, 10);

function Plan({ child }: { child: ChildView }) {
  const qc = useQueryClient();
  const q = useChildPart<Data>(child.id, 'wellness');
  const [f, setF] = useState({ loggedOn: today(), sleepHours: '', activeMinutes: '', screenMinutes: '', fruitVegServings: '' });
  const num = (v: string) => (v === '' ? undefined : Number(v));
  const m = useMutation({
    mutationFn: () => api('/bsq/wellness', { method: 'PUT', body: { childId: child.id, loggedOn: f.loggedOn, sleepHours: num(f.sleepHours), activeMinutes: num(f.activeMinutes), screenMinutes: num(f.screenMinutes), fruitVegServings: num(f.fruitVegServings) } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['bsq'] }); setF({ loggedOn: today(), sleepHours: '', activeMinutes: '', screenMinutes: '', fruitVegServings: '' }); },
  });
  if (q.isLoading || !q.data) return <LoadingBlock rows={5} />;
  const { guide, averages: a, feedback } = q.data;
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const tiles = [
    { icon: Moon, label: 'Sleep', value: a.sleepHours != null ? `${a.sleepHours} h` : '—', goal: `${guide.sleep[0]}–${guide.sleep[1]} h`, fb: feedback.sleep },
    { icon: Bike, label: 'Active play', value: a.activeMinutes != null ? `${a.activeMinutes} min` : '—', goal: `${guide.activeMinutes}+ min`, fb: feedback.active },
    { icon: Monitor, label: 'Recreational screens', value: a.screenMinutes != null ? `${a.screenMinutes} min` : '—', goal: guide.screenMaxMinutes === 0 ? 'None' : guide.screenMaxMinutes != null ? `Up to ${guide.screenMaxMinutes} min` : '—', fb: feedback.screen },
    { icon: Apple, label: 'Fruit & vegetables', value: a.fruitVegServings != null ? `${a.fruitVegServings}` : '—', goal: '5 servings', fb: undefined },
  ];
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((t) => (
          <Card key={t.label}><CardBody className="space-y-1.5">
            <p className="flex items-center gap-2 text-sm text-slate-500"><t.icon className="h-4 w-4 text-sky-600" aria-hidden />{t.label} <span className="text-xs">(14-day average)</span></p>
            <p className="text-2xl font-semibold text-navy">{t.value}</p>
            <p className="text-xs text-slate-500">Guide: {t.goal}</p>
            {t.fb && <Badge tone={FB[t.fb].tone}>{FB[t.fb].t}</Badge>}
          </CardBody></Card>
        ))}
      </div>
      <p className="rounded-2xl bg-soft p-3 text-sm text-slate-600">{guide.notes}</p>
      <ConsentGate child={child} purpose="GROWTH_TRACKING">
        <Card>
          <CardHeader title="Log a day" description="Logging the same day again updates it." />
          <CardBody>
            <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6 lg:items-end">
              <Field label="Day" htmlFor="wd"><Input id="wd" type="date" max={today()} value={f.loggedOn} onChange={set('loggedOn')} required /></Field>
              <Field label="Sleep (hours)" htmlFor="ws"><Input id="ws" type="number" step="0.5" min={0} max={20} value={f.sleepHours} onChange={set('sleepHours')} /></Field>
              <Field label="Active (min)" htmlFor="wa"><Input id="wa" type="number" min={0} max={720} value={f.activeMinutes} onChange={set('activeMinutes')} /></Field>
              <Field label="Screens (min)" htmlFor="wsc"><Input id="wsc" type="number" min={0} max={1200} value={f.screenMinutes} onChange={set('screenMinutes')} /></Field>
              <Field label="Fruit & veg" htmlFor="wf"><Input id="wf" type="number" min={0} max={20} value={f.fruitVegServings} onChange={set('fruitVegServings')} /></Field>
              <Button type="submit" variant="accent" loading={m.isPending}>Save day</Button>
            </form>
            {m.error && <Notice tone="danger" className="mt-3">{(m.error as ApiError).message}</Notice>}
            {m.isSuccess && <p className="mt-3 text-sm text-emerald-700">Saved.</p>}
          </CardBody>
        </Card>
      </ConsentGate>
      <Card>
        <CardHeader title="Last 14 days" />
        {q.data.logs.length ? (
          <Table head={['Day', 'Sleep', 'Active', 'Screens', 'Fruit & veg']}>
            {[...q.data.logs].reverse().map((l) => (
              <tr key={l.id}><Td>{fmtDate(l.loggedOn)}</Td><Td>{l.sleepHours ?? '—'}{l.sleepHours != null && ' h'}</Td><Td>{l.activeMinutes ?? '—'}{l.activeMinutes != null && ' min'}</Td><Td>{l.screenMinutes ?? '—'}{l.screenMinutes != null && ' min'}</Td><Td>{l.fruitVegServings ?? '—'}</Td></tr>
            ))}
          </Table>
        ) : <CardBody><p className="text-sm text-slate-500">No days logged yet.</p></CardBody>}
      </Card>
    </div>
  );
}

export default function WellnessPage() {
  return <BsqPage title="Wellness plan" description="Sleep, play, screens and food, compared with age guidance from WHO and IAP. Never shared with schools.">{(c) => c && <Plan child={c} />}</BsqPage>;
}
