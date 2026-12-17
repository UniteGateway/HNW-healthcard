'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, CircleAlert } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Notice, Select, Textarea } from '@hnw/ui';
import { CREDENTIAL_LABELS, PARTNER_KINDS, PARTNER_KIND_LABEL, PARTNER_REGULATOR, PRODUCT_CATEGORY_LABEL, type PartnerKind, type ProductCategory } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { FinHeader, useFinOrg } from '@/components/finance-partner-ui';

interface Prof { org: { id: string; displayName: string; legalName: string; city: string; state: string; verificationStatus: string; reviewNote: string | null };
  profile: { kind: PartnerKind; regulator: string; registrationNo: string; grievanceOfficer: string; grievanceEmail: string; grievancePhone: string; website: string | null; about: string | null } | null;
  required: string[]; licences: { ok: boolean; missing: string[]; expired: string[]; expiringSoon: string[] }; categories: ProductCategory[] }

export default function FinVerification() {
  const { org, canAdmin } = useFinOrg();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['fin', org.id, 'profile'], queryFn: () => api<Prof>(`/orgs/${org.id}/finance/profile`) });
  const [f, setF] = useState({ kind: 'BANK' as PartnerKind, registrationNo: '', grievanceOfficer: '', grievanceEmail: '', grievancePhone: '', website: '', about: '' });
  useEffect(() => { const p = q.data?.profile; if (p) setF({ kind: p.kind, registrationNo: p.registrationNo, grievanceOfficer: p.grievanceOfficer, grievanceEmail: p.grievanceEmail, grievancePhone: p.grievancePhone, website: p.website ?? '', about: p.about ?? '' }); }, [q.data]);
  const m = useMutation({ mutationFn: () => api(`/orgs/${org.id}/finance/profile`, { method: 'PUT', body: f }), onSuccess: () => qc.invalidateQueries({ queryKey: ['fin', org.id] }) });
  if (q.isLoading) return <LoadingBlock rows={5} />;
  if (q.error) return <ErrorState error={q.error} />;
  const d = q.data!;
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <div>
      <FinHeader title="Verification" description="HNW lists only regulated entities. Members see your regulator, registration number and grievance officer on every product." />
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <Card><CardHeader title="Regulatory profile" /><CardBody>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="You are a" htmlFor="k"><Select id="k" value={f.kind} onChange={set('kind')} disabled={!canAdmin}>{PARTNER_KINDS.map((k) => <option key={k} value={k}>{PARTNER_KIND_LABEL[k]} ({PARTNER_REGULATOR[k]})</option>)}</Select></Field>
              <Field label={`${PARTNER_REGULATOR[f.kind]} registration / licence number`} htmlFor="rn"><Input id="rn" value={f.registrationNo} onChange={set('registrationNo')} disabled={!canAdmin} /></Field>
              <Field label="Grievance officer" htmlFor="go"><Input id="go" value={f.grievanceOfficer} onChange={set('grievanceOfficer')} disabled={!canAdmin} /></Field>
              <Field label="Grievance email" htmlFor="ge"><Input id="ge" type="email" value={f.grievanceEmail} onChange={set('grievanceEmail')} disabled={!canAdmin} /></Field>
              <Field label="Grievance phone" htmlFor="gp"><Input id="gp" value={f.grievancePhone} onChange={set('grievancePhone')} disabled={!canAdmin} /></Field>
              <Field label="Website (optional)" htmlFor="ws"><Input id="ws" value={f.website} onChange={set('website')} disabled={!canAdmin} placeholder="https://" /></Field>
            </div>
            <Field label="About (optional)" htmlFor="ab"><Textarea id="ab" rows={3} value={f.about} onChange={set('about')} disabled={!canAdmin} /></Field>
            <p className="text-sm text-slate-600">You can offer: {d.categories.length ? d.categories.map((c) => PRODUCT_CATEGORY_LABEL[c]).join(', ') : '—'}</p>
            {m.isSuccess && <Notice tone="success">Saved.</Notice>}
            {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
            {canAdmin && <Button type="submit" variant="accent" loading={m.isPending}>Save profile</Button>}
          </form>
        </CardBody></Card>
        <aside className="space-y-4">
          <Card><CardBody className="space-y-3 text-sm">
            <div className="flex items-center justify-between"><p className="font-semibold text-navy">Status</p><Badge tone={d.org.verificationStatus === 'VERIFIED' ? 'success' : 'warning'}>{d.org.verificationStatus.toLowerCase()}</Badge></div>
            {d.org.reviewNote && <p className="rounded-xl bg-soft p-2">{d.org.reviewNote}</p>}
            <ul className="space-y-1.5">{d.required.map((c) => {
              const bad = d.licences.missing.includes(c) || d.licences.expired.includes(c);
              return <li key={c} className="flex gap-2">{bad ? <CircleAlert className="h-4 w-4 shrink-0 text-orange-600" /> : <BadgeCheck className="h-4 w-4 shrink-0 text-emerald-600" />}<span>{CREDENTIAL_LABELS[c as keyof typeof CREDENTIAL_LABELS]}{d.licences.expired.includes(c) ? ' — expired' : d.licences.missing.includes(c) ? ' — missing' : d.licences.expiringSoon.includes(c) ? ' — expiring soon' : ''}</span></li>;
            })}</ul>
            <Link href={`/partner/${org.id}/verification`} className="inline-block font-semibold text-orange-600 hover:underline">Upload licences and submit for review</Link>
          </CardBody></Card>
          <Notice tone="info">HNW is not a lender, insurer, distributor or adviser. Regulated activity — KYC, credit decisions, policy issue, claims and investment advice — stays with you under your own licence.</Notice>
        </aside>
      </div>
    </div>
  );
}
