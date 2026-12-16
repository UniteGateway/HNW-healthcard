'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, Inbox } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Notice, buttonClass, cn } from '@hnw/ui';
import { BLOOD_COMPONENT_LABEL, BLOOD_GROUP_LABEL } from '@hnw/validation';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDateTime } from '@/lib/format';
import { useMyBloodRequests, type MyRequest } from '@/lib/blood';
import { BloodSafety, GroupChip, MemberPage, RequestBadge, callLink } from '@/components/blood-ui';

function Timeline({ r }: { r: MyRequest }) {
  const declined = r.status === 'DECLINED' || r.status === 'CANCELLED' || r.status === 'EXPIRED';
  const steps = [
    { label: 'Request sent', at: r.createdAt, done: true },
    { label: declined ? (r.status === 'DECLINED' ? 'Declined by the centre' : r.status === 'CANCELLED' ? 'Cancelled' : 'Expired') : 'Accepted — units reserved', at: declined ? r.closedAt : r.acceptedAt, done: declined || !!r.acceptedAt },
    ...(declined ? [] : [{ label: 'Issued at the centre', at: r.issuedAt, done: !!r.issuedAt }]),
  ];
  return (
    <ol className="space-y-4">
      {steps.map((s, i) => (
        <li key={i} className="flex gap-3">
          <span className={cn('grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold', s.done ? (declined && i > 0 ? 'bg-slate-500 text-white' : 'bg-emerald-600 text-white') : 'bg-slate-100 text-slate-400')}>{s.done ? <Check className="h-4 w-4" /> : i + 1}</span>
          <span><span className="block font-medium text-navy">{s.label}</span><span className="text-xs text-slate-500">{s.at ? fmtDateTime(s.at) : 'Waiting'}</span></span>
        </li>
      ))}
    </ol>
  );
}

function Detail({ code }: { code: string }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['blood', 'request', code], queryFn: () => api<MyRequest>(`/blood/requests/${code}`) });
  const cancel = useMutation({ mutationFn: () => api(`/blood/requests/${code}/cancel`, { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['blood'] }) });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} />;
  const r = q.data!;
  const open = r.status === 'SUBMITTED' || r.status === 'ACCEPTED';
  return (
    <div className="space-y-6">
      <Link href="/blood-bank/request-tracking" className="inline-flex items-center gap-1 text-sm font-semibold text-orange-600 hover:underline"><ArrowLeft className="h-4 w-4" /> All requests</Link>
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <Card><CardBody className="flex flex-wrap items-center gap-4">
            <GroupChip group={r.bloodGroup} size="lg" />
            <div className="min-w-0 flex-1">
              <p className="font-mono text-sm text-slate-500">{r.code}</p>
              <h2 className="text-xl font-semibold text-navy">{r.units} × {BLOOD_COMPONENT_LABEL[r.component]} for {r.patient?.name ?? r.patientInitials}</h2>
              <p className="text-sm text-slate-600">{r.bank.name}, {r.bank.city} · needed by {fmtDateTime(r.neededBy)}</p>
            </div>
            <div className="flex flex-col items-end gap-1"><RequestBadge status={r.status} />{r.urgency === 'URGENT' && <Badge tone="danger">Urgent</Badge>}{r.isDemo && <Badge tone="gold">Sample</Badge>}</div>
          </CardBody></Card>
          {r.status === 'ACCEPTED' && <Notice tone="success" title={`${r.unitsReserved} unit${r.unitsReserved === 1 ? '' : 's'} reserved`}>Take the signed requisition form and the patient’s blood sample to {r.bank.name}. The centre cross-matches before issuing. Pay only the processing charge, at the centre.</Notice>}
          {r.status === 'DECLINED' && <Notice tone="warning" title="The centre could not help">{r.decisionNote ?? 'No reason given.'} Try another centre from Find blood.</Notice>}
          {r.status === 'EXPIRED' && <Notice tone="warning" title="This request expired">It passed its needed-by time without being issued. Send a new request if blood is still needed.</Notice>}
          <Card><CardHeader title="Progress" /><CardBody><Timeline r={r} /></CardBody></Card>
          {r.patient && (
            <Card><CardHeader title="Patient details" description="Encrypted. Visible only to you and the blood centre." /><CardBody>
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                {[['Patient', `${r.patient.name}, ${r.patient.age} years`], ['Blood group', BLOOD_GROUP_LABEL[r.bloodGroup]], ['Hospital', r.patient.hospitalName], ['Doctor', r.patient.doctorName], ['Requisition form', r.patient.requisitionRef], ['Contact', r.patient.contactPhone]].map(([k, v]) => <div key={k}><dt className="text-slate-500">{k}</dt><dd className="font-medium text-navy">{v}</dd></div>)}
              </dl>
            </CardBody></Card>
          )}
        </div>
        <aside className="space-y-4">
          <Card><CardBody className="space-y-2 text-sm">
            <p className="font-semibold text-navy">{r.bank.name}</p>
            <p>{callLink(r.bank.helpline)}</p>
            {r.askDonors && <p className="text-slate-600">{r.donorsAlerted} nearby donors were alerted anonymously; {r.donorsWilling} said they can help. The centre contacts them directly.</p>}
          </CardBody></Card>
          <BloodSafety />
          {open && <Button variant="secondary" className="w-full" disabled={cancel.isPending} onClick={() => { if (confirm('Cancel this request? Reserved units will be released for other patients.')) cancel.mutate(); }}>Cancel request</Button>}
        </aside>
      </div>
    </div>
  );
}

function List() {
  const q = useMyBloodRequests();
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} />;
  if (!q.data!.length) return <EmptyState icon={<Inbox className="h-8 w-8" />} title="No blood requests yet" description="When you request blood for a patient, you can follow it here." action={<Link href="/blood-bank/request-form" className={buttonClass({ variant: 'accent', size: 'sm' })}>Request blood</Link>} />;
  return (
    <div className="grid gap-3">
      {q.data!.map((r) => (
        <Link key={r.id} href={`/blood-bank/request-tracking?code=${r.code}`} className="flex flex-wrap items-center gap-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-navy-100/60 transition hover:shadow-lift">
          <GroupChip group={r.bloodGroup} />
          <span className="min-w-0 flex-1"><span className="block font-semibold text-navy">{r.units} × {BLOOD_COMPONENT_LABEL[r.component]} · {r.patientInitials}</span><span className="block text-sm text-slate-500">{r.code} · {r.bank.name} · needed by {fmtDateTime(r.neededBy)}</span></span>
          <RequestBadge status={r.status} />
        </Link>
      ))}
    </div>
  );
}

function Inner() {
  const code = useSearchParams().get('code');
  return <RequireAuth>{() => (code ? <Detail code={code} /> : <List />)}</RequireAuth>;
}
export default function RequestTracking() {
  return <MemberPage title="Track blood requests" description="Follow each request from the blood centre’s decision to issue." actions={<Link href="/blood-bank/request-form" className={buttonClass({ variant: 'accent', size: 'sm' })}>New request</Link>}><Suspense fallback={<LoadingBlock rows={4} />}><Inner /></Suspense></MemberPage>;
}
