'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, Plus } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Notice, Select, Table, Td } from '@hnw/ui';
import { IOT_DEVICE_READINGS, MEASUREMENT_LABELS, READING_FLAG_LABELS, type MeasurementType } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import type { IotDevice, IotReadingRow } from '@/lib/iot';
import { TrendChart } from '@/components/trend-chart';
import { AiNote, AiShell } from '@/components/ai-ui';

const TONE = { NORMAL: 'success', ATTENTION: 'warning', URGENT: 'danger' } as const;
const TYPES: MeasurementType[] = ['BLOOD_PRESSURE', 'SPO2', 'GLUCOSE', 'TEMPERATURE', 'WEIGHT'];
const SERIES: Record<string, { key: string; name: string; unit: string; low: number | null; high: number | null }> = {
  BLOOD_PRESSURE: { key: 'systolic', name: 'Systolic', unit: 'mmHg', low: 90, high: 130 }, SPO2: { key: 'spo2', name: 'SpO₂', unit: '%', low: 95, high: null },
  GLUCOSE: { key: 'mgdl', name: 'Blood sugar', unit: 'mg/dL', low: 70, high: 140 }, TEMPERATURE: { key: 'celsius', name: 'Temperature', unit: '°C', low: 36, high: 37.5 }, WEIGHT: { key: 'kg', name: 'Weight', unit: 'kg', low: null, high: null },
};

function ManualEntry({ devices }: { devices: IotDevice[] }) {
  const qc = useQueryClient();
  const active = devices.filter((d) => d.status === 'ACTIVE');
  const [deviceId, setDeviceId] = useState(active[0]?.id ?? '');
  const dev = active.find((d) => d.id === deviceId);
  const type = dev ? IOT_DEVICE_READINGS[dev.kind][0] : undefined;
  const [v, setV] = useState<Record<string, string>>({});
  const m = useMutation({
    mutationFn: () => {
      const n = (k: string) => Number(v[k]);
      const values = type === 'BLOOD_PRESSURE' ? { type, systolic: n('systolic'), diastolic: n('diastolic'), pulse: n('pulse') } : type === 'SPO2' ? { type, spo2: n('spo2'), pulse: n('pulse') } : type === 'GLUCOSE' ? { type, mgdl: n('mgdl'), fasting: v.fasting === 'yes' } : type === 'TEMPERATURE' ? { type, celsius: n('celsius') } : { type, kg: n('kg') };
      return api<{ flag: string; label: string; advice: string }>('/iot/readings/manual', { method: 'POST', body: { deviceId, values } });
    },
    onSuccess: () => { setV({}); qc.invalidateQueries({ queryKey: ['iot'] }); },
  });
  if (!active.length) return <Notice tone="info">Connect a device first in <Link className="underline" href="/ai/wearable-manager">My devices</Link>.</Notice>;
  const fields: Array<[string, string]> = type === 'BLOOD_PRESSURE' ? [['systolic', 'Systolic'], ['diastolic', 'Diastolic'], ['pulse', 'Pulse']] : type === 'SPO2' ? [['spo2', 'SpO₂ %'], ['pulse', 'Pulse']] : type === 'GLUCOSE' ? [['mgdl', 'mg/dL']] : type === 'TEMPERATURE' ? [['celsius', '°C']] : [['kg', 'kg']];
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
      <Field label="Device" htmlFor="mr-dev"><Select id="mr-dev" value={deviceId} onChange={(e) => { setDeviceId(e.target.value); setV({}); }}>{active.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</Select></Field>
      <div className="grid grid-cols-3 gap-2">{fields.map(([k, l]) => <Field key={k} label={l} htmlFor={`mr-${k}`}><Input id={`mr-${k}`} inputMode="decimal" value={v[k] ?? ''} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></Field>)}</div>
      {type === 'GLUCOSE' && <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-orange" checked={v.fasting === 'yes'} onChange={(e) => setV({ ...v, fasting: e.target.checked ? 'yes' : '' })} /> Fasting (8+ hours without food)</label>}
      {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
      {m.data && <Notice tone={m.data.flag === 'URGENT' ? 'danger' : m.data.flag === 'ATTENTION' ? 'warning' : 'success'} title={m.data.label}>{m.data.advice}</Notice>}
      <Button type="submit" size="sm" variant="accent" loading={m.isPending} disabled={fields.some(([k]) => !v[k])}><Plus className="h-4 w-4" /> Save reading</Button>
    </form>
  );
}

function Inner() {
  const [type, setType] = useState<MeasurementType>('BLOOD_PRESSURE');
  const [days, setDays] = useState(30);
  const devices = useQuery({ queryKey: ['iot', 'devices'], queryFn: () => api<IotDevice[]>('/iot/devices') });
  const q = useQuery({ queryKey: ['iot', 'readings', type, days], queryFn: () => api<IotReadingRow[]>(`/iot/readings?type=${type}&days=${days}`) });
  const s = SERIES[type];
  const points = (q.data ?? []).slice().reverse().map((r) => ({ at: r.takenAt, numeric: Number((r.values as unknown as Record<string, number>)[s.key]) })).filter((p) => Number.isFinite(p.numeric));
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap gap-2">
          {TYPES.map((t) => <button key={t} type="button" aria-pressed={type === t} onClick={() => setType(t)} className={`rounded-full px-3 py-1.5 text-sm ring-1 ${type === t ? 'bg-navy text-white ring-navy' : 'bg-white text-slate-700 ring-navy-100'}`}>{MEASUREMENT_LABELS[t]}</button>)}
          <Select aria-label="Period" value={days} onChange={(e) => setDays(Number(e.target.value))} className="ml-auto w-36"><option value={7}>7 days</option><option value={30}>30 days</option><option value={90}>90 days</option></Select>
        </div>
        {q.isLoading ? <LoadingBlock rows={5} /> : q.error ? <ErrorState error={q.error} /> : !q.data?.length ? <EmptyState icon={<Activity />} title="No readings" description="Readings from your devices will appear here." /> : (
          <>
            {points.length > 1 && <Card><CardHeader title={`${s.name} trend`} description="Shaded band: usual screening range" /><CardBody><TrendChart points={points} low={s.low} high={s.high} unit={s.unit} name={s.name} /></CardBody></Card>}
            <Card><CardBody>
              <Table head={['When', 'Reading', 'Result', 'Device']}>
                {q.data.map((r) => (
                  <tr key={r.id}><Td className="whitespace-nowrap text-xs">{fmtDateTime(r.takenAt)}</Td><Td className="font-medium text-navy">{r.text}</Td>
                    <Td><Badge tone={TONE[r.flag]}>{READING_FLAG_LABELS[r.flag]}</Badge><p className="text-xs text-slate-500">{r.label}</p></Td>
                    <Td className="text-xs">{r.device.label}{r.source === 'MANUAL' ? ' (typed)' : ''}</Td></tr>
                ))}
              </Table>
            </CardBody></Card>
          </>
        )}
      </div>
      <div className="space-y-4">
        <Card><CardHeader title="Add a reading" description="For devices that can’t connect" /><CardBody>{devices.data ? <ManualEntry devices={devices.data} /> : <LoadingBlock rows={2} />}</CardBody></Card>
        <AiNote>Readings are compared with widely used adult screening ranges. One reading outside the range is common; your doctor will look at the pattern.</AiNote>
      </div>
    </div>
  );
}

export default function DeviceReadingsPage() {
  return <AiShell title="Device readings" description="Every reading from your home devices, with trends and screening flags. Visible only to you."><Inner /></AiShell>;
}
