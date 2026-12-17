'use client';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, CardBody, CardHeader, Field, Input, LoadingBlock, Notice, Select, Textarea } from '@hnw/ui';
import { SAFETY_CATEGORIES, SAFETY_CATEGORY_LABEL, type SafetyCategory } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { CommPage } from '@/components/community-ui';
import { useData } from '@/components/wellness-ui';

interface Mine { code: string; category: SafetyCategory; status: string; createdAt: string; updates: Array<{ at: string; status: string; note: string }> }
const STATUS: Record<string, { t: string; tone: 'info' | 'warning' | 'success' | 'neutral' }> = { OPEN: { t: 'Received', tone: 'info' }, REVIEWING: { t: 'Being reviewed', tone: 'warning' }, ACTION_TAKEN: { t: 'Action taken', tone: 'success' }, CLOSED: { t: 'Closed', tone: 'neutral' } };

function Form() {
  const qc = useQueryClient();
  const [f, setF] = useState({ category: '' as SafetyCategory | '', details: '', where: '', anonymous: false });
  const m = useMutation({ mutationFn: () => api<{ code: string; anonymous: boolean }>('/community/safety-reports', { method: 'POST', body: { ...f, where: f.where || undefined } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['comm'] }); setF({ category: '', details: '', where: '', anonymous: false }); } });
  return (
    <Card>
      <CardHeader title="Report a concern" description="Unsafe care, fake doctors, scams, harassment, misuse of data or a child at risk." />
      <CardBody>
        {m.data && <Notice tone="success" className="mb-4" title={`Report ${m.data.code} received`}>{m.data.anonymous ? 'Because you reported anonymously, we can’t send you updates. Keep the reference if you contact support.' : 'We’ll update you here and by notification.'}</Notice>}
        <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
          <Field label="What is it about?" htmlFor="c" required><Select id="c" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as SafetyCategory })} required><option value="">Choose</option>{SAFETY_CATEGORIES.map((c) => <option key={c} value={c}>{SAFETY_CATEGORY_LABEL[c]}</option>)}</Select></Field>
          {f.category === 'CHILD_SAFETY' && <Notice tone="danger" title="If a child is in danger now">Call Child Helpline <a href="tel:1098" className="font-semibold underline">1098</a> or the police on <a href="tel:112" className="font-semibold underline">112</a> first. HNW will also refer it to the authorities.</Notice>}
          <Field label="What happened?" htmlFor="d" required hint="At least 20 characters. Include dates, places and names of organisations — but please don’t include anyone’s health details."><Textarea id="d" rows={5} minLength={20} maxLength={3000} value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} required /></Field>
          <Field label="Where? (optional)" htmlFor="w"><Input id="w" maxLength={200} value={f.where} onChange={(e) => setF({ ...f, where: e.target.value })} placeholder="e.g. camp name, hospital, link to a post" /></Field>
          <label className="flex gap-2 text-sm text-slate-700"><input type="checkbox" className="mt-1" checked={f.anonymous} onChange={(e) => setF({ ...f, anonymous: e.target.checked })} /> Report anonymously — we won’t link it to your account, so we can’t send you updates.</label>
          {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
          <Button type="submit" variant="accent" loading={m.isPending}>Send report</Button>
        </form>
      </CardBody>
    </Card>
  );
}

function MyReports() {
  const q = useData<Mine[]>('/community/safety-reports', 'comm');
  if (q.isLoading) return <LoadingBlock rows={2} />;
  if (!q.data?.length) return <Card><CardBody className="text-sm text-slate-500">You haven’t sent any reports with your name.</CardBody></Card>;
  return (
    <Card><CardHeader title="Your reports" /><CardBody className="space-y-4">
      {q.data.map((r) => (
        <div key={r.code} className="rounded-2xl bg-soft p-3">
          <p className="flex items-center justify-between text-sm"><span className="font-mono font-semibold text-navy">{r.code}</span><Badge tone={STATUS[r.status]!.tone}>{STATUS[r.status]!.t}</Badge></p>
          <p className="text-sm text-slate-600">{SAFETY_CATEGORY_LABEL[r.category]} · {fmtDate(r.createdAt)}</p>
          {r.updates.map((u) => <p key={u.at} className="mt-2 border-l-2 border-violet-200 pl-2 text-sm text-slate-700"><span className="text-xs text-slate-500">{fmtDateTime(u.at)} · </span>{u.note}</p>)}
        </div>
      ))}
    </CardBody></Card>
  );
}

export default function SafetyReporting() {
  return (
    <CommPage title="Safety reporting" description="Reports are encrypted and seen only by HNW’s safety team. We never tell the person you report who made it.">
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]"><Form /><div className="space-y-4"><MyReports /><Card><CardBody className="text-sm text-slate-600">For a complaint about an HNW service, use the <a href="/support/grievance-tracker" className="font-semibold text-orange-600 underline">grievance tracker</a>. In an emergency call <a href="tel:112" className="font-semibold underline">112</a>.</CardBody></Card></div></div>
    </CommPage>
  );
}
