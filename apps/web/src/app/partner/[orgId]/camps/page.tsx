'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, KeyRound, Send, Stethoscope, XCircle } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Modal, Notice, PageHeader, Select, Table, Td, Textarea } from '@hnw/ui';
import { CAMP_STATUS_LABEL, GROWTH_SOURCE_LABEL, SCREENING_KIND_LABEL, SCREENING_OUTCOMES, SCREENING_OUTCOME_LABEL, ageLabel, type ChildScreeningKind, type ChildScreeningOutcome } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import type { Growth, Screening } from '@/lib/bsquare';
import { OutcomeBadge } from '@/components/bsquare-ui';
import { useOrg } from '../org-context';

interface PCamp { id: string; code: string; title: string; date: string; kinds: ChildScreeningKind[]; classes: string[]; notes: string | null; status: string; decisionNote: string | null; school: { displayName: string; city: string; addressLine: string; contactPhone: string }; present: number; recorded: number; isDemo: boolean }
interface Attendee { childId: string; studentName: string; classSection: string; sex: string; ageMonths: number; recorded: Array<{ kind: ChildScreeningKind; outcome: ChildScreeningOutcome; released: boolean }> }
const TONE: Record<string, 'success' | 'warning' | 'neutral' | 'danger'> = { REQUESTED: 'warning', CONFIRMED: 'success', COMPLETED: 'neutral', CANCELLED: 'neutral', DECLINED: 'danger' };

function RecordForm({ orgId, campId, child, kinds, onDone }: { orgId: string; campId: string; child: Attendee; kinds: ChildScreeningKind[]; onDone: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ kind: kinds.find((k) => !child.recorded.some((r) => r.kind === k)) ?? kinds[0]!, outcome: 'NO_CONCERN' as ChildScreeningOutcome, observations: '', advice: '', heightCm: '', weightKg: '', heightPercentile: '', weightPercentile: '', bmiPercentile: '', note: '' });
  const n = (v: string) => (v === '' ? undefined : Number(v));
  const m = useMutation({
    mutationFn: () => api(`/providers/${orgId}/camps/${campId}/screenings`, { method: 'POST', body: { childId: child.childId, kind: f.kind, outcome: f.outcome, observations: f.observations, advice: f.advice || undefined, heightCm: n(f.heightCm), weightKg: n(f.weightKg), heightPercentile: n(f.heightPercentile), weightPercentile: n(f.weightPercentile), bmiPercentile: n(f.bmiPercentile), note: f.note || undefined } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['camp', orgId] }); onDone(); },
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
      <p className="text-sm text-slate-600">{child.studentName} · class {child.classSection} · {ageLabel(child.ageMonths)} · {child.sex.toLowerCase()}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Check" htmlFor="rk"><Select id="rk" value={f.kind} onChange={set('kind')}>{kinds.map((k) => <option key={k} value={k}>{SCREENING_KIND_LABEL[k]}{child.recorded.some((r) => r.kind === k) ? ' (recorded — update)' : ''}</option>)}</Select></Field>
        <Field label="Outcome" htmlFor="ro"><Select id="ro" value={f.outcome} onChange={set('outcome')}>{SCREENING_OUTCOMES.map((o) => <option key={o} value={o}>{SCREENING_OUTCOME_LABEL[o]}</option>)}</Select></Field>
      </div>
      <Field label="Observations" htmlFor="rob" hint="What you saw, in words a parent can understand. Not a diagnosis."><Textarea id="rob" rows={3} value={f.observations} onChange={set('observations')} required minLength={3} maxLength={1500} /></Field>
      <Field label="Advice for the parent (optional)" htmlFor="rad"><Textarea id="rad" rows={2} value={f.advice} onChange={set('advice')} maxLength={800} /></Field>
      {f.kind === 'GROWTH' && (
        <fieldset className="space-y-3 rounded-2xl bg-soft p-3">
          <legend className="px-1 text-sm font-medium text-navy">Measurements and percentiles</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Height (cm)" htmlFor="rh"><Input id="rh" type="number" step="0.1" min={40} max={210} value={f.heightCm} onChange={set('heightCm')} /></Field>
            <Field label="Weight (kg)" htmlFor="rw"><Input id="rw" type="number" step="0.1" min={1.5} max={160} value={f.weightKg} onChange={set('weightKg')} /></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Height percentile" htmlFor="rhp"><Input id="rhp" type="number" min={0} max={100} value={f.heightPercentile} onChange={set('heightPercentile')} /></Field>
            <Field label="Weight percentile" htmlFor="rwp"><Input id="rwp" type="number" min={0} max={100} value={f.weightPercentile} onChange={set('weightPercentile')} /></Field>
            <Field label="BMI percentile" htmlFor="rbp"><Input id="rbp" type="number" min={0} max={100} value={f.bmiPercentile} onChange={set('bmiPercentile')} /></Field>
          </div>
          <Field label="Chart used" htmlFor="rpn" hint="e.g. IAP 2015 growth charts"><Input id="rpn" value={f.note} onChange={set('note')} maxLength={500} /></Field>
          <p className="text-xs text-slate-500">HNW doesn’t calculate percentiles; read them from the chart you use.</p>
        </fieldset>
      )}
      {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
      <Button type="submit" variant="accent" loading={m.isPending}>Save draft</Button>
    </form>
  );
}

