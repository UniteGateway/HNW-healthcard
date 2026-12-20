'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import {
  Activity, BarChart3, Inbox, Newspaper, Scale, CalendarClock, CreditCard, FileCheck2, FlaskConical, Gauge, Gavel, Gift, Headphones, Hospital, IndianRupee, KeyRound, Fingerprint, LayoutGrid,
  Building2, MonitorSmartphone, Droplet, MessagesSquare, Trophy, LineChart, Megaphone, Pill, Package, Receipt, ScrollText, ShieldAlert, ShieldCheck, ShoppingBag, Stethoscope, Store, Truck, Users, UserX, Wallet, Landmark, Handshake, type LucideIcon,
} from 'lucide-react';
import { Badge, Notice, cn } from '@hnw/ui';
import { ROLE_LABEL, can, type AdminPermission } from '@hnw/validation';
import { RequireAuth, type Me } from '@/lib/session';
import { useRealtime } from '@/lib/realtime';
import { Logo } from '@/components/brand';

type Item = { href: string; label: string; icon: LucideIcon; perm: AdminPermission; exact?: boolean };
const GROUPS: Array<{ title: string; items: Item[] }> = [
  { title: 'Overview', items: [
    { href: '/admin/executive-dashboard', label: 'Executive dashboard', icon: Gauge, perm: 'dashboard.view' },
    { href: '/admin/analytics', label: 'Platform analytics', icon: LineChart, perm: 'dashboard.view' },
    { href: '/admin/marketplace', label: 'Marketplace operations', icon: Store, perm: 'providers.view', exact: true },
  ] },
  { title: 'People', items: [
    { href: '/admin/members', label: 'Members', icon: Users, perm: 'members.view' },
    { href: '/admin/identity', label: 'Identity reviews', icon: Fingerprint, perm: 'members.manage' },
    { href: '/admin/permissions', label: 'Staff & permissions', icon: KeyRound, perm: 'members.view' },
  ] },
  { title: 'Providers', items: [
    { href: '/admin/marketplace/verifications', label: 'Partner approval', icon: FileCheck2, perm: 'providers.view' },
    { href: '/admin/hospitals', label: 'Hospitals', icon: Hospital, perm: 'providers.view' },
    { href: '/admin/doctors', label: 'Doctors', icon: Stethoscope, perm: 'providers.view' },
    { href: '/admin/labs', label: 'Labs', icon: FlaskConical, perm: 'providers.view' },
    { href: '/admin/pharmacies', label: 'Pharmacies', icon: Pill, perm: 'providers.view' },
    { href: '/admin/medicines', label: 'Medicine catalogue', icon: Package, perm: 'providers.view' },
    { href: '/admin/sellers', label: 'HNWmart sellers', icon: ShoppingBag, perm: 'providers.view' },
    { href: '/admin/blood-banks', label: 'Blood banks', icon: Droplet, perm: 'providers.view' },
    { href: '/admin/financial-partners', label: 'Financial partners', icon: Landmark, perm: 'finance.manage' },
    { href: '/admin/kiosks', label: 'Health kiosks', icon: MonitorSmartphone, perm: 'kiosks.manage' },
    { href: '/admin/marketplace/listings', label: 'Listing approval', icon: LayoutGrid, perm: 'providers.view' },
  ] },
  { title: 'Activity & money', items: [
    { href: '/admin/appointments', label: 'Appointments', icon: Activity, perm: 'activity.view' },
    { href: '/admin/marketplace/bookings', label: 'Marketplace bookings', icon: CalendarClock, perm: 'activity.view' },
    { href: '/admin/orders', label: 'Orders', icon: Receipt, perm: 'payments.view' },
    { href: '/admin/payments', label: 'Payments & refunds', icon: Wallet, perm: 'payments.view' },
    { href: '/admin/marketplace/settlements', label: 'Settlements & ledger', icon: IndianRupee, perm: 'providers.view' },
    { href: '/admin/marketplace/disputes', label: 'Disputes', icon: Gavel, perm: 'providers.view' },
  ] },
  { title: 'Membership', items: [
    { href: '/admin/marketplace/membership', label: 'Plans & agreements', icon: CreditCard, perm: 'members.view' },
    { href: '/admin/marketplace/card-deliveries', label: 'Printed cards', icon: Truck, perm: 'members.view' },
    { href: '/admin/agents', label: 'Sales partners', icon: Handshake, perm: 'agents.manage' },
  ] },
  { title: 'Rewards', items: [
    { href: '/admin/rewards', label: 'Rewards & withdrawals', icon: Gift, perm: 'rewards.manage' },
    { href: '/admin/campaigns', label: 'Campaigns', icon: Megaphone, perm: 'rewards.manage' },
    { href: '/admin/corporates-schools', label: 'Corporates & schools', icon: Building2, perm: 'corporates.manage' },
  ] },
  { title: 'Website', items: [
    { href: '/admin/content', label: 'Website content', icon: Newspaper, perm: 'content.manage' },
    { href: '/admin/legal', label: 'Legal documents', icon: Scale, perm: 'content.manage' },
    { href: '/admin/enquiries', label: 'Website enquiries', icon: Inbox, perm: 'enquiries.handle' },
  ] },
  { title: 'Trust & safety', items: [
    { href: '/admin/fraud-monitoring', label: 'Fraud monitoring', icon: ShieldAlert, perm: 'fraud.review' },
    { href: '/admin/community', label: 'Community moderation', icon: MessagesSquare, perm: 'community.moderate' },
    { href: '/admin/wellness', label: 'Wellness challenges', icon: Trophy, perm: 'wellness.manage' },
    { href: '/admin/compliance', label: 'Compliance', icon: ShieldCheck, perm: 'compliance.view' },
    { href: '/admin/marketplace/support', label: 'Support desk', icon: Headphones, perm: 'support.desk' },
    { href: '/admin/marketplace/privacy', label: 'Privacy requests', icon: UserX, perm: 'members.view' },
    { href: '/admin/marketplace/analytics', label: 'Marketplace analytics', icon: BarChart3, perm: 'providers.view' },
    { href: '/admin/marketplace/audit', label: 'Audit log', icon: ScrollText, perm: 'providers.view' },
  ] },
];

