'use client';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Notice, Select, Table, Td } from '@hnw/ui';
import { BLOOD_BANK_CATEGORIES, BLOOD_BANK_CATEGORY_LABEL, BLOOD_COMPONENT_LABEL, BLOOD_COMPONENTS, CREDENTIAL_LABELS } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { useBb } from '@/components/blood-ui';
import { LinkButton } from '@/components/link-button';

interface Profile {
  org: { id: string; name: string; legalName: string | null; city: string; state: string; verificationStatus: string };
  profile: { category: string; open24x7: boolean; hours: string | null; helpline: string | null; componentSeparation: boolean; apheresis: boolean; slotMinutes: number; donorsPerSlot: number; openHour: number; closeHour: number; processingChargesPaise: Record<string, number> };
  required: string[]; licences: { ok: boolean; missing: string[]; pending: string[]; expired: string[]; expiringSoon: string[] };
  credentials: Array<{ id: string; type: string; status: string; number: string; issuingAuthority: string | null; expiresAt: string | null }>;
}
type P = Profile['profile'];

export default function Licensing() {
  const { org, canAdmin } = useBb();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['bb', org.id, 'profile'], queryFn: () => api<Profile>(`/blood-bank/${org.id}/profile`) });
  const [f, setF] = useState<P | null>(null);
  useEffect(() => { if (q.data) setF(q.data.profile); }, [q.data]);
  const save = useMutation({ mutationFn: (p: P) => api(`/blood-bank/${org.id}/profile`, { method: 'PUT', body: p }), onSuccess: () => qc.invalidateQueries({ queryKey: ['bb', org.id] }) });
  if (q.isLoading || !f) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} />;
  const d = q.data!;
  const lbl = (t: string) => CREDENTIAL_LABELS[t as keyof typeof CREDENTIAL_LABELS] ?? t;
  const chk = (k: keyof P, label: string) => <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-orange" checked={f[k] as boolean} disabled={!canAdmin} onChange={(e) => setF({ ...f, [k]: e.target.checked })} /> {label}</label>;
  return (
    <div className="space-y-6">
      <header><h1 className="text-2xl font-semibold text-navy">Licensing & profile</h1><p className="text-sm text-slate-600">{d.org.legalName ?? d.org.name} · {d.org.city}, {d.org.state}</p></header>
      <Card><CardHeader title="Licences" description="Both are required to appear in search and accept requests." action={<LinkButton href={`/partner/${org.id}/verification`} size="sm" variant="secondary">Upload or renew</LinkButton>} />
        {d.licences.ok ? <CardBody><Notice tone="success">All required licences are verified and current.</Notice></CardBody> : <CardBody><Notice tone="danger">Missing or not yet verified: {[...d.licences.missing, ...d.licences.pending, ...d.licences.expired].map(lbl).join(', ')}.</Notice></CardBody>}
        <Table head={['Licence', 'Number', 'Issued by', 'Expires', 'Status']}>
          {d.required.map((t) => {
            const c = d.credentials.find((x) => x.type === t);
            return <tr key={t}><Td className="font-medium">{lbl(t)}</Td><Td className="font-mono text-xs">{c?.number ?? '—'}</Td><Td>{c?.issuingAuthority ?? '—'}</Td><Td>{c?.expiresAt ? fmtDate(c.expiresAt) : '—'}{c && d.licences.expiringSoon.includes(t) && <Badge tone="warning" className="ml-2">Soon</Badge>}</Td><Td>{!c ? <Badge tone="danger">Missing</Badge> : d.licences.expired.includes(t) ? <Badge tone="danger">Expired</Badge> : <Badge tone={c.status === 'VERIFIED' ? 'success' : 'warning'}>{c.status.toLowerCase()}</Badge>}</Td></tr>;
          })}
        </Table>
      </Card>
      <form onSubmit={(e) => { e.preventDefault(); save.mutate(f); }}>
        <Card><CardHeader title="Public profile and donation hours" description={canAdmin ? 'Shown in the directory and used to build donation slots.' : 'Only centre admins can change these.'} />
          <CardBody className="grid gap-4 sm:grid-cols-3">
            <Field label="Run by" htmlFor="cat"><Select id="cat" value={f.category} disabled={!canAdmin} onChange={(e) => setF({ ...f, category: e.target.value })}>{BLOOD_BANK_CATEGORIES.map((c) => <option key={c} value={c}>{BLOOD_BANK_CATEGORY_LABEL[c]}</option>)}</Select></Field>
            <Field label="Helpline" htmlFor="hl"><Input id="hl" value={f.helpline ?? ''} disabled={!canAdmin} onChange={(e) => setF({ ...f, helpline: e.target.value || null })} /></Field>
            <Field label="Hours (shown to the public)" htmlFor="hr"><Input id="hr" value={f.hours ?? ''} disabled={!canAdmin} onChange={(e) => setF({ ...f, hours: e.target.value || null })} /></Field>
            <div className="flex flex-wrap gap-4 sm:col-span-3">{chk('open24x7', 'Issues blood 24 × 7')}{chk('componentSeparation', 'Component separation')}{chk('apheresis', 'Platelet apheresis')}</div>
            <Field label="Donations from (hour)" htmlFor="oh"><Input id="oh" type="number" min={0} max={23} value={f.openHour} disabled={!canAdmin} onChange={(e) => setF({ ...f, openHour: Number(e.target.value) })} /></Field>
            <Field label="Donations until (hour)" htmlFor="ch"><Input id="ch" type="number" min={1} max={24} value={f.closeHour} disabled={!canAdmin} onChange={(e) => setF({ ...f, closeHour: Number(e.target.value) })} /></Field>
            <Field label="Slot length / donors per slot" htmlFor="sm"><div className="flex gap-2"><Input id="sm" type="number" min={15} max={120} value={f.slotMinutes} disabled={!canAdmin} onChange={(e) => setF({ ...f, slotMinutes: Number(e.target.value) })} /><Input aria-label="Donors per slot" type="number" min={1} max={20} value={f.donorsPerSlot} disabled={!canAdmin} onChange={(e) => setF({ ...f, donorsPerSlot: Number(e.target.value) })} /></div></Field>
          </CardBody>
          <CardBody className="border-t border-navy-50">
            <p className="mb-3 text-sm font-medium text-navy">Processing charges per unit (₹) — paid at your centre, within your state’s NBTC limits</p>
            <div className="grid gap-3 sm:grid-cols-5">{BLOOD_COMPONENTS.map((c) => <Field key={c} label={BLOOD_COMPONENT_LABEL[c]} htmlFor={`pc-${c}`}><Input id={`pc-${c}`} type="number" min={0} max={5000} value={(f.processingChargesPaise[c] ?? 0) / 100} disabled={!canAdmin} onChange={(e) => setF({ ...f, processingChargesPaise: { ...f.processingChargesPaise, [c]: Math.round(Number(e.target.value) * 100) } })} /></Field>)}</div>
          </CardBody>
          {canAdmin && <div className="flex items-center justify-between gap-3 border-t border-navy-50 p-5">
            {save.error ? <p className="text-sm text-red-700">{save.error instanceof ApiError ? save.error.message : 'Could not save'}</p> : save.isSuccess ? <p className="text-sm text-emerald-700">Saved</p> : <span />}
            <Button type="submit" variant="accent" disabled={save.isPending}>Save profile</Button>
          </div>}
        </Card>
      </form>
    </div>
  );
}
