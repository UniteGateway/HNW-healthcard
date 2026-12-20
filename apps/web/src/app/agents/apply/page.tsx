'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, ErrorState, Field, Input, LoadingBlock, Notice, Select, Textarea, buttonClass } from '@hnw/ui';
import { AGENT_CODE_OF_CONDUCT, AGENT_KIND_LABELS, AGENT_KINDS, type AgentKind } from '@hnw/validation';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { AgentStatusBadge, type AgentView } from '@/components/agent-ui';

function ApplyForm() {
  const qc = useQueryClient();
  const router = useRouter();
  const me = useQuery({ queryKey: ['agent-me'], queryFn: () => api<{ agent: AgentView | null }>('/agents/me') });
  const profile = useQuery({ queryKey: ['profile'], queryFn: () => api<{ phoneVerifiedAt?: string | null; city?: string | null; name: string }>('/me/profile') });
  const [f, setF] = useState({ kind: 'INDIVIDUAL' as AgentKind, displayName: '', businessName: '', gstin: '', pan: '', city: '', channel: '', acceptCode: false });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const apply = useMutation({
    mutationFn: () => api<AgentView>('/agents/apply', { body: { ...f, displayName: f.displayName || profile.data?.name?.replace(/\s*\(Sample\)/, ''), city: f.city || profile.data?.city || '', businessName: f.businessName || undefined, gstin: f.gstin || undefined, channel: f.channel || undefined } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['agent-me'] }); router.push('/agents/dashboard'); },
  });
  if (me.isLoading || profile.isLoading) return <LoadingBlock rows={5} />;
  if (me.error) return <ErrorState error={me.error} />;
  const a = me.data?.agent;
  if (a && a.status !== 'REJECTED') return (
    <Card className="p-6"><p className="flex items-center gap-2 font-semibold text-navy">Your application <AgentStatusBadge status={a.status} /></p><p className="mt-2 text-sm text-slate-600">Code {a.code}.</p><Link href="/agents/dashboard" className={buttonClass({ className: 'mt-4' })}>Open partner dashboard</Link></Card>
  );
  const phoneOk = !!profile.data?.phoneVerifiedAt;
  return (
    <Card className="p-6 sm:p-8">
      {a?.status === 'REJECTED' && <Notice tone="warning" title="Your earlier application wasn't approved" className="mb-5">{a.reviewNote ?? 'You can update your details and apply again.'}</Notice>}
      {!phoneOk && <Notice tone="warning" title="Verify your mobile first" className="mb-5">Partners must have a verified mobile number. <Link href="/auth/mobile-otp" className="font-semibold underline">Verify now</Link></Notice>}
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); apply.mutate(); }}>
        <Field label="I am applying as" htmlFor="kind"><Select id="kind" value={f.kind} onChange={set('kind')}>{AGENT_KINDS.map((k) => <option key={k} value={k}>{AGENT_KIND_LABELS[k]}</option>)}</Select></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name shown to members" htmlFor="dn" hint="Members see only your first name or business name." required><Input id="dn" value={f.displayName} placeholder={profile.data?.name?.replace(/\s*\(Sample\)/, '')} onChange={set('displayName')} /></Field>
          <Field label="City" htmlFor="city" required><Input id="city" value={f.city} placeholder={profile.data?.city ?? 'Pune'} onChange={set('city')} /></Field>
        </div>
        {f.kind === 'BUSINESS' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Registered business name" htmlFor="bn" required><Input id="bn" value={f.businessName} onChange={set('businessName')} /></Field>
            <Field label="GSTIN (if registered)" htmlFor="gst"><Input id="gst" value={f.gstin} onChange={set('gstin')} className="uppercase" maxLength={15} /></Field>
          </div>
        )}
        <Field label="PAN" htmlFor="pan" hint="Needed for TDS on commission. Stored encrypted; only the last 4 characters are shown." required><Input id="pan" value={f.pan} onChange={set('pan')} className="uppercase" maxLength={10} placeholder="ABCDE1234F" autoComplete="off" /></Field>
        <Field label="How will you reach members? (optional)" htmlFor="ch"><Textarea id="ch" rows={2} value={f.channel} onChange={set('channel')} placeholder="e.g. housing societies, my clinic, insurance clients" /></Field>
        <fieldset className="rounded-2xl bg-soft p-4">
          <legend className="sr-only">Code of conduct</legend>
          <p className="text-sm font-semibold text-navy">Sales partner code of conduct</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600">{AGENT_CODE_OF_CONDUCT.map((r) => <li key={r}>{r}</li>)}</ul>
          <label className="mt-3 flex items-start gap-2.5 text-sm font-medium text-navy"><input type="checkbox" className="mt-0.5 h-5 w-5 accent-orange-500" checked={f.acceptCode} onChange={(e) => setF((x) => ({ ...x, acceptCode: e.target.checked }))} />I agree to follow the code of conduct.</label>
        </fieldset>
        {apply.error && <Notice tone="danger">{(apply.error as Error).message}</Notice>}
        <Button type="submit" variant="accent" size="lg" className="w-full sm:w-auto" loading={apply.isPending} disabled={!phoneOk || !f.acceptCode || f.pan.length < 10}>Submit application</Button>
      </form>
    </Card>
  );
}

export default function AgentApplyPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <p className="text-sm font-semibold text-orange-600">Sales partner programme</p>
      <h1 className="mt-1 text-3xl font-semibold tracking-tight text-navy sm:text-4xl">Apply to become a partner</h1>
      <p className="mt-2 text-slate-600">Free to join. HNW reviews applications within 2 working days. <Link href="/agents" className="font-medium text-orange-600 underline">How it works</Link></p>
      <div className="mt-8"><RequireAuth>{() => <ApplyForm />}</RequireAuth></div>
    </div>
  );
}
