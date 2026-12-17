'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { BarChart3, BadgeCheck, Banknote, ClipboardCheck, FileHeart, FileSearch, Gauge, Inbox, Landmark, Lock, PhoneCall, Scale, ShieldCheck, Tags } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { Badge, Card, EmptyState, ErrorState, LoadingBlock, Table, Td, cn } from '@hnw/ui';
import { APP_STATUS_LABEL, completedLabel, type ProductCategory } from '@hnw/validation';
import { api } from '@/lib/api';
import { ago, formatINR } from '@/lib/format';
import { STATUS_TONE } from './wealth-ui';
import type { Me } from '@/lib/session';

type FinOrg = Me['organizations'][number];
interface Ctx { org: FinOrg; orgs: FinOrg[]; canAdmin: boolean; canOperate: boolean }
const FinContext = createContext<Ctx | null>(null);
export const useFinOrg = () => { const c = useContext(FinContext); if (!c) throw new Error('useFinOrg outside finance shell'); return c; };
const RANK = { VIEWER: 1, STAFF: 2, ADMIN: 3, OWNER: 4 } as const;
export const FIN_KEY = 'hnw-fin-org';
const NAV = [
  { href: '/portal/finance-partner/overview', label: 'Overview', icon: Gauge },
  { href: '/portal/finance-partner/offers', label: 'Products & offers', icon: Tags },
  { href: '/portal/finance-partner/consented-leads', label: 'Consented leads', icon: PhoneCall },
  { href: '/portal/finance-partner/applications', label: 'Applications', icon: Inbox },
  { href: '/portal/finance-partner/kyc-review', label: 'KYC review', icon: FileSearch },
  { href: '/portal/finance-partner/underwriting', label: 'Underwriting', icon: Scale },
  { href: '/portal/finance-partner/disbursement-tracking', label: 'Disbursement & issue', icon: Banknote },
  { href: '/portal/finance-partner/insurance-administration', label: 'Policies', icon: ShieldCheck },
  { href: '/portal/finance-partner/claims', label: 'Claims', icon: FileHeart },
  { href: '/portal/finance-partner/analytics', label: 'Analytics', icon: BarChart3 },
  { href: '/portal/finance-partner/verification', label: 'Verification', icon: BadgeCheck },
];

export function FinShell({ me, children }: { me: Me; children: ReactNode }) {
  const path = usePathname();
  const orgs = me.organizations.filter((o) => o.type === 'FINANCIAL_PARTNER');
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => { setSelected(localStorage.getItem(FIN_KEY)); }, []);
  if (!orgs.length) {
    return (
      <div className="mx-auto max-w-3xl p-6">
        <EmptyState icon={<Landmark className="h-8 w-8" />} title="No financial partner workspace yet" description="Register your bank, NBFC, insurer or advisory firm. HNW checks your RBI, IRDAI, SEBI or AMFI registration first."
          action={<Link href="/partner/register?type=FINANCIAL_PARTNER" className="text-sm font-semibold text-orange-600 hover:underline">Register as a financial partner</Link>} />
      </div>
    );
  }
  const org = orgs.find((o) => o.id === selected) ?? orgs[0]!;
  const rank = RANK[org.role];
  return (
    <FinContext.Provider value={{ org, orgs, canAdmin: rank >= RANK.ADMIN, canOperate: rank >= RANK.STAFF }}>
      <div className="mx-auto grid max-w-[1400px] gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[260px_1fr]">
        <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
          <div className="overflow-hidden rounded-3xl bg-navy-900 text-white shadow-card">
            <div className="relative isolate p-5">
              <div aria-hidden className="absolute -right-10 -top-10 -z-10 h-32 w-32 rounded-full bg-gold-500/30 blur-2xl" />
              <p className="text-[11px] font-semibold uppercase tracking-wider text-gold-300">Financial partner</p>
              <div className="mt-3 flex items-center gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-gold-500 to-orange text-white shadow"><Landmark className="h-5 w-5" /></span>
                <div className="min-w-0"><h2 className="truncate font-semibold leading-tight">{org.displayName}</h2><p className="truncate text-xs text-white/60">{org.city} · {org.role.toLowerCase()}</p></div>
              </div>
              {orgs.length > 1 && (
                <label className="mt-3 block text-xs text-white/70">Switch workspace
                  <select value={org.id} onChange={(e) => { localStorage.setItem(FIN_KEY, e.target.value); setSelected(e.target.value); }} className="mt-1 block w-full rounded-lg bg-white/10 px-2 py-1.5 text-sm text-white">
                    {orgs.map((o) => <option key={o.id} value={o.id} className="text-ink">{o.displayName}</option>)}
                  </select>
                </label>
              )}
              {org.verificationStatus !== 'VERIFIED' && <Link href="/portal/finance-partner/verification" className="mt-3 block rounded-xl bg-orange/20 px-3 py-2 text-xs text-orange-100 underline">Verification {org.verificationStatus.toLowerCase()}: add your regulator details</Link>}
            </div>
            <nav aria-label="Financial partner" className="flex gap-1 overflow-x-auto border-t border-white/10 p-2 lg:flex-col">
              {NAV.map((n) => {
                const active = path.startsWith(n.href);
                return (
                  <Link key={n.href} href={n.href} aria-current={active ? 'page' : undefined} className={cn('relative flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm transition', active ? 'bg-white/10 font-semibold text-white' : 'text-white/70 hover:bg-white/5 hover:text-white')}>
                    {active && <span aria-hidden className="absolute inset-y-2 left-0 hidden w-1 rounded-full bg-gold-300 lg:block" />}
                    <n.icon className={cn('h-4 w-4', active ? 'text-gold-300' : '')} /> {n.label}
                  </Link>
                );
              })}
            </nav>
            <p className="flex gap-2 border-t border-white/10 p-4 text-[11px] text-white/60"><Lock className="h-4 w-4 shrink-0" /> You see a member’s details only after they consent to you. Never their medical records.</p>
          </div>
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
    </FinContext.Provider>
  );
}

