'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { BadgeCheck, BarChart3, CalendarDays, FlaskConical, FolderLock, History, IndianRupee, Radio, Repeat, Stethoscope, UserRound } from 'lucide-react';
import { humanize } from '@/lib/format';
import { EmptyState, ErrorState, LoadingBlock, cn } from '@hnw/ui';
import { api, ApiError } from '@/lib/api';
import { RequireAuth, type Me } from '@/lib/session';
import { useRealtime } from '@/lib/realtime';
import { StatusPill, initials } from '@/components/tele-ui';
import { useConsole, useDoctorMe } from './console-data';

function Shell({ me, children }: { me: Me; children: ReactNode }) {
  const path = usePathname();
  useRealtime();
  const q = useConsole();
  const dm = useDoctorMe();
  const tele = q.data ?? null;
  // Presence heartbeat: while this console is open the doctor stays visibly online.
  useEffect(() => {
    if (!tele) return;
    const beat = () => api('/tele/doctor/heartbeat', { method: 'POST' }).catch(() => undefined);
    beat();
    const t = setInterval(beat, 60_000);
    return () => clearInterval(t);
  }, [tele]);
  if (q.isLoading || dm.isLoading) return <div className="mx-auto max-w-7xl p-6"><LoadingBlock rows={6} /></div>;
  const noTele = q.error instanceof ApiError && q.error.status === 403;
  if (dm.error) {
    if (dm.error instanceof ApiError && dm.error.status === 404) return <div className="mx-auto max-w-3xl p-6"><EmptyState icon={<Stethoscope className="h-8 w-8" />} title="Doctor profile not linked" description="Your account is not linked to a doctor registered with a hospital or practice on HNW. Ask your hospital or practice administrator, or contact HNW partner support." /></div>;
    return <div className="mx-auto max-w-7xl p-6"><ErrorState error={dm.error} onRetry={() => dm.refetch()} /></div>;
  }
  if (q.error && !noTele) return <div className="mx-auto max-w-7xl p-6"><ErrorState error={q.error} onRetry={() => q.refetch()} /></div>;
  const d = dm.data!;
  const opdOrg = me.organizations.find((o) => o.type === 'HOSPITAL');
  const teleOnly = path === '/portal/doctor' || ['/live-status', '/consultation-queue', '/follow-ups', '/history', '/earnings', '/consultations'].some((x) => path.startsWith(`/portal/doctor${x}`));
  const nav = [
    ...(tele ? [
      { href: '/portal/doctor', label: 'Live status & queue', icon: Radio },
      { href: '/portal/doctor/follow-ups', label: 'Follow-ups', icon: Repeat },
      { href: '/portal/doctor/history', label: 'Past consultations', icon: History },
    ] : []),
    { href: '/portal/doctor/calendar', label: 'Calendar', icon: CalendarDays },
    ...(opdOrg ? [{ href: `/partner/${opdOrg.id}/opd?mine=1`, label: 'My OPD clinic', icon: Stethoscope }] : []),
    { href: '/portal/doctor/test-orders', label: 'Test orders', icon: FlaskConical },
    { href: '/portal/doctor/shared-records', label: 'Shared records', icon: FolderLock },
    ...(tele ? [{ href: '/portal/doctor/earnings', label: 'Earnings', icon: IndianRupee }] : []),
    { href: '/portal/doctor/analytics', label: 'Analytics', icon: BarChart3 },
    { href: '/portal/doctor/profile', label: 'My profile', icon: UserRound },
    { href: '/portal/doctor/verification', label: 'Verification', icon: BadgeCheck },
  ];
  const p = { name: d.professional.fullName, sub: `${d.professional.specialty ?? humanize(d.professional.role)} · ${d.org.displayName}` };
  return (
    <div className="mx-auto grid max-w-[1400px] gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[260px_1fr]">
      <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
        <div className="overflow-hidden rounded-3xl bg-navy-900 text-white shadow-card">
          <div className="relative isolate p-5">
            <div aria-hidden className="absolute -right-10 -top-10 -z-10 h-32 w-32 rounded-full bg-orange/30 blur-2xl" />
            <p className="text-[11px] font-semibold uppercase tracking-wider text-orange-300">Doctor console</p>
            <div className="mt-3 flex items-center gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-orange to-gold text-sm font-bold text-white shadow">{initials(p.name)}</span>
              <div className="min-w-0"><h2 className="truncate font-semibold leading-tight">{p.name}</h2><p className="truncate text-xs text-white/60">{p.sub}</p></div>
            </div>
            {tele ? <div className="mt-3"><StatusPill status={tele.provider.status} next={tele.provider.nextOnlineAt} className="bg-white" /></div> : <p className="mt-3 text-xs text-white/60">OPD only · no teleconsultation profile</p>}
            {!d.check.ok && <Link href="/portal/doctor/verification" className="mt-3 block rounded-xl bg-orange/20 px-3 py-2 text-xs text-orange-100 underline">Credentials need attention</Link>}
          </div>
          <nav aria-label="Doctor console" className="flex gap-1 overflow-x-auto border-t border-white/10 p-2 lg:flex-col">
            {nav.map((n) => {
              const active = n.href === '/portal/doctor' ? path === n.href || path.startsWith('/portal/doctor/consultations') || path.endsWith('/live-status') || path.endsWith('/consultation-queue') : path.startsWith(n.href.split('?')[0]);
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
      <div className="min-w-0">{teleOnly && !tele ? <EmptyState icon={<Radio className="h-8 w-8" />} title="Teleconsultation profile not set up" description="You can use the calendar, test orders, analytics and your profile. To take online consultations, ask your hospital or practice to set up a teleconsultation profile." action={<Link href="/portal/doctor/calendar" className="text-sm font-semibold text-navy underline">Open calendar</Link>} /> : children}</div>
    </div>
  );
}

export default function DoctorLayout({ children }: { children: ReactNode }) {
  return <RequireAuth>{(me) => <Shell me={me}>{children}</Shell>}</RequireAuth>;
}