function CampDesk({ orgId, camp, canDecide }: { orgId: string; camp: PCamp; canDecide: boolean }) {
  const qc = useQueryClient();
  const [note, setNote] = useState('');
  const [rec, setRec] = useState<Attendee | null>(null);
  const live = ['CONFIRMED', 'COMPLETED'].includes(camp.status);
  const kids = useQuery({ queryKey: ['camp', orgId, camp.id], queryFn: () => api<{ children: Attendee[] }>(`/providers/${orgId}/camps/${camp.id}/children`), enabled: live });
  const decide = useMutation({ mutationFn: (accept: boolean) => api(`/providers/${orgId}/camps/${camp.id}/decide`, { method: 'POST', body: { accept, note: note || undefined } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['camp', orgId] }) });
  const release = useMutation({ mutationFn: () => api<{ released: number }>(`/providers/${orgId}/camps/${camp.id}/release`, { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['camp', orgId] }) });
  const drafts = (kids.data?.children ?? []).reduce((a, c) => a + c.recorded.filter((r) => !r.released).length, 0);
  return (
    <Card>
      <CardHeader title={camp.title} description={`${camp.code} · ${fmtDate(camp.date)} · ${camp.school.displayName}, ${camp.school.city}`} action={<Badge tone={TONE[camp.status]}>{CAMP_STATUS_LABEL[camp.status as keyof typeof CAMP_STATUS_LABEL]}</Badge>} />
      <CardBody className="space-y-3 text-sm">
        <p><span className="text-slate-500">Checks:</span> {camp.kinds.map((k) => SCREENING_KIND_LABEL[k]).join(', ')} · <span className="text-slate-500">Classes:</span> {camp.classes.join(', ')}</p>
        <p className="text-slate-500">{camp.school.addressLine} · {camp.school.contactPhone}</p>
        {camp.notes && <p className="rounded-xl bg-soft p-2">School’s note: {camp.notes}</p>}
        {camp.status === 'REQUESTED' && (canDecide ? (
          <div className="space-y-2">
            <Field label="Note to the school (optional)" htmlFor={`n-${camp.id}`}><Input id={`n-${camp.id}`} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Team size, arrival time" maxLength={500} /></Field>
            <div className="flex gap-2"><Button size="sm" variant="accent" loading={decide.isPending && decide.variables} onClick={() => decide.mutate(true)}><CheckCircle2 className="h-4 w-4" /> Accept</Button><Button size="sm" variant="ghost" loading={decide.isPending && !decide.variables} onClick={() => decide.mutate(false)}><XCircle className="h-4 w-4" /> Decline</Button></div>
            {decide.error && <Notice tone="danger">{(decide.error as ApiError).message}</Notice>}
          </div>
        ) : <p className="text-slate-500">An admin of your organisation can accept or decline.</p>)}
        {live && (kids.isLoading ? <LoadingBlock rows={3} /> : kids.error ? <Notice tone="info">{(kids.error as ApiError).message}</Notice> : (
          <>
            <p className="text-slate-600">{kids.data!.children.length} children present with parental consent. Only they can be screened.</p>
            {kids.data!.children.length > 0 && (
              <Table head={['Child', 'Age', 'Recorded', '']}>
                {kids.data!.children.map((c) => (
                  <tr key={c.childId}>
                    <Td><span className="font-medium text-navy">{c.studentName}</span><span className="block text-xs text-slate-500">{c.classSection}</span></Td>
                    <Td>{ageLabel(c.ageMonths)}</Td>
                    <Td><span className="flex flex-wrap gap-1">{c.recorded.length ? c.recorded.map((r) => <span key={r.kind} className="inline-flex items-center gap-1 text-xs">{SCREENING_KIND_LABEL[r.kind]}: <OutcomeBadge outcome={r.outcome} />{!r.released && <Badge tone="warning">draft</Badge>}</span>) : <span className="text-slate-400">—</span>}</span></Td>
                    <Td>{c.recorded.length < camp.kinds.length || c.recorded.some((r) => !r.released) ? <Button size="sm" variant="secondary" onClick={() => setRec(c)}><Stethoscope className="h-4 w-4" /> Record</Button> : <Badge tone="success">Released</Badge>}</Td>
                  </tr>
                ))}
              </Table>
            )}
            {drafts > 0 && <div className="flex flex-wrap items-center gap-3"><Button variant="accent" loading={release.isPending} onClick={() => release.mutate()}><Send className="h-4 w-4" /> Release {drafts} results to parents</Button><span className="text-xs text-slate-500">Parents are notified; the school sees totals only.</span></div>}
            {release.data && <p className="text-emerald-700">Released {release.data.released}.</p>}
            {release.error && <Notice tone="danger">{(release.error as ApiError).message}</Notice>}
          </>
        ))}
      </CardBody>
      <Modal open={!!rec} onClose={() => setRec(null)} title="Record screening">{rec && <RecordForm orgId={orgId} campId={camp.id} child={rec} kinds={camp.kinds} onDone={() => setRec(null)} />}</Modal>
    </Card>
  );
}

