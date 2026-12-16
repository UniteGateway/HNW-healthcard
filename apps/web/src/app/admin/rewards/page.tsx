'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Gift } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Notice, PageHeader, Stat, Table, Td, Tabs, Textarea } from '@hnw/ui';
import { DISPUTE_TOPIC_LABEL, REWARD_ENTRY_KIND_LABEL } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime, formatINR } from '@/lib/format';
import { useCan } from '@/components/admin-ui';

type Overview = { owedToMembersPaise: number; pendingPaise: number; releasedPaise: number; reversedPaise: number; paidOutPaise: number; requestedPaise: number; budgetPaise: number; committedPaise: number; queues: { heldReferrals: number; openDisputes: number; payoutRequests: number } };
type Payout = { id: string; code: string; member: string; memberId: string; amountPaise: number; method: string; maskedTo: string; status: string; riskNote: string | null; decisionNote: string | null; gatewayRef: string | null; createdAt: string; decidedAt: string | null; isDemo: boolean };
type Referral = { id: string; code: string; status: string; reason: string | null; referrer: string; referrerId: string; referee: string; refereeId: string; paid: boolean; createdAt: string; qualifiedAt: string | null; reviewNote: string | null; isDemo: boolean };
type Dispute = { id: string; code: string; member: string; userId: string; topic: string; reference: string | null; details: string; status: string; resolutionNote: string | null; createdAt: string; isDemo: boolean };
type Entry = { id: string; code: string; kind: string; status: string; amountPaise: number; description: string; member: string; memberId: string; createdAt: string; releaseAt: string | null; reverseReason: string | null };

function Payouts() {
  const qc = useQueryClient();
  const [status, setStatus] = useState('REQUESTED');
  const [act, setAct] = useState<{ p: Payout; action: 'PAY' | 'REJECT' } | null>(null);
  const [note, setNote] = useState('');
  const [dest, setDest] = useState<Record<string, string> | null>(null);
  const q = useQuery({ queryKey: ['admin', 'rewards', 'payouts', status], queryFn: () => api<Payout[]>(`/admin/rewards/payouts?status=${status}`) });
  const m = useMutation({ mutationFn: () => api(`/admin/rewards/payouts/${act!.p.id}`, { body: { action: act!.action, note: note || undefined } }), onSuccess: () => { setAct(null); setNote(''); setDest(null); qc.invalidateQueries({ queryKey: ['admin', 'rewards'] }); } });
  const showDest = async (id: string) => setDest(await api<Record<string, string>>(`/admin/rewards/payouts/${id}/destination`));
  return (
    <div className="space-y-4">
      <Tabs value={status} onChange={setStatus} items={[{ value: 'REQUESTED', label: 'To process' }, { value: 'PAID', label: 'Sent' }, { value: 'REJECTED', label: 'Rejected' }, { value: 'ALL', label: 'All' }]} />
      {q.isLoading ? <LoadingBlock rows={3} /> : q.error ? <ErrorState error={q.error} /> : !q.data!.length ? <EmptyState icon={<Gift className="h-8 w-8" />} title="No withdrawals here" /> : (
        <Card><CardBody className="overflow-x-auto p-0">
          <Table head={['Requested', 'Member', 'To', 'Amount', 'Status', '']}>
            {q.data!.map((p) => (
              <tr key={p.id}>
                <Td className="whitespace-nowrap">{fmtDateTime(p.createdAt)}<span className="block font-mono text-xs text-slate-500">{p.code}</span></Td>
                <Td><Link className="text-navy hover:underline" href={`/admin/members/${p.memberId}`}>{p.member}</Link>{p.isDemo && <Badge tone="neutral" className="ml-1">Sample</Badge>}</Td>
                <Td>{p.maskedTo}{p.riskNote && <span className="mt-1 flex items-center gap-1 text-xs font-semibold text-red-700"><AlertTriangle className="h-3.5 w-3.5" aria-hidden />{p.riskNote}</span>}</Td>
                <Td className="font-semibold tabular-nums">{formatINR(p.amountPaise)}</Td>
                <Td><Badge tone={p.status === 'PAID' ? 'success' : p.status === 'REQUESTED' ? 'warning' : 'danger'}>{p.status === 'PAID' ? 'Sent' : p.status === 'REQUESTED' ? 'To process' : 'Rejected'}</Badge>{p.decisionNote && <span className="block text-xs text-slate-500">{p.decisionNote}</span>}</Td>
                <Td>{p.status === 'REQUESTED' && <div className="flex gap-2"><Button size="sm" variant="accent" onClick={() => { setAct({ p, action: 'PAY' }); setDest(null); }}>Send</Button><Button size="sm" variant="ghost" onClick={() => setAct({ p, action: 'REJECT' })}>Reject</Button></div>}</Td>
              </tr>
            ))}
          </Table>
        </CardBody></Card>
      )}
      <Modal open={!!act} onClose={() => { setAct(null); setDest(null); }} title={act?.action === 'PAY' ? `Send ${act ? formatINR(act.p.amountPaise) : ''} to ${act?.p.member}` : `Reject ${act?.p.code}`}
        footer={<><Button variant="ghost" onClick={() => setAct(null)}>Cancel</Button><Button variant={act?.action === 'PAY' ? 'accent' : 'danger'} loading={m.isPending} onClick={() => m.mutate()}>{act?.action === 'PAY' ? 'Send payout' : 'Reject'}</Button></>}>
        <div className="space-y-3 text-sm">
          {act?.p.riskNote && <Notice tone="warning" title="Check before sending">{act.p.riskNote}. Make sure it belongs to this member.</Notice>}
          {act?.action === 'PAY' && (dest ? <dl className="rounded-xl bg-slate-50 p-3">{Object.entries(dest).map(([k, v]) => <div key={k} className="flex justify-between gap-2"><dt className="text-slate-500">{k}</dt><dd className="font-mono">{v}</dd></div>)}</dl> : <Button size="sm" variant="secondary" onClick={() => showDest(act.p.id)}>Show full account details (logged)</Button>)}
          <Field label={act?.action === 'PAY' ? 'Note (optional)' : 'Reason for the member'} htmlFor="pn" required={act?.action === 'REJECT'}><Textarea id="pn" rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
          <p className="text-xs text-slate-500">Test mode: payouts go to the test payment service.</p>
        </div>
      </Modal>
    </div>
  );
}

