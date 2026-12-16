'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Megaphone, Plus } from 'lucide-react';
import { Badge, Button, Card, CardBody, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Notice, PageHeader, Select, Tabs, Textarea } from '@hnw/ui';
import { MART_CATEGORIES, REWARD_CAMPAIGN_KIND_LABEL, REWARD_CAMPAIGN_KINDS, campaignHeadline, rewardCampaignSchema, type RewardCampaignKind } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDate, formatINR } from '@/lib/format';
import type { RewardCampaignView } from '@/lib/rewards';
import { useCan } from '@/components/admin-ui';
import { Meter } from '@/components/rewards-ui';

type Row = RewardCampaignView & { committedPaise: number; launchedAt: string | null; endedAt: string | null; rewards: number; rewardedPaise: number; enrollments: number; launchProblems: string[] };
const STATUS_TONE: Record<string, 'success' | 'warning' | 'neutral' | 'info'> = { ACTIVE: 'success', PAUSED: 'warning', ENDED: 'neutral', DRAFT: 'info' };
const day = (d: string) => d.slice(0, 10);
const rupees = (p?: number | null) => (p ? String(p / 100) : '');

const blank = () => ({ name: '', kind: 'REFERRAL_BONUS' as RewardCampaignKind, summary: '', termsText: '', startsAt: day(new Date().toISOString()), endsAt: day(new Date(Date.now() + 60 * 86_400_000).toISOString()), budget: '', cap: '', referrer: '', referee: '', pct: '', required: '', windowDays: '', holdDays: '14', category: '' });
type Form = ReturnType<typeof blank>;

