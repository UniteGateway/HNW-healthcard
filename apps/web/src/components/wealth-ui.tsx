'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, Landmark, Scale, ShieldAlert, Wallet } from 'lucide-react';
import { Badge, Card, CardBody, EmptyState, ErrorState, Input, LoadingBlock, cn } from '@hnw/ui';
import {
  PARTNER_KIND_LABEL, RISK_LABEL, SUBTYPE_LABEL, WORK_LABEL,
  type PartnerKind, type ProductCategory, type ProductInput, type ProductSubtype, type RiskLevel, type WorkType,
} from '@hnw/validation';
import { api, qs } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { formatINR } from '@/lib/format';

/* ------------------------------------------------------------------ types */

export interface Partner { id: string; name: string; city: string; kind: PartnerKind | null; regulator: string | null; registrationNo: string | null; grievanceOfficer: string | null; grievanceEmail: string | null; grievancePhone: string | null; website: string | null }
export interface Product { id: string; code: string; category: ProductCategory; subtype: ProductSubtype; name: string; summary: string; status: string; reviewNote: string | null; details: ProductInput; isDemo: boolean; partner: Partner }
export interface HistoryItem { at: string; status: string; by: 'MEMBER' | 'PARTNER' | 'SYSTEM'; note?: string }
export interface Offer { amountPaise?: number; rateBps?: number; tenureMonths?: number; feePaise?: number; premiumPaise?: number; sumInsuredPaise?: number; conditions?: string; grievanceOfficer?: string; grievanceEmail?: string; coolingOffDays?: number; offeredAt?: string }
export interface Application {
  id: string; code: string; status: string; category: ProductCategory; amountPaise: number | null; tenureMonths: number | null; offer: Offer | null;
  completion: { reference: string; amountPaise: number | null; policyNumber: string | null; at: string } | null; offerExpiresAt: string | null; completedAt: string | null;
  createdAt: string; updatedAt: string; history: HistoryItem[]; product: Product; applicant: Record<string, unknown> | null; healthShared: boolean;
  documents?: Array<{ id: string; kind: string; status: string; note: string | null; createdAt: string }>; requiredDocs: string[];
}

/* ------------------------------------------------------------------ formatting */

export const pct = (bps?: number | null) => (bps == null ? '—' : `${bps % 100 ? (bps / 100).toFixed(2).replace(/0$/, '') : bps / 100}%`);
export const rateRange = (a?: number | null, b?: number | null) => (a == null || b == null ? '—' : a === b ? pct(a) : `${pct(a)} – ${pct(b)}`);
export const inr = (paise?: number | null) => (paise == null ? '—' : formatINR(paise));
/** Indian short form: ₹4.5 L, ₹1.2 Cr. */
export const inrShort = (paise?: number | null) => {
  if (paise == null) return '—';
  const r = paise / 100;
  if (r >= 1e7) return `₹${+(r / 1e7).toFixed(2)} Cr`;
  if (r >= 1e5) return `₹${+(r / 1e5).toFixed(2)} L`;
  return `₹${Math.round(r).toLocaleString('en-IN')}`;
};
export const months = (m?: number | null) => (m == null ? '—' : m % 12 === 0 && m >= 12 ? `${m / 12} yr` : `${m} mo`);
export const toPaise = (rupees: string) => Math.round(Number(rupees.replace(/[^\d.]/g, '')) * 100);

/* ------------------------------------------------------------------ layout */

const NAV = [
  { href: '/wealth', label: 'Overview', match: ['/wealth'] , exact: true },
  { href: '/wealth/financial-profile', label: 'My profile', match: ['/wealth/financial-profile'] },
  { href: '/wealth/loan-marketplace', label: 'Loans', match: ['/wealth/loan-marketplace', '/wealth/personal-loans', '/wealth/medical-loans', '/wealth/secured-loans', '/wealth/eligibility', '/wealth/comparison', '/wealth/application'] },
  { href: '/wealth/insurance-marketplace', label: 'Insurance', match: ['/wealth/insurance-marketplace', '/wealth/insurance-application'] },
  { href: '/wealth/investment-opportunities', label: 'Savings & investing', match: ['/wealth/investment-opportunities'] },
  { href: '/wealth/bank-card', label: 'Bank cards', match: ['/wealth/bank-card'] },
  { href: '/wealth/advisor-booking', label: 'Advisers', match: ['/wealth/advisor-booking'] },
  { href: '/wealth/status', label: 'My applications', match: ['/wealth/status', '/wealth/documents'] },
  { href: '/wealth/policy-vault', label: 'Policy vault', match: ['/wealth/policy-vault'] },
  { href: '/wealth/claim-assistance', label: 'Claims', match: ['/wealth/claim-assistance'] },
  { href: '/wealth/savings-goals', label: 'Goals', match: ['/wealth/savings-goals'] },
  { href: '/wealth/calculators', label: 'Calculators', match: ['/wealth/calculators'] },
  { href: '/wealth/investment-education', label: 'Learn', match: ['/wealth/investment-education'] },
  { href: '/wealth/bank-directory', label: 'Partners', match: ['/wealth/bank-directory'] },
  { href: '/wealth/transactions', label: 'Transactions', match: ['/wealth/transactions'] },
];

