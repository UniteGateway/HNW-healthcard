'use client';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Notice, Select, Textarea } from '@hnw/ui';
import { DISPUTE_TOPIC_LABEL, DISPUTE_TOPICS, rewardDisputeSchema } from '@hnw/validation';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import type { DisputeRow } from '@/lib/rewards';
import { RewardsShell } from '@/components/rewards-ui';

function Inner() {
  const qc = useQueryClient();
  const ref = useSearchParams().get('ref') ?? '';
  const q = useQuery({ queryKey: ['rewards', 'disputes'], queryFn: () => api<DisputeRow[]>('/rewards/disputes') });
  const [f, setF] = useState({ topic: ref ? 'WRONG_AMOUNT' : 'MISSING_REFERRAL', reference: ref, details: '' });
  const [err, setErr] = useState<string | null>(null);
  const m = useMutation({ mutationFn: (b: unknown) => api('/rewards/disputes', { body: b }), onSuccess: () => { setF({ topic: 'MISSING_REFERRAL', reference: '', details: '' }); qc.invalidateQueries({ queryKey: ['rewards', 'disputes'] }); } });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const r = rewardDisputeSchema.safeParse(f);
    if (!r.success) { setErr(r.error.issues[0].message); return; }
    setErr(null);
    m.mutate(r.data);
  };
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1.2fr]">
      <Card>
        <CardHeader title="Raise a dispute" description="Tell us what’s missing or wrong. A person at HNW reviews every dispute." />
        <CardBody>
          <form onSubmit={submit} className="space-y-4" noValidate>
            <Field label="What’s it about?" htmlFor="topic"><Select id="topic" value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })}>{DISPUTE_TOPICS.map((t) => <option key={t} value={t}>{DISPUTE_TOPIC_LABEL[t]}</option>)}</Select></Field>
            <Field label="Reference (optional)" htmlFor="ref" hint="A reward code, order number or your friend’s first name."><Input id="ref" value={f.reference} maxLength={60} onChange={(e) => setF({ ...f, reference: e.target.value })} /></Field>
            <Field label="Details" htmlFor="details" required><Textarea id="details" rows={4} maxLength={1000} value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} /></Field>
            {(err || m.error) && <Notice tone="danger">{err ?? (m.error as Error).message}</Notice>}
            {m.isSuccess && <Notice tone="success">Thanks. We’ll reply here and send you a notification.</Notice>}
            <Button type="submit" variant="accent" loading={m.isPending}>Send</Button>
          </form>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Your disputes" />
        <CardBody>
          {q.isLoading ? <LoadingBlock rows={3} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.length ? <p className="text-sm text-slate-600">You haven’t raised any disputes.</p> : (
            <ul className="space-y-3">{q.data!.map((d) => (
              <li key={d.id} className="rounded-2xl bg-slate-50 p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-semibold text-navy">{DISPUTE_TOPIC_LABEL[d.topic as keyof typeof DISPUTE_TOPIC_LABEL] ?? d.topic}</span><Badge tone={d.status === 'OPEN' ? 'warning' : d.status === 'RESOLVED' ? 'success' : 'neutral'}>{d.status === 'OPEN' ? 'Open' : d.status === 'RESOLVED' ? 'Resolved' : 'Closed'}</Badge></div>
                <p className="mt-1 text-xs text-slate-500">{d.code} · {fmtDate(d.createdAt)}{d.reference ? ` · ${d.reference}` : ''}</p>
                <p className="mt-2 text-slate-700">{d.details}</p>
                {d.resolutionNote && <p className="mt-2 rounded-xl bg-white p-3 text-slate-700 ring-1 ring-slate-100"><span className="font-semibold text-navy">HNW:</span> {d.resolutionNote}</p>}
              </li>
            ))}</ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

export default function Disputes() {
  return <RewardsShell title="Rewards help and disputes" description="Missing referral, missing cashback or a withdrawal problem? Tell us."><RequireAuth>{() => <Suspense fallback={<LoadingBlock rows={3} />}><Inner /></Suspense>}</RequireAuth></RewardsShell>;
}