function Shell({ me, children }: { me: Me; children: ReactNode }) {
  const path = usePathname();
  useRealtime();
  const all = GROUPS.flatMap((g) => g.items);
  const current = all.filter((i) => (i.exact ? path === i.href : path === i.href || path.startsWith(`${i.href}/`))).sort((a, b) => b.href.length - a.href.length)[0];
  const allowed = !current || can(me.platformRole, current.perm);
  return (
    <div className="mx-auto grid max-w-[1440px] gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[260px_minmax(0,1fr)]">
      <aside className="min-w-0 lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:self-start lg:overflow-y-auto lg:rounded-3xl">
        <div className="overflow-hidden rounded-3xl bg-navy-900 text-white shadow-card">
          <div className="relative isolate p-5">
            <div aria-hidden className="absolute -right-10 -top-10 -z-10 h-32 w-32 rounded-full bg-orange/30 blur-2xl" />
            <Logo tone="light" className="h-9 w-auto" />
            <p className="mt-4 text-[11px] font-semibold uppercase tracking-wider text-orange-300">HNW administration</p>
            <p className="mt-1 flex items-center gap-2 text-sm font-semibold">{me.name} <Badge tone="gold">{ROLE_LABEL[me.platformRole]}</Badge></p>
          </div>
          <nav aria-label="Admin" className="flex gap-1 overflow-x-auto border-t border-white/10 p-2 lg:flex-col lg:gap-0">
            {GROUPS.map((g) => {
              const items = g.items.filter((i) => can(me.platformRole, i.perm));
              if (!items.length) return null;
              return (
                <div key={g.title} className="flex shrink-0 gap-1 lg:mb-2 lg:flex-col lg:gap-0.5">
                  <p className="hidden px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-white/40 lg:block">{g.title}</p>
                  {items.map((i) => {
                    const active = current?.href === i.href;
                    return (
                      <Link key={i.href} href={i.href} aria-current={active ? 'page' : undefined} className={cn('relative flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition', active ? 'bg-white/10 font-semibold text-white' : 'text-white/70 hover:bg-white/5 hover:text-white')}>
                        {active && <span aria-hidden className="absolute inset-y-2 left-0 hidden w-1 rounded-full bg-orange lg:block" />}
                        <i.icon className={cn('h-4 w-4', active ? 'text-orange' : '')} /> {i.label}
                      </Link>
                    );
                  })}
                </div>
              );
            })}
          </nav>
        </div>
      </aside>
      <div className="min-w-0">
        {!allowed ? <Notice tone="warning">Your role ({ROLE_LABEL[me.platformRole]}) can’t open this page. Ask a super administrator if you need access.</Notice> : <>
          {me.platformRole === 'SUPPORT_AGENT' && path.startsWith('/admin/marketplace') && <Notice tone="warning" className="mb-4">Support agent view: read-only. Approvals, dispute resolution and settlements require a platform administrator.</Notice>}
          {children}
        </>}
      </div>
    </div>
  );
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <RequireAuth staff>{(me) => <Shell me={me}>{children}</Shell>}</RequireAuth>;
}