export function WealthNav() {
  const path = usePathname();
  return (
    <nav aria-label="Wealth" className="-mx-1 flex gap-1 overflow-x-auto pb-1">
      {NAV.map((n) => {
        const active = n.exact ? path === n.href : n.match.some((m) => path.startsWith(m));
        return <Link key={n.href} href={n.href} aria-current={active ? 'page' : undefined} className={cn('shrink-0 rounded-full px-3.5 py-1.5 text-sm transition', active ? 'bg-navy text-white' : 'bg-white text-slate-700 ring-1 ring-navy-100 hover:bg-gold/10')}>{n.label}</Link>;
      })}
    </nav>
  );
}

/** Shown on every wealth page: who does the regulated work, and how to spot fraud. */
export function RegulatoryNote({ className }: { className?: string }) {
  return (
    <aside className={cn('grid gap-3 rounded-2xl bg-navy-50 p-4 text-sm text-slate-700 ring-1 ring-navy-100 sm:grid-cols-[auto_1fr]', className)}>
      <Scale className="h-5 w-5 text-navy" aria-hidden />
      <div className="space-y-1">
        <p><span className="font-semibold text-navy">HNW is not a bank, lender, insurer or investment adviser.</span> Each product is offered by the licensed partner named on it, which alone decides on applications, policies and claims. HNW never holds your loan money, premiums or investments, and doesn’t guarantee any outcome.</p>
        <p className="flex items-start gap-1.5 text-slate-600"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" aria-hidden /> Never share an OTP, PIN or CVV. Report fraud on <a href="tel:1930" className="font-semibold underline">1930</a> or cybercrime.gov.in.</p>
      </div>
    </aside>
  );
}

export function WealthPage({ title, description, children, actions, open }: { title: ReactNode; description?: ReactNode; children: ReactNode; actions?: ReactNode; open?: boolean }) {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <WealthNav />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-gold-700"><Wallet className="h-3.5 w-3.5" aria-hidden /> Wealth & finance</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-navy">{title}</h1>
          {description && <p className="mt-1 max-w-3xl text-slate-600">{description}</p>}
        </div>
        {actions}
      </header>
      {open ? children : <RequireAuth>{() => children}</RequireAuth>}
      <RegulatoryNote />
    </div>
  );
}

/* ------------------------------------------------------------------ products */

export function PartnerLine({ p, className }: { p: Partner; className?: string }) {
  return (
    <p className={cn('flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500', className)}>
      <span className="inline-flex items-center gap-1 font-medium text-slate-700"><Landmark className="h-3.5 w-3.5" aria-hidden /> {p.name}</span>
      {p.regulator && <span className="inline-flex items-center gap-1"><BadgeCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden /> {p.regulator}-regulated{p.kind ? ` ${PARTNER_KIND_LABEL[p.kind].toLowerCase()}` : ''}</span>}
    </p>
  );
}

/** The 2–3 facts that matter most for each kind of product. */
export function keyFacts(p: Product): Array<[string, string]> {
  const d = p.details;
  switch (p.category) {
    case 'LOAN': return [['Interest (APR)', rateRange(d.minRateBps, d.maxRateBps)], ['Amount', `${inrShort(d.minAmountPaise)} – ${inrShort(d.maxAmountPaise)}`], ['Tenure', `${months(d.minTenureMonths)} – ${months(d.maxTenureMonths)}`], ['Processing fee', pct(d.processingFeeBps)]];
    case 'CARD': return [['Interest on unpaid balance', d.minRateBps != null ? `${rateRange(d.minRateBps, d.maxRateBps)} a year` : '—'], ['Minimum income', d.minMonthlyIncomePaise ? `${inrShort(d.minMonthlyIncomePaise)} / month` : '—']];
    case 'INSURANCE': return [['Premium from', d.premiumFromPaise ? `${inr(d.premiumFromPaise)} / year` : '—'], ['Cover', d.sumInsuredOptionsPaise.map(inrShort).join(' · ') || '—'], ...(d.waitingPeriodMonths != null ? [['Pre-existing waiting', months(d.waitingPeriodMonths)] as [string, string]] : [])];
    case 'INVESTMENT': return [['Riskometer', d.riskLevel ? RISK_LABEL[d.riskLevel as RiskLevel] : '—'], ...(d.minRateBps != null ? [['Interest', rateRange(d.minRateBps, d.maxRateBps)] as [string, string]] : [['Returns', 'Market-linked, not assured'] as [string, string]]), ...(d.lockInMonths ? [['Lock-in', months(d.lockInMonths)] as [string, string]] : [])];
    case 'ADVISORY': return [['Session fee', inr(d.sessionFeePaise)], ['Length', d.sessionMinutes ? `${d.sessionMinutes} minutes` : '—']];
  }
}

