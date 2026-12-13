'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { BarChart3, FileCheck2, Gauge, Gavel, IndianRupee, LayoutGrid, ScrollText, CalendarClock, CreditCard, Headphones, UserX, Truck } from 'lucide-react';
import { Notice, cn } from '@hnw/ui';
import { RequireAuth, isAdmin } from '@/lib/session';
import { useRealtime } from '@/lib/realtime';
import { Logo } from '@/components/brand';

const NAV = [
  ['', 'Overview', Gauge], ['/verifications', 'Provider verification', FileCheck2], ['/listings', 'Listing approval', LayoutGrid], ['/bookings', 'Bookings', CalendarClock],
  ['/disputes', 'Disputes', Gavel], ['/settlements', 'Settlements & ledger', IndianRupee], ['/membership', 'Membership plans', CreditCard], ['/card-deliveries', 'Printed cards', Truck], ['/support', 'Support desk', Headphones], ['/privacy', 'Privacy requests', UserX], ['/analytics', 'Analytics', BarChart3], ['/audit', 'Audit log', ScrollText],
] as const;

function Shell({ children, readOnly }: { children: ReactNode; readOnly: boolean }) {
  const path = usePathname();
  useRealtime();
  return (
    <div className="mx-auto grid max-w-[1400px] gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[250px_1fr]">
      <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
        <div className="overflow-hidden rounded-3xl bg-navy-900 text-white shadow-card">
          <div className="relative isolate p-5">
            <div aria-hidden className="absolute -right-10 -top-10 -z-10 h-32 w-32 rounded-full bg-orange/30 blur-2xl" />
            <Logo tone="light" className="h-9 w-auto" />
            <p className="mt-4 text-[11px] font-semibold uppercase tracking-wider text-orange-300">HNW administration</p>
            <h2 className="font-semibold">Infrastructure marketplace</h2>
          </div>
          <nav aria-label="Admin" className="flex gap-1 overflow-x-auto border-t border-white/10 p-2 lg:flex-col">
            {NAV.map(([href, label, Icon]) => {
              const full = `/admin/marketplace${href}`;
              const active = href === '' ? path === full : path.startsWith(full);
              return (
                <Link key={href} href={full} aria-current={active ? 'page' : undefined} className={cn('relative flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm transition', active ? 'bg-white/10 font-semibold text-white' : 'text-white/70 hover:bg-white/5 hover:text-white')}>
                  {active && <span aria-hidden className="absolute inset-y-2 left-0 hidden w-1 rounded-full bg-orange lg:block" />}
                  <Icon className={cn('h-4 w-4', active ? 'text-orange' : '')} /> {label}
                </Link>
              );
            })}
          </nav>
        </div>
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