function Referrals() {
  const qc = useQueryClient();
  const [status, setStatus] = useState('HELD');
  const [act, setAct] = useState<{ r: Referral; action: 'APPROVE' | 'REJECT' } | null>(null);
  const [note, setNote] = useState('');
  const q = useQuery({ queryKey: ['admin', 'rewards', 'referrals', status], queryFn: () => api<Referral[]>(`/admin/rewards/referrals?status=${status}`) });
  const m = useMutation({ mutationFn: () => api(`/admin/rewards/referrals/${act!.r.id}`, { body: { action: act!.action, note } }), onSuccess: () => { setAct(null); setNote(''); qc.invalidateQueries({ queryKey: ['admin', 'rewards'] }); } });
  return (
    <div className="space-y-4">
      <Tabs value={status} onChange={setStatus} items={[{ value: 'HELD', label: 'Held for a check' }, { value: 'JOINED', label: 'Signed up' }, { value: 'QUALIFIED', label: 'Qualified' }, { value: 'REJECTED', label: 'Not eligible' }]} />
      {q.isLoading ? <LoadingBlock rows={3} /> : q.error ? <ErrorState error={q.error} /> : !q.data!.length ? <EmptyState icon={<Gift className="h-8 w-8" />} title="Nothing here" /> : (
        <Card><CardBody className="overflow-x-auto p-0">
          <Table head={['Signed up', 'Referrer', 'New member', 'Paid membership', 'Note', '']}>
            {q.data!.map((r) => (
              <tr key={r.id}>
                <Td className="whitespace-nowrap">{fmtDate(r.createdAt)}<span className="block font-mono text-xs text-slate-500">{r.code}</span></Td>
                <Td><Link className="text-navy hover:underline" href={`/admin/members/${r.referrerId}`}>{r.referrer}</Link></Td>
                <Td><Link className="text-navy hover:underline" href={`/admin/members/${r.refereeId}`}>{r.referee}</Link></Td>
                <Td>{r.paid ? 'Yes' : 'Not yet'}</Td>
                <Td className="max-w-xs text-xs text-slate-600">{r.reviewNote ?? r.reason ?? '—'}</Td>
                <Td>{r.status === 'HELD' && <div className="flex gap-2"><Button size="sm" variant="accent" onClick={() => setAct({ r, action: 'APPROVE' })}>Approve</Button><Button size="sm" variant="ghost" onClick={() => setAct({ r, action: 'REJECT' })}>Reject</Button></div>}</Td>
              </tr>
            ))}
          </Table>
        </CardBody></Card>
      )}
      <Modal open={!!act} onClose={() => setAct(null)} title={act?.action === 'APPROVE' ? 'Approve this referral' : 'Reject this referral'} footer={<><Button variant="ghost" onClick={() => setAct(null)}>Cancel</Button><Button variant={act?.action === 'APPROVE' ? 'accent' : 'danger'} loading={m.isPending} onClick={() => m.mutate()}>{act?.action === 'APPROVE' ? 'Approve' : 'Reject'}</Button></>}>
        <div className="space-y-3 text-sm">
          <p>{act?.action === 'APPROVE' ? 'If the new member has already paid, the referral qualifies straight away and the campaign bonus is added (held for refunds).' : 'The new member keeps their account; no referral reward is paid.'}</p>
          <Field label="What did you check?" htmlFor="rn" required><Textarea id="rn" rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
        </div>
      </Modal>
    </div>
  );
}

