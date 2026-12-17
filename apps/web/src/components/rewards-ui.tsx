'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { ShieldCheck } from 'lucide-react';
import { Badge, cn } from '@hnw/ui';
import { REFERRAL_STATUS_LABEL, type ReferralStatus } from '@hnw/validation';
import { formatINR, fmtDate } from '@/lib/format';
import type { Progress, RewardCampaignView } from '@/lib/rewards';

const NAV: Array<[string, string]> = [
  ['/rewards', 'Overview'],
  ['/rewards/referral-program', 'Refer friends'],
  ['/rewards/campaign-details', 'Campaigns'],
  ['/rewards/reward-wallet', 'Rewards balance'],
  ['/rewards/transaction-history', 'History'],
  ['/rewards/disputes', 'Help'],
];
const SECTION: Record<string, string> = {
  '/rewards/referral-code': '/rewards/referral-program', '/rewards/share-link': '/rewards/referral-program', '/rewards/referral-network': '/rewards/referral-program',
  '/rewards/conversion-status': '/rewards/referral-program', '/rewards/qualifying-referrals': '/rewards/referral-program',
  '/rewards/cashback-products': '/rewards/campaign-details', '/rewards/progress-meter': '/rewards/campaign-details',
  '/rewards/reward-calculation': '/rewards/transaction-history', '/rewards/withdrawal': '/rewards/reward-wallet', '/rewards/payout-details': '/rewards/reward-wallet',
};

export function RewardsShell({ title, description, children, actions }: { title: ReactNode; description?: ReactNode; children: ReactNode; actions?: ReactNode }) {
  const path = usePathname();
  const section = SECTION[path] ?? path;
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <nav aria-label="Rewards" className="flex gap-1 overflow-x-auto rounded-full bg-navy-50 p-1">
        {NAV.map(([href, label]) => {
          const active = section === href;
          return <Link key={href} href={href} aria-current={active ? 'page' : undefined} className={cn('shrink-0 rounded-full px-4 py-2 text-sm font-medium transition', active ? 'bg-white text-navy shadow-sm' : 'text-slate-600 hover:text-navy')}>{label}</Link>;
        })}
      </nav>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-orange-600">Rewards & referrals</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-navy">{title}</h1>
          {description && <p className="mt-2 max-w-2xl text-slate-600">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </div>
  );
}

export const ENTRY_TONE = { PENDING: 'warning', AVAILABLE: 'success', REVERSED: 'neutral' } as const;
export const ENTRY_LABEL = { PENDING: 'On hold', AVAILABLE: 'Ready', REVERSED: 'Cancelled' } as const;
export function EntryBadge({ status }: { status: keyof typeof ENTRY_TONE }) {
  return <Badge tone={ENTRY_TONE[status]}>{ENTRY_LABEL[status]}</Badge>;
}
const REF_TONE: Record<ReferralStatus, 'info' | 'success' | 'warning' | 'neutral'> = { JOINED: 'info', QUALIFIED: 'success', HELD: 'warning', REJECTED: 'neutral' };
export function ReferralBadge({ status }: { status: ReferralStatus }) {
  return <Badge tone={REF_TONE[status]} title={REFERRAL_STATUS_LABEL[status]}>{status === 'JOINED' ? 'Signed up' : status === 'QUALIFIED' ? 'Qualified' : status === 'HELD' ? 'Being checked' : 'Not eligible'}</Badge>;
}
export const PAYOUT_TONE = { REQUESTED: 'warning', PAID: 'success', REJECTED: 'danger' } as const;
export const PAYOUT_LABEL = { REQUESTED: 'Being processed', PAID: 'Sent', REJECTED: 'Not processed' } as const;

/** Thin progress bar with a text label, so progress is never shown by colour alone. */
export function Meter({ value, max, label, tone = 'orange', suffix = '' }: { value: number; max: number; label: ReactNode; tone?: 'orange' | 'navy' | 'green'; suffix?: string }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div>
      <div className="mb-1.5 flex justify-between gap-2 text-xs text-slate-600"><span>{label}</span><span className="shrink-0 font-semibold text-navy">{pct}%{suffix}</span></div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <div className={cn('h-full rounded-full transition-all', tone === 'orange' ? 'bg-orange' : tone === 'green' ? 'bg-emerald-600' : 'bg-navy')} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function ReferralSteps({ progress }: { progress: Progress }) {
  return (
    <ol className="flex flex-wrap gap-2" aria-label={`${progress.done} of ${progress.required} qualified referrals`}>
      {Array.from({ length: progress.required }, (_, i) => (
        <li key={i} className={cn('grid h-10 w-10 place-items-center rounded-full text-sm font-semibold ring-1', i < progress.done ? 'bg-emerald-600 text-white ring-emerald-600' : 'bg-white text-slate-500 ring-slate-200')}>{i < progress.done ? '✓' : i + 1}</li>
      ))}
    </ol>
  );
}

export function BudgetLine({ c }: { c: RewardCampaignView }) {
  return (
    <div className="space-y-1.5">
      <Meter value={c.budgetPaise - c.budgetLeftPaise} max={c.budgetPaise} label={`${formatINR(c.budgetLeftPaise)} of ${formatINR(c.budgetPaise)} budget left`} tone="navy" suffix=" used" />
      <p className="text-xs text-slate-500">{c.open ? `Runs until ${fmtDate(c.endsAt)}. Rewards stop when the budget is used up.` : c.closedReason}</p>
    </div>
  );
}

export function CampaignCard({ c, cta }: { c: RewardCampaignView; cta?: ReactNode }) {
  return (
    <article className="flex flex-col gap-4 rounded-3xl bg-white p-5 shadow-card ring-1 ring-navy-100">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={c.kind === 'REFERRAL_BONUS' ? 'orange' : c.kind === 'CASHBACK' ? 'success' : 'gold'}>{c.kind === 'REFERRAL_BONUS' ? 'Referral bonus' : c.kind === 'CASHBACK' ? 'Cashback' : 'Unlock with referrals'}</Badge>
        {!c.open && <Badge tone="neutral">{c.closedReason ?? 'Closed'}</Badge>}
        {c.isDemo && <Badge tone="neutral">Sample</Badge>}
      </div>
      <div>
        <h3 className="text-lg font-semibold text-navy">{c.name}</h3>
        <p className="mt-1 text-sm text-slate-600">{c.headline}</p>
      </div>
      <BudgetLine c={c} />
      <div className="mt-auto flex flex-wrap gap-2">
        <Link href={`/rewards/campaign-details?id=${c.code}`} className="text-sm font-semibold text-orange-600 hover:underline">Full terms</Link>
        {cta}
      </div>
    </article>
  );
}

export function FairPlayNote() {
  return (
    <aside className="flex gap-3 rounded-2xl bg-navy-50 p-4 text-sm text-slate-700">
      <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-navy" aria-hidden />
      <div>
        <p className="font-semibold text-navy">How HNW keeps rewards fair</p>
        <p className="mt-1">You’re rewarded only for friends you invite yourself, and only after they buy a paid membership. Nobody earns from their friends’ friends, joining is free, and rewards come from HNW’s campaign budget, never from the money your friends pay. Rewards wait until refunds or returns are no longer possible. Your balance can be withdrawn to your own bank account or UPI ID; it can’t be spent or transferred.</p>
      </div>
    </aside>
  );
}

export function SampleNotice() {
  return <p className="text-xs text-slate-500">Test mode: campaigns are sample data and withdrawals go to a test payout service. No real money moves until HNW connects its payment provider.</p>;
}
