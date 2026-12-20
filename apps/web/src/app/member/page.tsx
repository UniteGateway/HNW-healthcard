'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Bell, CalendarClock, CheckCircle2, Circle, CreditCard, Gift, QrCode, Search, ShieldCheck, Sparkles, Stethoscope, UserRound } from 'lucide-react';
import { Card, CardBody, CardHeader, ErrorState, LoadingBlock, Stat, buttonClass, cn } from '@hnw/ui';
import { api } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { RequireAuth, type Me } from '@/lib/session';
import type { MyMembership } from '@/lib/membership';
import { fmtValid } from '@/lib/membership';
import { ago, fmtDate, fmtDateTime, formatINR } from '@/lib/format';
import { MembershipCard } from '@/components/membership-card';
import { BenefitBalances } from '@/components/membership-ui';
import { BookingStatusBadge } from '@/components/status';
import { IMG, WelcomeBanner } from '@/components/visuals';
import { AppointmentBadge } from '@/components/opd-ui';
import { ACTION_ICON } from '@/components/member-ui';
import type { Prefs, Recommendation } from '@/lib/member';
import { DEFAULT_QUICK_ACTIONS, QUICK_ACTIONS } from '@hnw/validation';
import type { ApptStatus } from '@/lib/opd';

interface Home {
  profile: { name: string; email: string; phone: string | null; phoneVerifiedAt: string | null; city: string | null };
  membership: MyMembership | null;
  bookings: { open: number; total: number; upcoming: Array<{ id: string; code: string; status: string; startsAt: string; totalPaise: number; resource: { title: string }; providerOrg: { displayName: string; city: string } }> };
  notifications: { unread: number; latest: Array<{ id: string; title: string; body: string; link: string | null; createdAt: string; readAt: string | null }> };
  consents: { optionalGranted: number; optionalTotal: number };
  checklist: Array<{ key: string; label: string; done: boolean; href: string }>;
  appointments: Array<{ id: string; code: string; status: ApptStatus; slot: { startsAt: string; session: { professional: { fullName: string } } }; org: { displayName: string }; department: { name: string } }>;
}

function QuickActions() {
  const p = useQuery({ queryKey: ['preferences'], queryFn: () => api<Prefs>('/me/preferences') });
  const codes = p.data?.quickActions ?? DEFAULT_QUICK_ACTIONS;
  const actions = codes.map((c) => QUICK_ACTIONS.find((a) => a.code === c)).filter((a): a is (typeof QUICK_ACTIONS)[number] => !!a);
  return (
    <section aria-label="Quick actions">
      <div className="mb-2 flex items-center justify-between"><h2 className="text-sm font-semibold text-navy">Quick actions</h2><Link href="/member/quick-actions" className="text-sm font-medium text-orange-600 hover:underline">Customise</Link></div>
      <nav className="grid grid-cols-3 gap-3 sm:grid-cols-6">
        {actions.map((a) => {
          const Icon = ACTION_ICON[a.icon];
          return (
            <Link key={a.code} href={a.href} className="group flex flex-col items-center gap-2 rounded-2xl bg-white p-4 text-center text-xs font-semibold text-navy shadow-card ring-1 ring-navy-100/60 transition hover:-translate-y-0.5 hover:shadow-lift">
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-orange-50 to-orange-100 text-orange-600 transition group-hover:from-orange group-hover:to-orange-600 group-hover:text-white"><Icon className="h-5 w-5" aria-hidden /></span>
              {a.label}
            </Link>
          );
        })}
      </nav>
    </section>
  );
}

