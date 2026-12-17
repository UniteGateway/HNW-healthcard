'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { Badge, Button, Card, CardBody, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Notice, Select, Stat } from '@hnw/ui';
import { POLICY_KINDS, POLICY_KIND_LABEL } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { WealthPage, inr, inrShort, toPaise } from '@/components/wealth-ui';

interface Policy {
  id: string; source: 'HNW' | 'EXTERNAL'; kind: keyof typeof POLICY_KIND_LABEL; status: string; startDate: string; endDate: string;
  insurerName: string; policyNumber: string; planName?: string; sumInsuredPaise: number; premiumPaise: number; nominee?: string;
  partner: string | null; renewal: { days: number; due: boolean; lapsed: boolean }; claims: Array<{ id: string; code: string; status: string }>;
}

function AddPolicy() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const blank = { kind: 'HEALTH', insurerName: '', policyNumber: '', planName: '', sum: '', premium: '', startDate: '', endDate: '', nominee: '' };
  const [f, setF] = useState(blank);
  const m = useMutation({
    mutationFn: () => api('/wealth/policies', { method: 'POST', body: { kind: f.kind, insurerName: f.insurerName, policyNumber: f.policyNumber, planName: f.planName, sumInsuredPaise: toPaise(f.sum), premiumPaise: toPaise(f.premium), startDate: f.startDate, endDate: f.endDate, nominee: f.nominee } }),
    onSuccess: () => { setOpen(false); setF(blank); qc.invalidateQueries({ queryKey: ['wealth'] }); },
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <>
      <Button variant="accent" onClick={() => { m.reset(); setOpen(true); }}><Plus className="h-4 w-4" /> Add a policy you hold</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Add a policy" footer={<Button variant="accent" loading={m.isPending} onClick={() => m.mutate()}>Save</Button>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Type" htmlFor="pk"><Select id="pk" value={f.kind} onChange={set('kind')}>{POLICY_KINDS.map((k) => <option key={k} value={k}>{POLICY_KIND_LABEL[k]}</option>)}</Select></Field>
          <Field label="Insurer" htmlFor="pi"><Input id="pi" value={f.insurerName} onChange={set('insurerName')} /></Field>
          <Field label="Policy number" htmlFor="pn"><Input id="pn" value={f.policyNumber} onChange={set('policyNumber')} /></Field>
          <Field label="Plan name (optional)" htmlFor="pp"><Input id="pp" value={f.planName} onChange={set('planName')} /></Field>
          <Field label="Sum insured (₹)" htmlFor="ps"><Input id="ps" inputMode="numeric" value={f.sum} onChange={set('sum')} /></Field>
          <Field label="Yearly premium (₹)" htmlFor="pr"><Input id="pr" inputMode="numeric" value={f.premium} onChange={set('premium')} /></Field>
          <Field label="Start date" htmlFor="sd"><Input id="sd" type="date" value={f.startDate} onChange={set('startDate')} /></Field>
          <Field label="End / renewal date" htmlFor="ed"><Input id="ed" type="date" value={f.endDate} onChange={set('endDate')} /></Field>
          <Field label="Nominee (optional)" htmlFor="no" className="sm:col-span-2"><Input id="no" value={f.nominee} onChange={set('nominee')} /></Field>
        </div>
        <p className="mt-3 text-xs text-slate-500">Stored encrypted and visible only to you. HNW reminds you 30 days before renewal.</p>
        {m.error && <Notice tone="danger" className="mt-3">{(m.error as ApiError).message}</Notice>}
      </Modal>
    </>
  );
}

export default function PolicyVault() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['wealth', 'policies'], queryFn: () => api<Policy[]>('/wealth/policies') });
  const del = useMutation({ mutationFn: (id: string) => api(`/wealth/policies/${id}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['wealth'] }) });
  const ps = q.data ?? [];
  const sum = (k: string) => ps.filter((p) => p.kind === k && !p.renewal.lapsed).reduce((s, p) => s + p.sumInsuredPaise, 0);
  return (
    <WealthPage title="Policy vault" description="Every policy in one place — those bought through HNW and those you already hold." actions={<AddPolicy />}>
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} /> : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Policies" value={ps.length} />
            <Stat label="Health cover" value={inrShort(sum('HEALTH'))} />
            <Stat label="Life cover" value={inrShort(sum('TERM_LIFE'))} />
            <Stat label="Renewals in 30 days" value={ps.filter((p) => p.renewal.due).length} tone={ps.some((p) => p.renewal.due) ? 'alert' : undefined} />
          </div>
          {!ps.length ? <EmptyState icon={<ShieldCheck className="h-8 w-8" />} title="No policies yet" description="Add the policies you hold so your family knows where they are." /> : (
            <div className="grid gap-4 md:grid-cols-2">
              {ps.map((p) => (
                <Card key={p.id}><CardBody className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="gold">{POLICY_KIND_LABEL[p.kind]}</Badge>
                    <Badge tone={p.source === 'HNW' ? 'info' : 'neutral'}>{p.source === 'HNW' ? 'Bought via HNW' : 'Added by you'}</Badge>
                    {p.renewal.lapsed ? <Badge tone="danger">Lapsed</Badge> : p.renewal.due ? <Badge tone="warning">Renew in {p.renewal.days} days</Badge> : null}
                  </div>
                  <div><p className="text-lg font-semibold text-navy">{p.planName || POLICY_KIND_LABEL[p.kind]}</p><p className="text-sm text-slate-600">{p.partner ?? p.insurerName} · {p.policyNumber}</p></div>
                  <dl className="grid grid-cols-3 gap-2 rounded-2xl bg-soft p-3 text-sm">
                    <div><dt className="text-xs text-slate-500">Cover</dt><dd className="font-semibold text-navy">{inrShort(p.sumInsuredPaise)}</dd></div>
                    <div><dt className="text-xs text-slate-500">Premium</dt><dd className="font-semibold text-navy">{inr(p.premiumPaise)}</dd></div>
                    <div><dt className="text-xs text-slate-500">Renews</dt><dd className="font-semibold text-navy">{fmtDate(p.endDate)}</dd></div>
                  </dl>
                  {p.nominee && <p className="text-xs text-slate-500">Nominee: {p.nominee}</p>}
                  <div className="flex flex-wrap items-center gap-3 text-sm">
                    {p.source === 'HNW' && p.kind === 'HEALTH' && <Link href={`/wealth/claim-assistance?policy=${p.id}`} className="font-semibold text-orange-600 hover:underline">Make a claim</Link>}
                    {p.claims.length > 0 && <span className="text-slate-500">{p.claims.length} claim{p.claims.length > 1 ? 's' : ''}</span>}
                    {p.source === 'EXTERNAL' && <Button size="sm" variant="ghost" className="ml-auto" onClick={() => { if (confirm('Remove this policy from your vault?')) del.mutate(p.id); }}><Trash2 className="h-4 w-4" /> Remove</Button>}
                  </div>
                </CardBody></Card>
              ))}
            </div>
          )}
        </div>
      )}
    </WealthPage>
  );
}
