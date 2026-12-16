'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { BarChart3, Building2, ClipboardList, Copy, CreditCard, FileSpreadsheet, Gift, Gauge, Receipt, ShoppingCart, Users } from 'lucide-react';
import { Badge, Button, EmptyState, Modal, Notice, cn } from '@hnw/ui';
import { VOUCHER_STATUS_LABELS, type VoucherStatus } from '@hnw/validation';
import type { Me } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import type { IssuedCode } from '@/lib/corporate';

type CorpOrg = Me['organizations'][number];
interface Ctx { org: CorpOrg; orgs: CorpOrg[]; canAdmin: boolean; canOperate: boolean; select: (id: string) => void }
const CorpContext = createContext<Ctx | null>(null);
export const useCorp = () => {
  const c = useContext(CorpContext);
  if (!c) throw new Error('useCorp outside corporate shell');
  return c;
};

const RANK = { VIEWER: 1, STAFF: 2, ADMIN: 3, OWNER: 4 } as const;
const KEY = 'hnw-corp-org';

const NAV = [
  { href: '/portal/corporate/dashboard', label: 'Dashboard', icon: Gauge },
  { href: '/portal/corporate/employee-enrollment', label: 'Employees', icon: Users },
  { href: '/portal/corporate/bulk-purchase', label: 'Buy memberships', icon: ShoppingCart },
  { href: '/portal/corporate/card-allocation', label: 'Assign cards', icon: CreditCard },
  { href: '/portal/corporate/gifting', label: 'Gift memberships', icon: Gift },
  { href: '/portal/corporate/billing', label: 'Billing & invoices', icon: Receipt },
  { href: '/portal/corporate/benefit-utilization', label: 'Benefit use', icon: BarChart3 },
  { href: '/portal/corporate/hr-reports', label: 'HR reports', icon: FileSpreadsheet },
  { href: '/portal/corporate/profile', label: 'Company profile', icon: Building2 },
];

export function CorporateShell({ me, children }: { me: Me; children: ReactNode }) {
  const path = usePathname();
  const orgs = me.organizations.filter((o) => o.type === 'CORPORATE');
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => { setSelected(localStorage.getItem(KEY)); }, []);
  if (!orgs.length) {
    return (
      <div className="mx-auto max-w-3xl p-6">
        <EmptyState icon={<Building2 className="h-8 w-8" />} title="No company workspace yet" description="Register your company to buy HNW memberships for your employees. HNW verifies your business and GST registration first."
          action={<Link href="/partner/register?type=CORPORATE" className="text-sm font-semibold text-orange-600 hover:underline">Register your company</Link>} />
      </div>
    );
  }
  const org = orgs.find((o) => o.id === selected) ?? orgs[0];
  const rank = RANK[org.role];
  const select = (id: string) => { localStorage.setItem(KEY, id); setSelected(id); };
  return (
    <CorpContext.Provider value={{ org, orgs, canAdmin: rank >= RANK.ADMIN, canOperate: rank >= RANK.STAFF, select }}>
      <div className="mx-auto grid max-w-[1400px] gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[260px_1fr]">
        <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
          <div className="overflow-hidden rounded-3xl bg-navy-900 text-white shadow-card">
            <div className="relative isolate p-5">
              <div aria-hidden className="absolute -right-10 -top-10 -z-10 h-32 w-32 rounded-full bg-orange/30 blur-2xl" />
              <p className="text-[11px] font-semibold uppercase tracking-wider text-orange-300">Corporate dashboard</p>
              <div className="mt-3 flex items-center gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-orange to-gold text-white shadow"><Building2 className="h-5 w-5" /></span>
                <div className="min-w-0"><h2 className="truncate font-semibold leading-tight">{org.displayName}</h2><p className="truncate text-xs text-white/60">{org.city} · {org.role.toLowerCase()}</p></div>
              </div>
              {orgs.length > 1 && (
                <label className="mt-3 block text-xs text-white/70">Switch company
                  <select value={org.id} onChange={(e) => select(e.target.value)} className="mt-1 block w-full rounded-lg bg-white/10 px-2 py-1.5 text-sm text-white">
                    {orgs.map((o) => <option key={o.id} value={o.id} className="text-ink">{o.displayName}</option>)}
                  </select>
                </label>
              )}
              {org.verificationStatus !== 'VERIFIED' && <Link href={`/partner/${org.id}/verification`} className="mt-3 block rounded-xl bg-orange/20 px-3 py-2 text-xs text-orange-100 underline">Verification {org.verificationStatus.toLowerCase()}: upload your documents</Link>}
            </div>
            <nav aria-label="Corporate dashboard" className="flex gap-1 overflow-x-auto border-t border-white/10 p-2 lg:flex-col">
              {NAV.map((n) => {
                const active = path.startsWith(n.href);
                return (
                  <Link key={n.href} href={n.href} aria-current={active ? 'page' : undefined} className={cn('relative flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm transition', active ? 'bg-white/10 font-semibold text-white' : 'text-white/70 hover:bg-white/5 hover:text-white')}>
                    {active && <span aria-hidden className="absolute inset-y-2 left-0 hidden w-1 rounded-full bg-orange lg:block" />}
                    <n.icon className={cn('h-4 w-4', active ? 'text-orange' : '')} /> {n.label}
                  </Link>
                );
              })}
            </nav>
          </div>
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
    </CorpContext.Provider>
  );
}