function ForYou() {
  const q = useQuery({ queryKey: ['recommendations'], queryFn: () => api<{ items: Recommendation[] }>('/member/recommendations') });
  const items = q.data?.items.slice(0, 3) ?? [];
  if (!items.length) return null;
  return (
    <Card>
      <CardHeader title={<span className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-orange" /> For you</span>} description="Reminders from your account and your doctors’ follow-up dates. Not advertising." action={<Link href="/member/personalized-recommendations" className="text-sm font-medium text-orange-600 hover:underline">All →</Link>} />
      <CardBody className="grid gap-3 md:grid-cols-3">
        {items.map((r) => (
          <Link key={r.id} href={r.href} className="rounded-xl border border-navy-100 p-3 transition hover:border-orange">
            <p className="font-semibold text-navy">{r.title}</p><p className="mt-1 text-sm text-slate-600">{r.body}</p><p className="mt-2 text-sm font-semibold text-orange-600">{r.cta} →</p>
          </Link>
        ))}
      </CardBody>
    </Card>
  );
}

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

function Dashboard({ me }: { me: Me }) {
  const tr = useT();
  const q = useQuery({ queryKey: ['member-home'], queryFn: () => api<Home>('/member/home') });
  if (q.isLoading) return <LoadingBlock rows={8} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const h = q.data!;
  const m = h.membership;
  const first = h.profile.name.replace(/\s*\(.*\)/, '').split(' ')[0];
  const todo = h.checklist.filter((c) => !c.done);
  const counted = m?.benefits.filter((b) => b.remaining != null) ?? [];
  return (
    <div className="space-y-6">
      <WelcomeBanner
        image={IMG.familyHome}
        eyebrow={`HNW member${h.profile.city ? ` · ${h.profile.city}` : ''}`}
        title={`${tr(greeting())}, ${first}`}
        description={m?.status === 'ACTIVE' ? `Your ${m.plan.name} membership is active until ${fmtDate(m.endsAt)}.` : 'Finish setting up to start using HNW benefits.'}
        actions={<>
          <Link href="/membership/digital-card" className={buttonClass({ variant: 'accent' })}><QrCode className="h-4 w-4" /> My card</Link>
          <Link href="/marketplace" className="inline-flex h-10 items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-medium text-white ring-1 ring-white/25 hover:bg-white/20">Book care</Link>
        </>}
        aside={m ? <Link href="/membership" className="hidden w-64 rotate-[-4deg] drop-shadow-2xl transition hover:rotate-0 lg:block"><MembershipCard tier={m.plan.tier} holder={m.holderName} number={m.cardNumber} validThru={fmtValid(m.endsAt)} /></Link> : undefined}
      />

      {todo.length > 0 && (
        <Card className="p-5">
          <p className="text-sm font-semibold text-navy">Finish setting up · {h.checklist.length - todo.length} of {h.checklist.length} done</p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-navy-50"><div className="h-full rounded-full bg-gradient-to-r from-orange to-gold" style={{ width: `${((h.checklist.length - todo.length) / h.checklist.length) * 100}%` }} /></div>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {h.checklist.map((c) => (
              <li key={c.key}>
                <Link href={c.href} className={cn('flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm ring-1', c.done ? 'bg-emerald-50 text-emerald-800 ring-emerald-100' : 'bg-white text-navy ring-navy-100 hover:bg-soft')}>
                  {c.done ? <CheckCircle2 className="h-4 w-4" aria-hidden /> : <Circle className="h-4 w-4 text-orange" aria-hidden />} {c.label}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat icon={<CreditCard />} label="Membership" value={m ? m.plan.name : 'None'} hint={m ? `${m.status === 'ACTIVE' ? 'Active' : m.status.toLowerCase()} · card •••• ${m.cardNumber.slice(-4)}` : 'Choose a plan'} />
        <Stat icon={<Gift />} accent="orange" label="Benefits left this period" value={counted.reduce((s, b) => s + (b.remaining ?? 0), 0)} hint={`${counted.length} counted benefits`} />
        <Stat icon={<CalendarClock />} accent="gold" label="Open requests" value={h.bookings.open} hint={`${h.bookings.total} in total`} />
        <Stat icon={<Bell />} accent={h.notifications.unread ? 'red' : 'navy'} label="Unread updates" value={h.notifications.unread} />
      </div>

      <QuickActions />
      <ForYou />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title={tr('Your benefits')} description={m?.status === 'ACTIVE' ? `Live in ${m.city}` : undefined} action={<Link href="/membership/benefit-ledger" className="text-sm font-medium text-orange-600 hover:underline">Ledger →</Link>} />
          <CardBody>{m?.status === 'ACTIVE' ? <BenefitBalances benefits={m.benefits} /> : <div className="text-sm text-slate-600">No active membership. <Link href="/membership/card-comparison" className="font-semibold text-orange-600 underline">Compare cards</Link></div>}</CardBody>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader title={tr('Coming up')} action={<Link href="/hospitals/upcoming-appointments" className="text-sm font-medium text-orange-600 hover:underline">All appointments →</Link>} />
            <CardBody>
              {h.bookings.upcoming.length === 0 && h.appointments.length === 0 ? <p className="text-sm text-slate-500">Nothing scheduled. <Link href="/hospitals" className="font-medium text-orange-600 underline">Book an OPD visit</Link></p> : (
                <ul className="divide-y divide-navy-50">
                  {h.appointments.map((a) => (
                    <li key={a.id} className="flex items-center justify-between gap-3 py-2.5">
                      <Link href={`/hospitals/appointments/${a.id}`} className="min-w-0"><p className="truncate font-medium text-navy hover:underline">OPD · {a.slot.session.professional.fullName}</p><p className="truncate text-xs text-slate-500">{a.department.name}, {a.org.displayName} · {fmtDateTime(a.slot.startsAt)}</p></Link>
                      <AppointmentBadge status={a.status} />
                    </li>
                  ))}
                  {h.bookings.upcoming.map((b) => (
                    <li key={b.id} className="flex items-center justify-between gap-3 py-2.5">
                      <Link href={`/marketplace/bookings/${b.id}`} className="min-w-0"><p className="truncate font-medium text-navy hover:underline">{b.resource.title}</p><p className="truncate text-xs text-slate-500">{b.providerOrg.displayName} · {fmtDateTime(b.startsAt)} · {formatINR(b.totalPaise)}</p></Link>
                      <BookingStatusBadge status={b.status} />
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={tr('Latest updates')} action={<Link href="/notifications" className="text-sm font-medium text-orange-600 hover:underline">All →</Link>} />
            <CardBody>
              {h.notifications.latest.length === 0 ? <p className="text-sm text-slate-500">No updates yet.</p> : (
                <ul className="space-y-3">
                  {h.notifications.latest.map((n) => (
                    <li key={n.id} className="flex gap-3">
                      <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.readAt ? 'bg-slate-300' : 'bg-orange')} aria-hidden />
                      <div className="min-w-0 text-sm"><p className="font-medium text-navy">{n.link ? <Link href={n.link} className="hover:underline">{n.title}</Link> : n.title}</p><p className="truncate text-xs text-slate-500">{n.body} · {ago(n.createdAt)}</p></div>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
          <Card className="p-5">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700"><ShieldCheck className="h-5 w-5" /></span>
              <div className="text-sm">
                <p className="font-semibold text-navy">Privacy & security</p>
                <p className="text-slate-600">{h.profile.phoneVerifiedAt ? 'Mobile verified' : 'Mobile not verified'} · {h.consents.optionalGranted} of {h.consents.optionalTotal} optional consents given</p>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-medium"><Link className="text-orange-600 hover:underline" href="/auth/consent-management">Consents</Link><Link className="text-orange-600 hover:underline" href="/support/device-sessions">Devices</Link><Link className="text-orange-600 hover:underline" href="/member/member-profile"><UserRound className="mr-1 inline h-3.5 w-3.5" />Profile</Link></div>
              </div>
            </div>
          </Card>
        </div>
      </div>
      {me.organizations.length > 0 && <p className="text-center text-sm text-slate-500">You also manage {me.organizations.length} provider workspace(s). <Link href="/partner" className="font-medium text-navy underline">Open provider portal</Link></p>}
    </div>
  );
}

export default function MemberHome() {
  return <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6"><RequireAuth>{(me) => <Dashboard me={me} />}</RequireAuth></div>;
}
