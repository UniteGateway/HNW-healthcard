'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, BadgeCheck, CreditCard, HeartPulse, MapPin, Plus, ScanLine, Users, Wallet, Wrench } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Modal, Notice, Stat, Table, Td } from '@hnw/ui';
import { KIOSK_DEVICE_LABELS, KIOSK_STATUS_LABELS, type KioskDeviceType, type KioskStatus } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { ago, formatINR } from '@/lib/format';
import { useKiosk, type Kiosk } from '@/components/kiosk-ui';
import { GlassStat, IMG, WelcomeBanner } from '@/components/visuals';
import { LinkButton } from '@/components/link-button';

interface Overview {
  verificationStatus: string;
  kiosks: Array<Kiosk & { devicesReady: number; devices: number }>;
  today: { sessions: number; sales: number; flags: Record<string, number> };
  devicesNeedingAttention: Array<{ id: string; kioskId: string; type: KioskDeviceType; serialNumber: string; problems: string[] }>;
  calibrationDueSoon: number;
  openSessions: Array<{ id: string; code: string; holder: string; kiosk: string; startedAt: string; readings: number }>;
  recent: Array<{ id: string; code: string; holder: string; kiosk: string; completedAt: string; readings: number; referral: string | null; feePaise: number }>;
  openTickets: number;
  earnings: { balancePaise: number; paidNetPaise: number };
}
const STATUS_TONE: Record<string, 'success' | 'warning' | 'danger' | 'neutral'> = { ACTIVE: 'success', PENDING: 'warning', SUSPENDED: 'danger', CLOSED: 'neutral' };
const EMPTY = { name: '', addressLine: '', city: '', state: '', pincode: '', hours: '' };