export function FinHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-gold-700"><ClipboardCheck className="h-3.5 w-3.5" aria-hidden /> Partner portal</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-navy sm:text-3xl">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-slate-600">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export interface PartnerApp {
  id: string; code: string; status: string; category: string; amountPaise: number | null; tenureMonths: number | null; createdAt: string; updatedAt: string; offerExpiresAt: string | null;
  product: { name: string; code: string; subtype: string }; applicantName: string; city: string | null; docs: number; docsAccepted: number;
}

/** A list of applications for one stage, each opening the shared detail view. */
export function AppQueue({ status, statuses, empty, extra }: { status?: string; statuses?: string[]; empty: string; extra?: (a: PartnerApp) => ReactNode }) {
  const { org } = useFinOrg();
  const q = useQuery({ queryKey: ['fin', org.id, 'apps', status ?? 'ALL'], queryFn: () => api<PartnerApp[]>(`/orgs/${org.id}/finance/applications${status ? `?status=${status}` : ''}`) });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} />;
  const rows = q.data!.filter((a) => !statuses || statuses.includes(a.status));
  if (!rows.length) return <EmptyState icon={<Inbox className="h-8 w-8" />} title="Nothing waiting" description={empty} />;
  return (
    <Card><Table head={['Application', 'Applicant', 'Product', 'Amount', 'Documents', 'Status', '']}>
      {rows.map((a) => (
        <tr key={a.id}>
          <Td className="font-mono text-xs">{a.code}<span className="block font-sans text-slate-500">{ago(a.createdAt)}</span></Td>
          <Td className="font-medium">{a.applicantName}<span className="block text-xs font-normal text-slate-500">{a.city ?? ''}</span></Td>
          <Td>{a.product.name}</Td>
          <Td className="tabular-nums">{a.amountPaise ? formatINR(a.amountPaise) : '—'}{a.tenureMonths ? <span className="block text-xs text-slate-500">{a.tenureMonths} months</span> : null}</Td>
          <Td className="tabular-nums">{a.docsAccepted}/{a.docs} accepted</Td>
          <Td><Badge tone={STATUS_TONE[a.status]}>{a.status === 'COMPLETED' ? completedLabel(a.category as ProductCategory) : APP_STATUS_LABEL[a.status as keyof typeof APP_STATUS_LABEL]}</Badge>{extra?.(a)}</Td>
          <Td><Link href={`/portal/finance-partner/applications?id=${a.id}`} className="text-sm font-semibold text-orange-600 hover:underline">Open</Link></Td>
        </tr>
      ))}
    </Table></Card>
  );
}
