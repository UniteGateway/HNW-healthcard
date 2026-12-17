'use client';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, Inbox } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, LoadingBlock, Notice, Table, Td, Textarea } from '@hnw/ui';
import { APP_STATUS_LABEL, completedLabel, maskPan } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { LinkButton } from '@/components/link-button';
import { STATUS_TONE, Timeline, WealthPage, inr, months, pct, type Application } from '@/components/wealth-ui';

const label = (a: Application) => (a.status === 'COMPLETED' ? completedLabel(a.category) : APP_STATUS_LABEL[a.status as keyof typeof APP_STATUS_LABEL] ?? a.status);

function Detail({ id }: { id: string }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['wealth', 'app', id], queryFn: () => api<Application>(`/wealth/applications/${id}`) });
  const [note, setNote] = useState('');
  const act = useMutation({
    mutationFn: (action: 'WITHDRAW' | 'ACCEPT' | 'DECLINE' | 'RESPOND') => api(`/wealth/applications/${id}/action`, { method: 'POST', body: { action, note: note || undefined } }),
    onSuccess: () => { setNote(''); qc.invalidateQueries({ queryKey: ['wealth'] }); },
  });
  if (q.isLoading) return <LoadingBlock rows={5} />;
  if (q.error) return <ErrorState error={q.error} />;
  const a = q.data!, o = a.offer;
  const canWithdraw = ['SUBMITTED', 'INFO_REQUESTED', 'KYC_VERIFIED', 'OFFERED', 'ACCEPTED'].includes(a.status);
  const lastNote = [...a.history].reverse().find((h) => h.by === 'PARTNER' && h.note)?.note;
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-6">
        <Card><CardBody className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="text-xs text-slate-500">Application {a.code} · {fmtDate(a.createdAt)}</p><p className="text-xl font-semibold text-navy">{a.product.name}</p><p className="text-sm text-slate-600">{a.product.partner.name}</p></div>
          <Badge tone={STATUS_TONE[a.status]}>{label(a)}</Badge>
        </CardBody></Card>

        {a.status === 'INFO_REQUESTED' && (
          <Card><CardHeader title="The partner needs more from you" /><CardBody className="space-y-3">
            {lastNote && <p className="rounded-xl bg-orange-50 p-3 text-sm text-slate-800">{lastNote}</p>}
            <p className="text-sm text-slate-600">Upload anything asked for on the <Link href={`/wealth/documents?id=${a.id}`} className="underline">documents page</Link>, then reply here.</p>
            <Field label="Your reply" htmlFor="r"><Textarea id="r" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
            <Button variant="accent" loading={act.isPending} onClick={() => act.mutate('RESPOND')}>Send back to the partner</Button>
          </CardBody></Card>
        )}

        {o && (
          <Card>
            <CardHeader title={a.status === 'OFFERED' ? 'Your offer' : 'Offer'} description={a.status === 'OFFERED' && a.offerExpiresAt ? `Valid until ${fmtDateTime(a.offerExpiresAt)}` : undefined} />
            <CardBody className="space-y-4">
              <dl className="grid gap-3 rounded-2xl bg-gold-50 p-4 text-sm ring-1 ring-gold-100 sm:grid-cols-2 lg:grid-cols-3">
                {o.amountPaise != null && <div><dt className="text-xs text-slate-500">Amount</dt><dd className="text-lg font-semibold text-navy">{inr(o.amountPaise)}</dd></div>}
                {o.rateBps != null && <div><dt className="text-xs text-slate-500">APR</dt><dd className="text-lg font-semibold text-navy">{pct(o.rateBps)}</dd></div>}
                {o.tenureMonths != null && <div><dt className="text-xs text-slate-500">Tenure</dt><dd className="text-lg font-semibold text-navy">{months(o.tenureMonths)}</dd></div>}
                {o.feePaise != null && <div><dt className="text-xs text-slate-500">Processing fee</dt><dd className="text-lg font-semibold text-navy">{inr(o.feePaise)}</dd></div>}
                {o.premiumPaise != null && <div><dt className="text-xs text-slate-500">Yearly premium</dt><dd className="text-lg font-semibold text-navy">{inr(o.premiumPaise)}</dd></div>}
                {o.sumInsuredPaise != null && <div><dt className="text-xs text-slate-500">Sum insured</dt><dd className="text-lg font-semibold text-navy">{inr(o.sumInsuredPaise)}</dd></div>}
                {o.amountPaise != null && o.rateBps != null && o.tenureMonths != null && <div><dt className="text-xs text-slate-500">EMI</dt><dd className="text-lg font-semibold text-navy">{inr(Math.round(o.amountPaise * (o.rateBps / 120000) / (1 - Math.pow(1 + o.rateBps / 120000, -o.tenureMonths))))}</dd></div>}
              </dl>
              {o.conditions && <p className="text-sm text-slate-700"><span className="font-medium">Conditions: </span>{o.conditions}</p>}
              <p className="text-xs text-slate-500">Cooling-off: you can exit within {o.coolingOffDays ?? 3} days of {a.category === 'LOAN' ? 'disbursal by repaying the principal and proportionate APR, with no penalty' : 'receiving the policy (free-look period)'}. Grievance officer: {o.grievanceOfficer} · {o.grievanceEmail}</p>
              {a.status === 'OFFERED' && (
                <div className="flex flex-wrap gap-2">
                  <Button variant="accent" loading={act.isPending && act.variables === 'ACCEPT'} onClick={() => act.mutate('ACCEPT')}>Accept offer</Button>
                  <Button variant="secondary" loading={act.isPending && act.variables === 'DECLINE'} onClick={() => act.mutate('DECLINE')}>Decline</Button>
                </div>
              )}
              {a.status === 'ACCEPTED' && <Notice tone="success">You accepted. {a.product.partner.name} will complete the {a.category === 'LOAN' ? 'disbursal straight to your bank account' : a.category === 'INSURANCE' ? 'policy once you pay the premium to them' : 'process'} and HNW will show it here.</Notice>}
            </CardBody>
          </Card>
        )}

        {a.completion && <Notice tone="success" title={completedLabel(a.category)}>Reference {a.completion.reference}{a.completion.policyNumber ? ` · Policy ${a.completion.policyNumber}` : ''}{a.completion.amountPaise ? ` · ${inr(a.completion.amountPaise)}` : ''} · {fmtDate(a.completion.at)}{a.category === 'INSURANCE' && <> — see it in your <Link className="underline" href="/wealth/policy-vault">policy vault</Link>.</>}</Notice>}
        {act.error && <Notice tone="danger">{(act.error as ApiError).message}</Notice>}

        <Card><CardHeader title="Progress" /><CardBody><Timeline items={a.history} labels={APP_STATUS_LABEL} /></CardBody></Card>
      </div>
      <aside className="space-y-4">
        <Card><CardBody className="space-y-2 text-sm">
          <p className="font-semibold text-navy">What you shared</p>
          {a.applicant ? <>
            <p>{String(a.applicant.fullName)} · PAN {String(a.applicant.pan ?? '').includes('X') ? String(a.applicant.pan) : maskPan(String(a.applicant.pan ?? ''))}</p>
            {a.amountPaise != null && <p>Asked for {inr(a.amountPaise)}{a.tenureMonths ? ` over ${months(a.tenureMonths)}` : ''}</p>}
            <p>Health declaration: {a.healthShared ? 'shared with the insurer' : 'not shared'}</p>
          </> : <p className="text-slate-500">Hidden</p>}
          <LinkButton href={`/wealth/documents?id=${a.id}`} variant="secondary" size="sm"><FileText className="h-4 w-4" /> Documents ({a.documents?.length ?? 0})</LinkButton>
        </CardBody></Card>
        {canWithdraw && <Card><CardBody className="space-y-2 text-sm">
          <p className="font-semibold text-navy">Changed your mind?</p>
          <p className="text-slate-600">Withdrawing ends your consent; the partner can’t use your details any more except where the law needs them to keep records.</p>
          <Button variant="danger" size="sm" loading={act.isPending && act.variables === 'WITHDRAW'} onClick={() => { if (confirm('Withdraw this application?')) act.mutate('WITHDRAW'); }}>Withdraw application</Button>
        </CardBody></Card>}
      </aside>
    </div>
  );
}