function Disputes() {
  const qc = useQueryClient();
  const [status, setStatus] = useState('OPEN');
  const [act, setAct] = useState<Dispute | null>(null);
  const [f, setF] = useState({ outcome: 'RESOLVED', note: '', adjust: '' });
  const q = useQuery({ queryKey: ['admin', 'rewards', 'disputes', status], queryFn: () => api<Dispute[]>(`/admin/rewards/disputes?status=${status}`) });
  const m = useMutation({ mutationFn: () => api(`/admin/rewards/disputes/${act!.id}`, { body: { outcome: f.outcome, note: f.note, adjustmentPaise: f.outcome === 'RESOLVED' && f.adjust ? Math.round(Number(f.adjust) * 100) : undefined } }), onSuccess: () => { setAct(null); setF({ outcome: 'RESOLVED', note: '', adjust: '' }); qc.invalidateQueries({ queryKey: ['admin', 'rewards'] }); } });
  return (
    <div className="space-y-4">
      <Tabs value={status} onChange={setStatus} items={[{ value: 'OPEN', label: 'Open' }, { value: 'RESOLVED', label: 'Resolved' }, { value: 'REJECTED', label: 'Closed' }]} />
      {q.isLoading ? <LoadingBlock rows={3} /> : q.error ? <ErrorState error={q.error} /> : !q.data!.length ? <EmptyState icon={<Gift className="h-8 w-8" />} title="No disputes here" /> : (
        <div className="space-y-3">{q.data!.map((d) => (
          <Card key={d.id}><CardBody className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 text-sm">
              <p className="font-semibold text-navy">{DISPUTE_TOPIC_LABEL[d.topic as keyof typeof DISPUTE_TOPIC_LABEL] ?? d.topic} · <Link className="hover:underline" href={`/admin/members/${d.userId}`}>{d.member}</Link>{d.isDemo && <Badge tone="neutral" className="ml-2">Sample</Badge>}</p>
              <p className="text-xs text-slate-500">{d.code} · {fmtDate(d.createdAt)}{d.reference ? ` · ref ${d.reference}` : ''}</p>
              <p className="mt-2 text-slate-700">{d.details}</p>
              {d.resolutionNote && <p className="mt-2 text-slate-600"><strong>Reply:</strong> {d.resolutionNote}</p>}
            </div>
            {d.status === 'OPEN' && <Button size="sm" variant="accent" onClick={() => setAct(d)}>Decide</Button>}
          </CardBody></Card>
        ))}</div>
      )}
      <Modal open={!!act} onClose={() => setAct(null)} title={`Decide ${act?.code}`} footer={<><Button variant="ghost" onClick={() => setAct(null)}>Cancel</Button><Button variant="accent" loading={m.isPending} onClick={() => m.mutate()}>Save decision</Button></>}>
        <div className="space-y-3 text-sm">
          <fieldset className="flex gap-4"><legend className="sr-only">Outcome</legend>{(['RESOLVED', 'REJECTED'] as const).map((o) => <label key={o} className="flex items-center gap-2"><input type="radio" name="outcome" checked={f.outcome === o} onChange={() => setF({ ...f, outcome: o })} />{o === 'RESOLVED' ? 'Resolve' : 'Close without change'}</label>)}</fieldset>
          {f.outcome === 'RESOLVED' && <Field label="Adjustment (₹, optional)" htmlFor="adj" hint="Positive adds to the member’s rewards; negative deducts (not more than they have)."><Input id="adj" type="number" step="1" value={f.adjust} onChange={(e) => setF({ ...f, adjust: e.target.value })} /></Field>}
          <Field label="Reply to the member" htmlFor="dn" required><Textarea id="dn" rows={3} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
          {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
        </div>
      </Modal>
    </div>
  );
}

function Entries() {
  const qc = useQueryClient();
  const [status, setStatus] = useState('PENDING');
  const [act, setAct] = useState<Entry | null>(null);
  const [reason, setReason] = useState('');
  const q = useQuery({ queryKey: ['admin', 'rewards', 'entries', status], queryFn: () => api<Entry[]>(`/admin/rewards/entries?status=${status}`) });
  const m = useMutation({ mutationFn: () => api(`/admin/rewards/entries/${act!.id}/reverse`, { body: { reason } }), onSuccess: () => { setAct(null); setReason(''); qc.invalidateQueries({ queryKey: ['admin', 'rewards'] }); } });
  return (
    <div className="space-y-4">
      <Tabs value={status} onChange={setStatus} items={[{ value: 'PENDING', label: 'On hold' }, { value: 'AVAILABLE', label: 'Released' }, { value: 'REVERSED', label: 'Cancelled' }]} />
      {q.isLoading ? <LoadingBlock rows={3} /> : q.error ? <ErrorState error={q.error} /> : !q.data!.length ? <EmptyState icon={<Gift className="h-8 w-8" />} title="Nothing here" /> : (
        <Card><CardBody className="overflow-x-auto p-0">
          <Table head={['Added', 'Member', 'Reward', 'Amount', '']}>
            {q.data!.map((e) => (
              <tr key={e.id}>
                <Td className="whitespace-nowrap">{fmtDate(e.createdAt)}<span className="block font-mono text-xs text-slate-500">{e.code}</span></Td>
                <Td><Link className="text-navy hover:underline" href={`/admin/members/${e.memberId}`}>{e.member}</Link></Td>
                <Td>{e.description}<span className="block text-xs text-slate-500">{REWARD_ENTRY_KIND_LABEL[e.kind as keyof typeof REWARD_ENTRY_KIND_LABEL] ?? e.kind}{e.releaseAt && e.status === 'PENDING' ? ` · releases ${fmtDate(e.releaseAt)}` : ''}{e.reverseReason ? ` · ${e.reverseReason}` : ''}</span></Td>
                <Td className="font-semibold tabular-nums">{formatINR(e.amountPaise)}</Td>
                <Td>{e.status === 'PENDING' && <Button size="sm" variant="ghost" onClick={() => setAct(e)}>Cancel</Button>}</Td>
              </tr>
            ))}
          </Table>
        </CardBody></Card>
      )}
      <Modal open={!!act} onClose={() => setAct(null)} title={`Cancel ${act?.code}`} footer={<><Button variant="ghost" onClick={() => setAct(null)}>Back</Button><Button variant="danger" loading={m.isPending} onClick={() => m.mutate()}>Cancel reward</Button></>}>
        <div className="space-y-3 text-sm"><p>The amount goes back to the campaign budget and the member is told why.</p><Field label="Reason" htmlFor="rr" required><Textarea id="rr" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>{m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}</div>
      </Modal>
    </div>
  );
}

export default function AdminRewards() {
  const qc = useQueryClient();
  const allowed = useCan('rewards.manage');
  const [tab, setTab] = useState('payouts');
  const o = useQuery({ queryKey: ['admin', 'rewards', 'overview'], queryFn: () => api<Overview>('/admin/rewards/overview'), enabled: allowed });
  const run = useMutation({ mutationFn: () => api<{ created: number; released: number; reversed: number; met: number; expired: number }>('/admin/rewards/process-due', { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'rewards'] }) });
  if (!allowed) return <Notice tone="warning">Platform administrators only.</Notice>;
  const d = o.data;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Rewards" title="Rewards & withdrawals" description="Send withdrawals, check held referrals, settle disputes and release rewards whose hold is over." actions={<Button variant="secondary" loading={run.isPending} onClick={() => run.mutate()}>Process due rewards</Button>} />
      {run.data && <Notice tone="success">Done: {run.data.created} added, {run.data.released} released, {run.data.reversed} cancelled, {run.data.met} targets met, {run.data.expired} targets missed.</Notice>}
      {o.isLoading ? <LoadingBlock rows={2} /> : o.error ? <ErrorState error={o.error} /> : d && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Owed to members (ledger)" value={formatINR(d.owedToMembersPaise)} hint={`${formatINR(d.requestedPaise)} requested`} />
          <Stat label="On hold" value={formatINR(d.pendingPaise)} />
          <Stat label="Sent to members" value={formatINR(d.paidOutPaise)} />
          <Stat label="Live budgets used" value={d.budgetPaise ? `${Math.round((d.committedPaise / d.budgetPaise) * 100)}%` : '—'} hint={`${formatINR(d.committedPaise)} of ${formatINR(d.budgetPaise)}`} />
        </div>
      )}
      <Tabs value={tab} onChange={setTab} items={[{ value: 'payouts', label: 'Withdrawals', count: d?.queues.payoutRequests }, { value: 'referrals', label: 'Referrals', count: d?.queues.heldReferrals }, { value: 'disputes', label: 'Disputes', count: d?.queues.openDisputes }, { value: 'entries', label: 'Reward lines' }]} />
      {tab === 'payouts' ? <Payouts /> : tab === 'referrals' ? <Referrals /> : tab === 'disputes' ? <Disputes /> : <Entries />}
      <p className="text-xs text-slate-500">Rewards are released by the “Process due rewards” button or when a member opens Rewards. A daily automatic run is on the go-live checklist. TDS on rewards (section 194R) needs a chartered accountant’s confirmation before real payouts.</p>
    </div>
  );
}
