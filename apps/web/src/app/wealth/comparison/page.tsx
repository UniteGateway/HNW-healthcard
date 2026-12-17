'use client';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQueries } from '@tanstack/react-query';
import { Scale } from 'lucide-react';
import { Card, CardBody, EmptyState, ErrorState, Field, Input, LoadingBlock } from '@hnw/ui';
import { loanTotals } from '@hnw/validation';
import { api } from '@/lib/api';
import { LinkButton } from '@/components/link-button';
import { WealthPage, inr, inrShort, months, pct, rateRange, toPaise, useCompare, type Product } from '@/components/wealth-ui';

function Body() {
  const sp = useSearchParams();
  const cmp = useCompare();
  const codes = (sp.get('codes') ?? '').split(',').filter(Boolean).slice(0, 3);
  const list = codes.length ? codes : cmp.codes;
  const [amount, setAmount] = useState('300000');
  const [tenure, setTenure] = useState('36');
  const qs = useQueries({ queries: list.map((c) => ({ queryKey: ['wealth', 'product', c], queryFn: () => api<Product>(`/wealth/products/${c}`) })) });
  if (!list.length) return <EmptyState icon={<Scale className="h-8 w-8" />} title="Nothing to compare yet" description="Tick “Compare” on up to three loans." action={<LinkButton href="/wealth/loan-marketplace" variant="accent">Browse loans</LinkButton>} />;
  if (qs.some((q) => q.isLoading)) return <LoadingBlock rows={5} />;
  const err = qs.find((q) => q.error); if (err) return <ErrorState error={err.error} />;
  const ps = qs.map((q) => q.data!);
  const a = toPaise(amount || '0'), t = Number(tenure || 0);
  const rows: Array<[string, (p: Product) => string]> = [
    ['Lender', (p) => p.partner.name],
    ['APR', (p) => rateRange(p.details.minRateBps, p.details.maxRateBps)],
    ['Amount', (p) => `${inrShort(p.details.minAmountPaise)} – ${inrShort(p.details.maxAmountPaise)}`],
    ['Tenure', (p) => `${months(p.details.minTenureMonths)} – ${months(p.details.maxTenureMonths)}`],
    ['Processing fee', (p) => pct(p.details.processingFeeBps)],
    [`EMI for ${inrShort(a)} over ${months(t)}`, (p) => p.category === 'LOAN' ? `${inr(loanTotals(a, p.details.minRateBps ?? 0, t).emiPaise)} – ${inr(loanTotals(a, p.details.maxRateBps ?? 0, t).emiPaise)}` : '—'],
    ['Total interest (best case)', (p) => p.category === 'LOAN' ? inr(loanTotals(a, p.details.minRateBps ?? 0, t).interestPaise) : '—'],
    ['Total interest (worst case)', (p) => p.category === 'LOAN' ? inr(loanTotals(a, p.details.maxRateBps ?? 0, t).interestPaise) : '—'],
    ['Fee on this amount', (p) => inr(Math.round((a * (p.details.processingFeeBps ?? 0)) / 10000))],
  ];
  return (
    <div className="space-y-6">
      <Card><CardBody className="flex flex-wrap items-end gap-4">
        <Field label="Amount (₹)" htmlFor="a"><Input id="a" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label="Tenure (months)" htmlFor="t"><Input id="t" type="number" min={1} max={480} value={tenure} onChange={(e) => setTenure(e.target.value)} /></Field>
        <button type="button" onClick={cmp.clear} className="pb-2 text-sm text-slate-500 underline">Clear selection</button>
      </CardBody></Card>
      <div className="overflow-x-auto rounded-3xl bg-white shadow-sm ring-1 ring-navy-50">
        <table className="w-full min-w-[640px] text-sm">
          <thead><tr className="bg-soft"><th className="p-4 text-left font-medium text-slate-500">&nbsp;</th>{ps.map((p) => <th key={p.code} className="p-4 text-left"><Link href={`/wealth/product-details?code=${p.code}`} className="text-base font-semibold text-navy hover:underline">{p.name}</Link></th>)}</tr></thead>
          <tbody>{rows.map(([k, f]) => <tr key={k} className="border-t border-navy-50"><th scope="row" className="p-4 text-left font-medium text-slate-500">{k}</th>{ps.map((p) => <td key={p.code} className="p-4 text-navy">{f(p)}</td>)}</tr>)}
            <tr className="border-t border-navy-50"><td />{ps.map((p) => <td key={p.code} className="p-4"><LinkButton href={`/wealth/application?code=${p.code}`} variant="accent" size="sm">Apply</LinkButton></td>)}</tr>
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">Lenders set your actual rate after their own checks. Figures are illustrations, not offers.</p>
    </div>
  );
}

export default function Comparison() {
  return <WealthPage open title="Compare loans" description="Side by side, with the full cost of borrowing — not just the headline rate."><Suspense fallback={<LoadingBlock rows={5} />}><Body /></Suspense></WealthPage>;
}
