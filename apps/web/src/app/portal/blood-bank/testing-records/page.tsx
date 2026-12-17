'use client';
import { Fragment, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FlaskConical, Lock } from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorState, Field, LoadingBlock, Modal, Notice, Select, Table, Tabs, Td, Textarea } from '@hnw/ui';
import { BLOOD_COMPONENT_LABEL, BLOOD_GROUP_LABEL, TTI_MARKERS, TTI_LABEL, type BloodComponent, type BloodGroup, type BloodUnitStatus } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { GROUP_ORDER, GroupChip, UnitBadge, useBb } from '@/components/blood-ui';

interface Row { id: string; bagNumber: string; kind: string; volumeMl: number; donatedAt: string; donorCode: string; declaredGroup: BloodGroup | null; confirmedGroup: BloodGroup | null; testStatus: 'PENDING' | 'CLEAR' | 'REACTIVE'; testedAt: string | null; units: Array<{ unitNumber: string; component: BloodComponent; status: BloodUnitStatus }>; isDemo: boolean }
interface Detail { id: string; bagNumber: string; testStatus: string; testedAt: string | null; confirmedGroup: BloodGroup | null; results: { bloodGroup: BloodGroup; results: Record<string, string>; note?: string } | null }
type Marker = (typeof TTI_MARKERS)[number];

