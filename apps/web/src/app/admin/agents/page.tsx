'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Handshake } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Notice, PageHeader, Stat, Table, Td, Tabs, Textarea } from '@hnw/ui';
import { AGENT_KIND_LABELS, TIER_LABELS, type AgentSettings, type MembershipTier } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDate, formatINR } from '@/lib/format';
import { AgentStatusBadge, CommissionBadge, pct, type AgentView, type Commission, type Totals } from '@/components/agent-ui';

type Row = AgentView & { totals: Totals; isDemo?: boolean };
type ListResp = { counts: Record<string, number>; settings: AgentSettings; items: Row[] };
type Decision = 'APPROVE' | 'REJECT' | 'SUSPEND' | 'REINSTATE';
const DECISIONS: Record<AgentView['status'], Decision[]> = { PENDING: ['APPROVE', 'REJECT'], ACTIVE: ['SUSPEND'], SUSPENDED: ['REINSTATE'], REJECTED: [] };
const LABEL: Record<Decision, string> = { APPROVE: 'Approve', REJECT: 'Reject', SUSPEND: 'Suspend', REINSTATE: 'Reinstate' };

function AgentDetail({ a, onClose }: { a: Row; onClose: () => void }) {
  const qc = useQueryClient();
  const sales = useQuery({ queryKey: ['admin', 'agents', a.id, 'sales'], queryFn: () => api<Commission[]>(`/admin/agents/${a.id}/sales`) });
  const [rev, setRev] = useState<Commission | null>(null);
  const [reason, setReason] = useState('');
  const refresh = () => { qc.invalidateQueries({ queryKey: ['admin', 'agents'] }); };
  const reverse = useMutation({ mutationFn: () => api(`/admin/agents/commissions/${rev!.id}/reverse`, { body: { reason } }), onSuccess: () => { setRev(null); setReason(''); refresh(); } });
  const payout = useMutation({ mutationFn: () => api<{ code: string; netPaise: number }>(`/admin/agents/${a.id}/payout`, { body: {} }), onSuccess: refresh });
  return (
    <Modal open onClose={onClose} title={`${a.businessName ?? a.displayName} · ${a.code}`}
      footer={<><Button variant="ghost" onClick={onClose}>Close</Button>{a.status !== 'PENDING' && <Button variant="accent" loading={payout.isPending} onClick={() => payout.mutate()}>Pay ready commission</Button>}</>}>
      <div className="space-y-4 text-sm">
        <dl className="grid grid-cols-2 gap-2 rounded-2xl bg-soft p-3">
          <div><dt className="text-slate-500">Type</dt><dd>{AGENT_KIND_LABELS[a.kind as keyof typeof AGENT_KIND_LABELS]}</dd></div>
          <div><dt className="text-slate-500">PAN</dt><dd>{a.pan}</dd></div>
          <div><dt className="text-slate-500">City</dt><dd>{a.city}</dd></div>
          <div><dt className="text-slate-500">Payout to</dt><dd>{a.payoutHint ?? 'Not added'}</dd></div>
          {a.gstin && <div><dt className="text-slate-500">GSTIN</dt><dd>{a.gstin}</dd></div>}
          {a.channel && <div className="col-span-2"><dt className="text-slate-500">Channel</dt><dd>{a.channel}</dd></div>}
        </dl>
        {payout.error && <Notice tone="danger">{(payout.error as Error).message}</Notice>}
        {payout.data && <Notice tone="success">Payout {payout.data.code}: {formatINR(payout.data.netPaise)} after TDS (test mode).</Notice>}
        {sales.isLoading ? <LoadingBlock /> : !sales.data?.length ? <p className="text-slate-500">No sales yet.</p> : (
          <div className="max-h-80 overflow-y-auto"><Table head={['Order', 'Card', 'Commission', 'Status', '']}>
            {sales.data.map((c) => (
              <tr key={c.id}><Td>{c.orderCode}<span className="block text-xs text-slate-500">{fmtDate(c.createdAt)} · {c.buyerInitials}</span></Td><Td>{TIER_LABELS[c.tier as MembershipTier] ?? c.tier}</Td><Td>{formatINR(c.amountPaise)}</Td><Td><CommissionBadge status={c.status} /></Td>
                <Td>{(c.status === 'HELD' || c.status === 'APPROVED') && <Button size="sm" variant="ghost" onClick={() => setRev(c)}>Reverse</Button>}</Td></tr>
            ))}
          </Table></div>
        )}
        {rev && (
          <div className="rounded-2xl ring-1 ring-red-200 p-3">
            <Field label={`Reason for reversing ${rev.orderCode}`} htmlFor="rr"><Textarea id="rr" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. order refunded, mis-selling complaint" /></Field>
            {reverse.error && <Notice tone="danger">{(reverse.error as Error).message}</Notice>}
            <div className="mt-2 flex gap-2"><Button size="sm" variant="danger" loading={reverse.isPending} disabled={reason.trim().length < 3} onClick={() => reverse.mutate()}>Reverse commission</Button><Button size="sm" variant="ghost" onClick={() => setRev(null)}>Cancel</Button></div>
          </div>
        )}
      </div>
    </Modal>
  );
}

