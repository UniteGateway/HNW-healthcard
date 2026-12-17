'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Notice, PageHeader, Select, Table, Td, Textarea } from '@hnw/ui';
import { CHALLENGE_METRICS, CHALLENGE_METRIC_LABEL, type ChallengeMetric } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/format';

interface Row { id: string; title: string; metric: ChallengeMetric; target: number; startsOn: string; endsOn: string; status: string; isDemo: boolean; _count: { participants: number } }

export default function AdminWellness() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['admin', 'challenges'], queryFn: () => api<Row[]>('/admin/wellness/challenges') });
  const [f, setF] = useState({ title: '', description: '', metric: 'ACTIVE_MINUTES', target: '150', startsOn: '', endsOn: '' });
  const add = useMutation({ mutationFn: () => api('/admin/wellness/challenges', { method: 'POST', body: { ...f, target: Number(f.target) } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'challenges'] }); setF({ ...f, title: '', description: '' }); } });
  const st = useMutation({ mutationFn: ({ id, status }: { id: string; status: string }) => api(`/admin/wellness/challenges/${id}/status`, { method: 'POST', body: { status } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'challenges'] }) });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Wellness" title="Wellness challenges" description="Challenges award badges only — no cash, prizes or public leaderboards." />
      <Card><CardHeader title="New challenge" /><CardBody>
        <form onSubmit={(e) => { e.preventDefault(); add.mutate(); }} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Title" htmlFor="t"><Input id="t" value={f.title} onChange={set('title')} required /></Field>
          <Field label="Measure" htmlFor="m"><Select id="m" value={f.metric} onChange={set('metric')}>{CHALLENGE_METRICS.map((m) => <option key={m} value={m}>{CHALLENGE_METRIC_LABEL[m]}</option>)}</Select></Field>
          <Field label="Target" htmlFor="tg"><Input id="tg" type="number" min={1} value={f.target} onChange={set('target')} required /></Field>
          <Field label="Starts" htmlFor="s"><Input id="s" type="date" value={f.startsOn} onChange={set('startsOn')} required /></Field>
          <Field label="Ends" htmlFor="e"><Input id="e" type="date" value={f.endsOn} onChange={set('endsOn')} required /></Field>
          <Field label="Description" htmlFor="d" className="sm:col-span-2 lg:col-span-3"><Textarea id="d" rows={2} value={f.description} onChange={set('description')} required /></Field>
          <div><Button type="submit" variant="accent" loading={add.isPending}>Create</Button></div>
        </form>
        {add.error && <Notice tone="danger" className="mt-3">{(add.error as ApiError).message}</Notice>}
      </CardBody></Card>
      {q.isLoading ? <LoadingBlock rows={3} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (
        <Card><CardBody>
          <Table head={['Challenge', 'Target', 'Dates', 'Joined', 'Status', '']}>
            {q.data!.map((c) => <tr key={c.id}><Td><p className="font-medium text-navy">{c.title}</p>{c.isDemo && <Badge tone="neutral">Sample</Badge>}</Td><Td>{c.target.toLocaleString('en-IN')} {CHALLENGE_METRIC_LABEL[c.metric]}</Td><Td>{fmtDate(c.startsOn)} – {fmtDate(c.endsOn)}</Td><Td>{c._count.participants}</Td><Td><Badge tone={c.status === 'ACTIVE' ? 'success' : 'neutral'}>{c.status.toLowerCase()}</Badge></Td><Td><Button size="sm" variant="ghost" onClick={() => st.mutate({ id: c.id, status: c.status === 'ACTIVE' ? 'ENDED' : 'ACTIVE' })}>{c.status === 'ACTIVE' ? 'End' : 'Reopen'}</Button></Td></tr>)}
          </Table>
        </CardBody></Card>
      )}
    </div>
  );
}
