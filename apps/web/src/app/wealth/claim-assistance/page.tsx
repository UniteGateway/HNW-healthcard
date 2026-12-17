'use client';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileHeart, Phone } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Notice, Select, Textarea } from '@hnw/ui';
import { CLAIM_STATUS_LABEL, POLICY_KIND_LABEL } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { STATUS_TONE, Timeline, WealthPage, inr, toPaise, type HistoryItem } from '@/components/wealth-ui';

interface Claim { id: string; code: string; type: string; status: keyof typeof CLAIM_STATUS_LABEL; claimedPaise: number; approvedPaise: number | null; history: HistoryItem[]; createdAt: string; hospitalName: string; admissionDate: string; reason: string; insurer: string; policy: { policyNumber: string; planName?: string; sumInsuredPaise: number } }
interface Policy { id: string; source: string; kind: keyof typeof POLICY_KIND_LABEL; policyNumber: string; planName?: string; partner: string | null; insurerName: string; sumInsuredPaise: number; renewal: { lapsed: boolean } }

function NewClaim({ policies }: { policies: Policy[] }) {
  const qc = useQueryClient();
  const pre = useSearchParams().get('policy') ?? '';
  const [f, setF] = useState({ policyId: pre || policies[0]?.id || '', type: 'CASHLESS', hospitalName: '', admissionDate: '', dischargeDate: '', amount: '', reason: '', consent: false });
  const m = useMutation({
    mutationFn: () => api<{ code: string }>('/wealth/claims', { method: 'POST', body: { policyId: f.policyId, type: f.type, hospitalName: f.hospitalName, admissionDate: f.admissionDate, dischargeDate: f.dischargeDate || undefined, amountPaise: toPaise(f.amount), reason: f.reason, consent: f.consent } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['wealth'] }),
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  if (m.isSuccess) return <Notice tone="success" title={`Claim ${m.data.code} sent to your insurer`}>They must decide within 30 days of receiving all documents. Track it below.</Notice>;
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Policy" htmlFor="po"><Select id="po" value={f.policyId} onChange={set('policyId')}>{policies.map((p) => <option key={p.id} value={p.id}>{p.planName || POLICY_KIND_LABEL[p.kind]} · {p.policyNumber}</option>)}</Select></Field>
        <Field label="Claim type" htmlFor="ty"><Select id="ty" value={f.type} onChange={set('type')}><option value="CASHLESS">Cashless (at a network hospital)</option><option value="REIMBURSEMENT">Reimbursement (you paid)</option></Select></Field>
        <Field label="Hospital" htmlFor="ho"><Input id="ho" value={f.hospitalName} onChange={set('hospitalName')} required /></Field>
        <Field label="Amount claimed (₹)" htmlFor="am"><Input id="am" inputMode="numeric" value={f.amount} onChange={set('amount')} required /></Field>
        <Field label="Admission date" htmlFor="ad"><Input id="ad" type="date" value={f.admissionDate} onChange={set('admissionDate')} required /></Field>
        <Field label="Discharge date (if discharged)" htmlFor="dd"><Input id="dd" type="date" value={f.dischargeDate} onChange={set('dischargeDate')} /></Field>
      </div>
      <Field label="Reason for admission" htmlFor="re" hint="Short and factual — your insurer gets the medical papers from the hospital."><Textarea id="re" rows={2} maxLength={500} value={f.reason} onChange={set('reason')} required /></Field>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 h-4 w-4" checked={f.consent} onChange={(e) => setF({ ...f, consent: e.target.checked })} /> I agree to share these details with my insurer to process this claim.</label>
      {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
      <Button type="submit" variant="accent" loading={m.isPending} disabled={!f.consent}>Report claim</Button>
    </form>
  );
}

function ClaimCard({ c }: { c: Claim }) {
  const qc = useQueryClient();
  const [note, setNote] = useState('');
  const act = useMutation({ mutationFn: (action: 'WITHDRAW' | 'RESPOND') => api(`/wealth/claims/${c.id}/action`, { method: 'POST', body: { action, note: note || undefined } }), onSuccess: () => { setNote(''); qc.invalidateQueries({ queryKey: ['wealth'] }); } });
  return (
    <Card><CardBody className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><p className="text-xs text-slate-500">Claim {c.code} · {fmtDate(c.createdAt)}</p><p className="text-lg font-semibold text-navy">{c.hospitalName}</p><p className="text-sm text-slate-600">{c.insurer} · {c.policy.policyNumber}</p></div>
        <Badge tone={STATUS_TONE[c.status]}>{CLAIM_STATUS_LABEL[c.status]}</Badge>
      </div>
      <dl className="grid grid-cols-3 gap-2 rounded-2xl bg-soft p-3 text-sm">
        <div><dt className="text-xs text-slate-500">Claimed</dt><dd className="font-semibold text-navy">{inr(c.claimedPaise)}</dd></div>
        <div><dt className="text-xs text-slate-500">Approved</dt><dd className="font-semibold text-navy">{c.approvedPaise != null ? inr(c.approvedPaise) : '—'}</dd></div>
        <div><dt className="text-xs text-slate-500">Type</dt><dd className="font-semibold text-navy">{c.type === 'CASHLESS' ? 'Cashless' : 'Reimbursement'}</dd></div>
      </dl>
      <Timeline items={c.history} labels={CLAIM_STATUS_LABEL} />
      {c.status === 'DOCS_REQUESTED' && <div className="space-y-2"><Field label="Reply to your insurer" htmlFor={`r${c.id}`}><Textarea id={`r${c.id}`} rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field><Button size="sm" variant="accent" loading={act.isPending} onClick={() => act.mutate('RESPOND')}>Documents sent</Button></div>}
      {['INTIMATED', 'DOCS_REQUESTED', 'UNDER_REVIEW'].includes(c.status) && <Button size="sm" variant="ghost" onClick={() => { if (confirm('Withdraw this claim?')) act.mutate('WITHDRAW'); }}>Withdraw claim</Button>}
      {act.error && <Notice tone="danger">{(act.error as ApiError).message}</Notice>}
    </CardBody></Card>
  );
}

function Body() {
  const claims = useQuery({ queryKey: ['wealth', 'claims'], queryFn: () => api<Claim[]>('/wealth/claims') });
  const pols = useQuery({ queryKey: ['wealth', 'policies'], queryFn: () => api<Policy[]>('/wealth/policies') });
  if (claims.isLoading || pols.isLoading) return <LoadingBlock rows={4} />;
  if (claims.error || pols.error) return <ErrorState error={claims.error ?? pols.error} />;
  const eligible = pols.data!.filter((p) => p.source === 'HNW' && !p.renewal.lapsed && ['HEALTH', 'PERSONAL_ACCIDENT', 'CRITICAL_ILLNESS'].includes(p.kind));
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <div className="space-y-4">
        <h2 className="text-lg font-semibold text-navy">Your claims</h2>
        {!claims.data!.length ? <EmptyState icon={<FileHeart className="h-8 w-8" />} title="No claims" description="Claims you report appear here with every update from your insurer." /> : claims.data!.map((c) => <ClaimCard key={c.id} c={c} />)}
      </div>
      <aside className="space-y-4">
        <Card><CardHeader title="Report a new claim" description="For policies bought through HNW." /><CardBody>
          {eligible.length ? <NewClaim policies={eligible} /> : <p className="text-sm text-slate-500">You have no active HNW health policy. For other policies, call the insurer’s helpline on your policy card.</p>}
        </CardBody></Card>
        <Notice tone="info" title="Planned hospital stay?"><span className="flex gap-2"><Phone className="h-4 w-4 shrink-0" /> Tell your insurer at least 48 hours before; in an emergency, within 24 hours of admission. In a medical emergency call 112 or 108 first.</span></Notice>
      </aside>
    </div>
  );
}

export default function ClaimAssistance() {
  return <WealthPage title="Claim assistance" description="Report a claim to your insurer and follow every step. Your insurer decides the claim, not HNW."><Suspense fallback={<LoadingBlock rows={4} />}><Body /></Suspense></WealthPage>;
}
