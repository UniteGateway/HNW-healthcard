'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Plug, Watch } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Notice, Select } from '@hnw/ui';
import { IOT_DEVICE_KINDS, IOT_DEVICE_LABELS, MAX_IOT_DEVICES, iotDeviceSchema, type IotDeviceKind } from '@hnw/validation';
import { api } from '@/lib/api';
import { ago, fmtDate } from '@/lib/format';
import type { IotDevice } from '@/lib/iot';
import { AiNote, AiShell } from '@/components/ai-ui';

function Inner() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['iot', 'devices'], queryFn: () => api<IotDevice[]>('/iot/devices') });
  const [f, setF] = useState({ kind: 'BP_MONITOR' as IotDeviceKind, label: '', consent: false });
  const [issued, setIssued] = useState<{ label: string; token: string; endpoint: string } | null>(null);
  const add = useMutation({
    mutationFn: () => api<{ label: string; token: string; endpoint: string }>('/iot/devices', { method: 'POST', body: f }),
    onSuccess: (r) => { setIssued(r); setF({ ...f, label: '', consent: false }); qc.invalidateQueries({ queryKey: ['iot'] }); },
  });
  const revoke = useMutation({ mutationFn: (id: string) => api(`/iot/devices/${id}/revoke`, { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['iot'] }) });
  const ok = iotDeviceSchema.safeParse(f).success;
  const active = q.data?.filter((d) => d.status === 'ACTIVE').length ?? 0;
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
      <Card>
        <CardHeader title="Your devices" description={`${active} of ${MAX_IOT_DEVICES} connected`} />
        <CardBody>
          {q.isLoading ? <LoadingBlock rows={3} /> : q.error ? <ErrorState error={q.error} /> : !q.data?.length ? <EmptyState icon={<Watch />} title="No devices yet" description="Connect a BP monitor, oximeter, glucometer, thermometer, smart scale or smartwatch." /> : (
            <ul className="divide-y divide-navy-50">{q.data.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <p className="font-semibold text-navy">{d.label} <Badge tone={d.status === 'ACTIVE' ? 'success' : 'neutral'}>{d.status === 'ACTIVE' ? 'Connected' : 'Disconnected'}</Badge></p>
                  <p className="text-xs text-slate-500">{IOT_DEVICE_LABELS[d.kind]} · token …{d.tokenHint} · {d.readings} reading{d.readings === 1 ? '' : 's'} · {d.lastSeenAt ? `last seen ${ago(d.lastSeenAt)}` : `added ${fmtDate(d.createdAt)}`}</p>
                </div>
                {d.status === 'ACTIVE' && <Button size="sm" variant="secondary" loading={revoke.isPending && revoke.variables === d.id} onClick={() => { if (confirm(`Disconnect ${d.label}? It will stop sending readings.`)) revoke.mutate(d.id); }}>Disconnect</Button>}
              </li>))}</ul>
          )}
        </CardBody>
      </Card>
      <div className="space-y-4">
        {issued && (
          <Notice tone="success" title={`${issued.label} connected`}>
            <p>Enter this token in your device or its app. <strong>It is shown only once.</strong></p>
            <div className="mt-2 flex items-center gap-2 rounded-xl bg-white p-2 font-mono text-xs ring-1 ring-emerald-200"><span className="break-all" data-testid="device-token">{issued.token}</span>
              <button type="button" aria-label="Copy token" onClick={() => navigator.clipboard?.writeText(issued.token)} className="shrink-0 rounded p-1 hover:bg-emerald-50"><Copy className="h-4 w-4" /></button></div>
            <p className="mt-2 text-xs">The device sends readings to <code>POST {issued.endpoint}</code> with the header <code>X-Device-Token</code>.</p>
            <button type="button" className="mt-2 text-xs underline" onClick={() => setIssued(null)}>I’ve saved it</button>
          </Notice>
        )}
        <Card>
          <CardHeader title="Connect a device" />
          <CardBody>
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
              <Field label="Type" htmlFor="d-kind"><Select id="d-kind" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as IotDeviceKind })}>{IOT_DEVICE_KINDS.map((k) => <option key={k} value={k}>{IOT_DEVICE_LABELS[k]}</option>)}</Select></Field>
              <Field label="Name" htmlFor="d-label" hint="So you can tell devices apart, e.g. “Mum’s BP monitor”"><Input id="d-label" maxLength={60} value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} /></Field>
              <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-orange" checked={f.consent} onChange={(e) => setF({ ...f, consent: e.target.checked })} /> I agree to HNW storing readings from this device in my private record. Readings are encrypted and visible only to me.</label>
              {add.error && <Notice tone="danger">{(add.error as Error).message}</Notice>}
              <Button type="submit" variant="accent" loading={add.isPending} disabled={!ok || active >= MAX_IOT_DEVICES}><Plug className="h-4 w-4" /> Connect</Button>
            </form>
          </CardBody>
        </Card>
        <AiNote>Home devices help you and your doctor see patterns. They are not a substitute for a check-up, and alerts are screening flags, not diagnoses.</AiNote>
      </div>
    </div>
  );
}

export default function WearableManagerPage() {
  return <AiShell title="My devices" description="Connect home health devices. Each one gets its own token, and you can disconnect it at any time."><Inner /></AiShell>;
}