function SettingsCard({ s }: { s: AgentSettings }) {
  const qc = useQueryClient();
  const [f, setF] = useState(s);
  const save = useMutation({ mutationFn: () => api('/admin/agents/settings', { method: 'PUT', body: f }), onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'agents'] }) });
  const num = (v: string) => Math.max(0, Math.round(Number(v) || 0));
  return (
    <Card>
      <CardHeader title="Programme settings" description="Applies to new sales. Existing commissions keep their rate." />
      <CardBody>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(Object.keys(f.ratesBps) as MembershipTier[]).map((t) => (
              <Field key={t} label={`${TIER_LABELS[t] ?? t} rate %`} htmlFor={`r-${t}`}><Input id={`r-${t}`} type="number" step="0.5" min={0} max={30} value={f.ratesBps[t]! / 100} onChange={(e) => setF({ ...f, ratesBps: { ...f.ratesBps, [t]: Math.round(Number(e.target.value) * 100) } })} /></Field>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="Hold days" htmlFor="hd"><Input id="hd" type="number" min={7} value={f.holdDays} onChange={(e) => setF({ ...f, holdDays: num(e.target.value) })} /></Field>
            <Field label="TDS %" htmlFor="tds"><Input id="tds" type="number" step="0.5" value={f.tdsBps / 100} onChange={(e) => setF({ ...f, tdsBps: Math.round(Number(e.target.value) * 100) })} /></Field>
            <Field label="Min payout ₹" htmlFor="mp"><Input id="mp" type="number" value={f.minPayoutPaise / 100} onChange={(e) => setF({ ...f, minPayoutPaise: num(e.target.value) * 100 })} /></Field>
            <Field label="Link remembered (days)" htmlFor="ad"><Input id="ad" type="number" value={f.attributionDays} onChange={(e) => setF({ ...f, attributionDays: num(e.target.value) })} /></Field>
          </div>
          {save.error && <Notice tone="danger">{(save.error as Error).message}</Notice>}
          {save.isSuccess && <Notice tone="success">Saved.</Notice>}
          <Button type="submit" loading={save.isPending}>Save settings</Button>
        </form>
      </CardBody>
    </Card>
  );
}

export default function AdminAgentsPage() {
  const qc = useQueryClient();
  const [status, setStatus] = useState('PENDING');
  const [open, setOpen] = useState<Row | null>(null);
  const [act, setAct] = useState<{ a: Row; d: Decision } | null>(null);
  const [note, setNote] = useState('');
  const [rate, setRate] = useState('');
  const q = useQuery({ queryKey: ['admin', 'agents', status], queryFn: () => api<ListResp>(`/admin/agents${status === 'ALL' ? '' : `?status=${status}`}`) });
  const review = useMutation({
    mutationFn: () => api(`/admin/agents/${act!.a.id}/review`, { body: { decision: act!.d, note, ...(act!.d === 'APPROVE' && rate ? { commissionBps: Math.round(Number(rate) * 100) } : {}) } }),
    onSuccess: () => { setAct(null); setNote(''); setRate(''); qc.invalidateQueries({ queryKey: ['admin', 'agents'] }); },
  });
  const c = q.data?.counts ?? {};
  const sumOf = (k: keyof Totals) => (q.data?.items ?? []).reduce((t, r) => t + (r.totals[k]?.amountPaise ?? 0), 0);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Membership" title="Sales partners" description="Agents and marketing partners who sell HNW cards. Single level: commission is paid only on a partner's own sales." />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Waiting for review" value={c.PENDING ?? 0} tone={(c.PENDING ?? 0) > 0 ? 'alert' : 'default'} />
        <Stat label="Active partners" value={c.ACTIVE ?? 0} accent="green" />
        <Stat label="On hold (this view)" value={formatINR(sumOf('HELD'))} accent="gold" />
        <Stat label="Ready to pay (this view)" value={formatINR(sumOf('APPROVED'))} accent="orange" />
      </div>
      <Tabs value={status} onChange={setStatus} items={[{ value: 'PENDING', label: 'To review', count: c.PENDING }, { value: 'ACTIVE', label: 'Active', count: c.ACTIVE }, { value: 'SUSPENDED', label: 'Suspended', count: c.SUSPENDED }, { value: 'REJECTED', label: 'Not approved', count: c.REJECTED }, { value: 'ALL', label: 'All' }]} />
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} /> : !q.data!.items.length ? <EmptyState icon={<Handshake className="h-8 w-8" />} title="No partners here" /> : (
        <Card><CardBody className="overflow-x-auto p-0">
          <Table head={['Partner', 'Code', 'Rate', 'Earned', 'Status', '']}>
            {q.data!.items.map((a) => (
              <tr key={a.id}>
                <Td><button className="text-left font-medium text-navy hover:underline" onClick={() => setOpen(a)}>{a.businessName ?? a.displayName}</button>{a.isDemo && <Badge className="ml-1">Sample</Badge>}<span className="block text-xs text-slate-500">{AGENT_KIND_LABELS[a.kind as keyof typeof AGENT_KIND_LABELS]} · {a.city} · applied {fmtDate(a.createdAt)}</span></Td>
                <Td className="font-mono text-xs">{a.code}</Td>
                <Td>{a.commissionBps != null ? pct(a.commissionBps) : 'Standard'}</Td>
                <Td className="tabular-nums">{formatINR((a.totals.APPROVED?.amountPaise ?? 0) + (a.totals.PAID?.amountPaise ?? 0) + (a.totals.HELD?.amountPaise ?? 0))}</Td>
                <Td><AgentStatusBadge status={a.status} /></Td>
                <Td><div className="flex flex-wrap gap-2">{DECISIONS[a.status].map((d) => <Button key={d} size="sm" variant={d === 'APPROVE' || d === 'REINSTATE' ? 'accent' : 'ghost'} onClick={() => setAct({ a, d })}>{LABEL[d]}</Button>)}<Button size="sm" variant="secondary" onClick={() => setOpen(a)}>Details</Button></div></Td>
              </tr>
            ))}
          </Table>
        </CardBody></Card>
      )}
      {q.data && <SettingsCard key={JSON.stringify(q.data.settings)} s={q.data.settings} />}
      {open && <AgentDetail a={open} onClose={() => setOpen(null)} />}
      <Modal open={!!act} onClose={() => setAct(null)} title={act ? `${LABEL[act.d]} ${act.a.businessName ?? act.a.displayName}` : ''}
        footer={<><Button variant="ghost" onClick={() => setAct(null)}>Cancel</Button><Button variant={act?.d === 'REJECT' || act?.d === 'SUSPEND' ? 'danger' : 'accent'} loading={review.isPending} disabled={note.trim().length < 3} onClick={() => review.mutate()}>{act ? LABEL[act.d] : ''}</Button></>}>
        <div className="space-y-3">
          {act?.d === 'APPROVE' && <Field label="Agreed rate % (optional)" htmlFor="rate" hint="Leave blank to use the standard rate per card."><Input id="rate" type="number" step="0.5" min={0} max={30} value={rate} onChange={(e) => setRate(e.target.value)} /></Field>}
          <Field label="Note (shown to the partner)" htmlFor="rn" required><Textarea id="rn" rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          {review.error && <Notice tone="danger">{(review.error as Error).message}</Notice>}
        </div>
      </Modal>
    </div>
  );
}