export function PrivacyPromise({ className }: { className?: string }) {
  return (
    <aside className={cn('gap-3 rounded-2xl bg-navy-50 p-4 text-xs text-slate-700', className)}>
      <ClipboardList className="mt-0.5 h-4 w-4 shrink-0 text-navy" aria-hidden />
      <p><span className="font-semibold text-navy">What you can see.</span> Who has been given a card and whether they activated it. Never their health records, appointments, prescriptions or test results. Usage reports show counts only, and any group smaller than 5 people is hidden.</p>
    </aside>
  );
}

const TONE: Record<VoucherStatus, 'success' | 'warning' | 'neutral' | 'danger' | 'info'> = { AVAILABLE: 'info', ASSIGNED: 'warning', REDEEMED: 'success', REVOKED: 'danger', EXPIRED: 'neutral' };
export function VoucherBadge({ status }: { status: VoucherStatus }) {
  return <Badge tone={TONE[status]}>{VOUCHER_STATUS_LABELS[status]}</Badge>;
}

/** Shows a freshly issued redemption code once, with a message ready to paste into email or chat. */
export function CodeReveal({ issued, onClose, link = '/membership/corporate-activation' }: { issued: IssuedCode | null; onClose: () => void; link?: string }) {
  const [copied, setCopied] = useState<string | null>(null);
  if (!issued) return null;
  const to = issued.employee?.name ?? issued.recipientName ?? 'there';
  const url = typeof window !== 'undefined' ? `${window.location.origin}${link}` : link;
  const message = `Hi ${to.replace(/ \(Sample\)$/, '')},\n\nYou have an HNW ${issued.plan} membership waiting for you. Sign in or create a free HNW account, then enter this code at ${url}:\n\n${issued.code}\n\nThe code works once and expires on ${fmtDate(issued.expiresAt)}.`;
  const copy = async (what: string, text: string) => { try { await navigator.clipboard.writeText(text); setCopied(what); } catch { setCopied(null); } };
  return (
    <Modal open onClose={onClose} title={`Code for ${to}`} footer={<Button onClick={onClose}>Done</Button>}>
      <div className="space-y-4 text-sm">
        <Notice tone="warning" title="Copy it now">For security HNW stores only a fingerprint of this code, so it can’t be shown again. If it’s lost, issue a new one; the old code then stops working.</Notice>
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-navy-900 px-4 py-3 text-white">
          <code className="font-mono text-lg tracking-wider" data-testid="issued-code">{issued.code}</code>
          <Button size="sm" variant="secondary" onClick={() => copy('code', issued.code)}><Copy className="h-4 w-4" /> {copied === 'code' ? 'Copied' : 'Copy'}</Button>
        </div>
        <div>
          <p className="mb-1 font-semibold text-navy">Message to send</p>
          <pre className="whitespace-pre-wrap rounded-2xl bg-slate-50 p-3 font-sans text-xs text-slate-700">{message}</pre>
          <Button size="sm" variant="ghost" className="mt-2" onClick={() => copy('msg', message)}><Copy className="h-4 w-4" /> {copied === 'msg' ? 'Message copied' : 'Copy message'}</Button>
        </div>
        <p className="text-xs text-slate-500">HNW doesn’t send this message yet (email and SMS are in test mode), so please send it yourself. Reference {issued.reference}.</p>
      </div>
    </Modal>
  );
}

export function SampleNote({ show }: { show?: boolean }) {
  if (!show) return null;
  return <Notice tone="info">Sample company with fictional employees. No real money was paid and no real cards were issued.</Notice>;
}