export const RISK_TONE: Record<string, 'success' | 'info' | 'warning' | 'danger' | 'orange'> = { LOW: 'success', LOW_TO_MODERATE: 'success', MODERATE: 'info', MODERATELY_HIGH: 'warning', HIGH: 'orange', VERY_HIGH: 'danger' };

export function ProductCard({ p, actions, compare }: { p: Product; actions?: ReactNode; compare?: { on: boolean; toggle: () => void; disabled: boolean } }) {
  return (
    <Card className="flex h-full flex-col">
      <CardBody className="flex flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="gold">{SUBTYPE_LABEL[p.subtype]}</Badge>
          {p.details.riskLevel && <Badge tone={RISK_TONE[p.details.riskLevel]}>Risk: {RISK_LABEL[p.details.riskLevel]}</Badge>}
          {p.isDemo && <Badge tone="neutral">Sample</Badge>}
        </div>
        <div>
          <h3 className="text-lg font-semibold text-navy"><Link href={`/wealth/product-details?code=${p.code}`} className="hover:underline">{p.name}</Link></h3>
          <PartnerLine p={p.partner} className="mt-1" />
        </div>
        <p className="text-sm text-slate-600">{p.summary}</p>
        <dl className="grid grid-cols-2 gap-2 rounded-2xl bg-soft p-3 text-sm">
          {keyFacts(p).map(([k, v]) => <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd className="font-semibold text-navy">{v}</dd></div>)}
        </dl>
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
          {actions ?? <Link href={`/wealth/product-details?code=${p.code}`} className="text-sm font-semibold text-orange-600 hover:underline">See full details</Link>}
          {compare && (
            <label className="ml-auto inline-flex items-center gap-2 text-sm text-slate-600">
              <input type="checkbox" checked={compare.on} disabled={compare.disabled && !compare.on} onChange={compare.toggle} className="h-4 w-4 rounded border-navy-200" /> Compare
            </label>
          )}
        </div>
      </CardBody>
    </Card>
  );
}

const COMPARE_KEY = 'hnw-compare-loans';
export function useCompare() {
  const [codes, setCodes] = useState<string[]>([]);
  useEffect(() => { try { setCodes(JSON.parse(localStorage.getItem(COMPARE_KEY) ?? '[]')); } catch { /* ignore */ } }, []);
  const save = (c: string[]) => { setCodes(c); localStorage.setItem(COMPARE_KEY, JSON.stringify(c)); };
  return { codes, toggle: (code: string) => save(codes.includes(code) ? codes.filter((x) => x !== code) : [...codes, code].slice(0, 3)), clear: () => save([]) };
}

export function useProducts(filter: { category?: ProductCategory; subtype?: string; q?: string; partner?: string }) {
  return useQuery({ queryKey: ['wealth', 'products', filter], queryFn: () => api<Product[]>(`/wealth/products${qs(filter)}`) });
}

