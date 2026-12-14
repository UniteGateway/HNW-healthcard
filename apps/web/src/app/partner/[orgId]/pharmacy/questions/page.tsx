'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, EmptyState, ErrorState, LoadingBlock, Notice, PageHeader, Textarea } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useOrg } from '../../org-context';
import { PharmacyTabs, useOverview } from '../shared';

type Q = { id: string; member: string; medicine: { name: string; strength: string } | null; question: string; answer: { text: string; by: string } | null; createdAt: string; answeredAt: string | null };

function Answer({ id }: { id: string }) {
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const m = useMutation({ mutationFn: () => api(`/pharmacy/staff/questions/${id}/answer`, { body: { answer: text } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['pharmacy-ws'] }) });
  return (
    <div className="mt-3 space-y-2">
      <Textarea aria-label="Your answer" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Answer clearly. Suggest seeing a doctor if symptoms are new or serious." />
      {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
      <Button size="sm" variant="accent" disabled={text.trim().length < 5} loading={m.isPending} onClick={() => m.mutate()}>Send answer</Button>
    </div>
  );
}

export default function Questions() {
  const { org } = useOrg();
  const ov = useOverview(org.id).data;
  const q = useQuery({ queryKey: ['pharmacy-ws', org.id, 'questions'], queryFn: () => api<Q[]>(`/orgs/${org.id}/pharmacy/questions`) });
  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Pharmacy" title="Member questions" description="Questions about how to take, store or combine medicines. Only your registered pharmacist can answer. Members’ names are shortened." />
      <PharmacyTabs orgId={org.id} />
      {ov && !ov.iAmPharmacist && <Notice tone="info">Only your registered pharmacist can answer, signed in with their own account.</Notice>}
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} /> : !q.data!.length ? <EmptyState title="No questions" /> : (
        <div className="space-y-3">
          {q.data!.map((x) => (
            <div key={x.id} className="rounded-3xl bg-white p-5 shadow-card ring-1 ring-navy-100/60">
              <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm text-slate-500">{x.member}{x.medicine ? ` · ${x.medicine.name} ${x.medicine.strength}` : ''} · {fmtDateTime(x.createdAt)}</span>{x.answer ? <Badge tone="success">Answered</Badge> : <Badge tone="warning">Waiting</Badge>}</div>
              <p className="mt-2 text-navy">{x.question}</p>
              {x.answer ? <p className="mt-2 rounded-2xl bg-emerald-50 p-3 text-sm text-slate-800">{x.answer.text} <span className="block text-xs text-slate-500">— {x.answer.by}</span></p> : ov?.iAmPharmacist && <Answer id={x.id} />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
