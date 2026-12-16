'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Inbox } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Notice, Table, Tabs, Td, Textarea } from '@hnw/ui';
import { BLOOD_COMPONENT_LABEL, BLOOD_GROUP_LABEL } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { ago, fmtDateTime } from '@/lib/format';
import type { BankRequest } from '@/lib/blood';
import { GroupChip, RequestBadge, UnitBadge, callLink, useBb } from '@/components/blood-ui';

type Tab = 'open' | 'SUBMITTED' | 'ACCEPTED' | 'closed';

function Detail({ code }: { code: string }) {
  const { org, canOperate } = useBb();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['bb', org.id, 'request', code], queryFn: () => api<BankRequest>(`/blood-bank/${org.id}/requests/${code}`) });
  const [units, setUnits] = useState<string>('');
  const [reason, setReason] = useState('');
  const act = useMutation({ mutationFn: (action: 'ACCEPT' | 'DECLINE' | 'ISSUE') => api(`/blood-bank/${org.id}/requests/${code}`, { method: 'POST', body: { action, units: units ? Number(units) : undefined, reason: reason || undefined } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['bb', org.id] }) });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} />;
  const r = q.data!;
  return (
    <div className="space-y-6">
      <Link href="/portal/blood-bank/requests" className="inline-flex items-center gap-1 text-sm font-semibold text-orange-600 hover:underline"><ArrowLeft className="h-4 w-4" /> All requests</Link>
      <Card><CardBody className="flex flex-wrap items-center gap-4">
        <GroupChip group={r.bloodGroup} size="lg" />
        <div className="min-w-0 flex-1"><p className="font-mono text-sm text-slate-500">{r.code}</p><h1 className="text-xl font-semibold text-navy">{r.units} × {BLOOD_COMPONENT_LABEL[r.component]}</h1><p className="text-sm text-slate-600">Needed by {fmtDateTime(r.neededBy)} · received {ago(r.createdAt)}</p></div>
        <div className="flex flex-col items-end gap-1"><RequestBadge status={r.status} />{r.urgency === 'URGENT' && <Badge tone="danger">Urgent</Badge>}{r.isDemo && <Badge tone="gold">Sample</Badge>}</div>
      </CardBody></Card>
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <Card><CardHeader title="Patient and requisition" description={r.patient ? 'Opening this request is recorded in the access log.' : 'Patient details are restricted to the blood centre.'} /><CardBody>
            {r.patient ? (
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                {[['Patient', `${r.patient.name}, ${r.patient.age} years`], ['Group requested', BLOOD_GROUP_LABEL[r.bloodGroup]], ['Hospital', r.patient.hospitalName], ['Treating doctor', r.patient.doctorName], ['Requisition form', r.patient.requisitionRef]].map(([k, v]) => <div key={k}><dt className="text-slate-500">{k}</dt><dd className="font-medium text-navy">{v}</dd></div>)}
                <div><dt className="text-slate-500">Contact</dt><dd>{callLink(r.patient.contactPhone)}</dd></div>
              </dl>
            ) : <p className="text-sm text-slate-500">Restricted ({r.patientInitials}).</p>}
          </CardBody></Card>
          {r.reserved && r.reserved.length > 0 && (
            <Card><CardHeader title="Reserved units" description="Earliest expiry first. Cross-match before issuing." />
              <Table head={['Unit', 'Group', 'Expires', 'Status']}>{r.reserved.map((u) => <tr key={u.id}><Td className="font-mono text-xs">{u.unitNumber}</Td><Td><GroupChip group={u.bloodGroup} size="sm" /></Td><Td>{fmtDateTime(u.expiresAt)}</Td><Td><UnitBadge status={u.status} /></Td></tr>)}</Table>
            </Card>
          )}
          {r.askDonors && (
            <Card><CardHeader title="Voluntary donors who can help" description={`${r.donorsAlerted} alerted anonymously`} /><CardBody>
              {r.willingDonors === undefined ? <p className="text-sm text-slate-500">Restricted.</p> : r.willingDonors.length === 0 ? <p className="text-sm text-slate-500">No donor has responded yet.</p> : (
                <ul className="divide-y divide-navy-50">{r.willingDonors.map((d) => <li key={d.donorCode} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"><span className="flex items-center gap-2"><GroupChip group={d.bloodGroup} size="sm" /><span><span className="font-medium">{d.name}</span> <span className="font-mono text-xs text-slate-500">{d.donorCode}</span></span></span>{callLink(d.phone)}</li>)}</ul>
              )}
              <p className="mt-2 text-xs text-slate-500">Call donors to book them in. Never ask the patient’s family for replacement donors.</p>
            </CardBody></Card>
          )}
        </div>
        <aside className="space-y-4">
          {r.inStock && <Card><CardHeader title="Compatible stock now" description={`${r.inStock.reduce((a, x) => a + x.units, 0)} units usable for this patient`} /><CardBody className="flex flex-wrap gap-2">
            {r.inStock.every((x) => !x.units) ? <p className="text-sm text-slate-500">None in stock.</p> : r.inStock.filter((x) => x.units > 0).map((x) => <span key={x.group} className="inline-flex items-center gap-1.5 rounded-full bg-slate-50 py-0.5 pl-0.5 pr-3 text-sm ring-1 ring-slate-200"><GroupChip group={x.group} size="sm" /><strong className="tabular-nums">{x.units}</strong></span>)}
          </CardBody></Card>}
          {canOperate && r.status === 'SUBMITTED' && (
            <Card><CardHeader title="Decide" /><CardBody className="space-y-3">
              <Field label="Units to reserve" htmlFor="u" hint={`Requested ${r.units}`}><Input id="u" type="number" min={1} max={r.units} placeholder={String(r.units)} value={units} onChange={(e) => setUnits(e.target.value)} /></Field>
              <Button variant="accent" className="w-full" disabled={act.isPending} onClick={() => act.mutate('ACCEPT')}>Accept and reserve</Button>
              <Field label="Reason (to decline)" htmlFor="rs"><Textarea id="rs" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: no compatible platelets; try the district centre" /></Field>
              <Button variant="secondary" className="w-full" disabled={act.isPending || reason.trim().length < 3} onClick={() => act.mutate('DECLINE')}>Decline</Button>
            </CardBody></Card>
          )}
          {canOperate && r.status === 'ACCEPTED' && (
            <Card><CardBody className="space-y-3"><p className="text-sm text-slate-600">After a compatible cross-match and receipt of the signed requisition form, mark the units issued.</p><Button variant="accent" className="w-full" disabled={act.isPending} onClick={() => act.mutate('ISSUE')}>Mark {r.unitsReserved} unit{r.unitsReserved === 1 ? '' : 's'} issued</Button></CardBody></Card>
          )}
          {act.error && <Notice tone="danger">{act.error instanceof ApiError ? act.error.message : 'Could not update'}</Notice>}
          {r.decisionNote && <Notice title="Note">{r.decisionNote}</Notice>}
        </aside>
      </div>
    </div>
  );
}

function List() {
  const { org } = useBb();
  const [tab, setTab] = useState<Tab>('open');
  const q = useQuery({ queryKey: ['bb', org.id, 'requests', tab], queryFn: () => api<BankRequest[]>(`/blood-bank/${org.id}/requests?status=${tab}`) });
  return (
    <div className="space-y-6">
      <header><h1 className="text-2xl font-semibold text-navy">Requests</h1><p className="text-sm text-slate-600">Accept to reserve compatible units automatically, or decline with a reason so the family can try elsewhere.</p></header>
      <Tabs value={tab} onChange={setTab} items={[{ value: 'open', label: 'Open' }, { value: 'SUBMITTED', label: 'New' }, { value: 'ACCEPTED', label: 'Reserved' }, { value: 'closed', label: 'Closed' }]} />
      {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} /> : !q.data!.length ? <EmptyState icon={<Inbox className="h-8 w-8" />} title="No requests here" /> : (
        <Card><Table head={['Request', 'Need', 'Needed by', 'In stock', 'Status']}>
          {q.data!.map((r) => (
            <tr key={r.id} className={r.urgency === 'URGENT' && r.status === 'SUBMITTED' ? 'bg-rose-50/60' : ''}>
              <Td><Link href={`/portal/blood-bank/requests?code=${r.code}`} className="font-mono text-sm font-semibold text-orange-600 hover:underline">{r.code}</Link><span className="block text-xs text-slate-500">{r.patientInitials} · {ago(r.createdAt)}</span></Td>
              <Td><span className="flex items-center gap-2"><GroupChip group={r.bloodGroup} size="sm" /> {r.units} × {BLOOD_COMPONENT_LABEL[r.component]}</span></Td>
              <Td>{fmtDateTime(r.neededBy)}{r.urgency === 'URGENT' && <Badge tone="danger" className="ml-2">Urgent</Badge>}</Td>
              <Td className={(r.compatibleInStock ?? 0) < r.units && r.status === 'SUBMITTED' ? 'font-semibold text-orange-700' : ''}>{r.compatibleInStock ?? '—'}</Td>
              <Td><RequestBadge status={r.status} /></Td>
            </tr>
          ))}
        </Table></Card>
      )}
    </div>
  );
}
function Inner() { const code = useSearchParams().get('code'); return code ? <Detail code={code} /> : <List />; }
export default function Requests() { return <Suspense fallback={<LoadingBlock rows={6} />}><Inner /></Suspense>; }
