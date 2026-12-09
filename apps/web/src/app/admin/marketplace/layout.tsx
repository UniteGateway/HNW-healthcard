'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { BarChart3, FileCheck2, Gauge, Gavel, IndianRupee, LayoutGrid, ScrollText, CalendarClock } from 'lucide-react';
import { Notice, cn } from '@hnw/ui';
import { RequireAuth, isAdmin } from '@/lib/session';
import { useRealtime } from '@/lib/realtime';

const NAV = [
  ['', 'Overview', Gauge], ['/verifications', 'Provider verification', FileCheck2], ['/listings', 'Listing approval', LayoutGrid], ['/bookings', 'Bookings', CalendarClock],
  ['/disputes', 'Disputes', Gavel], ['/settlements', 'Settlements & ledger', IndianRupee], ['/analytics', 'Analytics', BarChart3], ['/audit', 'Audit log', ScrollText],
] as const;

function Shell({ children, readOnly }: { children: ReactNode; readOnly: boolean }) {
  const path = usePathname();
  useRealtime();
  return (
    <div className="mx-auto grid max-w-7xl gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[220px_1fr]">
      <aside className="lg:sticky lg:top-20 lg:self-start">
        <p className="text-xs font-semibold uppercase tracking-wide text-orange">HNW administration</p>
        <h2 className="mb-3 font-semibold text-navy">Infrastructure marketplace</h2>
        <nav aria-label="Admin" className="flex gap-1 overflow-x-auto lg:flex-col">
          {NAV.map(([href, label, Icon]) => {
            const full = `/admin/marketplace${href}`;
            const active = href === '' ? path === full : path.startsWith(full);
            return <Link key={href} href={full} aria-current={active ? 'page' : undefined} className={cn('flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-sm', active ? 'bg-navy text-white' : 'text-slate-700 hover:bg-navy-50')}><Icon className="h-4 w-4" /> {label}</Link>;
          })}
        </nav>
      </aside>
      <div className="min-w-0">
        {readOnly && <Notice tone="warning" className="mb-4">Support agent view: read-only. Approvals, dispute resolution and settlements require a platform administrator.</Notice>}
        {children}
      </div>
    </div>
  );
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <RequireAuth staff>{(me) => <Shell readOnly={!isAdmin(me)}>{children}</Shell>}</RequireAuth>;
}
