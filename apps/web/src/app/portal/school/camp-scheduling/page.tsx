'use client';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, Phone, XCircle } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Modal, Notice, Select, Textarea } from '@hnw/ui';
import { CAMP_STATUS_LABEL, SCREENING_KINDS, SCREENING_KIND_LABEL, type ChildScreeningKind } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { useSchool, type Camp } from '@/lib/bsquare';
import { SchoolHeader, useSchoolOrg } from '@/components/bsquare-ui';

const TONE: Record<string, 'success' | 'warning' | 'neutral' | 'danger'> = { REQUESTED: 'warning', CONFIRMED: 'success', COMPLETED: 'neutral', CANCELLED: 'neutral', DECLINED: 'danger' };
const tomorrow = () => new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);

function NewCamp({ orgId, onDone }: { orgId: string; onDone: () => void }) {
  const qc = useQueryClient();
  const providers = useSchool<{ providers: Array<{ id: string; displayName: string; type: string }> }>(orgId, 'camp-providers');
  const classes = useSchool<{ classes: Array<{ classSection: string; screening: number }> }>(orgId, 'consents');
  const [f, setF] = useState({ title: 'Annual health check-up', date: tomorrow(), kinds: ['VISION', 'DENTAL', 'GROWTH'] as ChildScreeningKind[], classes: [] as string[], providerOrgId: '', notes: '' });
  const m = useMutation({ mutationFn: () => api<{ code: string }>(`/schools/${orgId}/camps`, { method: 'POST', body: { ...f, date: `${f.date}T09:00:00+05:30`, notes: f.notes || undefined } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['school', orgId] }); onDone(); } });
  const toggle = <T,>(xs: T[], x: T) => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
      <Field label="Title" htmlFor="ct"><Input id="ct" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required minLength={3} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Date" htmlFor="cd"><Input id="cd" type="date" min={tomorrow()} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} required /></Field>
        <Field label="Doctor, hospital or lab" htmlFor="cp" hint="Verified providers in your city"><Select id="cp" value={f.providerOrgId} onChange={(e) => setF({ ...f, providerOrgId: e.target.value })} required><option value="">Choose…</option>{providers.data?.providers.map((p) => <option key={p.id} value={p.id}>{p.displayName}</option>)}</Select></Field>
      </div>
      <fieldset><legend className="mb-1.5 text-sm font-medium text-navy">Checks</legend><div className="flex flex-wrap gap-2">{SCREENING_KINDS.map((k) => <label key={k} className={`cursor-pointer rounded-full px-3 py-1 text-sm ring-1 ${f.kinds.includes(k) ? 'bg-navy text-white ring-navy' : 'ring-navy-100'}`}><input type="checkbox" className="sr-only" checked={f.kinds.includes(k)} onChange={() => setF({ ...f, kinds: toggle(f.kinds, k) })} />{SCREENING_KIND_LABEL[k]}</label>)}</div></fieldset>
      <fieldset><legend className="mb-1.5 text-sm font-medium text-navy">Classes</legend><div className="flex flex-wrap gap-2">{classes.data?.classes.map((c) => <label key={c.classSection} className={`cursor-pointer rounded-full px-3 py-1 text-sm ring-1 ${f.classes.includes(c.classSection) ? 'bg-sky-600 text-white ring-sky-600' : 'ring-navy-100'}`}><input type="checkbox" className="sr-only" checked={f.classes.includes(c.classSection)} onChange={() => setF({ ...f, classes: toggle(f.classes, c.classSection) })} />{c.classSection} <span className="opacity-70">({c.screening} consented)</span></label>)}</div></fieldset>
      <Field label="Notes for the provider (optional)" htmlFor="cn"><Textarea id="cn" rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} maxLength={500} placeholder="Room, timings, contact on the day" /></Field>
      {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
      <Button type="submit" variant="accent" loading={m.isPending} disabled={!f.kinds.length || !f.classes.length || !f.providerOrgId}>Send request</Button>
    </form>
  );
}

export default function CampsPage() {
  const { org, canOperate } = useSchoolOrg();
  const qc = useQueryClient();
  const q = useSchool<{ camps: Camp[] }>(org.id, 'camps');
  const [open, setOpen] = useState(false);
  const cancel = useMutation({ mutationFn: (id: string) => api(`/schools/${org.id}/camps/${id}/cancel`, { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['school', org.id] }) });
  return (
    <div className="space-y-6">
      <SchoolHeader title="Health camps" description="Ask a verified provider to run screening at school. Only children whose parents consented are checked; results go to parents." actions={canOperate && <Button variant="accent" onClick={() => setOpen(true)}><CalendarPlus className="h-4 w-4" /> Plan a camp</Button>} />
      {q.isLoading ? <LoadingBlock rows={5} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : q.data!.camps.length ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {q.data!.camps.map((c) => (
            <Card key={c.id}>
              <CardHeader title={c.title} description={`${c.code} · ${fmtDate(c.date)}`} action={<Badge tone={TONE[c.status]}>{CAMP_STATUS_LABEL[c.status as keyof typeof CAMP_STATUS_LABEL]}</Badge>} />
              <CardBody className="space-y-2 text-sm">
                <p><span className="text-slate-500">Provider:</span> {c.provider.displayName} <a href={`tel:${c.provider.contactPhone}`} className="ml-1 inline-flex items-center gap-1 text-orange-600"><Phone className="h-3.5 w-3.5" />{c.provider.contactPhone}</a></p>
                <p><span className="text-slate-500">Checks:</span> {c.kinds.map((k) => SCREENING_KIND_LABEL[k]).join(', ')}</p>
                <p><span className="text-slate-500">Classes:</span> {c.classes.join(', ')}</p>
                {c.decisionNote && <p className="rounded-xl bg-soft p-2 text-slate-600">Provider’s note: {c.decisionNote}</p>}
                <p className="text-slate-500">{c.marked} attendance marks · {c.released} results released to parents{c.completedAt && ` · completed ${fmtDateTime(c.completedAt)}`}</p>
                {canOperate && ['REQUESTED', 'CONFIRMED'].includes(c.status) && <Button size="sm" variant="ghost" onClick={() => cancel.mutate(c.id)} loading={cancel.isPending && cancel.variables === c.id}><XCircle className="h-4 w-4" /> Cancel camp</Button>}
              </CardBody>
            </Card>
          ))}
        </div>
      ) : <Card><CardBody><p className="text-sm text-slate-500">No camps yet.</p></CardBody></Card>}
      {cancel.error && <Notice tone="danger">{(cancel.error as ApiError).message}</Notice>}
      <Modal open={open} onClose={() => setOpen(false)} title="Plan a health camp"><NewCamp orgId={org.id} onDone={() => setOpen(false)} /></Modal>
    </div>
  );
}
