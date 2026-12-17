'use client';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, CircleAlert, CircleHelp } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Notice, Select } from '@hnw/ui';
import { api } from '@/lib/api';
import { LinkButton } from '@/components/link-button';
import { WealthPage, inr, months, rateRange, toPaise, useProducts, type Product } from '@/components/wealth-ui';

interface Result { status: 'LIKELY' | 'UNLIKELY' | 'INCOMPLETE'; reasons: string[]; emiPaise: number; foirPct: number; note: string; product: Product }

function Body() {
  const sp = useSearchParams();
  const loans = useProducts({ category: 'LOAN' });
  const [code, setCode] = useState(sp.get('code') ?? '');
  const [amount, setAmount] = useState('200000');
  const [tenure, setTenure] = useState('24');
  const [ask, setAsk] = useState<{ code: string; amount: number; tenure: number } | null>(null);
  const res = useQuery({ queryKey: ['wealth', 'elig', ask], queryFn: () => api<Result>(`/wealth/products/${ask!.code}/eligibility?amount=${ask!.amount}&tenure=${ask!.tenure}`), enabled: !!ask });
  if (loans.isLoading) return <LoadingBlock rows={3} />;
  if (loans.error) return <ErrorState error={loans.error} />;
  const list = loans.data ?? [];
  const chosen = list.find((p) => p.code === (code || list[0]?.code));
  const r = res.data;
  const icon = r?.status === 'LIKELY' ? <CheckCircle2 className="h-8 w-8 text-emerald-600" /> : r?.status === 'UNLIKELY' ? <CircleAlert className="h-8 w-8 text-orange-600" /> : <CircleHelp className="h-8 w-8 text-slate-400" />;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader title="Your request" />
        <CardBody>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (chosen) setAsk({ code: chosen.code, amount: toPaise(amount), tenure: Number(tenure) }); }}>
            <Field label="Loan" htmlFor="p"><Select id="p" value={chosen?.code ?? ''} onChange={(e) => setCode(e.target.value)}>{list.map((p) => <option key={p.code} value={p.code}>{p.name} — {p.partner.name}</option>)}</Select></Field>
            {chosen && <p className="text-xs text-slate-500">APR {rateRange(chosen.details.minRateBps, chosen.details.maxRateBps)} · {inr(chosen.details.minAmountPaise)} to {inr(chosen.details.maxAmountPaise)} · {months(chosen.details.minTenureMonths)} to {months(chosen.details.maxTenureMonths)}</p>}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Amount (₹)" htmlFor="a"><Input id="a" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} required /></Field>
              <Field label="Tenure (months)" htmlFor="t"><Input id="t" type="number" min={1} max={480} value={tenure} onChange={(e) => setTenure(e.target.value)} required /></Field>
            </div>
            <Button type="submit" variant="accent" loading={res.isFetching}>Check</Button>
          </form>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Indicative result" description="Uses your financial profile. Not an approval and not a credit check." />
        <CardBody className="space-y-4">
          {res.error && <ErrorState error={res.error} />}
          {!r ? <p className="text-sm text-slate-500">Choose a loan and press Check.</p> : (
            <>
              <div className="flex items-center gap-3">{icon}<div><p className="text-xl font-semibold text-navy">{r.status === 'LIKELY' ? 'Looks within the lender’s criteria' : r.status === 'UNLIKELY' ? 'Probably outside the lender’s criteria' : 'We need your profile first'}</p><p className="text-sm text-slate-500">{r.product.name}</p></div></div>
              {r.reasons.length > 0 && <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">{r.reasons.map((x) => <li key={x}>{x}</li>)}</ul>}
              {r.status !== 'INCOMPLETE' && r.emiPaise > 0 && <dl className="grid grid-cols-2 gap-3 rounded-2xl bg-soft p-3 text-sm"><div><dt className="text-xs text-slate-500">EMI at the highest rate</dt><dd className="font-semibold text-navy">{inr(r.emiPaise)}</dd></div><div><dt className="text-xs text-slate-500">All EMIs to income</dt><dd className="font-semibold text-navy">{r.foirPct}%</dd></div></dl>}
              <Notice tone="info">{r.note}</Notice>
              <div className="flex flex-wrap gap-2">
                {r.status === 'INCOMPLETE' ? <LinkButton href="/wealth/financial-profile" variant="accent">Complete my profile</LinkButton> : <LinkButton href={`/wealth/application?code=${r.product.code}`} variant={r.status === 'LIKELY' ? 'accent' : 'secondary'}>Apply anyway</LinkButton>}
                <Link href="/wealth/calculators" className="self-center text-sm font-semibold text-orange-600 hover:underline">Try other amounts in the calculator</Link>
              </div>
            </>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

export default function Eligibility() {
  return <WealthPage title="Check eligibility" description="A quick, private check against the lender’s published criteria — before anything is shared."><Suspense fallback={<LoadingBlock rows={3} />}><Body /></Suspense></WealthPage>;
}
