'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Circle, FileText, ShieldAlert } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Modal, Notice, Select, Textarea, cn } from '@hnw/ui';
import { computeCancellationRefund, KIND_LABELS, type CancellationPolicy, type Quote, type ResourceKind } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDateTime, formatINR, humanize } from '@/lib/format';
import { useRealtime } from '@/lib/realtime';
import { BookingStatusBadge, StatusBadge, UrgencyBadge } from './status';
import { LinkButton } from '@/components/link-button';
import { EmergencyNotice } from './notices';

interface ChecklistItem { id: string; code: string; category: string; party: 'SYSTEM' | 'REQUESTER' | 'PROVIDER'; label: string; description: string; required: boolean; requiresReference: boolean; satisfied: boolean; reference: string | null; note: string | null; attestedAt: string | null }
export interface BookingDetail {
  id: string; code: string; status: string; urgency: string; requesterType: 'MEMBER' | 'ORGANIZATION'; purpose: string;
  startsAt: string; endsAt: string; quantity: number; procedureCount: number | null;
  quote: Quote; totalPaise: number; advancePaise: number; paidPaise: number; refundedPaise: number;
  cancellationPolicy: CancellationPolicy; bedVerifiedAt: string | null; decisionReason: string | null; cancelledBy: string | null;
  resource: { id: string; title: string; kind: ResourceKind; org: { displayName: string; city: string } };
  providerOrg: { id: string; displayName: string; legalName: string; city: string; state: string };
  requesterOrg: { id: string; displayName: string } | null;
  requesterUser: { name: string };
  checklist: ChecklistItem[];
  events: Array<{ id: string; action: string; fromStatus: string | null; toStatus: string | null; note: string | null; createdAt: string }>;
  contract: { id: string; number: string; status: string; title: string; providerAcceptedAt: string | null; requesterAcceptedAt: string | null } | null;
  payments: Array<{ id: string; purpose: string; amountPaise: number; status: string; gatewayRef: string | null; failureReason: string | null; createdAt: string }>;
  refunds: Array<{ id: string; amountPaise: number; reason: string; createdAt: string }>;
  invoices: Array<{ id: string; number: string; kind: string; totalPaise: number; issuedAt: string }>;
  settlement: { grossPaise: number; commissionPaise: number; commissionGstPaise: number; netPaise: number; status: string; paidAt: string | null } | null;
  rating: { overall: number; comment: string | null; providerResponse: string | null } | null;
  disputes: Array<{ id: string; reason: string; description: string; status: string; outcome: string | null; refundPaise: number; resolutionNote: string | null; raisedByParty: string; createdAt: string }>;
  patient: null | { restricted: true } | { patientName: string; ageYears: number; sex: string; clinicalSummary: string; treatingDoctor?: string; contactPhone: string };
  viewer: { party: 'REQUESTER' | 'PROVIDER' | 'PLATFORM'; rank: number };
  actions: string[];
  notices: string[];
}

type ModalKind = null | 'REJECT' | 'CANCEL' | 'RATE' | 'DISPUTE' | 'RESPOND';