type Shared = { child: { name: string; dateOfBirth: string; ageMonths: number; sex: string }; growth: Growth[]; screenings: Screening[]; viewer: { name: string; org: string } };
function ShareCode() {
  const [code, setCode] = useState('');
  const m = useMutation({ mutationFn: () => api<Shared>('/bsq/expert-view', { method: 'POST', body: { code } }) });
  return (
    <Card>
      <CardHeader title="Open a BSquare share code" description="A parent can give you a code at a consultation. It works for 48 hours; the parent sees each opening." />
      <CardBody className="space-y-3">
        <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <Field label="Share code" htmlFor="sc" className="flex-1"><Input id="sc" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} minLength={6} maxLength={20} autoComplete="off" required /></Field>
          <Button type="submit" variant="secondary" loading={m.isPending}><KeyRound className="h-4 w-4" /> Open</Button>
        </form>
        {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
        {m.data && (
          <div className="space-y-3 rounded-2xl bg-soft p-4 text-sm">
            <p className="font-semibold text-navy">{m.data.child.name} · {ageLabel(m.data.child.ageMonths)} · {m.data.child.sex.toLowerCase()}</p>
            {m.data.screenings.map((s) => <p key={s.id}>{fmtDate(s.releasedAt)} · {SCREENING_KIND_LABEL[s.kind]}: <OutcomeBadge outcome={s.outcome} /> {s.observations}</p>)}
            {m.data.growth.slice(-5).map((g) => <p key={g.id} className="text-slate-600">{fmtDate(g.measuredOn)} · {g.heightCm ?? '—'} cm · {g.weightKg ?? '—'} kg · {GROWTH_SOURCE_LABEL[g.source]}</p>)}
          </div>
        )}
      </CardBody>
    </Card>
  );
}

export default function ProviderCampsPage() {
  const { org, canAdmin } = useOrg();
  const q = useQuery({ queryKey: ['camp', org.id], queryFn: () => api<{ camps: PCamp[] }>(`/providers/${org.id}/camps`) });
  return (
    <div className="space-y-6">
      <PageHeader title="School health camps" description="Schools invite you to screen children whose parents consented. Record each check as a draft, then release results to parents. Schools see totals only." />
      {q.isLoading ? <LoadingBlock rows={5} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : q.data!.camps.length ? (
        <div className="space-y-4">{q.data!.camps.map((c) => <CampDesk key={c.id} orgId={org.id} camp={c} canDecide={canAdmin} />)}</div>
      ) : <Card><CardBody><p className="text-sm text-slate-500">No camp requests yet. Schools in {org.city} can invite you once you’re verified.</p></CardBody></Card>}
      <ShareCode />
    </div>
  );
}