function CampaignForm({ row, onClose }: { row: Row | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState<Form>(() => row ? { name: row.name, kind: row.kind, summary: row.summary, termsText: row.termsText, startsAt: day(row.startsAt), endsAt: day(row.endsAt), budget: rupees(row.budgetPaise), cap: rupees(row.perMemberCapPaise), referrer: rupees(row.referrerBonusPaise), referee: rupees(row.refereeBonusPaise), pct: row.cashbackBps ? String(row.cashbackBps / 100) : '', required: row.requiredReferrals ? String(row.requiredReferrals) : '', windowDays: row.windowDays ? String(row.windowDays) : '', holdDays: String(row.holdDays), category: row.category ?? '' } : blank());
  const [err, setErr] = useState<string | null>(null);
  const live = !!row && row.status !== 'DRAFT';
  const p = (v: string) => (v ? Math.round(Number(v) * 100) : null);
  const body = () => ({
    name: f.name, kind: f.kind, summary: f.summary, termsText: f.termsText, startsAt: `${f.startsAt}T00:00:00+05:30`, endsAt: `${f.endsAt}T23:59:59+05:30`,
    budgetPaise: p(f.budget) ?? 0, perMemberCapPaise: p(f.cap) ?? 0, referrerBonusPaise: f.kind === 'REFERRAL_BONUS' ? p(f.referrer) : null, refereeBonusPaise: f.kind === 'REFERRAL_BONUS' ? p(f.referee) : null,
    cashbackBps: f.kind !== 'REFERRAL_BONUS' ? p(f.pct) : null, requiredReferrals: f.kind === 'REFERRAL_UNLOCK' && f.required ? Number(f.required) : null, windowDays: f.kind === 'REFERRAL_UNLOCK' && f.windowDays ? Number(f.windowDays) : null,
    holdDays: Number(f.holdDays), category: f.kind !== 'REFERRAL_BONUS' ? f.category || null : null,
  });
  const m = useMutation({ mutationFn: (b: unknown) => api(row ? `/admin/campaigns/${row.id}` : '/admin/campaigns', { method: row ? 'PUT' : 'POST', body: b }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'campaigns'] }); onClose(); } });
  const save = () => {
    const r = rewardCampaignSchema.safeParse(body());
    if (!r.success) { setErr(`${r.error.issues[0].path.join('.')}: ${r.error.issues[0].message}`); return; }
    setErr(null);
    m.mutate(body());
  };
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const preview = (() => { const b = body(); try { return campaignHeadline({ ...b, perMemberCapPaise: b.perMemberCapPaise }); } catch { return ''; } })();
  return (
    <Modal open onClose={onClose} title={row ? `Edit ${row.name}` : 'New campaign'} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="accent" loading={m.isPending} onClick={save}>{row ? 'Save' : 'Save as draft'}</Button></>}>
      <div className="max-h-[65vh] space-y-3 overflow-y-auto pr-1 text-sm">
        {live && <Notice tone="info">This campaign is live, so its terms are locked. You can rename it, raise the budget or extend the end date.</Notice>}
        <Field label="Name" htmlFor="cn" required><Input id="cn" value={f.name} onChange={set('name')} /></Field>
        <Field label="Type" htmlFor="ck"><Select id="ck" value={f.kind} disabled={live} onChange={set('kind')}>{REWARD_CAMPAIGN_KINDS.map((k) => <option key={k} value={k}>{REWARD_CAMPAIGN_KIND_LABEL[k]}</option>)}</Select></Field>
        <Field label="Short summary" htmlFor="cs" required><Input id="cs" value={f.summary} maxLength={200} onChange={set('summary')} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Starts" htmlFor="c1"><Input id="c1" type="date" disabled={live} value={f.startsAt} onChange={set('startsAt')} /></Field>
          <Field label="Ends" htmlFor="c2"><Input id="c2" type="date" value={f.endsAt} onChange={set('endsAt')} /></Field>
          <Field label="Total budget (₹)" htmlFor="cb" required><Input id="cb" type="number" min={1} value={f.budget} onChange={set('budget')} /></Field>
          <Field label="Cap per member (₹)" htmlFor="cc" required><Input id="cc" type="number" min={1} disabled={live} value={f.cap} onChange={set('cap')} /></Field>
          {f.kind === 'REFERRAL_BONUS' ? (<>
            <Field label="Referrer gets (₹)" htmlFor="cr" required><Input id="cr" type="number" min={1} disabled={live} value={f.referrer} onChange={set('referrer')} /></Field>
            <Field label="New member gets (₹)" htmlFor="ce"><Input id="ce" type="number" min={0} disabled={live} value={f.referee} onChange={set('referee')} /></Field>
          </>) : (<>
            <Field label="Cashback %" htmlFor="cp" required><Input id="cp" type="number" min={0.5} max={100} step={0.5} disabled={live} value={f.pct} onChange={set('pct')} /></Field>
            <Field label="HNWmart category" htmlFor="cg" hint="Blank = all"><Select id="cg" disabled={live} value={f.category} onChange={set('category')}><option value="">All categories</option>{MART_CATEGORIES.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}</Select></Field>
          </>)}
          {f.kind === 'REFERRAL_UNLOCK' && (<>
            <Field label="Friends needed" htmlFor="cq" required><Input id="cq" type="number" min={1} max={20} disabled={live} value={f.required} onChange={set('required')} /></Field>
            <Field label="Days to reach it" htmlFor="cw" required><Input id="cw" type="number" min={1} max={90} disabled={live} value={f.windowDays} onChange={set('windowDays')} /></Field>
          </>)}
          {f.kind === 'REFERRAL_BONUS' && <Field label="Hold days" htmlFor="ch" hint="At least 7 (refund period)"><Input id="ch" type="number" min={7} max={60} disabled={live} value={f.holdDays} onChange={set('holdDays')} /></Field>}
        </div>
        <Field label="Full terms shown to members" htmlFor="ct" hint="Say who pays for rewards, the caps, the hold, what doesn’t count and that rewards stop when the budget is used." required><Textarea id="ct" rows={6} disabled={live} value={f.termsText} onChange={set('termsText')} /></Field>
        {preview && <p className="rounded-xl bg-navy-50 p-3 text-navy"><strong>Members will see:</strong> {preview}</p>}
        {(err || m.error) && <Notice tone="danger">{err ?? (m.error as Error).message}</Notice>}
      </div>
    </Modal>
  );
}

