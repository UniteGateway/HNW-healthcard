'use client';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircleQuestion, UserRound } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, LoadingBlock, Notice, Select, Textarea } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDateTime } from '@/lib/format';
import { useMyOrders, type Question, type Store } from '@/lib/pharmacy';
import { PharmacyShell } from '@/components/pharmacy-ui';

function Ask() {
  const qc = useQueryClient();
  const sp = useSearchParams();
  const stores = useQuery({ queryKey: ['pharmacy', 'stores', ''], queryFn: () => api<Store[]>('/pharmacy/stores') });
  const orders = useMyOrders(true);
  const recent = orders.data?.[0]?.org.id;
  const [orgId, setOrgId] = useState(sp.get('org') ?? '');
  const [question, setQuestion] = useState('');
  const chosen = orgId || recent || '';
  const m = useMutation({ mutationFn: () => api('/pharmacy/questions', { body: { orgId: chosen, question } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['pharmacy', 'questions'] }); setQuestion(''); } });
  return (
    <Card>
      <CardHeader title="Ask a pharmacist" description="About doses, timing, food, storage, side effects or brands. Answered by the pharmacy’s registered pharmacist." />
      <CardBody className="space-y-4">
        <Field label="Pharmacy" htmlFor="po" required><Select id="po" value={chosen} onChange={(e) => setOrgId(e.target.value)}><option value="">Choose…</option>{(stores.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.displayName}, {s.city}</option>)}</Select></Field>
        <Field label="Your question" htmlFor="pq" required hint="At least 10 characters. Encrypted, seen only by that pharmacy."><Textarea id="pq" rows={4} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="e.g. Can I take this with my blood-pressure tablet?" /></Field>
        {m.isSuccess && <Notice tone="success">Sent. You’ll be notified when the pharmacist replies.</Notice>}
        {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
        <Button variant="accent" disabled={!chosen || question.trim().length < 10} loading={m.isPending} onClick={() => m.mutate()}>Send question</Button>
      </CardBody>
    </Card>
  );
}

function Mine() {
  const q = useQuery({ queryKey: ['pharmacy', 'questions'], queryFn: () => api<Question[]>('/pharmacy/questions') });
  if (q.isLoading) return <LoadingBlock rows={3} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data!.length) return <EmptyState icon={<MessageCircleQuestion className="h-8 w-8" />} title="No questions yet" />;
  return (
    <div className="space-y-3">
      {q.data!.map((x) => (
        <div key={x.id} className="rounded-3xl bg-white p-5 shadow-card ring-1 ring-navy-100/60">
          <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm text-slate-500">{x.org.displayName}{x.medicine ? ` · ${x.medicine.name} ${x.medicine.strength}` : ''} · {fmtDateTime(x.createdAt)}</span>{x.answer ? <Badge tone="success">Answered</Badge> : <Badge tone="warning">Waiting</Badge>}</div>
          <p className="mt-2 text-navy">{x.question}</p>
          {x.answer && <div className="mt-3 flex gap-3 rounded-2xl bg-emerald-50 p-4"><UserRound className="h-5 w-5 shrink-0 text-emerald-700" /><div><p className="text-sm text-slate-800">{x.answer.text}</p><p className="mt-1 text-xs text-slate-500">{x.answer.by}, registered pharmacist{x.answeredAt ? ` · ${fmtDateTime(x.answeredAt)}` : ''}</p></div></div>}
        </div>
      ))}
    </div>
  );
}
export default function PharmacistRequest() {
  return (
    <PharmacyShell title="Ask a pharmacist">
      <RequireAuth>{() => <Suspense fallback={<LoadingBlock rows={3} />}><div className="grid gap-6 lg:grid-cols-[400px_1fr] [&>*]:min-w-0"><div className="space-y-4"><Ask /><Notice tone="warning">A pharmacist can explain how to take a medicine, but can’t diagnose or change your treatment. For new symptoms, consult a doctor. In an emergency call 112 or 108.</Notice></div><Mine /></div></Suspense>}</RequireAuth>
    </PharmacyShell>
  );
}
