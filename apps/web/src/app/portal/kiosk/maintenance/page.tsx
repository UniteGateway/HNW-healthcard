'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Wrench } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Select, Textarea } from '@hnw/ui';
import { KIOSK_DEVICE_LABELS, KIOSK_TICKET_CATEGORIES, KIOSK_TICKET_CATEGORY_LABELS, type KioskDeviceType, type KioskTicketCategory } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { ago } from '@/lib/format';
import { KioskHeader, useKiosk, type Device } from '@/components/kiosk-ui';

interface Ticket { id: string; code: string; category: string; description: string; status: string; resolution: string | null; createdAt: string; resolvedAt: string | null; kiosk: { name: string; code: string }; device: { type: string; make: string; model: string; serialNumber: string } | null }
const STATUS_TONE: Record<string, 'warning' | 'info' | 'success'> = { OPEN: 'warning', IN_PROGRESS: 'info', RESOLVED: 'success' };
const STATUS_LABEL: Record<string, string> = { OPEN: 'Open', IN_PROGRESS: 'In progress', RESOLVED: 'Resolved' };

function Raise() {
  const { org, kiosks, kiosk } = useKiosk();
  const qc = useQueryClient();
  const devices = useQuery({ queryKey: ['kiosk', org.id, 'devices'], queryFn: () => api<{ devices: Device[] }>(`/orgs/${org.id}/kiosk/devices`) });
  const [kioskId, setKioskId] = useState(kiosk?.id ?? kiosks[0]?.id ?? '');
  const [deviceId, setDeviceId] = useState('');
  const [category, setCategory] = useState<KioskTicketCategory>('DEVICE_FAULT');
  const [description, setDescription] = useState('');
  const [oos, setOos] = useState(true);
  const m = useMutation({
    mutationFn: () => api('/kiosk/tickets', { body: { kioskId, deviceId: deviceId || undefined, category, description, takeOutOfService: deviceId ? oos : undefined } }),
    onSuccess: () => { setDescription(''); setDeviceId(''); qc.invalidateQueries({ queryKey: ['kiosk'] }); },
  });
  const ds = (devices.data?.devices ?? []).filter((d) => d.kioskId === kioskId);
  return (
    <Card>
      <CardHeader title="Report a problem" description="For faults, supplies, connectivity or cleaning. Your team and HNW see it." />
      <CardBody className="space-y-4">
        <Field label="Kiosk" htmlFor="tk"><Select id="tk" value={kioskId} onChange={(e) => { setKioskId(e.target.value); setDeviceId(''); }}>{kiosks.map((k) => <option key={k.id} value={k.id}>{k.name.replace(' (Sample)', '')}</option>)}</Select></Field>
        <Field label="What kind of problem" htmlFor="tc"><Select id="tc" value={category} onChange={(e) => setCategory(e.target.value as KioskTicketCategory)}>{KIOSK_TICKET_CATEGORIES.map((c) => <option key={c} value={c}>{KIOSK_TICKET_CATEGORY_LABELS[c]}</option>)}</Select></Field>
        <Field label="Device (if any)" htmlFor="td"><Select id="td" value={deviceId} onChange={(e) => setDeviceId(e.target.value)}><option value="">Not about one device</option>{ds.map((d) => <option key={d.id} value={d.id}>{KIOSK_DEVICE_LABELS[d.type as KioskDeviceType]} · {d.serialNumber}</option>)}</Select></Field>
        {deviceId && <label className="flex items-start gap-2 text-sm text-slate-700"><input type="checkbox" className="mt-1" checked={oos} onChange={(e) => setOos(e.target.checked)} /> Take this device out of service until it’s fixed</label>}
        <Field label="Describe the problem" htmlFor="tdesc" hint="At least 10 characters."><Textarea id="tdesc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} /></Field>
        {m.error && <p role="alert" className="text-sm text-red-700">{m.error instanceof ApiError ? m.error.message : 'Could not raise'}</p>}
        {m.isSuccess && <p role="status" className="text-sm text-emerald-700">Ticket raised.</p>}
        <Button variant="accent" loading={m.isPending} disabled={!kioskId || description.trim().length < 10} onClick={() => m.mutate()}><Wrench className="h-4 w-4" /> Raise ticket</Button>
      </CardBody>
    </Card>
  );
}

function TicketRow({ t, canUpdate }: { t: Ticket; canUpdate: boolean }) {
  const qc = useQueryClient();
  const [resolution, setResolution] = useState('');
  const m = useMutation({ mutationFn: (status: string) => api(`/kiosk/tickets/${t.id}`, { method: 'PATCH', body: { status, resolution: resolution || undefined } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['kiosk'] }) });
  return (
    <li className="space-y-2 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-xs text-slate-500">{t.code}</span>
        <Badge tone={STATUS_TONE[t.status]}>{STATUS_LABEL[t.status]}</Badge>
        <span className="text-sm font-semibold text-navy">{KIOSK_TICKET_CATEGORY_LABELS[t.category as KioskTicketCategory]}</span>
        <span className="text-xs text-slate-500">· {t.kiosk.name.replace(' (Sample)', '')} · {ago(t.createdAt)}</span>
      </div>
      {t.device && <p className="text-xs text-slate-500">{KIOSK_DEVICE_LABELS[t.device.type as KioskDeviceType]} · {t.device.make} {t.device.model} · {t.device.serialNumber}</p>}
      <p className="text-sm text-slate-700">{t.description}</p>
      {t.resolution && <p className="text-sm text-emerald-800">Resolved: {t.resolution}</p>}
      {canUpdate && t.status !== 'RESOLVED' && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Input aria-label={`Resolution for ${t.code}`} placeholder="How it was fixed" value={resolution} onChange={(e) => setResolution(e.target.value)} maxLength={500} className="sm:max-w-sm" />
          <div className="flex gap-2">
            {t.status === 'OPEN' && <Button size="sm" variant="secondary" loading={m.isPending} onClick={() => m.mutate('IN_PROGRESS')}>Start work</Button>}
            <Button size="sm" variant="accent" loading={m.isPending} disabled={resolution.trim().length < 5} onClick={() => m.mutate('RESOLVED')}>Mark resolved</Button>
          </div>
        </div>
      )}
      {m.error && <p role="alert" className="text-xs text-red-700">{m.error instanceof ApiError ? m.error.message : 'Could not update'}</p>}
    </li>
  );
}

function Tickets() {
  const { org, canOperate } = useKiosk();
  const q = useQuery({ queryKey: ['kiosk', org.id, 'tickets'], queryFn: () => api<Ticket[]>(`/orgs/${org.id}/kiosk/tickets`) });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} />;
  if (!q.data!.length) return <EmptyState icon={<Wrench className="h-8 w-8" />} title="No tickets" description="Nothing reported. Problems you raise appear here." />;
  return (
    <Card>
      <CardHeader title="Tickets" description="Open ones first. A device taken out of service returns once someone puts it back on the Device check page." />
      <CardBody><ul className="divide-y divide-navy-50">{q.data!.map((t) => <TicketRow key={t.id} t={t} canUpdate={canOperate} />)}</ul></CardBody>
    </Card>
  );
}

export default function Maintenance() {
  const { canOperate } = useKiosk();
  return (
    <div>
      <KioskHeader title="Maintenance" description="Report and track kiosk and device problems." />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">{canOperate ? <Raise /> : <div />}<Tickets /></div>
    </div>
  );
}
