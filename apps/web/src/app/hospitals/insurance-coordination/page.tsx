'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, CardBody, CardHeader, Field, Input, Notice, Select } from '@hnw/ui';
import { PAYMENT_MODES, PAYMENT_MODE_LABELS, type PaymentMode } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDateTime, formatINR } from '@/lib/format';
import type { Stay } from '@/lib/stays';
import { StayPage } from '@/components/stay-page';

interface Policy { id: string; kind: string; status: string; insurerName: string; policyNumber: string }

function ModeForm({ s }: { s: Stay }) {
  const qc = useQueryClient();
  const policies = useQuery({ queryKey: ['wealth', 'policies'], queryFn: () => api<Policy[]>('/wealth/policies') });
  const [f, setF] = useState({ paymentMode: s.paymentMode as PaymentMode, policyId: s.insurance.policyId ?? '', insurerName: '', policyLast4: '' });
  const m = useMutation({ mutationFn: () => api(`/admissions/${s.id}/payment-mode`, { body: f }), onSuccess: () => qc.invalidateQueries({ queryKey: ['stay', s.id] }) });
  const health = policies.data?.filter((p) => p.status === 'ACTIVE' && p.kind === 'HEALTH') ?? [];
  return (
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
      <Field label="How will this stay be paid?" htmlFor="pm" className="sm:col-span-2"><Select id="pm" value={f.paymentMode} onChange={(e) => setF({ ...f, paymentMode: e.target.value as PaymentMode })}>{PAYMENT_MODES.map((p) => <option key={p} value={p}>{PAYMENT_MODE_LABELS[p]}</option>)}</Select></Field>
      {f.paymentMode !== 'SELF_PAY' && (
        <>
          <Field label="Policy from your vault" htmlFor="pol" className="sm:col-span-2"><Select id="pol" value={f.policyId} onChange={(e) => setF({ ...f, policyId: e.target.value })}><option value="">Not in my vault — type below</option>{health.map((p) => <option key={p.id} value={p.id}>{p.insurerName} · …{p.policyNumber.slice(-4)}</option>)}</Select></Field>
          {!f.policyId && <><Field label="Insurer’s name" htmlFor="in"><Input id="in" value={f.insurerName} onChange={(e) => setF({ ...f, insurerName: e.target.value })} /></Field><Field label="Last 4 of policy number" htmlFor="l4"><Input id="l4" maxLength={4} value={f.policyLast4} onChange={(e) => setF({ ...f, policyLast4: e.target.value })} /></Field></>}
        </>
      )}
      {m.error && <Notice tone="danger" className="sm:col-span-2">{(m.error as Error).message}</Notice>}
      <div className="sm:col-span-2"><Button type="submit" size="sm" loading={m.isPending}>Save</Button></div>
    </form>
  );
}

