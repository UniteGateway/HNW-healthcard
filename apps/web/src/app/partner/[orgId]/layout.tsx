'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { use, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, BedDouble, Building2, CalendarClock, Eye, FileCheck2, FlaskConical, Gauge, HeartPulse, IndianRupee, LayoutGrid, Pill, Receipt, School, Send, ShieldCheck, ShoppingBag, Star, Stethoscope, Users, QrCode } from 'lucide-react';
import { ErrorState, LoadingBlock, Notice, cn } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth, isStaff, type Me } from '@/lib/session';
import { useRealtime } from '@/lib/realtime';
import { StatusBadge } from '@/components/status';
import { humanize } from '@/lib/format';
import { OrgContext, type Org } from './org-context';

const initials = (n: string) => n.split(/\s+/).filter((w) => /^[A-Za-z]/.test(w)).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const RANK = { VIEWER: 0, STAFF: 1, ADMIN: 2, OWNER: 3 } as const;

function Shell({ orgId, me, children }: { orgId: string; me: Me; children: ReactNode }) {
  const path = usePathname();
  useRealtime();
  const q = useQuery({ queryKey: ['org', orgId], queryFn: () => api<Org>(`/orgs/${orgId}`) });
  if (q.isLoading) return <div className="mx-auto max-w-7xl p-6"><LoadingBlock rows={6} /></div>;
  if (q.error) return <div className="mx-auto max-w-7xl p-6"><ErrorState error={q.error} /></div>;
  const org = q.data!;
  const membership = me.organizations.find((o) => o.id === orgId);
  const role = membership?.role ?? null;
  const rank = role ? RANK[role] : -1;
  const ctx = { org, role, canAdmin: rank >= RANK.ADMIN, canOperate: rank >= RANK.STAFF };
  const base = `/partner/${orgId}`;
  const lists = org.type === 'DOCTOR_PRACTICE' ? 'My availability' : org.type === 'STAFFING_AGENCY' ? 'Staff listings' : org.type === 'HOSPITAL' ? 'OTs, beds & services' : org.type === 'DIAGNOSTIC_LAB' ? 'Tests & equipment' : 'Equipment';
  const pharmacy = org.type === 'PHARMACY';
  const seller = org.type === 'SELLER';
  const corporate = org.type === 'CORPORATE';
  const blood = org.type === 'BLOOD_BANK';
  const school = org.type === 'SCHOOL';
  const fin = org.type === 'FINANCIAL_PARTNER';
  const kioskOp = org.type === 'KIOSK_OPERATOR';
  const nav = kioskOp ? [
    { href: '/portal/kiosk/operator-overview', label: 'Kiosk portal', icon: Gauge },
    { href: `${base}/verification`, label: 'Licences & documents', icon: FileCheck2 },
    ...(ctx.canAdmin || isStaff(me) ? [{ href: `${base}/staff`, label: 'Staff & permissions', icon: ShieldCheck }] : []),
  ] : fin ? [
    { href: '/portal/finance-partner/overview', label: 'Financial partner portal', icon: Gauge },
    { href: `${base}/verification`, label: 'Licences & documents', icon: FileCheck2 },
    ...(ctx.canAdmin || isStaff(me) ? [{ href: `${base}/staff`, label: 'Staff & permissions', icon: ShieldCheck }] : []),
  ] : school ? [
    { href: '/portal/school/overview', label: 'School portal', icon: Gauge },
    { href: `${base}/verification`, label: 'Recognition & documents', icon: FileCheck2 },
    ...(ctx.canAdmin || isStaff(me) ? [{ href: `${base}/staff`, label: 'Staff & permissions', icon: ShieldCheck }] : []),
  ] : blood ? [
    { href: '/portal/blood-bank/overview', label: 'Blood centre dashboard', icon: Gauge },
    { href: `${base}/verification`, label: 'Verification & licences', icon: FileCheck2 },
    { href: `${base}/profile`, label: 'Profile', icon: Building2 },
    ...(ctx.canAdmin || isStaff(me) ? [{ href: `${base}/staff`, label: 'Staff & permissions', icon: ShieldCheck }, { href: `${base}/patient-access`, label: 'Access log', icon: Eye }] : []),
  ] : corporate ? [
    { href: '/portal/corporate/dashboard', label: 'Corporate dashboard', icon: Gauge },
    { href: `${base}/verification`, label: 'Verification & documents', icon: FileCheck2 },
    { href: `${base}/staff`, label: 'Team access', icon: ShieldCheck },
  ] : seller ? [
    { href: `${base}/seller`, label: 'Seller dashboard', icon: ShoppingBag },
    { href: `${base}/verification`, label: 'Verification & licences', icon: FileCheck2 },
    { href: `${base}/profile`, label: 'Business profile', icon: Building2 },
    ...(ctx.canAdmin || isStaff(me) ? [{ href: `${base}/staff`, label: 'Staff & permissions', icon: ShieldCheck }] : []),
  ] : pharmacy ? [
    { href: `${base}/pharmacy`, label: 'Pharmacy dashboard', icon: Pill },
    ...(org.verificationStatus === 'VERIFIED' ? [{ href: '/membership/qr-verification', label: 'Scan member card', icon: QrCode }] : []),
    { href: `${base}/professionals`, label: 'Pharmacists', icon: Users },
    { href: `${base}/verification`, label: 'Verification & licences', icon: FileCheck2 },
    { href: `${base}/profile`, label: 'Profile', icon: Building2 },
    ...(ctx.canAdmin || isStaff(me) ? [
      { href: `${base}/staff`, label: 'Staff & permissions', icon: ShieldCheck },
      { href: `${base}/patient-access`, label: 'Patient access log', icon: Eye },
      { href: `${base}/billing`, label: 'Billing statement', icon: Receipt },
    ] : []),
  ] : [
    { href: base, label: 'Dashboard', icon: Gauge },
    ...(org.verificationStatus === 'VERIFIED' ? [{ href: '/membership/qr-verification', label: 'Scan member card', icon: QrCode }] : []),
    ...(org.type === 'HOSPITAL' ? [{ href: `${base}/opd`, label: 'OPD clinic', icon: Stethoscope }, { href: `${base}/admissions`, label: 'Admissions desk', icon: HeartPulse }] : []),
    ...(org.type === 'DIAGNOSTIC_LAB' ? [{ href: `${base}/lab`, label: 'Lab operations', icon: FlaskConical }] : []),
    ...(['HOSPITAL', 'DOCTOR_PRACTICE', 'DIAGNOSTIC_LAB'].includes(org.type) ? [{ href: `${base}/camps`, label: 'School camps', icon: School }] : []),
    { href: `${base}/requests`, label: 'Incoming requests', icon: CalendarClock },
    { href: `${base}/listings`, label: lists, icon: org.type === 'HOSPITAL' ? BedDouble : LayoutGrid },
    ...(['HOSPITAL', 'STAFFING_AGENCY', 'DOCTOR_PRACTICE'].includes(org.type) ? [{ href: `${base}/professionals`, label: org.type === 'DOCTOR_PRACTICE' ? 'My credentials' : 'Professionals', icon: Users }] : []),
    ...(org.type === 'HOSPITAL' || org.type === 'DIAGNOSTIC_LAB' ? [{ href: `${base}/outgoing`, label: 'Hire from others (B2B)', icon: Send }] : []),
    { href: `${base}/verification`, label: 'Verification & licences', icon: FileCheck2 },
    { href: `${base}/profile`, label: 'Profile', icon: Building2 },
    ...(ctx.canAdmin || isStaff(me) ? [
      { href: `${base}/staff`, label: 'Staff & permissions', icon: ShieldCheck },
      { href: `${base}/patient-access`, label: 'Patient access log', icon: Eye },
      { href: `${base}/finance`, label: 'Payments & settlements', icon: IndianRupee },
      { href: `${base}/billing`, label: 'Billing statement', icon: Receipt },
    ] : []),
    { href: `${base}/performance`, label: 'Ratings & performance', icon: Star },
    { href: `${base}/analytics`, label: 'Utilisation & revenue', icon: BarChart3 },
  ];
  return (
    <OrgContext.Provider value={ctx}>
      <div className="mx-auto grid max-w-[1400px] gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[260px_1fr]">
        <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
          <div className="overflow-hidden rounded-3xl bg-navy-900 text-white shadow-card">
            <div className="relative isolate p-5">
              <div aria-hidden className="absolute -right-10 -top-10 -z-10 h-32 w-32 rounded-full bg-orange/30 blur-2xl" />
              <Link href="/partner" className="text-xs text-white/60 hover:text-white">← All workspaces</Link>
              <div className="mt-3 flex items-center gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-orange to-gold text-sm font-bold text-white shadow">{initials(org.displayName)}</span>
                <div className="min-w-0">
                  <h2 className="truncate font-semibold leading-tight">{org.displayName}</h2>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-orange-300">{humanize(org.type)}</p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-white/70"><StatusBadge status={org.verificationStatus} /> {role ? humanize(role) : 'HNW staff view'}</div>
            </div>
            <nav aria-label="Workspace" className="flex gap-1 overflow-x-auto border-t border-white/10 p-2 lg:flex-col">
              {nav.map((n) => {
                const active = n.href === base ? path === base : path.startsWith(n.href);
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
        <div className="min-w-0">
          {!role && <Notice tone="warning" className="mb-4">You are viewing this workspace as HNW staff (read-only). Actions are recorded in the audit log.</Notice>}
          {org.verificationStatus !== 'VERIFIED' && role && !path.endsWith('/verification') && (
            <Notice tone="warning" className="mb-4" title={`Verification ${humanize(org.verificationStatus).toLowerCase()}`}>
              Listings cannot go live until HNW verifies your licences. <Link className="underline" href={`${base}/verification`}>Open verification</Link>
            </Notice>
          )}
          {children}
        </div>
      </div>
    </OrgContext.Provider>
  );
}

export default function PartnerLayout({ children, params }: { children: ReactNode; params: Promise<{ orgId: string }> }) {
  const { orgId } = use(params);
  return <RequireAuth>{(me) => <Shell orgId={orgId} me={me}>{children}</Shell>}</RequireAuth>;
}
