'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { use, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, BedDouble, CalendarClock, FileCheck2, Gauge, IndianRupee, LayoutGrid, Send, Star, Users } from 'lucide-react';
import { ErrorState, LoadingBlock, Notice, cn } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth, isStaff, type Me } from '@/lib/session';
import { useRealtime } from '@/lib/realtime';
import { StatusBadge } from '@/components/status';
import { humanize } from '@/lib/format';
import { OrgContext, type Org } from './org-context';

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
  const nav = [
    { href: base, label: 'Dashboard', icon: Gauge },
    { href: `${base}/requests`, label: 'Incoming requests', icon: CalendarClock },
    { href: `${base}/listings`, label: lists, icon: org.type === 'HOSPITAL' ? BedDouble : LayoutGrid },
    ...(['HOSPITAL', 'STAFFING_AGENCY', 'DOCTOR_PRACTICE'].includes(org.type) ? [{ href: `${base}/professionals`, label: org.type === 'DOCTOR_PRACTICE' ? 'My credentials' : 'Professionals', icon: Users }] : []),
    ...(org.type === 'HOSPITAL' || org.type === 'DIAGNOSTIC_LAB' ? [{ href: `${base}/outgoing`, label: 'Hire from others (B2B)', icon: Send }] : []),
    { href: `${base}/verification`, label: 'Verification & licences', icon: FileCheck2 },
    ...(ctx.canAdmin || isStaff(me) ? [{ href: `${base}/finance`, label: 'Payments & settlements', icon: IndianRupee }] : []),
    { href: `${base}/performance`, label: 'Ratings & performance', icon: Star },
    { href: `${base}/analytics`, label: 'Utilisation & revenue', icon: BarChart3 },
  ];
  return (
    <OrgContext.Provider value={ctx}>
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[240px_1fr]">
        <aside className="lg:sticky lg:top-20 lg:self-start">
          <div className="mb-4">
            <Link href="/partner" className="text-xs text-slate-500 hover:underline">← All workspaces</Link>
            <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-orange">{humanize(org.type)}</p>
            <h2 className="font-semibold leading-tight text-navy">{org.displayName}</h2>
            <div className="mt-1 flex items-center gap-2 text-xs text-slate-500"><StatusBadge status={org.verificationStatus} /> {role ? humanize(role) : 'HNW staff view'}</div>
          </div>
          <nav aria-label="Workspace" className="flex gap-1 overflow-x-auto lg:flex-col">
            {nav.map((n) => {
              const active = n.href === base ? path === base : path.startsWith(n.href);
              return (
                <Link key={n.href} href={n.href} aria-current={active ? 'page' : undefined} className={cn('flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-sm', active ? 'bg-navy text-white' : 'text-slate-700 hover:bg-navy-50')}>
                  <n.icon className="h-4 w-4" /> {n.label}
                </Link>
              );
            })}
          </nav>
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