function Insurance({ s }: { s: Stay }) {
  const qc = useQueryClient();
  const [consent, setConsent] = useState(false);
  const claim = useMutation({ mutationFn: () => api(`/admissions/${s.id}/claim`, { body: { consent } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['stay', s.id] }) });
  const i = s.insurance;
  const canChange = ['REQUESTED', 'PRE_ADMISSION'].includes(s.status);
  return (
    <div className="space-y-5">
      <Card>
        <CardHeader title="Payment method" description={s.paymentModeLabel} action={i.insurerName ? <Badge tone="info">{i.insurerName}{i.policyLast4 ? ` · …${i.policyLast4}` : ''}</Badge> : undefined} />
        <CardBody>{canChange ? <ModeForm s={s} /> : <p className="text-sm text-slate-600">The payment method can’t change after admission. Ask the hospital’s insurance desk if something is wrong.</p>}</CardBody>
      </Card>
      {s.paymentMode === 'CASHLESS' && (
        <Card>
          <CardHeader title="Cashless pre-authorisation" description="The hospital’s insurance desk sends the request to your insurer (or its TPA) and records each reply here." action={i.preauth ? <Badge tone={['APPROVED', 'FINAL_APPROVED'].includes(i.preauth.status) ? 'success' : i.preauth.status === 'REJECTED' ? 'danger' : 'warning'}>{i.preauth.label}</Badge> : undefined} />
          <CardBody>
            {i.preauth?.approvedPaise ? <p className="mb-3 text-sm text-navy">Approved so far: <span className="font-semibold">{formatINR(i.preauth.approvedPaise)}</span>. Anything above it, and items your policy doesn’t cover, are yours to pay.</p> : null}
            {i.preauth?.history.length ? (
              <ol className="space-y-2 border-l-2 border-navy-100 pl-4">
                {i.preauth.history.map((h, k) => <li key={k} className="text-sm"><p className="font-medium text-navy">{h.status.replace('_', ' ').toLowerCase()}{h.approvedPaise ? ` · ${formatINR(h.approvedPaise)}` : ''}</p><p className="text-xs text-slate-500">{fmtDateTime(h.at)}{h.note ? ` · ${h.note}` : ''}</p></li>)}
              </ol>
            ) : <p className="text-sm text-slate-600">Not sent to the insurer yet.</p>}
            {i.preauth?.status === 'REJECTED' && <Notice tone="warning" className="mt-3">Cashless wasn’t approved. You can pay the hospital and claim reimbursement — change the payment method above before admission.</Notice>}
          </CardBody>
        </Card>
      )}
      {s.paymentMode === 'REIMBURSEMENT' && (
        <Card>
          <CardHeader title="Documents for your reimbursement claim" description="Keep originals; insurers usually ask for these within 30 days of discharge." />
          <CardBody>
            <ul className="list-disc space-y-1 pl-5 text-sm text-navy">{i.documents.map((d) => <li key={d}>{d}</li>)}</ul>
            <div className="mt-3 flex flex-wrap gap-2 text-sm"><Link className="text-orange-600 underline" href={`/hospitals/discharge-summary?id=${s.id}`}>Discharge summary</Link><Link className="text-orange-600 underline" href={`/hospitals/billing?id=${s.id}`}>Final bill and receipts</Link></div>
          </CardBody>
        </Card>
      )}
      {s.paymentMode !== 'SELF_PAY' && (
        <Card>
          <CardHeader title="Claim with your insurer" />
          <CardBody>
            {i.claim ? (
              <p className="text-sm text-navy">Claim <Link className="font-semibold text-orange-600 underline" href="/wealth/claim-assistance">{i.claim.code}</Link> · {i.claim.status.replace('_', ' ').toLowerCase()}{i.claim.approvedPaise ? ` · approved ${formatINR(i.claim.approvedPaise)}` : ''}</p>
            ) : i.onHnw ? (
              <div className="space-y-3">
                <p className="text-sm text-slate-600">Your insurer is on HNW. We can report this {s.paymentMode === 'CASHLESS' ? 'cashless' : 'reimbursement'} claim to them with the hospital, dates and amount from this stay. The insurer decides; HNW doesn’t.</p>
                <label className="flex items-start gap-2 text-sm text-navy"><input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> I agree to share these stay details with my insurer.</label>
                <Button size="sm" loading={claim.isPending} disabled={!consent} onClick={() => claim.mutate()}>Report claim to insurer</Button>
                {claim.error && <Notice tone="danger">{(claim.error as Error).message}</Notice>}
              </div>
            ) : <p className="text-sm text-slate-600">Your insurer isn’t on HNW. Call the claims number on your policy document{s.paymentMode === 'CASHLESS' ? '; the hospital’s insurance desk handles cashless requests' : ' and send the documents listed above'}.</p>}
          </CardBody>
        </Card>
      )}
      {s.paymentMode === 'SELF_PAY' && <p className="text-sm text-slate-600">You’re paying the hospital yourself. If you have health insurance, choose cashless or reimbursement above before admission.</p>}
    </div>
  );
}

export default function InsuranceCoordinationPage() {
  return (
    <StayPage title="Insurance for hospital stays" description="Cashless pre-authorisation and reimbursement claims for your hospital stays. Your insurer decides every claim." page="/hospitals/insurance-coordination" render={(s) => <Insurance s={s} />} />
  );
}
