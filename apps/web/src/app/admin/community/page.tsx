'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, CardBody, EmptyState, ErrorState, Field, LoadingBlock, Modal, Notice, PageHeader, Select, Tabs, Textarea } from '@hnw/ui';
import { REPORT_REASON_LABEL, SAFETY_CATEGORY_LABEL, SAFETY_STATUSES, type ReportReason, type SafetyCategory } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { ago, fmtDateTime } from '@/lib/format';

interface QItem { id: string; code: string; title: string; body: string; status: string; group: { name: string }; cureClaim: boolean; createdAt: string; anonymous: boolean; alias: string | null; reports: Array<{ reason: ReportReason; detail: string | null; createdAt: string }>; note: string | null }
interface Safety { id: string; code: string; category: SafetyCategory; status: string; createdAt: string; anonymous: boolean; details: string; where: string | null; updates: Array<{ at: string; status: string; note: string }> }

function Moderate({ item, onClose }: { item: QItem; onClose: () => void }) {
  const qc = useQueryClient();
  const [note, setNote] = useState('');
  const m = useMutation({ mutationFn: (action: string) => api(`/admin/community/posts/${item.id}/moderate`, { method: 'POST', body: { action, note } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'community'] }); onClose(); } });
  return (
    <Modal open onClose={onClose} title={`Review ${item.code}`} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="secondary" disabled={note.trim().length < 3} loading={m.isPending} onClick={() => m.mutate('RESTORE')}>Keep / restore</Button><Button variant="danger" disabled={note.trim().length < 3} loading={m.isPending} onClick={() => m.mutate('REMOVE')}>Remove</Button></>}>
      <div className="space-y-3">
        <p className="font-semibold text-navy">{item.title}</p>
        <p className="whitespace-pre-line rounded-xl bg-soft p-3 text-sm text-slate-700">{item.body}</p>
        <Field label="Note (sent to the author if removed)" htmlFor="n"><Textarea id="n" rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
      </div>
    </Modal>
  );
}

function Queue() {
  const [status, setStatus] = useState('OPEN');
  const q = useQuery({ queryKey: ['admin', 'community', status], queryFn: () => api<QItem[]>(`/admin/community/moderation?status=${status}`) });
  const [pick, setPick] = useState<QItem | null>(null);
  return (
    <div className="space-y-4">
      <Select aria-label="Queue" value={status} onChange={(e) => setStatus(e.target.value)} className="w-auto"><option value="OPEN">Needs review</option><option value="DONE">Removed</option></Select>
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.length ? <EmptyState title="Nothing to review" description="Reported, hidden and cure-claim posts appear here." /> : q.data!.map((i) => (
        <Card key={i.id}><CardBody className="space-y-2">
          <p className="flex flex-wrap items-center gap-2 text-xs text-slate-500"><span className="font-mono">{i.code}</span><Badge tone="info">{i.group.name}</Badge><Badge tone={i.status === 'HIDDEN' ? 'danger' : i.status === 'REMOVED' ? 'neutral' : 'warning'}>{i.status.toLowerCase()}</Badge>{i.cureClaim && <Badge tone="orange">Cure claim</Badge>}<span>{ago(i.createdAt)}</span>{i.anonymous && <span>by {i.alias} (anonymous)</span>}</p>
          <p className="font-semibold text-navy">{i.title}</p>
          <p className="line-clamp-3 text-sm text-slate-600">{i.body}</p>
          {i.reports.length > 0 && <ul className="space-y-1 text-sm">{i.reports.map((r, n) => <li key={n} className="text-slate-700"><Badge tone={r.reason === 'SELF_HARM' ? 'danger' : 'warning'}>{REPORT_REASON_LABEL[r.reason]}</Badge> {r.detail}</li>)}</ul>}
          {i.reports.some((r) => r.reason === 'SELF_HARM') && <Notice tone="danger">Someone may be at risk. Follow the self-harm protocol: reply with Tele-MANAS 14416 and 112, and escalate to the safety lead.</Notice>}
          {i.note && <p className="text-xs text-slate-500">Note: {i.note}</p>}
          {status === 'OPEN' && <Button size="sm" variant="primary" onClick={() => setPick(i)}>Review</Button>}
        </CardBody></Card>
      ))}
      {pick && <Moderate item={pick} onClose={() => setPick(null)} />}
    </div>
  );
}

