'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MonitorSmartphone } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Modal, Notice, PageHeader, Stat, Table, Td, Textarea } from '@hnw/ui';
import { KIOSK_DEVICE_LABELS, KIOSK_STATUS_LABELS, KIOSK_TICKET_CATEGORY_LABELS, type KioskDeviceType, type KioskStatus, type KioskTicketCategory } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { ago, formatINR } from '@/lib/format';

interface KRow { id: string; code: string; name: string; city: string; state: string; status: KioskStatus; reviewNote: string | null; isDemo: boolean; org: { id: string; displayName: string; verificationStatus: string }; visits: number; sales: number; devices: number; devicesReady: number; calibrationOverdue: number }
interface Data {
  fees: { sessionFeePaise: number; saleCommissionBps: number; tdsBps: number };
  kiosks: KRow[];
  tickets: Array<{ id: string; code: string; category: string; description: string; status: string; createdAt: string; kiosk: { name: string; code: string }; device: { type: string; serialNumber: string } | null }>;
  operators: Array<{ id: string; displayName: string; verificationStatus: string; balancePaise: number; paidNetPaise: number; tdsPaise: number }>;
}
const KEY = ['admin', 'kiosks'];
const TONE: Record<string, 'success' | 'warning' | 'danger' | 'neutral'> = { ACTIVE: 'success', PENDING: 'warning', SUSPENDED: 'danger', CLOSED: 'neutral' };
const err = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong');

function StatusAction({ k, to, label, variant }: { k: KRow; to: 'ACTIVE' | 'SUSPENDED' | 'CLOSED'; label: string; variant: 'accent' | 'secondary' | 'danger' }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const m = useMutation({ mutationFn: () => api(`/admin/kiosks/${k.id}`, { method: 'PATCH', body: { status: to, note: note || undefined } }), onSuccess: () => { qc.invalidateQueries({ queryKey: KEY }); setOpen(false); setNote(''); } });
  const needsNote = to !== 'ACTIVE';
  return (
    <>
      <Button size="sm" variant={variant} onClick={() => setOpen(true)}>{label}</Button>
      <Modal open={open} onClose={() => setOpen(false)} title={`${label}: ${k.name.replace(' (Sample)', '')}`} footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button variant={to === 'ACTIVE' ? 'accent' : 'danger'} loading={m.isPending} disabled={needsNote && note.trim().length < 5} onClick={() => m.mutate()}>{label}</Button></>}>
        <div className="space-y-4 text-sm text-slate-700">
          {to === 'ACTIVE' ? <p>The operator’s business must be verified and the kiosk must have at least one registered device in calibration. Operators must still pass the daily device check before screening.</p> : <p>Screening and sales stop at this kiosk straight away. The operator is told the reason.</p>}
          <Field label={needsNote ? 'Reason (sent to the operator)' : 'Note (optional)'} htmlFor="ks-note"><Textarea id="ks-note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          {m.error && <Notice tone="danger">{err(m.error)}</Notice>}
        </div>
      </Modal>
    </>
  );
}

function Fees({ fees }: { fees: Data['fees'] }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ fee: String(fees.sessionFeePaise / 100), comm: String(fees.saleCommissionBps / 100), tds: String(fees.tdsBps / 100) });
  const m = useMutation({ mutationFn: () => api('/admin/kiosks/fees', { method: 'PUT', body: { sessionFeePaise: Math.round(Number(f.fee) * 100), saleCommissionBps: Math.round(Number(f.comm) * 100), tdsBps: Math.round(Number(f.tds) * 100) } }), onSuccess: () => qc.invalidateQueries({ queryKey: KEY }) });
  return (
    <Card>
      <CardHeader title="Operator rates" description="Apply to visits and sales from now on. Never tied to doctor suggestions." />
      <CardBody className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Fee per visit (₹)" htmlFor="kf"><Input id="kf" inputMode="decimal" value={f.fee} onChange={(e) => setF({ ...f, fee: e.target.value })} /></Field>
          <Field label="Sale commission (%)" htmlFor="kc"><Input id="kc" inputMode="decimal" value={f.comm} onChange={(e) => setF({ ...f, comm: e.target.value })} /></Field>
          <Field label="TDS, s.194H (%)" htmlFor="kt" hint="Confirm with your CA."><Input id="kt" inputMode="decimal" value={f.tds} onChange={(e) => setF({ ...f, tds: e.target.value })} /></Field>
        </div>
        {m.error && <Notice tone="danger">{err(m.error)}</Notice>}
        {m.isSuccess && <p role="status" className="text-sm text-emerald-700">Rates saved.</p>}
        <Button variant="secondary" loading={m.isPending} onClick={() => m.mutate()}>Save rates</Button>
      </CardBody>
    </Card>
  );
}

function PayoutButton({ o }: { o: Data['operators'][number] }) {
  const qc = useQueryClient();
  const m = useMutation({ mutationFn: () => api<{ code: string; netPaise: number }>(`/admin/kiosks/operators/${o.id}/payout`, { body: {} }), onSuccess: () => qc.invalidateQueries({ queryKey: KEY }) });
  return (
    <div>
      <Button size="sm" variant="secondary" loading={m.isPending} disabled={o.balancePaise <= 0} onClick={() => m.mutate()}>Record payout</Button>
      {m.data && <p className="mt-1 text-xs text-emerald-700">{m.data.code}: {formatINR(m.data.netPaise)}</p>}
      {m.error && <p className="mt-1 text-xs text-red-700">{err(m.error)}</p>}
    </div>
  );
}

