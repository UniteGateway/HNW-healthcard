'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ShieldAlert, XCircle } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Notice, Select, Textarea } from '@hnw/ui';
import { APP_STATUS_LABEL, DOC_KIND_LABEL, HEALTH_DECLARATION, REQUIRED_DOCS, SUBTYPE_LABEL, WORK_LABEL, completedLabel, type DocKind, type ProductCategory, type WorkType } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { STATUS_TONE, Timeline, inr, months, pct, rateRange, toPaise, type HistoryItem, type Offer, type Product } from './wealth-ui';
import { useFinOrg } from './finance-partner-ui';

interface Applicant { fullName: string; pan?: string; aadhaarLast4?: string; addressLine?: string; pincode?: string; purpose?: string; hospitalName?: string; nominee?: string; phone?: string | null; email?: string; age?: number; restricted?: boolean; sumInsuredPaise?: number;
  profile?: { employmentType: WorkType; monthlyIncomePaise: number; existingEmiPaise: number; city: string; dependants?: number; creditScore?: number; employer?: string } }
interface Detail { id: string; code: string; status: string; category: ProductCategory; amountPaise: number | null; tenureMonths: number | null; offer: Offer | null; completion: { reference: string; amountPaise: number | null; policyNumber: string | null; at: string } | null; offerExpiresAt: string | null; createdAt: string; history: HistoryItem[]; product: Product; applicant: Applicant; healthDeclaration: { answers: Record<string, boolean>; details?: string } | null; documents: Array<{ id: string; kind: DocKind; status: string; note: string | null; createdAt: string }> }

