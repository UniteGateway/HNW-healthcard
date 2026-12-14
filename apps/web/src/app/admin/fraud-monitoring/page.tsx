'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldAlert } from 'lucide-react';
import { Badge, Button, EmptyState, ErrorState, Field, LoadingBlock, Modal, Notice, PageHeader, Select, Stat, Tabs, Textarea } from '@hnw/ui';
import { FRAUD_RULES } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDateTime, humanize } from '@/lib/format';

interface Signal {
  fingerprint: string; rule: string; title: string; severity: 'low' | 'medium' | 'high';
  subject: { type: string; id: string | null; label: string; href: string | null };
  count: number; threshold: number; windowHours: number; lastAt: string; evidence: string; state: 'OPEN' | 'REVIEWED';
  review: { outcome: string; note: string; reviewer: string; at: string } | null;
}
const SEV = { high: 'danger', medium: 'warning', low: 'neutral' } as const;
const OUTCOME: Record<string, string> = { NO_ISSUE: 'No issue found', ACTION_TAKEN: 'Action taken', WATCHING: 'Keep watching' };
const win = (h: number) => (h % 24 === 0 ? `${h / 24} day${h === 24 ? '' : 's'}` : `${h} hours`);

function ReviewButton({ s }: { s: Signal }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState('NO_ISSUE');
  const [note, setNote] = useState('');
  const m = useMutation({ mutationFn: () => api('/admin/fraud/review', { body: { fingerprint: s.fingerprint, outcome, note } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'fraud'] }); setOpen(false); setNote(''); } });
  return (
    <>
      <Button size="sm" variant={s.state === 'OPEN' ? 'accent' : 'secondary'} onClick={() => setOpen(true)}>{s.state === 'OPEN' ? 'Review' : 'Review again'}</Button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Review: ${s.title}`}>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
          <p className="text-sm text-slate-600">{s.subject.label} · {s.evidence}</p>
          <Field label="Outcome" htmlFor="fr-out"><Select id="fr-out" value={outcome} onChange={(e) => setOutcome(e.target.value)}>{Object.entries(OUTCOME).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="What you checked and why (kept in the audit log)" htmlFor="fr-note" required><Textarea id="fr-note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
          <div className="flex gap-2"><Button type="submit" variant="accent" loading={m.isPending} disabled={note.trim().length < 5}>Save review</Button><Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button></div>
        </form>
      </Modal>
    </>
  );
}

export default function FraudMonitoring() {
  const [tab, setTab] = useState<'OPEN' | 'REVIEWED'>('OPEN');
  const q = useQuery({ queryKey: ['admin', 'fraud'], queryFn: () => api<Signal[]>('/admin/fraud') });
  const rows = (q.data ?? []).filter((s) => s.state === tab);
  const open = (q.data ?? []).filter((s) => s.state === 'OPEN');
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="HNW administration · trust & safety" title="Fraud monitoring" description="Unusual patterns found in recent activity. A signal is a prompt for a person to look; it never blocks an account by itself." />
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Open signals" value={open.length} tone={open.length ? 'alert' : 'default'} icon={<ShieldAlert />} />
        <Stat label="High severity open" value={open.filter((s) => s.severity === 'high').length} accent="orange" />
        <Stat label="Reviewed" value={(q.data ?? []).length - open.length} accent="green" />
      </div>
      <Tabs value={tab} onChange={setTab} items={[{ value: 'OPEN', label: 'Open', count: open.length }, { value: 'REVIEWED', label: 'Reviewed', count: (q.data ?? []).length - open.length }]} />
      {q.isLoading ? <LoadingBlock rows={5} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !rows.length ? (
        <EmptyState title={tab === 'OPEN' ? 'No open signals' : 'Nothing reviewed yet'} description={tab === 'OPEN' ? 'Nothing in recent activity crosses a rule threshold.' : 'Reviewed signals appear here until new activity reopens them.'} />
      ) : (
        <ul className="space-y-3">
          {rows.map((s) => (
            <li key={s.fingerprint} className="rounded-2xl bg-white p-5 shadow-card ring-1 ring-navy-100/60">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2"><Badge tone={SEV[s.severity]}>{humanize(s.severity)} severity</Badge><h3 className="font-semibold text-navy">{s.title}</h3></div>
                  <p className="mt-1 text-sm text-slate-700">{s.subject.href ? <Link href={s.subject.href} className="font-medium text-navy hover:underline">{s.subject.label}</Link> : <span className="font-medium">{s.subject.label}</span>} · {s.evidence}</p>
                  <p className="mt-1 text-xs text-slate-500">{s.count} in {win(s.windowHours)} (threshold {s.threshold}) · latest {fmtDateTime(s.lastAt)}</p>
                  {s.review && <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600"><span className="font-medium">{OUTCOME[s.review.outcome] ?? s.review.outcome}</span> by {s.review.reviewer}, {fmtDateTime(s.review.at)}: “{s.review.note}”{s.state === 'OPEN' && ' · reopened by newer activity'}</p>}
                </div>
                <ReviewButton s={s} />
              </div>
            </li>
          ))}
        </ul>
      )}
      <details className="rounded-2xl bg-white p-5 text-sm ring-1 ring-navy-100/60">
        <summary className="cursor-pointer font-medium text-navy">The rules</summary>
        <ul className="mt-3 space-y-1 text-slate-600">{Object.values(FRAUD_RULES).map((r) => <li key={r.key}>{r.title}: {r.threshold} or more in {win(r.windowHours)} · {r.severity}</li>)}</ul>
      </details>
    </div>
  );
}