export function BookingWorkspace({ id, agreementHref, invoiceHref }: { id: string; agreementHref: string; invoiceHref: (invoiceId: string) => string }) {
  useRealtime();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['booking', id], queryFn: () => api<BookingDetail>(`/bookings/${id}`) });
  const [modal, setModal] = useState<ModalKind>(null);
  const [actionError, setActionError] = useState<ApiError | Error | null>(null);
  const act = useMutation({
    mutationFn: ({ path, body }: { path: string; body?: unknown }) => api<unknown>(`/bookings/${id}/${path}`, { method: 'POST', body: body ?? {} }),
    onMutate: () => setActionError(null),
    onSuccess: () => {
      setModal(null);
      qc.invalidateQueries({ queryKey: ['booking', id] });
      qc.invalidateQueries({ queryKey: ['bookings'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (e) => setActionError(e as Error),
  });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const b = q.data!;
  const has = (a: string) => b.actions.includes(a);
  const run = (path: string, body?: unknown) => act.mutate({ path, body });
  const pay = (purpose: 'ADVANCE' | 'BALANCE', simulateFailure = false) =>
    act.mutate(
      { path: 'pay', body: { purpose, idempotencyKey: `${purpose}-${id}-${simulateFailure ? 'fail-' : ''}${Date.now()}`, simulateFailure } },
      {
        onSuccess: (r) => {
          const p = (r as { payment: { status: string; failureReason?: string } }).payment;
          if (p.status === 'FAILED') setActionError(new Error(`Payment failed: ${p.failureReason ?? 'declined'}. You have not been charged.`));
        },
      },
    );
  const gaps = b.checklist.filter((c) => c.required && !c.satisfied);
  const lastPayment = b.payments[b.payments.length - 1];

  return (
    <div className="space-y-6">
      <Card>
        <CardBody className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm text-slate-500">{b.code}</span>
              <BookingStatusBadge status={b.status} />
              <UrgencyBadge urgency={b.urgency} />
              <Badge tone="info">{b.requesterType === 'ORGANIZATION' ? 'B2B' : 'B2C'}</Badge>
            </div>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-navy">{b.resource.title}</h1>
            <p className="text-sm text-slate-600">{KIND_LABELS[b.resource.kind]} · {b.providerOrg.displayName}, {b.providerOrg.city}</p>
            <p className="mt-2 text-sm text-slate-700"><span className="font-medium">When:</span> {fmtDateTime(b.startsAt)} → {fmtDateTime(b.endsAt)}{b.quantity > 1 ? ` · ${b.quantity} units` : ''}{b.procedureCount ? ` · ${b.procedureCount} procedure(s)` : ''}</p>
            <p className="text-sm text-slate-700"><span className="font-medium">Requested by:</span> {b.requesterOrg?.displayName ?? `${b.requesterUser.name} (member)`}</p>
            <p className="mt-1 text-sm text-slate-600">{b.purpose}</p>
            {b.decisionReason && <p className="mt-1 text-sm text-slate-600"><span className="font-medium">Note:</span> {b.decisionReason}</p>}
          </div>
          <div className="shrink-0 rounded-2xl bg-soft p-4 text-sm md:w-64">
            <Money k="Total" v={b.totalPaise} strong />
            <Money k="Paid" v={b.paidPaise} />
            {b.refundedPaise > 0 && <Money k="Refunded" v={b.refundedPaise} />}
            {b.status !== 'CANCELLED' && b.totalPaise - b.paidPaise > 0 && <Money k="Outstanding" v={b.totalPaise - b.paidPaise} />}
          </div>
        </CardBody>
        <ActionBar b={b} has={has} run={run} pay={pay} setModal={setModal} busy={act.isPending} agreementHref={agreementHref} />
        {actionError && (
          <div className="px-5 pb-4">
            <Notice tone="danger" title="Action not completed">
              {actionError.message}
              {actionError instanceof ApiError && actionError.body.gaps && (
                <ul className="mt-2 list-disc pl-5">{actionError.body.gaps.map((g) => <li key={g.code}>{g.label} — {humanize(g.party)}{g.note ? ` (${g.note})` : ''}</li>)}</ul>
              )}
            </Notice>
          </div>
        )}
        {lastPayment?.status === 'FAILED' && b.status === 'PAYMENT_PENDING' && !actionError && <div className="px-5 pb-4"><Notice tone="warning">Last payment attempt failed. You have not been charged.</Notice></div>}
      </Card>

      {b.notices.length > 0 && <EmergencyNotice compact />}
      {b.resource.kind === 'BED_POOL' && (
        <Notice tone={b.bedVerifiedAt ? 'info' : 'warning'} title="Hospital bed verification">
          {b.bedVerifiedAt ? `Bed last verified by the hospital at ${fmtDateTime(b.bedVerifiedAt)}. Verification is valid for 2 hours and is repeated before admission is confirmed.` : 'The hospital has not yet verified bed availability. Admission is not confirmed until it does.'}
        </Notice>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <Checklist b={b} gaps={gaps.length} onSaved={() => qc.invalidateQueries({ queryKey: ['booking', id] })} />
          {b.patient && (
            <Card>
              <CardHeader title="Patient information" description="Encrypted at rest · visible only to the two parties · access is audited" />
              <CardBody className="text-sm">
                {'restricted' in b.patient ? <p className="text-slate-500">Restricted — platform staff cannot view patient clinical details.</p> : (
                  <dl className="grid gap-3 sm:grid-cols-2">
                    <div><dt className="text-slate-500">Name</dt><dd>{b.patient.patientName}</dd></div>
                    <div><dt className="text-slate-500">Age / sex</dt><dd>{b.patient.ageYears} · {humanize(b.patient.sex)}</dd></div>
                    <div><dt className="text-slate-500">Treating doctor</dt><dd>{b.patient.treatingDoctor ?? '—'}</dd></div>
                    <div><dt className="text-slate-500">Contact</dt><dd>{b.patient.contactPhone}</dd></div>
                    <div className="sm:col-span-2"><dt className="text-slate-500">Clinical summary</dt><dd className="whitespace-pre-line">{b.patient.clinicalSummary}</dd></div>
                  </dl>
                )}
              </CardBody>
            </Card>
          )}
          <Card>
            <CardHeader title="Timeline" />
            <CardBody>
              <ol className="relative space-y-4 border-l border-navy-100 pl-5">
                {b.events.map((e) => (
                  <li key={e.id} className="text-sm">
                    <span className="absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full bg-navy-200 ring-4 ring-white" aria-hidden />
                    <p className="font-medium text-navy">{humanize(e.action)}{e.toStatus ? ` → ${humanize(e.toStatus)}` : ''}</p>
                    {e.note && <p className="text-slate-600">{e.note}</p>}
                    <p className="text-xs text-slate-400">{fmtDateTime(e.createdAt)}</p>
                  </li>
                ))}
              </ol>
            </CardBody>
          </Card>
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Service agreement" />
            <CardBody className="space-y-2 text-sm">
              {b.contract ? (
                <>
                  <p className="flex items-center justify-between"><span className="font-mono text-xs">{b.contract.number}</span><StatusBadge status={b.contract.status} /></p>
                  <p className="flex items-center gap-2">{b.contract.providerAcceptedAt ? <CheckCircle2 className="h-4 w-4 text-success" /> : <Circle className="h-4 w-4 text-slate-300" />} Provider {b.contract.providerAcceptedAt ? `accepted ${fmtDateTime(b.contract.providerAcceptedAt)}` : 'pending'}</p>
                  <p className="flex items-center gap-2">{b.contract.requesterAcceptedAt ? <CheckCircle2 className="h-4 w-4 text-success" /> : <Circle className="h-4 w-4 text-slate-300" />} Requester {b.contract.requesterAcceptedAt ? `accepted ${fmtDateTime(b.contract.requesterAcceptedAt)}` : 'pending'}</p>
                  <Link href={agreementHref} className="inline-flex items-center gap-1 font-medium text-navy underline"><FileText className="h-4 w-4" /> Read agreement</Link>
                </>
              ) : <p className="text-slate-500">Generated when the provider approves the request.</p>}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Payments & documents" />
            <CardBody className="space-y-3 text-sm">
              {b.payments.length === 0 && <p className="text-slate-500">No payments yet.</p>}
              {b.payments.map((p) => (
                <div key={p.id} className="flex items-center justify-between">
                  <span>{humanize(p.purpose)} · {formatINR(p.amountPaise)}</span><StatusBadge status={p.status} />
                </div>
              ))}
              {b.refunds.map((r) => <p key={r.id} className="text-slate-600">Refund {formatINR(r.amountPaise)} — {r.reason}</p>)}
              {b.invoices.length > 0 && (
                <ul className="space-y-1 border-t border-navy-50 pt-2">
                  {b.invoices.map((i) => <li key={i.id}><Link href={invoiceHref(i.id)} className="text-navy underline">{humanize(i.kind)} {i.number}</Link> · {formatINR(i.totalPaise)}</li>)}
                </ul>
              )}
              {b.settlement && (
                <div className="border-t border-navy-50 pt-2">
                  <p className="font-medium text-navy">Settlement <StatusBadge status={b.settlement.status} /></p>
                  <Money k="Gross" v={b.settlement.grossPaise} />
                  {b.viewer.party !== 'REQUESTER' && <><Money k="HNW fee + GST" v={b.settlement.commissionPaise + b.settlement.commissionGstPaise} /><Money k="Net to provider" v={b.settlement.netPaise} strong /></>}
                </div>
              )}
              <p className="text-xs text-slate-400">Payments are processed by a licensed payment aggregator. HNW does not hold a wallet balance. Demo uses a sandbox gateway.</p>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Cancellation terms" />
            <CardBody className="text-sm text-slate-600">
              <ul className="list-disc space-y-1 pl-4">
                {[...b.cancellationPolicy.tiers].sort((x, y) => y.minHoursBefore - x.minHoursBefore).map((t) => <li key={t.minHoursBefore}>{t.minHoursBefore > 0 ? `${t.minHoursBefore}h+ before start` : 'Later'}: {t.refundBps / 100}% refund</li>)}
                <li>Provider cancellation: full refund.</li>
              </ul>
            </CardBody>
          </Card>
          {b.rating && (
            <Card>
              <CardHeader title="Rating" />
              <CardBody className="text-sm"><p className="text-gold-700">{'★'.repeat(b.rating.overall)}<span className="text-slate-300">{'★'.repeat(5 - b.rating.overall)}</span></p>{b.rating.comment && <p className="mt-1">{b.rating.comment}</p>}{b.rating.providerResponse && <p className="mt-1 border-l-2 border-gold pl-2 text-slate-600">Response: {b.rating.providerResponse}</p>}</CardBody>
            </Card>
          )}
          {b.disputes.length > 0 && (
            <Card>
              <CardHeader title="Disputes" />
              <CardBody className="space-y-3 text-sm">
                {b.disputes.map((d) => (
                  <div key={d.id}>
                    <p className="flex items-center gap-2 font-medium text-navy"><ShieldAlert className="h-4 w-4 text-orange" />{humanize(d.reason)} <StatusBadge status={d.status} /></p>
                    <p className="text-slate-600">{d.description}</p>
                    {d.outcome && <p className="text-slate-600">Outcome: {humanize(d.outcome)}{d.refundPaise ? ` · refund ${formatINR(d.refundPaise)}` : ''} — {d.resolutionNote}</p>}
                  </div>
                ))}
              </CardBody>
            </Card>
          )}
        </div>
      </div>
      <ActionModals b={b} modal={modal} setModal={setModal} run={run} busy={act.isPending} error={actionError} />
    </div>
  );
}

function Money({ k, v, strong }: { k: string; v: number; strong?: boolean }) {
  return <p className={cn('flex justify-between', strong ? 'font-semibold text-navy' : 'text-slate-600')}><span>{k}</span><span>{formatINR(v)}</span></p>;
}

function ActionBar({ b, has, run, pay, setModal, busy, agreementHref }: { b: BookingDetail; has: (a: string) => boolean; run: (p: string, body?: unknown) => void; pay: (p: 'ADVANCE' | 'BALANCE', f?: boolean) => void; setModal: (m: ModalKind) => void; busy: boolean; agreementHref: string }) {
  const buttons: React.ReactNode[] = [];
  if (has('VERIFY_BED')) buttons.push(<Button key="vb" variant="secondary" loading={busy} onClick={() => run('verify-bed')}>Verify bed availability now</Button>);
  if (has('APPROVE')) buttons.push(<Button key="ap" loading={busy} onClick={() => run('approve')}>Approve request</Button>);
  if (has('REJECT')) buttons.push(<Button key="rj" variant="secondary" onClick={() => setModal('REJECT')}>Decline</Button>);
  if (has('ACCEPT_CONTRACT')) buttons.push(<LinkButton key="ac-r" href={agreementHref} variant="secondary">Review agreement</LinkButton>, <Button key="ac" loading={busy} onClick={() => run('contract/accept')}>Accept agreement</Button>);
  if (has('PAY_ADVANCE')) buttons.push(<Button key="pa" variant="accent" loading={busy} onClick={() => pay('ADVANCE')}>Pay advance {formatINR(b.advancePaise)}</Button>, <Button key="paf" variant="ghost" size="sm" onClick={() => pay('ADVANCE', true)}>Simulate failed payment</Button>);
  if (has('PAY_BALANCE')) buttons.push(<Button key="pb" variant="accent" loading={busy} onClick={() => pay('BALANCE')}>Pay balance {formatINR(b.totalPaise - b.paidPaise)}</Button>);
  if (has('CONFIRM_ADMISSION')) buttons.push(<Button key="ca" loading={busy} onClick={() => run('confirm-admission')}>Confirm admission</Button>);
  if (has('START')) buttons.push(<Button key="st" loading={busy} onClick={() => run('start')}>Mark started</Button>);
  if (has('COMPLETE')) buttons.push(<Button key="co" loading={busy} onClick={() => run('complete', {})}>Mark completed</Button>);
  if (has('RATE')) buttons.push(<Button key="ra" onClick={() => setModal('RATE')}>Rate provider</Button>);
  if (has('RESPOND_RATING') && !b.rating?.providerResponse) buttons.push(<Button key="rr" variant="secondary" onClick={() => setModal('RESPOND')}>Respond to review</Button>);
  if (has('DISPUTE')) buttons.push(<Button key="di" variant="ghost" onClick={() => setModal('DISPUTE')}>Raise dispute</Button>);
  if (has('CANCEL')) buttons.push(<Button key="cn" variant="ghost" className="text-danger" onClick={() => setModal('CANCEL')}>Cancel booking</Button>);
  if (!buttons.length) return null;
  return <div className="no-print flex flex-wrap gap-2 border-t border-navy-50 px-5 py-4">{buttons}</div>;
}

function Checklist({ b, gaps, onSaved }: { b: BookingDetail; gaps: number; onSaved: () => void }) {
  const mine = b.viewer.party === 'PLATFORM' ? null : b.viewer.party;
  const editable = b.actions.includes('ATTEST');
  const initial = useMemo(() => Object.fromEntries(b.checklist.map((c) => [c.code, { satisfied: c.satisfied, reference: c.reference ?? '' }])), [b.checklist]);
  const [draft, setDraft] = useState(initial);
  useEffect(() => setDraft(initial), [initial]);
  const save = useMutation({
    mutationFn: () => api(`/bookings/${b.id}/checklist`, {
      body: { items: b.checklist.filter((c) => c.party === mine).map((c) => ({ code: c.code, satisfied: draft[c.code].satisfied, reference: draft[c.code].reference || undefined })) },
    }),
    onSuccess: onSaved,
  });
  const groups: Array<['SYSTEM' | 'REQUESTER' | 'PROVIDER', string]> = [['SYSTEM', 'Verified by HNW'], ['REQUESTER', 'Requester confirms'], ['PROVIDER', 'Provider confirms']];
  const dirty = b.checklist.some((c) => c.party === mine && (draft[c.code]?.satisfied !== c.satisfied || (draft[c.code]?.reference ?? '') !== (c.reference ?? '')));
  return (
    <Card>
      <CardHeader title="Compliance checklist" description={gaps ? `${gaps} required item(s) outstanding — approval and confirmation are blocked until complete` : 'All required items satisfied'} action={gaps ? <Badge tone="warning">{gaps} open</Badge> : <Badge tone="success">Complete</Badge>} />
      <CardBody className="space-y-5">
        {groups.map(([party, title]) => {
          const items = b.checklist.filter((c) => c.party === party);
          if (!items.length) return null;
          return (
            <div key={party}>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}{party === mine ? ' (you)' : ''}</p>
              <ul className="space-y-3">
                {items.map((c) => {
                  const canEdit = editable && party === mine;
                  const d = draft[c.code] ?? { satisfied: c.satisfied, reference: '' };
                  return (
                    <li key={c.code} className="rounded-xl bg-soft p-3">
                      <div className="flex items-start gap-3">
                        {canEdit ? (
                          <input id={`ck-${c.code}`} type="checkbox" className="mt-1 h-4 w-4" checked={d.satisfied} onChange={(e) => setDraft({ ...draft, [c.code]: { ...d, satisfied: e.target.checked } })} />
                        ) : c.satisfied ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-label="Satisfied" /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" aria-label="Outstanding" />}
                        <div className="min-w-0 flex-1">
                          <label htmlFor={`ck-${c.code}`} className="text-sm font-medium text-navy">{c.label}{!c.required && <span className="ml-1 text-xs font-normal text-slate-400">(optional)</span>} <span className="ml-1 text-xs font-normal text-slate-400">· {humanize(c.category)}</span></label>
                          <p className="text-xs text-slate-600">{c.description}</p>
                          {canEdit && (c.requiresReference || d.reference) ? (
                            <Input aria-label={`Reference for ${c.label}`} className="mt-2" placeholder="Reference (registration no., named clinician, document id…)" value={d.reference} onChange={(e) => setDraft({ ...draft, [c.code]: { ...d, reference: e.target.value } })} />
                          ) : c.reference ? <p className="mt-1 text-xs text-slate-500">Ref: {c.reference}</p> : null}
                          {c.note && party === 'SYSTEM' && <p className={cn('mt-1 text-xs', c.satisfied ? 'text-slate-500' : 'text-amber-700')}>{c.note}</p>}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
        {editable && mine && (
          <div className="flex items-center gap-3">
            <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!dirty}>Save confirmations</Button>
            {save.error && <p className="text-sm text-danger">{(save.error as Error).message}</p>}
            <p className="text-xs text-slate-500">Confirmations are recorded against your name and form part of the service agreement.</p>
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function ActionModals({ b, modal, setModal, run, busy, error }: { b: BookingDetail; modal: ModalKind; setModal: (m: ModalKind) => void; run: (p: string, body?: unknown) => void; busy: boolean; error: Error | null }) {
  const [reason, setReason] = useState('');
  const [rating, setRating] = useState({ overall: 5, quality: 5, punctuality: 5, compliance: 5, communication: 5, comment: '' });
  const [dispute, setDispute] = useState({ reason: 'QUALITY', description: '', claimed: '' });
  const refund = useMemo(() => {
    const paid = b.paidPaise - b.refundedPaise;
    if (!paid) return null;
    return computeCancellationRefund({ policy: b.cancellationPolicy, paidPaise: paid, startsAt: new Date(b.startsAt), cancelledAt: new Date(), cancelledBy: b.viewer.party === 'PROVIDER' ? 'PROVIDER' : b.viewer.party === 'REQUESTER' ? 'REQUESTER' : 'PLATFORM' });
  }, [b]);
  const close = () => { setModal(null); setReason(''); };
  return (
    <>
      <Modal open={modal === 'REJECT'} onClose={close} title="Decline request" footer={<><Button variant="secondary" onClick={close}>Back</Button><Button variant="danger" loading={busy} disabled={reason.trim().length < 3} onClick={() => run('reject', { reason })}>Decline</Button></>}>
        <Field label="Reason (shared with requester)" htmlFor="rj-r"><Textarea id="rj-r" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      </Modal>
      <Modal open={modal === 'CANCEL'} onClose={close} title="Cancel booking" footer={<><Button variant="secondary" onClick={close}>Keep booking</Button><Button variant="danger" loading={busy} disabled={reason.trim().length < 3} onClick={() => run('cancel', { reason })}>Cancel booking</Button></>}>
        <div className="space-y-3">
          {refund ? <Notice tone="info">Estimated refund: <strong>{formatINR(refund.refundPaise)}</strong> of {formatINR(b.paidPaise - b.refundedPaise)} paid. {refund.reason}.</Notice> : <Notice tone="info">No payment has been made, so no charges apply.</Notice>}
          <Field label="Reason" htmlFor="cn-r"><Textarea id="cn-r" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          {error && <Notice tone="danger">{error.message}</Notice>}
        </div>
      </Modal>
      <Modal open={modal === 'RATE'} onClose={close} title="Rate this provider" footer={<><Button variant="secondary" onClick={close}>Later</Button><Button loading={busy} onClick={() => run('rating', { ...rating, comment: rating.comment || undefined })}>Submit rating</Button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          {(['overall', 'quality', 'punctuality', 'compliance', 'communication'] as const).map((k) => (
            <Field key={k} label={humanize(k)} htmlFor={`rt-${k}`}>
              <Select id={`rt-${k}`} value={rating[k]} onChange={(e) => setRating({ ...rating, [k]: Number(e.target.value) })}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} ★</option>)}</Select>
            </Field>
          ))}
          <Field label="Comment (public, no patient details)" htmlFor="rt-c" className="sm:col-span-2"><Textarea id="rt-c" value={rating.comment} onChange={(e) => setRating({ ...rating, comment: e.target.value })} /></Field>
        </div>
      </Modal>
      <Modal open={modal === 'RESPOND'} onClose={close} title="Respond to review" footer={<><Button variant="secondary" onClick={close}>Back</Button><Button loading={busy} disabled={reason.trim().length < 2} onClick={() => run('rating/response', { response: reason })}>Publish response</Button></>}>
        <Field label="Response (public)" htmlFor="rs-r"><Textarea id="rs-r" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      </Modal>
      <Modal open={modal === 'DISPUTE'} onClose={close} title="Raise a dispute" footer={<><Button variant="secondary" onClick={close}>Back</Button><Button loading={busy} disabled={dispute.description.trim().length < 10} onClick={() => run('disputes', { reason: dispute.reason, description: dispute.description, claimedPaise: dispute.claimed ? Math.round(Number(dispute.claimed) * 100) : undefined })}>Submit dispute</Button></>}>
        <div className="space-y-3">
          <Notice tone="info">HNW reviews disputes independently. Settlement to the provider is held until the dispute is resolved.</Notice>
          <Field label="Reason" htmlFor="ds-r"><Select id="ds-r" value={dispute.reason} onChange={(e) => setDispute({ ...dispute, reason: e.target.value })}>{['SERVICE_NOT_DELIVERED', 'QUALITY', 'BILLING', 'CANCELLATION', 'COMPLIANCE', 'OTHER'].map((r) => <option key={r} value={r}>{humanize(r)}</option>)}</Select></Field>
          <Field label="What happened?" htmlFor="ds-d"><Textarea id="ds-d" value={dispute.description} onChange={(e) => setDispute({ ...dispute, description: e.target.value })} /></Field>
          <Field label="Amount claimed (₹, optional)" htmlFor="ds-c"><Input id="ds-c" type="number" min={0} value={dispute.claimed} onChange={(e) => setDispute({ ...dispute, claimed: e.target.value })} /></Field>
          {error && <Notice tone="danger">{error.message}</Notice>}
        </div>
      </Modal>
    </>
  );
}