function Docs({ a, onDone }: { a: Detail; onDone: () => void }) {
  const { org } = useFinOrg();
  const [note, setNote] = useState<Record<string, string>>({});
  const m = useMutation({ mutationFn: ({ id, status }: { id: string; status: 'ACCEPTED' | 'REJECTED' }) => api(`/orgs/${org.id}/finance/documents/${id}/review`, { method: 'POST', body: { status, note: note[id] || undefined } }), onSuccess: onDone });
  const req = REQUIRED_DOCS[a.category] ?? [];
  const open = ['SUBMITTED', 'INFO_REQUESTED', 'KYC_VERIFIED', 'OFFERED', 'ACCEPTED'].includes(a.status);
  return (
    <Card>
      <CardHeader title="Documents" description={req.length ? `Required: ${req.map((k) => DOC_KIND_LABEL[k].split(' (')[0]).join(', ')}` : undefined} />
      <CardBody className="space-y-3">
        {!a.documents.length ? <p className="text-sm text-slate-500">Nothing uploaded yet.</p> : a.documents.map((d) => (
          <div key={d.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-soft p-3 text-sm">
            <a href={`/api/wealth/documents/${d.id}/file`} target="_blank" rel="noreferrer" className="min-w-[160px] flex-1 font-medium text-navy hover:underline">{DOC_KIND_LABEL[d.kind]}<span className="block text-xs font-normal text-slate-500">{fmtDate(d.createdAt)} · opening is logged</span></a>
            <Badge tone={d.status === 'ACCEPTED' ? 'success' : d.status === 'REJECTED' ? 'danger' : 'info'}>{d.status === 'UPLOADED' ? 'To review' : d.status.toLowerCase()}</Badge>
            {open && d.status === 'UPLOADED' && <>
              <Input aria-label="Note" placeholder="Note (needed to reject)" value={note[d.id] ?? ''} onChange={(e) => setNote({ ...note, [d.id]: e.target.value })} className="max-w-[220px]" />
              <Button size="sm" variant="secondary" onClick={() => m.mutate({ id: d.id, status: 'ACCEPTED' })}><CheckCircle2 className="h-4 w-4" /> Accept</Button>
              <Button size="sm" variant="ghost" onClick={() => m.mutate({ id: d.id, status: 'REJECTED' })}><XCircle className="h-4 w-4" /> Reject</Button>
            </>}
          </div>
        ))}
        {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
      </CardBody>
    </Card>
  );
}

function Kyc({ a, onDone }: { a: Detail; onDone: () => void }) {
  const { org } = useFinOrg();
  const [note, setNote] = useState('');
  const m = useMutation({ mutationFn: (decision: 'VERIFIED' | 'INFO_REQUESTED' | 'REJECTED') => api(`/orgs/${org.id}/finance/applications/${a.id}/kyc`, { method: 'POST', body: { decision, note } }), onSuccess: () => { setNote(''); onDone(); } });
  return (
    <Card><CardHeader title="KYC decision" description="Check PAN and address documents against the applicant’s details, and run your own KYC and bureau checks under RBI rules." /><CardBody className="space-y-3">
      <Field label="Note to the applicant (needed to ask for more or reject)" htmlFor="kn"><Textarea id="kn" rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <div className="flex flex-wrap gap-2">
        <Button variant="accent" loading={m.isPending && m.variables === 'VERIFIED'} onClick={() => m.mutate('VERIFIED')}>KYC verified</Button>
        <Button variant="secondary" loading={m.isPending && m.variables === 'INFO_REQUESTED'} onClick={() => m.mutate('INFO_REQUESTED')}>Ask for more</Button>
        <Button variant="danger" loading={m.isPending && m.variables === 'REJECTED'} onClick={() => m.mutate('REJECTED')}>Reject</Button>
      </div>
      {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
    </CardBody></Card>
  );
}

function Underwrite({ a, onDone }: { a: Detail; onDone: () => void }) {
  const { org, canAdmin } = useFinOrg();
  const d = a.product.details;
  const loan = a.category === 'LOAN', ins = a.category === 'INSURANCE';
  const [f, setF] = useState({ amount: a.amountPaise ? String(a.amountPaise / 100) : '', rate: d.minRateBps != null ? String(d.minRateBps / 100) : '', tenure: String(a.tenureMonths ?? d.maxTenureMonths ?? ''), fee: '', premium: d.premiumFromPaise ? String(d.premiumFromPaise / 100) : '', sum: String((a.applicant.sumInsuredPaise ?? a.amountPaise ?? d.sumInsuredOptionsPaise[0] ?? 0) / 100), conditions: '', reason: '' });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const m = useMutation({
    mutationFn: (decision: 'OFFER' | 'REJECT') => api(`/orgs/${org.id}/finance/applications/${a.id}/offer`, { method: 'POST', body: decision === 'REJECT' ? { decision, reason: f.reason } : {
      decision, conditions: f.conditions,
      ...(loan ? { amountPaise: toPaise(f.amount), rateBps: Math.round(Number(f.rate) * 100), tenureMonths: Number(f.tenure), feePaise: toPaise(f.fee || '0') } : {}),
      ...(ins ? { premiumPaise: toPaise(f.premium), sumInsuredPaise: toPaise(f.sum) } : {}),
    } }),
    onSuccess: onDone,
  });
  if (!canAdmin) return <Notice tone="info">An admin of {org.displayName} makes the underwriting decision.</Notice>;
  return (
    <Card><CardHeader title="Underwriting decision" description={loan ? `Published APR ${rateRange(d.minRateBps, d.maxRateBps)}. The offer becomes the key fact statement the member sees.` : 'The member sees this offer and has 7 days to accept.'} /><CardBody className="space-y-4">
      {loan && <div className="grid gap-3 sm:grid-cols-4">
        <Field label="Amount (₹)" htmlFor="oa"><Input id="oa" inputMode="numeric" value={f.amount} onChange={set('amount')} /></Field>
        <Field label="APR (%)" htmlFor="or"><Input id="or" inputMode="decimal" value={f.rate} onChange={set('rate')} /></Field>
        <Field label="Tenure (months)" htmlFor="ot"><Input id="ot" type="number" value={f.tenure} onChange={set('tenure')} /></Field>
        <Field label="All fees (₹)" htmlFor="of"><Input id="of" inputMode="numeric" value={f.fee} onChange={set('fee')} placeholder="0" /></Field>
      </div>}
      {ins && <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Yearly premium (₹)" htmlFor="op"><Input id="op" inputMode="numeric" value={f.premium} onChange={set('premium')} /></Field>
        <Field label="Sum insured (₹)" htmlFor="os"><Input id="os" inputMode="numeric" value={f.sum} onChange={set('sum')} /></Field>
      </div>}
      <Field label="Conditions (optional)" htmlFor="oc"><Textarea id="oc" rows={2} value={f.conditions} onChange={set('conditions')} /></Field>
      <Button variant="accent" loading={m.isPending && m.variables === 'OFFER'} onClick={() => m.mutate('OFFER')}>Send offer</Button>
      <div className="flex flex-wrap items-end gap-2 border-t border-navy-50 pt-4">
        <Field label="Reason for declining (shared with the applicant)" htmlFor="rr" className="min-w-[240px] flex-1"><Input id="rr" value={f.reason} onChange={set('reason')} /></Field>
        <Button variant="danger" loading={m.isPending && m.variables === 'REJECT'} onClick={() => m.mutate('REJECT')}>Decline</Button>
      </div>
      {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
    </CardBody></Card>
  );
}

function Complete({ a, onDone }: { a: Detail; onDone: () => void }) {
  const { org, canAdmin } = useFinOrg();
  const today = new Date().toISOString().slice(0, 10);
  const yearOn = new Date(Date.now() + 364 * 86400000).toISOString().slice(0, 10);
  const [f, setF] = useState({ reference: '', amount: a.offer?.amountPaise ? String(a.offer.amountPaise / 100) : '', policyNumber: '', startDate: today, endDate: yearOn });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const m = useMutation({ mutationFn: () => api(`/orgs/${org.id}/finance/applications/${a.id}/complete`, { method: 'POST', body: { reference: f.reference, amountPaise: a.category === 'LOAN' ? toPaise(f.amount) : undefined, policyNumber: f.policyNumber, startDate: a.category === 'INSURANCE' ? f.startDate : undefined, endDate: a.category === 'INSURANCE' ? f.endDate : undefined } }), onSuccess: onDone });
  if (!canAdmin) return <Notice tone="info">An admin records completion.</Notice>;
  return (
    <Card><CardHeader title={`Record: ${completedLabel(a.category).toLowerCase()}`} description="Only after the money has actually moved or the document has been issued." /><CardBody className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={a.category === 'LOAN' ? 'Disbursal UTR / reference' : a.category === 'INSURANCE' ? 'Premium receipt reference' : 'Card dispatch reference'} htmlFor="cr"><Input id="cr" value={f.reference} onChange={set('reference')} /></Field>
        {a.category === 'LOAN' && <Field label="Amount disbursed (₹)" htmlFor="ca"><Input id="ca" inputMode="numeric" value={f.amount} onChange={set('amount')} /></Field>}
        {a.category === 'INSURANCE' && <>
          <Field label="Policy number" htmlFor="cp"><Input id="cp" value={f.policyNumber} onChange={set('policyNumber')} /></Field>
          <Field label="Start" htmlFor="cs"><Input id="cs" type="date" value={f.startDate} onChange={set('startDate')} /></Field>
          <Field label="End" htmlFor="ce"><Input id="ce" type="date" value={f.endDate} onChange={set('endDate')} /></Field>
        </>}
      </div>
      <Button variant="accent" loading={m.isPending} onClick={() => m.mutate()}>Mark {completedLabel(a.category).toLowerCase()}</Button>
      {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
    </CardBody></Card>
  );
}

export function FinanceAppDetail({ id }: { id: string }) {
  const { org } = useFinOrg();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['fin', org.id, 'app', id], queryFn: () => api<Detail>(`/orgs/${org.id}/finance/applications/${id}`) });
  const refresh = () => qc.invalidateQueries({ queryKey: ['fin', org.id] });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} />;
  const a = q.data!, ap = a.applicant, pr = ap.profile;
  const foir = pr && pr.monthlyIncomePaise ? Math.round((pr.existingEmiPaise / pr.monthlyIncomePaise) * 100) : null;
  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
      <div className="space-y-6">
        <Card><CardBody className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="text-xs text-slate-500">{a.code} · received {fmtDateTime(a.createdAt)}</p><p className="text-xl font-semibold text-navy">{ap.fullName}</p><p className="text-sm text-slate-600">{a.product.name} · {SUBTYPE_LABEL[a.product.subtype]}</p></div>
          <Badge tone={STATUS_TONE[a.status]}>{a.status === 'COMPLETED' ? completedLabel(a.category) : APP_STATUS_LABEL[a.status as keyof typeof APP_STATUS_LABEL]}</Badge>
        </CardBody></Card>
        {ap.restricted ? <Notice tone="warning">Restricted view: applicant details are visible only to partner staff.</Notice> : <>
          {a.status === 'SUBMITTED' && <Kyc a={a} onDone={refresh} />}
          {a.status === 'KYC_VERIFIED' && <Underwrite a={a} onDone={refresh} />}
          {a.status === 'ACCEPTED' && <Complete a={a} onDone={refresh} />}
          {a.status === 'INFO_REQUESTED' && <Notice tone="info">Waiting for the applicant to respond. You can still reject from here if needed.</Notice>}
          {a.status === 'OFFERED' && a.offerExpiresAt && <Notice tone="info">Offer sent; the applicant has until {fmtDateTime(a.offerExpiresAt)} to accept.</Notice>}
          {a.completion && <Notice tone="success" title={completedLabel(a.category)}>Reference {a.completion.reference}{a.completion.policyNumber ? ` · Policy ${a.completion.policyNumber}` : ''}{a.completion.amountPaise ? ` · ${inr(a.completion.amountPaise)}` : ''} · {fmtDate(a.completion.at)}</Notice>}
          <Docs a={a} onDone={refresh} />
        </>}
        <Card><CardHeader title="History" /><CardBody><Timeline items={a.history} labels={APP_STATUS_LABEL} /></CardBody></Card>
      </div>
      {!ap.restricted && <aside className="space-y-4">
        <Card><CardBody className="space-y-2 text-sm">
          <p className="font-semibold text-navy">Applicant (shared with consent)</p>
          <p>PAN {ap.pan}{ap.aadhaarLast4 ? ` · Aadhaar ••••${ap.aadhaarLast4}` : ''}</p>
          {ap.age != null && <p>Age {ap.age}</p>}
          <p>{ap.addressLine}, {ap.pincode}</p>
          {ap.phone && <p>{ap.phone}</p>}{ap.email && <p>{ap.email}</p>}
          {ap.purpose && <p className="text-slate-600">Purpose: {ap.purpose}</p>}
          {ap.hospitalName && <p className="text-slate-600">Hospital: {ap.hospitalName}</p>}
          {ap.nominee && <p className="text-slate-600">Nominee: {ap.nominee}</p>}
        </CardBody></Card>
        <Card><CardBody className="space-y-2 text-sm">
          <p className="font-semibold text-navy">Request</p>
          {a.amountPaise != null && <p>{a.category === 'INSURANCE' ? 'Sum insured' : 'Amount'} {inr(a.amountPaise)}{a.tenureMonths ? ` · ${months(a.tenureMonths)}` : ''}</p>}
          {pr && <>
            <p>{WORK_LABEL[pr.employmentType]} · {pr.city}</p>
            <p>Income {inr(pr.monthlyIncomePaise)} / month · existing EMIs {inr(pr.existingEmiPaise)}{foir != null && ` (${foir}%)`}</p>
            {pr.creditScore && <p>Self-reported credit score: {pr.creditScore}</p>}{pr.employer && <p>Employer: {pr.employer}</p>}
          </>}
          {a.offer?.rateBps != null && <p>Offered at {pct(a.offer.rateBps)}</p>}
        </CardBody></Card>
        {a.category === 'INSURANCE' && <Card><CardBody className="space-y-2 text-sm">
          <p className="flex items-center gap-1.5 font-semibold text-navy"><ShieldAlert className="h-4 w-4 text-rose-500" /> Health declaration</p>
          {!a.healthDeclaration ? <p className="text-slate-500">Not shared. Ask the proposer directly as part of your underwriting.</p> : <>
            <ul className="space-y-1">{HEALTH_DECLARATION.map((h) => <li key={h.key} className="flex justify-between gap-2"><span className="text-slate-600">{h.text}</span><span className="font-semibold">{a.healthDeclaration!.answers[h.key] ? 'Yes' : 'No'}</span></li>)}</ul>
            {a.healthDeclaration.details && <p className="rounded-xl bg-soft p-2">{a.healthDeclaration.details}</p>}
            <p className="text-xs text-slate-500">Shared only for this proposal. Use it for underwriting only.</p>
          </>}
        </CardBody></Card>}
      </aside>}
    </div>
  );
}
