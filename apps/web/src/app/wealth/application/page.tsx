'use client';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Notice } from '@hnw/ui';
import { emi, SUBTYPE_LABEL } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { useMe } from '@/lib/session';
import { ApplicantFields, ConsentBox, useApplicant } from '@/components/wealth-forms';
import { PartnerLine, WealthPage, inr, months, rateRange, toPaise, type Product } from '@/components/wealth-ui';

function Form({ p }: { p: Product }) {
  const router = useRouter();
  const me = useMe();
  const d = p.details;
  const [f, setF] = useApplicant(me.data?.name?.replace(/ \(Sample\)$/, ''));
  const [amount, setAmount] = useState(String(Math.round(((d.minAmountPaise ?? 0) + (d.maxAmountPaise ?? 0)) / 400) || ''));
  const [tenure, setTenure] = useState(String(Math.min(d.maxTenureMonths ?? 24, Math.max(d.minTenureMonths ?? 12, 24))));
  const [consent, setConsent] = useState(false);
  const loan = p.category === 'LOAN';
  const submit = useMutation({
    mutationFn: () => api<{ id: string }>('/wealth/applications', { method: 'POST', body: { productId: p.id, ...f, amountPaise: loan ? toPaise(amount) : undefined, tenureMonths: loan ? Number(tenure) : undefined, consent } }),
    onSuccess: (r) => router.push(`/wealth/documents?id=${r.id}`),
  });
  const a = toPaise(amount || '0'), t = Number(tenure || 0);
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <Card>
        <CardHeader title={p.name} description={<PartnerLine p={p.partner} />} />
        <CardBody>
          <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); submit.mutate(); }}>
            {loan && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Amount (₹)" htmlFor="amt" hint={`${inr(d.minAmountPaise)} to ${inr(d.maxAmountPaise)}`}><Input id="amt" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} required /></Field>
                <Field label="Tenure (months)" htmlFor="ten" hint={`${months(d.minTenureMonths)} to ${months(d.maxTenureMonths)}`}><Input id="ten" type="number" min={d.minTenureMonths ?? 1} max={d.maxTenureMonths ?? 480} value={tenure} onChange={(e) => setTenure(e.target.value)} required /></Field>
              </div>
            )}
            <ApplicantFields f={f} setF={setF} medical={p.subtype === 'MEDICAL'} />
            <ConsentBox partner={p.partner.name} checked={consent} onChange={setConsent} />
            {submit.error && <Notice tone="danger">{(submit.error as ApiError).message}</Notice>}
            <Button type="submit" variant="accent" loading={submit.isPending} disabled={!consent}>Submit application</Button>
          </form>
        </CardBody>
      </Card>
      <aside className="space-y-4">
        {loan && <Card><CardBody className="space-y-2">
          <p className="text-sm text-slate-500">Estimated EMI</p>
          <p className="text-3xl font-bold text-navy">{inr(emi(a, d.minRateBps ?? 0, t))} – {inr(emi(a, d.maxRateBps ?? 0, t))}</p>
          <p className="text-xs text-slate-500">At {rateRange(d.minRateBps, d.maxRateBps)} over {months(t)}. The lender sets your actual rate after its checks.</p>
        </CardBody></Card>}
        <Card><CardBody className="space-y-2 text-sm text-slate-600">
          <p className="font-semibold text-navy">What happens next</p>
          <ol className="list-decimal space-y-1 pl-5"><li>Upload your documents.</li><li>{p.partner.name} checks your identity (KYC).</li><li>They make an offer with a key fact statement, or explain why not.</li><li>You accept or decline. Money goes straight from the lender to your bank.</li></ol>
        </CardBody></Card>
      </aside>
    </div>
  );
}

function Body() {
  const code = useSearchParams().get('code') ?? '';
  const q = useQuery({ queryKey: ['wealth', 'product', code], queryFn: () => api<Product>(`/wealth/products/${encodeURIComponent(code)}`), enabled: !!code });
  if (!code) return <EmptyState icon={<FileText className="h-8 w-8" />} title="Choose a loan or card first" description={<>Start from the <Link href="/wealth/loan-marketplace" className="underline">loan marketplace</Link> or <Link href="/wealth/bank-card" className="underline">bank cards</Link>.</>} />;
  if (q.isLoading) return <LoadingBlock rows={5} />;
  if (q.error) return <ErrorState error={q.error} />;
  const p = q.data!;
  if (p.category === 'INSURANCE') return <Notice tone="info">For insurance, use the <Link className="underline" href={`/wealth/insurance-application?code=${p.code}`}>insurance application</Link>.</Notice>;
  if (p.category !== 'LOAN' && p.category !== 'CARD') return <Notice tone="info">{SUBTYPE_LABEL[p.subtype]} isn’t applied for online. <Link className="underline" href={`/wealth/product-details?code=${p.code}`}>Ask the partner to call you</Link>.</Notice>;
  return <Form p={p} />;
}

export default function ApplicationPage() {
  return <WealthPage title="Apply" description="Your details go only to the partner you choose, and only with your consent."><Suspense fallback={<LoadingBlock rows={5} />}><Body /></Suspense></WealthPage>;
}
