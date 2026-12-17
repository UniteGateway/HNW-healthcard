'use client';
import Link from 'next/link';
import { use, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Notice, PageHeader, Select, Table, Td } from '@hnw/ui';
import { CREDENTIAL_LABELS, KIND_LABELS, UNIT_LABELS, describePolicy, formatINR, resourceRequiredCredentials, type CredentialType, type PricingUnit, type ResourceKind } from '@hnw/validation';
import { api } from '@/lib/api';
import { ago, fmtDate, fmtDateTime, fromLocalInput, humanize } from '@/lib/format';
import { AvailabilityCalendar, type CalendarWindow } from '@/components/availability-calendar';
import { StatusBadge } from '@/components/status';
import { useOrg } from '../../org-context';
import { CredentialForm } from '../../credential-form';

interface Detail {
  id: string; title: string; description: string; kind: ResourceKind; status: string; reviewNote: string | null; capacity: number; b2cEnabled: boolean; advanceBps: number; specialties: string[];
  attributes: Record<string, unknown>; censusAvailable: number | null; censusUpdatedAt: string | null;
  cancellationPolicy: { name: string; tiers: Array<{ minHoursBefore: number; refundBps: number }> };
  pricing: Array<{ id: string; unit: PricingUnit; ratePaise: number; minUnits: number; procedureName: string | null; gstRateBps: number }>;
  professional: { fullName: string; role: string; verificationStatus: string } | null;
  credentials: Array<{ id: string; type: CredentialType; number: string; status: string; expiresAt: string | null }>;
  census: Array<{ id: string; availableUnits: number; note: string | null; createdAt: string }>;
  calendar: CalendarWindow[];
  readiness: { ok: boolean; problems: string[] };
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function ListingDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { org, canAdmin, canOperate } = useOrg();
  const qc = useQueryClient();
  const base = `/orgs/${org.id}/resources/${id}`;
  const key = ['listing', org.id, id];
  const q = useQuery({ queryKey: key, queryFn: () => api<Detail>(base) });
  const inv = () => qc.invalidateQueries({ queryKey: key });
  const act = useMutation({ mutationFn: (path: string) => api(`${base}/${path}`, { method: 'POST' }), onSuccess: inv });
  const [w, setW] = useState({ startsAt: '', endsAt: '', capacity: '', kind: 'OPEN', note: '' });
  const addW = useMutation({ mutationFn: () => api(`${base}/availability`, { method: 'POST', body: { startsAt: fromLocalInput(w.startsAt), endsAt: fromLocalInput(w.endsAt), capacity: w.capacity ? Number(w.capacity) : undefined, kind: w.kind, note: w.note || undefined } }), onSuccess: inv });
  const today = new Date().toISOString().slice(0, 10);
  const [rec, setRec] = useState({ fromDate: today, toDate: new Date(Date.now() + 28 * 86_400_000).toISOString().slice(0, 10), weekdays: [1, 2, 3, 4, 5], startTime: '08:00', endTime: '20:00' });
  const addRec = useMutation({ mutationFn: () => api<{ created: number; skipped: number }>(`${base}/availability/recurring`, { method: 'POST', body: { ...rec, fromDate: new Date(rec.fromDate).toISOString(), toDate: new Date(rec.toDate).toISOString(), timezone: 'Asia/Kolkata' } }), onSuccess: inv });
  const delW = useMutation({ mutationFn: (wid: string) => api(`${base}/availability/${wid}`, { method: 'DELETE' }), onSuccess: inv });
  const [census, setCensus] = useState('');
  const upd = useMutation({ mutationFn: () => api(`${base}/census`, { method: 'POST', body: { availableUnits: Number(census) } }), onSuccess: inv });
  const [edit, setEdit] = useState<{ title: string; description: string; b2cEnabled: boolean } | null>(null);
  const save = useMutation({ mutationFn: () => api(base, { method: 'PATCH', body: edit }), onSuccess: () => { setEdit(null); inv(); } });

  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} />;
  const r = q.data!;
  const required = resourceRequiredCredentials(r.kind, r.attributes as never);
  const upcoming = r.calendar.filter((c) => new Date(c.endsAt) > new Date());
  return (
    <div className="space-y-6">
      <nav className="text-sm text-slate-500"><Link href={`/partner/${org.id}/listings`} className="hover:underline">← Listings</Link></nav>
      <PageHeader
        eyebrow={KIND_LABELS[r.kind]}
        title={r.title}
        description={<span className="inline-flex items-center gap-2"><StatusBadge status={r.status} /> Capacity {r.capacity} · {r.b2cEnabled ? 'B2B + members' : 'B2B only'}{r.status === 'ACTIVE' && <Link className="underline" href={`/marketplace/resources/${r.id}`}>View public page</Link>}</span>}
        actions={canAdmin && (
          <div className="flex flex-wrap gap-2">
            {['DRAFT', 'REJECTED'].includes(r.status) && <Button loading={act.isPending} onClick={() => act.mutate('submit')}>Submit for review</Button>}
            {r.status === 'ACTIVE' && <Button variant="secondary" loading={act.isPending} onClick={() => act.mutate('pause')}>Pause</Button>}
            {r.status === 'PAUSED' && <Button loading={act.isPending} onClick={() => act.mutate('resume')}>Resume</Button>}
            <Button variant="ghost" onClick={() => setEdit({ title: r.title, description: r.description, b2cEnabled: r.b2cEnabled })}>Edit</Button>
          </div>
        )}
      />
      {act.error && <Notice tone="danger">{(act.error as Error).message}</Notice>}
      {r.reviewNote && <Notice tone="warning" title="HNW reviewer note">{r.reviewNote}</Notice>}
      {!r.readiness.ok && <Notice tone="warning" title="Not yet compliance-ready">{r.readiness.problems.join(' · ')}</Notice>}

      {edit && (
        <Card>
          <CardHeader title="Edit listing" description="Material changes to a live listing send it back for HNW review." />
          <CardBody className="space-y-3">
            <Field label="Title" htmlFor="et"><Input id="et" value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></Field>
            <Field label="Description" htmlFor="ed"><Input id="ed" value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.b2cEnabled} onChange={(e) => setEdit({ ...edit, b2cEnabled: e.target.checked })} /> Accept member (B2C) requests</label>
            {save.error && <Notice tone="danger">{(save.error as Error).message}</Notice>}
            <div className="flex gap-2"><Button loading={save.isPending} onClick={() => save.mutate()}>Save</Button><Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button></div>
          </CardBody>
        </Card>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="Pricing & terms" />
          <CardBody className="space-y-2 text-sm">
            {r.pricing.map((p) => <p key={p.id}><strong>{formatINR(p.ratePaise)}</strong> {UNIT_LABELS[p.unit]}{p.procedureName && ` — ${p.procedureName}`} · min {p.minUnits} · GST {p.gstRateBps / 100}%</p>)}
            <p>Advance: {r.advanceBps / 100}% after agreement</p>
            <p className="font-medium text-navy">{r.cancellationPolicy.name} cancellation</p>
            <ul className="list-disc pl-5 text-slate-600">{describePolicy(r.cancellationPolicy).map((l) => <li key={l}>{l}</li>)}</ul>
            {r.professional && <p>Professional: {r.professional.fullName} ({humanize(r.professional.role)}) <StatusBadge status={r.professional.verificationStatus} /></p>}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Listing documents" />
          <CardBody className="space-y-3 text-sm">
            {required.length === 0 && <p className="text-slate-600">No listing-specific documents required.</p>}
            {required.map((t) => {
              const c = r.credentials.find((x) => x.type === t && x.status !== 'REJECTED');
              return <p key={t} className="flex justify-between"><span>{CREDENTIAL_LABELS[t]}</span>{c ? <span><StatusBadge status={c.status} /> {c.expiresAt && <span className="text-xs text-slate-500">to {fmtDate(c.expiresAt)}</span>}</span> : <span className="text-danger">missing</span>}</p>;
            })}
            {canAdmin && required.length > 0 && <details><summary className="cursor-pointer text-navy underline">Add document</summary><div className="mt-3"><CredentialForm orgId={org.id} resourceId={r.id} suggested={required} /></div></details>}
          </CardBody>
        </Card>
      </div>

      {r.kind === 'BED_POOL' && (
        <Card>
          <CardHeader title="Bed census" description="Reported vacancy is indicative only. Admission is confirmed only after you verify a bed for the specific request." />
          <CardBody className="space-y-3 text-sm">
            <p>Currently reported: <strong>{r.censusAvailable ?? '—'}</strong> of {r.capacity} {r.censusUpdatedAt && <span className="text-slate-500">({ago(r.censusUpdatedAt)})</span>}</p>
            {canOperate && <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); upd.mutate(); }}><Field label="Vacant beds now" htmlFor="cen"><Input id="cen" type="number" min={0} max={r.capacity} value={census} onChange={(e) => setCensus(e.target.value)} required /></Field><Button loading={upd.isPending}>Update</Button></form>}
            {upd.error && <p className="text-danger">{(upd.error as Error).message}</p>}
            {r.census.length > 0 && <p className="text-xs text-slate-500">History: {r.census.map((c) => `${c.availableUnits} (${fmtDateTime(c.createdAt)})`).join(' · ')}</p>}
          </CardBody>
        </Card>
      )}

      <Card>
        <CardHeader title="Availability calendar" description="Open windows define when this listing can be booked; blocked windows (maintenance, sterilisation, leave) override them." />
        <CardBody className="space-y-6">
          <AvailabilityCalendar windows={r.calendar} />
          {canOperate && (
            <div className="grid gap-6 lg:grid-cols-2">
              <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); addW.mutate(); }}>
                <h3 className="font-semibold text-navy">Add a window</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Starts (IST)" htmlFor="ws"><Input id="ws" type="datetime-local" value={w.startsAt} onChange={(e) => setW({ ...w, startsAt: e.target.value })} required /></Field>
                  <Field label="Ends (IST)" htmlFor="we"><Input id="we" type="datetime-local" value={w.endsAt} onChange={(e) => setW({ ...w, endsAt: e.target.value })} required /></Field>
                  <Field label="Type" htmlFor="wk"><Select id="wk" value={w.kind} onChange={(e) => setW({ ...w, kind: e.target.value })}><option value="OPEN">Open</option><option value="BLOCKED">Blocked</option></Select></Field>
                  <Field label="Capacity override" htmlFor="wc"><Input id="wc" type="number" min={0} value={w.capacity} onChange={(e) => setW({ ...w, capacity: e.target.value })} /></Field>
                  <Field label="Note" htmlFor="wn" className="sm:col-span-2"><Input id="wn" value={w.note} onChange={(e) => setW({ ...w, note: e.target.value })} /></Field>
                </div>
                {addW.error && <p className="text-sm text-danger">{(addW.error as Error).message}</p>}
                <Button loading={addW.isPending}>Add window</Button>
              </form>
              <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); addRec.mutate(); }}>
                <h3 className="font-semibold text-navy">Recurring weekly hours</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="From" htmlFor="rf"><Input id="rf" type="date" value={rec.fromDate} onChange={(e) => setRec({ ...rec, fromDate: e.target.value })} /></Field>
                  <Field label="To" htmlFor="rt"><Input id="rt" type="date" value={rec.toDate} onChange={(e) => setRec({ ...rec, toDate: e.target.value })} /></Field>
                  <Field label="Daily start" htmlFor="rs"><Input id="rs" type="time" value={rec.startTime} onChange={(e) => setRec({ ...rec, startTime: e.target.value })} /></Field>
                  <Field label="Daily end" htmlFor="re"><Input id="re" type="time" value={rec.endTime} onChange={(e) => setRec({ ...rec, endTime: e.target.value })} /></Field>
                </div>
                <fieldset className="flex flex-wrap gap-2"><legend className="sr-only">Weekdays</legend>
                  {WEEKDAYS.map((d, i) => <label key={d} className="flex items-center gap-1 rounded-full bg-navy-50 px-3 py-1 text-xs"><input type="checkbox" checked={rec.weekdays.includes(i)} onChange={(e) => setRec({ ...rec, weekdays: e.target.checked ? [...rec.weekdays, i] : rec.weekdays.filter((x) => x !== i) })} />{d}</label>)}
                </fieldset>
                {addRec.data && <p className="text-sm text-success">Created {addRec.data.created} windows{addRec.data.skipped ? `, skipped ${addRec.data.skipped} overlapping` : ''}.</p>}
                {addRec.error && <p className="text-sm text-danger">{(addRec.error as Error).message}</p>}
                <Button variant="secondary" loading={addRec.isPending}>Generate windows</Button>
              </form>
            </div>
          )}
          {upcoming.length > 0 && (
            <Table head={['Window', 'Type', 'Capacity', 'Held', 'Note', '']}>
              {upcoming.slice(0, 40).map((c) => (
                <tr key={c.id}>
                  <Td className="whitespace-nowrap text-xs">{fmtDateTime(c.startsAt)} → {fmtDateTime(c.endsAt)}</Td>
                  <Td><StatusBadge status={c.kind} /></Td><Td>{c.capacity}</Td><Td>{c.held}</Td><Td className="text-xs">{c.note}</Td>
                  <Td>{canOperate && <Button size="sm" variant="ghost" aria-label="Delete window" onClick={() => delW.mutate(c.id)}><Trash2 className="h-4 w-4" /></Button>}</Td>
                </tr>
              ))}
            </Table>
          )}
          {delW.error && <Notice tone="danger">{(delW.error as Error).message}</Notice>}
        </CardBody>
      </Card>
    </div>
  );
}