/** A searchable grid of live products. Loans can be ticked for side-by-side comparison. */
export function ProductGrid({ category, subtypes, empty, compare, actions }: { category: ProductCategory; subtypes?: ProductSubtype[]; empty?: string; compare?: boolean; actions?: (p: Product) => ReactNode }) {
  const [q, setQ] = useState('');
  const [sub, setSub] = useState<string>('');
  const res = useProducts({ category, q: q || undefined });
  const cmp = useCompare();
  if (res.isLoading) return <LoadingBlock rows={4} />;
  if (res.error) return <ErrorState error={res.error} onRetry={() => res.refetch()} />;
  const list = (res.data ?? []).filter((p) => (!subtypes || subtypes.includes(p.subtype)) && (!sub || p.subtype === sub));
  const types = [...new Set((res.data ?? []).filter((p) => !subtypes || subtypes.includes(p.subtype)).map((p) => p.subtype))];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input aria-label="Search products" placeholder="Search by product or partner" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
        {types.length > 1 && (
          <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by type">
            <button type="button" onClick={() => setSub('')} aria-pressed={!sub} className={cn('rounded-full px-3 py-1.5 text-sm', !sub ? 'bg-navy text-white' : 'bg-white ring-1 ring-navy-100')}>All</button>
            {types.map((t) => <button type="button" key={t} onClick={() => setSub(t)} aria-pressed={sub === t} className={cn('rounded-full px-3 py-1.5 text-sm', sub === t ? 'bg-navy text-white' : 'bg-white ring-1 ring-navy-100')}>{SUBTYPE_LABEL[t]}</button>)}
          </div>
        )}
        {compare && cmp.codes.length > 0 && <Link href={`/wealth/comparison?codes=${cmp.codes.join(',')}`} className="ml-auto rounded-full bg-orange px-4 py-2 text-sm font-semibold text-white hover:bg-orange-600">Compare {cmp.codes.length} {cmp.codes.length === 1 ? 'loan' : 'loans'}</Link>}
      </div>
      {!list.length ? <EmptyState icon={<Landmark className="h-8 w-8" />} title="No products here yet" description={empty ?? 'No verified partner offers this on HNW right now.'} /> : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {list.map((p) => <ProductCard key={p.id} p={p} actions={actions?.(p)} compare={compare ? { on: cmp.codes.includes(p.code), toggle: () => cmp.toggle(p.code), disabled: cmp.codes.length >= 3 } : undefined} />)}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ statuses & timelines */

export const STATUS_TONE: Record<string, 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'gold' | 'orange'> = {
  SUBMITTED: 'info', INFO_REQUESTED: 'orange', KYC_VERIFIED: 'info', OFFERED: 'gold', ACCEPTED: 'success', COMPLETED: 'success', REJECTED: 'danger', DECLINED: 'neutral', WITHDRAWN: 'neutral', EXPIRED: 'neutral',
  INTIMATED: 'info', DOCS_REQUESTED: 'orange', UNDER_REVIEW: 'info', APPROVED: 'success', PARTIALLY_APPROVED: 'warning', SETTLED: 'success',
  NEW: 'orange', CONTACTED: 'info', CONVERTED: 'success', CLOSED: 'neutral', REQUESTED: 'orange', CONFIRMED: 'success', CANCELLED: 'neutral',
  DRAFT: 'neutral', PENDING_REVIEW: 'info', LIVE: 'success', PAUSED: 'warning', ACTIVE: 'success',
};

export function Timeline({ items, labels }: { items: HistoryItem[]; labels: Record<string, string> }) {
  const by = { MEMBER: 'You', PARTNER: 'Partner', SYSTEM: 'HNW' } as const;
  return (
    <ol className="relative space-y-4 border-l-2 border-navy-100 pl-5">
      {items.map((h, i) => (
        <li key={i} className="relative">
          <span aria-hidden className={cn('absolute -left-[27px] top-1 h-3 w-3 rounded-full ring-4 ring-white', i === items.length - 1 ? 'bg-orange' : 'bg-navy-200')} />
          <p className="text-sm font-semibold text-navy">{labels[h.status] ?? h.status}</p>
          <p className="text-xs text-slate-500">{new Date(h.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })} · {by[h.by]}</p>
          {h.note && <p className="mt-1 rounded-xl bg-soft px-3 py-2 text-sm text-slate-700">{h.note}</p>}
        </li>
      ))}
    </ol>
  );
}

export const workLabel = (w?: string) => (w ? WORK_LABEL[w as WorkType] ?? w : '—');

/** A minimal proportional bar, labelled in text, for principal vs interest and similar splits. */
export function SplitBar({ parts }: { parts: Array<{ label: string; value: number; color: string }> }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  return (
    <div className="space-y-2">
      <div className="flex h-3 overflow-hidden rounded-full bg-navy-50" role="img" aria-label={parts.map((p) => `${p.label} ${Math.round((p.value / total) * 100)}%`).join(', ')}>
        {parts.map((p, i) => <div key={p.label} style={{ width: `${(p.value / total) * 100}%`, background: p.color }} className={cn(i > 0 && 'border-l-2 border-white')} />)}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
        {parts.map((p) => <li key={p.label} className="flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: p.color }} /> {p.label}: <span className="font-semibold text-navy">{inr(p.value)}</span></li>)}
      </ul>
    </div>
  );
}