export default function AdminCampaigns() {
  const qc = useQueryClient();
  const allowed = useCan('rewards.manage');
  const [tab, setTab] = useState('ACTIVE');
  const [edit, setEdit] = useState<Row | 'new' | null>(null);
  const q = useQuery({ queryKey: ['admin', 'campaigns'], queryFn: () => api<Row[]>('/admin/campaigns'), enabled: allowed });
  const st = useMutation({ mutationFn: ({ id, status }: { id: string; status: string }) => api(`/admin/campaigns/${id}/status`, { body: { status } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'campaigns'] }) });
  if (!allowed) return <Notice tone="warning">Platform administrators only.</Notice>;
  const rows = (q.data ?? []).filter((r) => r.status === tab);
  const count = (s: string) => (q.data ?? []).filter((r) => r.status === s).length;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Rewards" title="Campaigns" description="Every campaign needs a budget, a cap per member, dates and full terms before it can launch. Live terms are locked." actions={<Button variant="accent" onClick={() => setEdit('new')}><Plus className="h-4 w-4" aria-hidden /> New campaign</Button>} />
      <Notice tone="warning" title="Before real money">Rewards are a marketing cost funded by HNW. Campaign wording, tax (TDS under section 194R) and consumer-protection rules should be reviewed by HNW’s legal and tax advisers before real payouts.</Notice>
      <Tabs value={tab} onChange={setTab} items={['ACTIVE', 'DRAFT', 'PAUSED', 'ENDED'].map((s) => ({ value: s, label: s === 'ACTIVE' ? 'Live' : s[0] + s.slice(1).toLowerCase(), count: count(s) }))} />
      {st.error && <Notice tone="danger">{(st.error as Error).message}</Notice>}
      {q.isLoading ? <LoadingBlock rows={3} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !rows.length ? <EmptyState icon={<Megaphone className="h-8 w-8" />} title="No campaigns here" /> : (
        <div className="grid gap-4 lg:grid-cols-2">{rows.map((c) => (
          <Card key={c.id}><CardBody className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div><p className="text-xs text-slate-500">{c.code} · {REWARD_CAMPAIGN_KIND_LABEL[c.kind]}</p><h3 className="text-lg font-semibold text-navy">{c.name}</h3><p className="text-sm text-slate-600">{c.headline}</p></div>
              <div className="flex gap-1"><Badge tone={STATUS_TONE[c.status]}>{c.status === 'ACTIVE' ? 'Live' : c.status[0] + c.status.slice(1).toLowerCase()}</Badge>{c.isDemo && <Badge tone="neutral">Sample</Badge>}</div>
            </div>
            <Meter value={c.committedPaise} max={c.budgetPaise} label={`${formatINR(c.committedPaise)} of ${formatINR(c.budgetPaise)} committed`} tone="navy" suffix=" used" />
            <dl className="grid grid-cols-3 gap-2 text-sm">
              <div><dt className="text-xs text-slate-500">Dates</dt><dd>{fmtDate(c.startsAt)} – {fmtDate(c.endsAt)}</dd></div>
              <div><dt className="text-xs text-slate-500">Rewards</dt><dd>{c.rewards} · {formatINR(c.rewardedPaise)}</dd></div>
              <div><dt className="text-xs text-slate-500">{c.kind === 'REFERRAL_UNLOCK' ? 'Members joined' : 'Cap per member'}</dt><dd>{c.kind === 'REFERRAL_UNLOCK' ? c.enrollments : formatINR(c.perMemberCapPaise)}</dd></div>
            </dl>
            {c.status === 'DRAFT' && c.launchProblems.length > 0 && <Notice tone="warning" title="Can’t launch yet"><ul className="list-disc pl-4">{c.launchProblems.map((p) => <li key={p}>{p}</li>)}</ul></Notice>}
            <div className="flex flex-wrap gap-2">
              {c.status !== 'ENDED' && <Button size="sm" variant="secondary" onClick={() => setEdit(c)}>Edit</Button>}
              {(c.status === 'DRAFT' || c.status === 'PAUSED') && <Button size="sm" variant="accent" disabled={c.launchProblems.length > 0} loading={st.isPending} onClick={() => st.mutate({ id: c.id, status: 'ACTIVE' })}>{c.status === 'DRAFT' ? 'Launch' : 'Resume'}</Button>}
              {c.status === 'ACTIVE' && <Button size="sm" variant="ghost" onClick={() => st.mutate({ id: c.id, status: 'PAUSED' })}>Pause</Button>}
              {c.status !== 'ENDED' && c.status !== 'DRAFT' && <Button size="sm" variant="ghost" onClick={() => { if (window.confirm('End this campaign? Rewards already earned are kept; no new ones are added.')) st.mutate({ id: c.id, status: 'ENDED' }); }}>End</Button>}
            </div>
          </CardBody></Card>
        ))}</div>
      )}
      {edit && <CampaignForm row={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </div>
  );
}