function SafetyUpdate({ r, onClose }: { r: Safety; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ status: r.status === 'OPEN' ? 'REVIEWING' : r.status, note: '' });
  const m = useMutation({ mutationFn: () => api(`/admin/community/safety/${r.id}`, { method: 'POST', body: f }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'safety'] }); onClose(); } });
  return (
    <Modal open onClose={onClose} title={`Update ${r.code}`} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="accent" loading={m.isPending} disabled={f.note.trim().length < 3} onClick={() => m.mutate()}>Save</Button></>}>
      <div className="space-y-3">
        <Field label="Status" htmlFor="s"><Select id="s" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{SAFETY_STATUSES.map((s) => <option key={s} value={s}>{s.replace('_', ' ').toLowerCase()}</option>)}</Select></Field>
        <Field label={r.anonymous ? 'Note (internal — anonymous reporter)' : 'Note (the reporter sees this)'} htmlFor="n"><Textarea id="n" rows={3} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        {r.category === 'CHILD_SAFETY' && <Notice tone="warning">Child-safety reports can only be closed after you record the referral to Childline 1098, the police or the Child Welfare Committee.</Notice>}
        {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
      </div>
    </Modal>
  );
}

function SafetyList() {
  const [status, setStatus] = useState('');
  const q = useQuery({ queryKey: ['admin', 'safety', status], queryFn: () => api<Safety[]>(`/admin/community/safety${status ? `?status=${status}` : ''}`) });
  const [pick, setPick] = useState<Safety | null>(null);
  return (
    <div className="space-y-4">
      <Notice tone="info">Report details are encrypted. Opening this list is recorded in the audit log.</Notice>
      <Select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className="w-auto"><option value="">Open and reviewing</option>{SAFETY_STATUSES.map((s) => <option key={s} value={s}>{s.replace('_', ' ').toLowerCase()}</option>)}</Select>
      {q.isLoading ? <LoadingBlock rows={3} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.length ? <EmptyState title="No reports" /> : q.data!.map((r) => (
        <Card key={r.id} className={r.category === 'CHILD_SAFETY' ? 'border-l-4 border-l-rose-500' : ''}><CardBody className="space-y-2">
          <p className="flex flex-wrap items-center gap-2 text-xs text-slate-500"><span className="font-mono font-semibold text-navy">{r.code}</span><Badge tone={r.category === 'CHILD_SAFETY' ? 'danger' : 'warning'}>{SAFETY_CATEGORY_LABEL[r.category]}</Badge><Badge tone="neutral">{r.status.replace('_', ' ').toLowerCase()}</Badge><span>{fmtDateTime(r.createdAt)}</span>{r.anonymous && <span>Anonymous</span>}</p>
          <p className="text-sm text-slate-700">{r.details}</p>
          {r.where && <p className="text-xs text-slate-500">Where: {r.where}</p>}
          {r.updates.map((u) => <p key={u.at} className="border-l-2 border-navy-100 pl-2 text-xs text-slate-600">{fmtDateTime(u.at)} · {u.status.toLowerCase()} — {u.note}</p>)}
          {r.status !== 'CLOSED' && <Button size="sm" variant="primary" onClick={() => setPick(r)}>Update</Button>}
        </CardBody></Card>
      ))}
      {pick && <SafetyUpdate r={pick} onClose={() => setPick(null)} />}
    </div>
  );
}

export default function AdminCommunity() {
  const [tab, setTab] = useState('queue');
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Trust & safety" title="Community moderation" description="Reported posts, cure claims and safety reports. Three reports — or one self-harm report — hide a post until reviewed." />
      <Tabs value={tab} onChange={setTab} items={[{ value: 'queue', label: 'Posts' }, { value: 'safety', label: 'Safety reports' }]} />
      {tab === 'queue' ? <Queue /> : <SafetyList />}
    </div>
  );
}