export default function Testing() {
  const { org, canOperate } = useBb();
  const qc = useQueryClient();
  const [tab, setTab] = useState<'PENDING' | 'done'>('PENDING');
  const q = useQuery({ queryKey: ['bb', org.id, 'tests', tab], queryFn: () => api<Row[]>(`/blood-bank/${org.id}/tests?status=${tab}`) });
  const [sel, setSel] = useState<Row | null>(null);
  const [view, setView] = useState<Row | null>(null);
  const detail = useQuery({ queryKey: ['bb', org.id, 'test', view?.id], queryFn: () => api<Detail>(`/blood-bank/${org.id}/tests/${view!.id}`), enabled: !!view });
  const blank = () => Object.fromEntries(TTI_MARKERS.map((m) => [m, 'NON_REACTIVE'])) as Record<Marker, string>;
  const [f, setF] = useState({ bloodGroup: '', results: blank(), note: '' });
  const save = useMutation({ mutationFn: () => api(`/blood-bank/${org.id}/tests/${sel!.id}`, { method: 'POST', body: { bloodGroup: f.bloodGroup, results: f.results, note: f.note || undefined } }), onSuccess: () => { setSel(null); qc.invalidateQueries({ queryKey: ['bb', org.id] }); } });
  const reactive = Object.values(f.results).includes('REACTIVE');
  return (
    <div className="space-y-6">
      <header><h1 className="text-2xl font-semibold text-navy">Testing records</h1><p className="text-sm text-slate-600">Enter blood grouping and the five mandatory transfusion-transmitted infection tests for each bag. Clear results release the units; any reactive marker discards them.</p></header>
      <Notice title="Confidential"><Lock className="mr-1 inline h-4 w-4" />Results are encrypted and visible only to your centre’s staff. Opening them is logged. A donor with a reactive result is asked to contact you; HNW never shows the result to anyone else.</Notice>
      <Tabs value={tab} onChange={setTab} items={[{ value: 'PENDING', label: 'Awaiting tests' }, { value: 'done', label: 'Completed' }]} />
      {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} /> : !q.data!.length ? <EmptyState icon={<FlaskConical className="h-8 w-8" />} title={tab === 'PENDING' ? 'Nothing waiting for tests' : 'No completed tests yet'} /> : (
        <Card><Table head={['Bag', 'Donor', 'Collected', 'Units', 'Result', '']}>
          {q.data!.map((r) => (
            <tr key={r.id}>
              <Td className="font-mono text-xs">{r.bagNumber}{r.isDemo && <Badge tone="gold" className="ml-2">Sample</Badge>}</Td>
              <Td><span className="font-mono text-xs">{r.donorCode}</span><span className="block text-xs text-slate-500">Declared {r.declaredGroup ? BLOOD_GROUP_LABEL[r.declaredGroup] : 'unknown'}</span></Td>
              <Td>{fmtDateTime(r.donatedAt)}<span className="block text-xs text-slate-500">{r.kind === 'APHERESIS' ? 'Apheresis' : 'Whole blood'} · {r.volumeMl} ml</span></Td>
              <Td><div className="flex flex-wrap gap-1">{r.units.map((u) => <span key={u.unitNumber} className="text-xs">{BLOOD_COMPONENT_LABEL[u.component]} <UnitBadge status={u.status} /></span>)}</div></Td>
              <Td>{r.testStatus === 'PENDING' ? <Badge tone="warning">Pending</Badge> : r.testStatus === 'CLEAR' ? <span className="flex items-center gap-1.5"><Badge tone="success">Clear</Badge><GroupChip group={r.confirmedGroup} size="sm" /></span> : <Badge tone="danger">Reactive</Badge>}</Td>
              <Td>{r.testStatus === 'PENDING' ? canOperate && <Button size="sm" variant="accent" onClick={() => { setSel(r); setF({ bloodGroup: r.declaredGroup ?? '', results: blank(), note: '' }); save.reset(); }}>Enter results</Button> : canOperate && <Button size="sm" variant="ghost" onClick={() => setView(r)}>View results</Button>}</Td>
            </tr>
          ))}
        </Table></Card>
      )}
      <Modal open={!!sel} onClose={() => setSel(null)} title={`Results for bag ${sel?.bagNumber ?? ''}`} footer={<><Button variant="secondary" onClick={() => setSel(null)}>Cancel</Button><Button variant={reactive ? 'danger' : 'accent'} disabled={!f.bloodGroup || save.isPending} onClick={() => save.mutate()}>{reactive ? 'Save — discard units' : 'Save — release units'}</Button></>}>
        <div className="space-y-3">
          <Field label="Blood group (ABO and Rh, forward and reverse grouping)" htmlFor="bg"><Select id="bg" value={f.bloodGroup} onChange={(e) => setF({ ...f, bloodGroup: e.target.value })}><option value="">Choose</option>{GROUP_ORDER.map((g) => <option key={g} value={g}>{BLOOD_GROUP_LABEL[g]}</option>)}</Select></Field>
          <div className="grid gap-2 sm:grid-cols-2">
            {TTI_MARKERS.map((m) => (
              <Field key={m} label={TTI_LABEL[m]} htmlFor={`m-${m}`}><Select id={`m-${m}`} value={f.results[m]} onChange={(e) => setF({ ...f, results: { ...f.results, [m]: e.target.value } })} className={f.results[m] === 'REACTIVE' ? 'ring-2 ring-red-500' : ''}><option value="NON_REACTIVE">Non-reactive</option><option value="REACTIVE">Reactive</option></Select></Field>
            ))}
          </div>
          <Field label="Note (private)" htmlFor="nt"><Textarea id="nt" rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
          {reactive && <Notice tone="danger" title="Reactive result">All units from this bag will be discarded, the donor will be deferred and asked privately to contact your centre for confirmatory testing and counselling.</Notice>}
          {save.error && <Notice tone="danger">{save.error instanceof ApiError ? save.error.message : 'Could not save'}</Notice>}
        </div>
      </Modal>
      <Modal open={!!view} onClose={() => setView(null)} title={`Bag ${view?.bagNumber ?? ''}`}>
        {detail.isLoading ? <LoadingBlock rows={3} /> : detail.error ? <ErrorState error={detail.error} /> : detail.data?.results && (
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <dt className="text-slate-500">Blood group</dt><dd className="font-medium">{BLOOD_GROUP_LABEL[detail.data.results.bloodGroup]}</dd>
            {TTI_MARKERS.map((m) => <Fragment key={m}><dt className="text-slate-500">{TTI_LABEL[m]}</dt><dd className={detail.data!.results!.results[m] === 'REACTIVE' ? 'font-semibold text-red-700' : ''}>{detail.data!.results!.results[m] === 'REACTIVE' ? 'Reactive' : 'Non-reactive'}</dd></Fragment>)}
            {detail.data.results.note && <><dt className="text-slate-500">Note</dt><dd>{detail.data.results.note}</dd></>}
            <dt className="text-slate-500">Recorded</dt><dd>{detail.data.testedAt ? fmtDateTime(detail.data.testedAt) : '—'}</dd>
          </dl>
        )}
      </Modal>
    </div>
  );
}
