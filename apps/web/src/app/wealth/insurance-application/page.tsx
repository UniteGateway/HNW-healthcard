'use client';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { HeartPulse, ShieldCheck } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, LoadingBlock, Notice, Select, Textarea } from '@hnw/ui';
import { HEALTH_DECLARATION } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { useMe } from '@/lib/session';
import { ApplicantFields, ConsentBox, useApplicant } from '@/components/wealth-forms';
import { PartnerLine, WealthPage, inr, inrShort, type Product } from '@/components/wealth-ui';

function Form({ p }: { p: Product }) {
  const router = useRouter();
  const me = useMe();
  const d = p.details;
  const [f, setF] = useApplicant(me.data?.name?.replace(/ \(Sample\)$/, ''));
  const [sum, setSum] = useState(String(d.sumInsuredOptionsPaise[0] ?? ''));
  const [answers, setAnswers] = useState<Record<string, boolean>>({});
  const [details, setDetails] = useState('');
  const [share, setShare] = useState(false);
  const [consent, setConsent] = useState(false);
  const submit = useMutation({
    mutationFn: () => api<{ id: string }>('/wealth/applications', { method: 'POST', body: { productId: p.id, ...f, sumInsuredPaise: Number(sum), healthDeclaration: share ? answers : undefined, healthDetails: share ? details : undefined, shareHealthDeclaration: share, consent } }),
    onSuccess: (r) => router.push(`/wealth/documents?id=${r.id}`),
  });
  const anyYes = Object.values(answers).some(Boolean);
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <Card>
        <CardHeader title={p.name} description={<PartnerLine p={p.partner} />} />
        <CardBody>
          <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); submit.mutate(); }}>
            <Field label="Sum insured" htmlFor="si"><Select id="si" value={sum} onChange={(e) => setSum(e.target.value)}>{d.sumInsuredOptionsPaise.map((s) => <option key={s} value={s}>{inrShort(s)}</option>)}</Select></Field>
            <ApplicantFields f={f} setF={setF} nominee />
            <fieldset className="space-y-3 rounded-2xl p-4 ring-1 ring-navy-100">
              <legend className="flex items-center gap-2 px-1 text-sm font-semibold text-navy"><HeartPulse className="h-4 w-4 text-rose-500" /> Health declaration</legend>
              <p className="text-sm text-slate-600">Insurers price cover on honest answers; undisclosed conditions are the most common reason claims are refused. Your answers go only to {p.partner.name}, and only if you tick the box below. HNW never sends your medical records.</p>
              {HEALTH_DECLARATION.map((h) => (
                <div key={h.key} className="flex flex-wrap items-center justify-between gap-2 border-t border-navy-50 pt-2 text-sm">
                  <span className="max-w-md">{h.text}</span>
                  <span className="flex gap-1">{[true, false].map((v) => <button type="button" key={String(v)} aria-pressed={answers[h.key] === v} onClick={() => setAnswers({ ...answers, [h.key]: v })} className={`rounded-full px-3 py-1 ring-1 ${answers[h.key] === v ? 'bg-navy text-white ring-navy' : 'ring-navy-100'}`}>{v ? 'Yes' : 'No'}</button>)}</span>
                </div>
              ))}
              {anyYes && <Field label="Tell the insurer more (optional)" htmlFor="hd"><Textarea id="hd" rows={3} maxLength={600} value={details} onChange={(e) => setDetails(e.target.value)} /></Field>}
              <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 h-4 w-4" checked={share} onChange={(e) => setShare(e.target.checked)} /> Send my health declaration to {p.partner.name}. Without it, they will ask you directly.</label>
            </fieldset>
            <ConsentBox partner={p.partner.name} checked={consent} onChange={setConsent} />
            {submit.error && <Notice tone="danger">{(submit.error as ApiError).message}</Notice>}
            <Button type="submit" variant="accent" loading={submit.isPending} disabled={!consent}>Ask for a quote</Button>
          </form>
        </CardBody>
      </Card>
      <aside className="space-y-4">
        <Card><CardBody className="space-y-1"><p className="text-sm text-slate-500">Premium from</p><p className="text-3xl font-bold text-navy">{inr(d.premiumFromPaise)}<span className="text-base font-medium text-slate-400"> / year</span></p><p className="text-xs text-slate-500">The insurer quotes your actual premium after reviewing your proposal.</p></CardBody></Card>
        <Card><CardBody className="flex gap-3 text-sm text-slate-600"><ShieldCheck className="h-5 w-5 shrink-0 text-emerald-600" /><p>You pay the premium to the insurer directly. Once issued, the policy appears in your <Link href="/wealth/policy-vault" className="underline">policy vault</Link>. Most policies have a 15–30 day free-look period.</p></CardBody></Card>
      </aside>
    </div>
  );
}

function Body() {
  const code = useSearchParams().get('code') ?? '';
  const q = useQuery({ queryKey: ['wealth', 'product', code], queryFn: () => api<Product>(`/wealth/products/${encodeURIComponent(code)}`), enabled: !!code });
  if (!code) return <EmptyState icon={<ShieldCheck className="h-8 w-8" />} title="Choose a policy first" description={<>Start from the <Link href="/wealth/insurance-marketplace" className="underline">insurance marketplace</Link>.</>} />;
  if (q.isLoading) return <LoadingBlock rows={5} />;
  if (q.error) return <ErrorState error={q.error} />;
  if (q.data!.category !== 'INSURANCE') return <Notice tone="info">This isn’t an insurance product. <Link className="underline" href={`/wealth/product-details?code=${code}`}>See its details</Link>.</Notice>;
  return <Form p={q.data!} />;
}

export default function InsuranceApplication() {
  return <WealthPage title="Insurance proposal" description="Ask an IRDAI-registered insurer for a quote. Nothing is bought until you accept their offer and pay them."><Suspense fallback={<LoadingBlock rows={5} />}><Body /></Suspense></WealthPage>;
}