export default function AdminKiosks() {
  const q = useQuery({ queryKey: KEY, queryFn: () => api<Data>('/admin/kiosks') });
  return (
    <div className="space-y-6">
      <PageHeader title="Health kiosks" description="Approve kiosks, watch device readiness and maintenance, set operator rates and record payouts. HNW staff never see members’ readings here." />
      {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} /> : (() => {
        const d = q.data!;
        return (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Stat label="Kiosks live" value={d.kiosks.filter((k) => k.status === 'ACTIVE').length} hint={`${d.kiosks.length} registered`} icon={<MonitorSmartphone className="h-5 w-5" />} />
              <Stat label="Waiting for approval" value={d.kiosks.filter((k) => k.status === 'PENDING').length} tone={d.kiosks.some((k) => k.status === 'PENDING') ? 'alert' : 'default'} />
              <Stat label="Calibration overdue" value={d.kiosks.reduce((t, k) => t + k.calibrationOverdue, 0)} hint="devices" tone={d.kiosks.some((k) => k.calibrationOverdue) ? 'alert' : 'default'} />
              <Stat label="Open tickets" value={d.tickets.length} />
            </div>
            <Card>
              <CardHeader title="Kiosks" />
              <Table head={['Kiosk', 'Operator', 'Status', 'Devices ready', 'Visits', 'Sales', '']}>
                {d.kiosks.map((k) => (
                  <tr key={k.id}>
                    <Td><span className="font-semibold text-navy">{k.name}</span><span className="block text-xs text-slate-500">{k.code} · {k.city}, {k.state}</span>{k.reviewNote && <span className="block text-xs text-slate-500">Note: {k.reviewNote}</span>}</Td>
                    <Td>{k.org.displayName}{k.org.verificationStatus !== 'VERIFIED' && <span className="block"><Badge tone="warning">Not verified</Badge></span>}</Td>
                    <Td><Badge tone={TONE[k.status]}>{KIOSK_STATUS_LABELS[k.status]}</Badge></Td>
                    <Td className="tabular-nums">{k.devicesReady} / {k.devices}{k.calibrationOverdue > 0 && <span className="block text-xs text-red-700">{k.calibrationOverdue} out of calibration</span>}</Td>
                    <Td className="tabular-nums">{k.visits}</Td><Td className="tabular-nums">{k.sales}</Td>
                    <Td><div className="flex flex-wrap gap-2">
                      {k.status !== 'ACTIVE' && k.status !== 'CLOSED' && <StatusAction k={k} to="ACTIVE" label={k.status === 'PENDING' ? 'Approve' : 'Reinstate'} variant="accent" />}
                      {k.status === 'ACTIVE' && <StatusAction k={k} to="SUSPENDED" label="Suspend" variant="secondary" />}
                      {k.status !== 'CLOSED' && <StatusAction k={k} to="CLOSED" label="Close" variant="danger" />}
                    </div></Td>
                  </tr>
                ))}
              </Table>
            </Card>
            <div className="grid gap-6 xl:grid-cols-2">
              <Card>
                <CardHeader title="Open maintenance tickets" description="Oldest first." />
                {d.tickets.length ? (
                  <CardBody><ul className="divide-y divide-navy-50">{d.tickets.map((t) => (
                    <li key={t.id} className="py-3 text-sm">
                      <p className="flex flex-wrap items-center gap-2"><span className="font-mono text-xs text-slate-500">{t.code}</span><Badge tone={t.status === 'OPEN' ? 'warning' : 'info'}>{t.status === 'OPEN' ? 'Open' : 'In progress'}</Badge><span className="font-semibold text-navy">{KIOSK_TICKET_CATEGORY_LABELS[t.category as KioskTicketCategory]}</span><span className="text-xs text-slate-500">{t.kiosk.name.replace(' (Sample)', '')} · {ago(t.createdAt)}</span></p>
                      {t.device && <p className="text-xs text-slate-500">{KIOSK_DEVICE_LABELS[t.device.type as KioskDeviceType]} · {t.device.serialNumber}</p>}
                      <p className="text-slate-700">{t.description}</p>
                    </li>
                  ))}</ul></CardBody>
                ) : <CardBody><p className="text-sm text-slate-500">No open tickets.</p></CardBody>}
              </Card>
              <Fees fees={d.fees} />
            </div>
            <Card>
              <CardHeader title="Operator payouts" description="Records a payout of the full balance less TDS. Bank transfers start once a payout provider is connected." />
              <Table head={['Operator', 'Owed now', 'Paid so far', 'TDS deducted', '']}>
                {d.operators.map((o) => (
                  <tr key={o.id}><Td>{o.displayName}</Td><Td className="font-semibold tabular-nums">{formatINR(o.balancePaise)}</Td><Td className="tabular-nums">{formatINR(o.paidNetPaise)}</Td><Td className="tabular-nums">{formatINR(o.tdsPaise)}</Td><Td><PayoutButton o={o} /></Td></tr>
                ))}
              </Table>
            </Card>
          </>
        );
      })()}
    </div>
  );
}
