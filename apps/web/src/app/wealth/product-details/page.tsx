'use client';
import Link from 'next/link';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, CheckCircle2, Landmark, Mail, Phone, XCircle } from 'lucide-react';
import { Badge, Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Notice } from '@hnw/ui';
import { GRIEVANCE_ESCALATION, PARTNER_KIND_LABEL, SUBTYPE_LABEL, WORK_LABEL, type WorkType } from '@hnw/validation';
import { api } from '@/lib/api';
import { ProductActions } from '@/components/wealth-forms';
import { WealthPage, inrShort, keyFacts, type Product } from '@/components/wealth-ui';

function Body() {
  const code = useSearchParams().get('code') ?? '';
  const q = useQuery({ queryKey: ['wealth', 'product', code], queryFn: () => api<Product>(`/wealth/products/${encodeURIComponent(code)}`), enabled: !!code });
  if (!code) return <EmptyState icon={<Landmark className="h-8 w-8" />} title="Pick a product" description={<>Browse <Link className="underline" href="/wealth/loan-marketplace">loans</Link>, <Link className="underline" href="/wealth/insurance-marketplace">insurance</Link> or <Link className="underline" href="/wealth/investment-opportunities">savings</Link>.</>} />;
  if (q.isLoading) return <LoadingBlock rows={5} />;
  if (q.error) return <ErrorState error={q.error} />;
  const p = q.data!, d = p.details;
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-6">
        <Card><CardBody className="space-y-4">
          <div className="flex flex-wrap gap-2"><Badge tone="gold">{SUBTYPE_LABEL[p.subtype]}</Badge>{p.isDemo && <Badge tone="neutral">Sample product</Badge>}</div>
          <div><h2 className="text-2xl font-semibold text-navy">{p.name}</h2><p className="mt-1 text-slate-600">{p.summary}</p></div>
          <dl className="grid gap-3 rounded-2xl bg-soft p-4 sm:grid-cols-2 lg:grid-cols-4">{keyFacts(p).map(([k, v]) => <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd className="text-lg font-semibold text-navy">{v}</dd></div>)}</dl>
          <div className="flex flex-wrap gap-2"><ProductActions p={p} /></div>
        </CardBody></Card>
        {d.features.length > 0 && <Card><CardHeader title="What you get" /><CardBody><ul className="space-y-2">{d.features.map((x) => <li key={x} className="flex gap-2 text-sm"><CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" /> {x}</li>)}</ul></CardBody></Card>}
        {d.exclusions.length > 0 && <Card><CardHeader title="Main exclusions" description="Read the full policy wording from the insurer before you buy." /><CardBody><ul className="space-y-2">{d.exclusions.map((x) => <li key={x} className="flex gap-2 text-sm"><XCircle className="h-4 w-4 shrink-0 text-rose-500" /> {x}</li>)}</ul></CardBody></Card>}
        <Card><CardHeader title="Who can apply" /><CardBody className="grid gap-3 text-sm sm:grid-cols-3">
          <div><p className="text-xs text-slate-500">Age</p><p className="font-medium">{d.minAge}–{d.maxAge} years</p></div>
          <div><p className="text-xs text-slate-500">Work</p><p className="font-medium">{d.employmentTypes.length ? d.employmentTypes.map((w) => WORK_LABEL[w as WorkType]).join(', ') : 'Any'}</p></div>
          <div><p className="text-xs text-slate-500">Minimum income</p><p className="font-medium">{d.minMonthlyIncomePaise ? `${inrShort(d.minMonthlyIncomePaise)} a month` : 'Not stated'}</p></div>
        </CardBody></Card>
        {p.category === 'LOAN' && <Notice tone="info" title="Before you sign">The lender must give you a key fact statement showing the APR, all fees and the cooling-off period. HNW shows it on your application when the lender makes an offer.</Notice>}
        {p.category === 'INVESTMENT' && !d.minRateBps && <Notice tone="warning">Mutual fund investments are subject to market risks. Read all scheme-related documents carefully. Past performance does not guarantee future returns.</Notice>}
      </div>
      <aside className="space-y-4">
        <Card><CardBody className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Offered by</p>
          <p className="text-lg font-semibold text-navy">{p.partner.name}</p>
          {p.partner.kind && <p className="text-sm text-slate-600">{PARTNER_KIND_LABEL[p.partner.kind]} · {p.partner.city}</p>}
          <p className="flex items-center gap-1.5 text-sm"><BadgeCheck className="h-4 w-4 text-emerald-600" /> {p.partner.regulator} · {p.partner.registrationNo}</p>
          <div className="rounded-2xl bg-soft p-3 text-sm">
            <p className="font-medium text-navy">Grievance officer</p>
            <p>{p.partner.grievanceOfficer}</p>
            <p className="mt-1 flex items-center gap-1 text-slate-600"><Mail className="h-3.5 w-3.5" /> {p.partner.grievanceEmail}</p>
            <p className="flex items-center gap-1 text-slate-600"><Phone className="h-3.5 w-3.5" /> {p.partner.grievancePhone}</p>
          </div>
          {p.partner.regulator && <p className="text-xs text-slate-500">{GRIEVANCE_ESCALATION[p.partner.regulator as keyof typeof GRIEVANCE_ESCALATION]}</p>}
        </CardBody></Card>
      </aside>
    </div>
  );
}

export default function ProductDetails() {
  return <WealthPage title="Product details" open><Suspense fallback={<LoadingBlock rows={5} />}><Body /></Suspense></WealthPage>;
}