function List() {
  const q = useQuery({ queryKey: ['wealth', 'apps'], queryFn: () => api<Application[]>('/wealth/applications') });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} />;
  if (!q.data!.length) return <EmptyState icon={<Inbox className="h-8 w-8" />} title="No applications yet" description="Loans, cards and insurance you apply for appear here." action={<LinkButton href="/wealth/loan-marketplace" variant="accent">Browse loans</LinkButton>} />;
  return (
    <Card><Table head={['Application', 'Product', 'Partner', 'Amount', 'Status', '']}>
      {q.data!.map((a) => (
        <tr key={a.id}>
          <Td className="font-mono text-xs">{a.code}<span className="block font-sans text-slate-500">{fmtDate(a.createdAt)}</span></Td>
          <Td className="font-medium text-navy">{a.product.name}</Td>
          <Td>{a.product.partner.name}</Td>
          <Td>{a.amountPaise ? inr(a.amountPaise) : '—'}</Td>
          <Td><Badge tone={STATUS_TONE[a.status]}>{label(a)}</Badge></Td>
          <Td><Link href={`/wealth/status?id=${a.id}`} className="text-sm font-semibold text-orange-600 hover:underline">Open</Link></Td>
        </tr>
      ))}
    </Table></Card>
  );
}

function Body() {
  const id = useSearchParams().get('id');
  return id ? <Detail id={id} /> : <List />;
}

export default function Status() {
  return <WealthPage title="My applications" description="Track every loan, card and insurance application, and respond to offers."><Suspense fallback={<LoadingBlock rows={4} />}><Body /></Suspense></WealthPage>;
}