export default function KioskOverview() {
  const { org, canAdmin, setKiosk, kiosk } = useKiosk();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['kiosk', org.id, 'overview'], queryFn: () => api<Overview>(`/orgs/${org.id}/kiosk/overview`) });
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState(EMPTY);
  const add = useMutation({
    mutationFn: () => api<Kiosk>(`/orgs/${org.id}/kiosks`, { method: 'POST', body: { ...f, hours: f.hours || undefined } }),
    onSuccess: (k) => { setAdding(false); setF(EMPTY); setKiosk(k.id); qc.invalidateQueries({ queryKey: ['kiosk'] }); },
  });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} />;
  const d = q.data!;
  const attention = (d.today.flags.ATTENTION ?? 0) + (d.today.flags.URGENT ?? 0);
  const input = (k: keyof typeof EMPTY, label: string, hint?: string) => (
    <Field label={label} htmlFor={`k-${k}`} hint={hint}><Input id={`k-${k}`} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>
  );
  return (
    <div className="space-y-6">
      <WelcomeBanner image={IMG.donorCheck} eyebrow="Today" title={`Good to see you, ${org.displayName.replace(/ \(Sample\)$/, '')}`}
        description="Check devices first, then scan each member’s card. Every reading is a screening check, never a diagnosis."
        actions={<><LinkButton href="/portal/kiosk/device-check" variant="secondary"><BadgeCheck className="h-4 w-4" /> Device check</LinkButton><LinkButton href="/portal/kiosk/card-scan" variant="accent"><ScanLine className="h-4 w-4" /> Scan a card</LinkButton></>}
        aside={<div className="grid grid-cols-2 gap-2"><GlassStat label="Visits today" value={d.today.sessions} /><GlassStat label="Memberships sold today" value={d.today.sales} /></div>} />

      {d.verificationStatus !== 'VERIFIED' && <Notice tone="warning" title="Not verified yet">HNW must verify your business and GST registration before any kiosk can go live. <Link href={`/partner/${org.id}/verification`} className="underline">Add your documents</Link>.</Notice>}
      {d.devicesNeedingAttention.length > 0 && (
        <Notice tone="warning" title={`${d.devicesNeedingAttention.length} device${d.devicesNeedingAttention.length > 1 ? 's' : ''} can’t be used yet`}>
          <ul className="mt-1 list-disc pl-5">{d.devicesNeedingAttention.slice(0, 5).map((x) => <li key={x.id}>{KIOSK_DEVICE_LABELS[x.type]} {x.serialNumber}: {x.problems.join(', ').toLowerCase()}</li>)}</ul>
          <Link href="/portal/kiosk/device-check" className="mt-1 inline-block underline">Go to device check</Link>
        </Notice>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Readings outside range today" value={attention} icon={<HeartPulse className="h-5 w-5" />} tone={(d.today.flags.URGENT ?? 0) > 0 ? 'alert' : undefined} hint={d.today.flags.URGENT ? `${d.today.flags.URGENT} urgent` : 'Screening flags only'} />
        <Stat label="Calibration due in 14 days" value={d.calibrationDueSoon} icon={<BadgeCheck className="h-5 w-5" />} tone={d.calibrationDueSoon ? 'alert' : undefined} />
        <Link href="/portal/kiosk/maintenance" className="rounded-3xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange"><Stat label="Open maintenance tickets" value={d.openTickets} icon={<Wrench className="h-5 w-5" />} /></Link>
        <Link href="/portal/kiosk/earnings" className="rounded-3xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange"><Stat label="Owed to you" value={formatINR(d.earnings.balancePaise)} icon={<Wallet className="h-5 w-5" />} hint="Visit fees and sale commission" /></Link>
      </div>

      {d.openSessions.length > 0 && (
        <Card>
          <CardHeader title="Visits in progress" description="Finish or cancel each visit before the member leaves." />
          <CardBody className="space-y-2">
            {d.openSessions.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-orange-50 px-4 py-3">
                <span className="text-sm"><span className="font-semibold text-navy">{s.holder}</span> · {s.kiosk.replace(' (Sample)', '')} · {s.readings} reading{s.readings === 1 ? '' : 's'} · started {ago(s.startedAt)}</span>
                <LinkButton href={`/portal/kiosk/vital-capture?session=${s.id}`} size="sm" variant="accent">Continue</LinkButton>
              </div>
            ))}
          </CardBody>
        </Card>
      )}

      <Card>
        <CardHeader title="Your kiosks" description="HNW approves each kiosk before it can screen members." action={canAdmin ? <Button size="sm" variant="secondary" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Add kiosk</Button> : undefined} />
        <CardBody className="grid gap-3 md:grid-cols-2">
          {d.kiosks.length === 0 && <p className="text-sm text-slate-500">No kiosks yet. Add your first kiosk, then register its devices.</p>}
          {d.kiosks.map((k) => (
            <button key={k.id} type="button" onClick={() => setKiosk(k.id)} className={`rounded-2xl p-4 text-left ring-1 transition hover:shadow-card ${kiosk?.id === k.id ? 'bg-navy-50 ring-navy-200' : 'bg-white ring-navy-100'}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0"><p className="font-semibold text-navy">{k.name.replace(' (Sample)', '')}</p><p className="flex items-center gap-1 text-xs text-slate-500"><MapPin className="h-3 w-3" /> {k.addressLine}, {k.city} · {k.code}</p></div>
                <Badge tone={STATUS_TONE[k.status]}>{KIOSK_STATUS_LABELS[k.status as KioskStatus]}</Badge>
              </div>
              <p className="mt-3 text-sm text-slate-600"><span className="font-semibold tabular-nums text-navy">{k.devicesReady}/{k.devices}</span> devices ready to use{k.hours ? ` · ${k.hours}` : ''}</p>
              {kiosk?.id === k.id && <p className="mt-1 text-xs font-semibold text-orange-600">You’re working here</p>}
            </button>
          ))}
        </CardBody>
      </Card>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="Recent visits" description="Readings stay with the member. You see counts only once a visit is a few hours old." />
          {d.recent.length ? (
            <Table head={['Visit', 'Member', 'Kiosk', 'Readings', 'Doctor suggested', 'Fee']}>
              {d.recent.map((r) => (
                <tr key={r.id}>
                  <Td className="font-mono text-xs">{r.code}<span className="block font-sans text-slate-500">{ago(r.completedAt)}</span></Td>
                  <Td>{r.holder}</Td>
                  <Td>{r.kiosk.replace(' (Sample)', '')}</Td>
                  <Td className="tabular-nums">{r.readings}</Td>
                  <Td>{r.referral ? <Badge tone={r.referral === 'URGENT' ? 'danger' : 'warning'}>{r.referral === 'URGENT' ? 'Emergency advice' : 'Yes'}</Badge> : <span className="text-slate-400">—</span>}</Td>
                  <Td className="tabular-nums">{r.feePaise ? formatINR(r.feePaise) : <span className="text-xs text-slate-500">Repeat visit today</span>}</Td>
                </tr>
              ))}
            </Table>
          ) : <CardBody><p className="text-sm text-slate-500">No visits yet.</p></CardBody>}
        </Card>
        <Card>
          <CardHeader title="Quick actions" />
          <CardBody className="grid gap-2">
            {[
              { href: '/portal/kiosk/card-scan', label: 'Start a screening visit', icon: ScanLine },
              { href: '/portal/kiosk/membership-sale', label: 'Sell a membership', icon: CreditCard },
              { href: '/portal/kiosk/device-check', label: 'Morning device check', icon: BadgeCheck },
              { href: '/portal/kiosk/maintenance', label: 'Report a problem', icon: AlertTriangle },
              { href: `/partner/${org.id}/staff`, label: 'Staff & permissions', icon: Users },
            ].map((a) => (
              <Link key={a.href} href={a.href} className="flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-medium text-navy ring-1 ring-navy-100 hover:bg-navy-50"><a.icon className="h-4 w-4 text-orange-600" /> {a.label}</Link>
            ))}
          </CardBody>
        </Card>
      </div>

      <Modal open={adding} onClose={() => setAdding(false)} title="Add a kiosk"
        footer={<><Button variant="secondary" onClick={() => setAdding(false)}>Cancel</Button><Button variant="accent" loading={add.isPending} onClick={() => add.mutate()}>Add kiosk</Button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">{input('name', 'Kiosk name', 'Where members will find it, e.g. “Kothrud Market”')}</div>
          <div className="sm:col-span-2">{input('addressLine', 'Address')}</div>
          {input('city', 'City')}{input('state', 'State')}{input('pincode', 'PIN code')}{input('hours', 'Opening hours', 'Optional')}
        </div>
        {add.error && <p role="alert" className="mt-3 text-sm text-red-700">{add.error instanceof ApiError ? add.error.message : 'Could not add the kiosk'}</p>}
        <p className="mt-3 text-xs text-slate-500">The kiosk starts as “waiting for HNW approval”. Register its calibrated devices on Device check; HNW approves it once at least one device is registered.</p>
      </Modal>
    </div>
  );
}
