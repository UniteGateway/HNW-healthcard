'use client';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle, Baby, BookOpenCheck, CalendarDays, ClipboardList, Gauge, HeartHandshake, Lock, Megaphone, School, ShieldAlert, ShieldCheck, Stethoscope, UserPlus, Users } from 'lucide-react';
import { Badge, EmptyState, LoadingBlock, Notice, cn } from '@hnw/ui';
import { AGE_BANDS, AGE_BAND_LABEL, CHILD_CONSENT_INFO, SCREENING_OUTCOME_LABEL, ageLabel, type AgeBand, type ChildConsentPurpose, type ChildScreeningOutcome } from '@hnw/validation';
import { RequireAuth, useMe, type Me } from '@/lib/session';
import { useChildren, type ChildView } from '@/lib/bsquare';

export const CHILD_KEY = 'hnw-bsq-child';

const NAV = [
  { href: '/bsquare', label: 'BSquare home', exact: true },
  { href: '/bsquare/health-dashboard', label: 'Dashboard' },
  { href: '/bsquare/child-card', label: 'Child card' },
  { href: '/bsquare/growth-percentiles', label: 'Growth' },
  { href: '/bsquare/pediatric-screening', label: 'Screenings' },
  { href: '/bsquare/developmental-assessment', label: 'Milestones' },
  { href: '/bsquare/wellness-plan', label: 'Wellness plan' },
  { href: '/bsquare/nutrition', label: 'Nutrition' },
  { href: '/bsquare/cognitive-activities', label: 'Activities' },
  { href: '/bsquare/school-calendar', label: 'School calendar' },
  { href: '/bsquare/school-communications', label: 'School messages' },
  { href: '/bsquare/expert-booking', label: 'Book an expert' },
  { href: '/bsquare/reports', label: 'Reports' },
  { href: '/bsquare/parent-guidance', label: 'Parent guidance' },
  { href: '/bsquare/safety-education', label: 'Safety' },
  { href: '/bsquare/parental-consent', label: 'Consent' },
  { href: '/bsquare/child-privacy', label: 'Privacy' },
  { href: '/bsquare/child-registration', label: 'Add a child' },
];

export function BsqNav() {
  const path = usePathname();
  return (
    <nav aria-label="BSquare" className="-mx-1 flex gap-1 overflow-x-auto pb-1">
      {NAV.map((n) => {
        const active = n.exact ? path === n.href : path.startsWith(n.href);
        return <Link key={n.href} href={n.href} aria-current={active ? 'page' : undefined} className={cn('shrink-0 rounded-full px-3.5 py-1.5 text-sm transition', active ? 'bg-navy text-white' : 'bg-white text-slate-700 ring-1 ring-navy-100 hover:bg-navy-50')}>{n.label}</Link>;
      })}
    </nav>
  );
}

/** General guidance only: never a diagnosis; emergencies to 112/108. Shown on every health page. */
export function ChildSafety({ className }: { className?: string }) {
  return (
    <aside className={cn('flex gap-3 rounded-2xl bg-sky-50 p-4 text-sm text-sky-950 ring-1 ring-sky-100', className)}>
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-sky-600" aria-hidden />
      <p><span className="font-semibold">BSquare doesn’t diagnose.</span> It keeps what you and verified professionals record, with general guidance. For any worry, talk to your child’s doctor. In an emergency call <a href="tel:112" className="font-semibold underline">112</a> or <a href="tel:108" className="font-semibold underline">108</a>.</p>
    </aside>
  );
}

const OUTCOME_TONE: Record<ChildScreeningOutcome, 'success' | 'warning' | 'info'> = { NO_CONCERN: 'success', FOLLOW_UP_ADVISED: 'warning', REFER_TO_SPECIALIST: 'info' };
export const OutcomeBadge = ({ outcome }: { outcome: ChildScreeningOutcome }) => <Badge tone={OUTCOME_TONE[outcome]}>{SCREENING_OUTCOME_LABEL[outcome]}</Badge>;

export function Avatar({ child, size = 'md' }: { child: Pick<ChildView, 'firstName' | 'sex'>; size?: 'sm' | 'md' | 'lg' }) {
  const s = size === 'lg' ? 'h-16 w-16 text-2xl' : size === 'sm' ? 'h-8 w-8 text-sm' : 'h-11 w-11 text-lg';
  const tone = child.sex === 'FEMALE' ? 'from-pink-400 to-orange' : child.sex === 'MALE' ? 'from-sky-400 to-indigo-500' : 'from-emerald-400 to-teal-500';
  return <span aria-hidden className={cn('grid shrink-0 place-items-center rounded-full bg-gradient-to-br font-bold text-white shadow ring-2 ring-white', tone, s)}>{child.firstName[0]}</span>;
}

/** Shown when a page needs a consent the parent hasn't given. */
export function ConsentGate({ child, purpose, children }: { child: ChildView; purpose: ChildConsentPurpose; children: ReactNode }) {
  if (child.consents.includes(purpose)) return <>{children}</>;
  return (
    <Notice tone="info" title={`${CHILD_CONSENT_INFO[purpose].label}: consent needed`}>
      {CHILD_CONSENT_INFO[purpose].text} <Link href={`/bsquare/parental-consent?child=${child.id}`} className="font-semibold underline">Give or review consent</Link>
    </Notice>
  );
}

function ChildSwitcher({ list, active, onPick }: { list: ChildView[]; active: ChildView; onPick: (id: string) => void }) {
  return (
    <div role="radiogroup" aria-label="Choose a child" className="flex flex-wrap gap-2">
      {list.map((c) => (
        <button key={c.id} role="radio" aria-checked={c.id === active.id} onClick={() => onPick(c.id)} className={cn('flex items-center gap-2 rounded-full py-1 pl-1 pr-4 text-sm transition', c.id === active.id ? 'bg-navy text-white shadow' : 'bg-white text-slate-700 ring-1 ring-navy-100 hover:bg-navy-50')}>
          <Avatar child={c} size="sm" /> <span className="font-medium">{c.firstName}</span> <span className={c.id === active.id ? 'text-white/70' : 'text-slate-400'}>{ageLabel(c.ageMonths)}</span>
        </button>
      ))}
    </div>
  );
}

function Inner({ title, description, children, needChild, actions }: { title: ReactNode; description?: ReactNode; children: (child: ChildView | null, me: Me, all: ChildView[]) => ReactNode; needChild: boolean; actions?: ReactNode }) {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const list = useChildren();
  const [stored, setStored] = useState<string | null>(null);
  useEffect(() => { setStored(localStorage.getItem(CHILD_KEY)); }, []);
  const kids = list.data?.children ?? [];
  const wanted = params.get('child') ?? stored;
  const active = kids.find((k) => k.id === wanted) ?? kids[0] ?? null;
  const pick = (id: string) => { localStorage.setItem(CHILD_KEY, id); setStored(id); router.replace(`${path}?child=${id}`, { scroll: false }); };
  return (
    <RequireAuth>{(me) => (
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <BsqNav />
        <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-sky-600"><Baby className="h-3.5 w-3.5" aria-hidden /> BSquare</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight text-navy">{title}</h1>
            {description && <p className="mt-1 max-w-3xl text-slate-600">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </header>
        {list.isLoading ? <LoadingBlock rows={3} /> : needChild && !active ? (
          <EmptyState icon={<UserPlus className="h-8 w-8" />} title="Add your child first" description="BSquare starts with your consent as a parent or guardian. Adding a child takes a minute."
            action={<Link href="/bsquare/child-registration" className="text-sm font-semibold text-orange-600 hover:underline">Add a child</Link>} />
        ) : (
          <>
            {needChild && active && kids.length > 1 && <ChildSwitcher list={kids} active={active} onPick={pick} />}
            {children(active, me, kids)}
          </>
        )}
      </div>
    )}</RequireAuth>
  );
}

export function BsqPage(props: { title: ReactNode; description?: ReactNode; children: (child: ChildView | null, me: Me, all: ChildView[]) => ReactNode; needChild?: boolean; actions?: ReactNode }) {
  return <Suspense fallback={<div className="mx-auto max-w-6xl px-4 py-8"><LoadingBlock rows={4} /></div>}><Inner needChild={props.needChild ?? true} {...props} /></Suspense>;
}

/** Content pages readable without signing in; age band comes from the active child when signed in. */
export function BsqContentPage({ title, description, children }: { title: ReactNode; description?: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <BsqNav />
      <header>
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-sky-600"><Baby className="h-3.5 w-3.5" aria-hidden /> BSquare</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight text-navy">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-slate-600">{description}</p>}
      </header>
      {children}
    </div>
  );
}

export function BandTabs<T extends string>({ bands, value, onChange, labels }: { bands: readonly T[]; value: T; onChange: (b: T) => void; labels: Record<T, string> }) {
  return (
    <div role="tablist" aria-label="Age group" className="flex flex-wrap gap-2">
      {bands.map((b) => <button key={b} role="tab" aria-selected={b === value} onClick={() => onChange(b)} className={cn('rounded-full px-3.5 py-1.5 text-sm', b === value ? 'bg-sky-600 text-white' : 'bg-white text-slate-700 ring-1 ring-navy-100 hover:bg-sky-50')}>{labels[b]}</button>)}
    </div>
  );
}

/* ------------------------------------------------------------------ school portal shell */

type SchoolOrg = Me['organizations'][number];
interface Ctx { org: SchoolOrg; orgs: SchoolOrg[]; canAdmin: boolean; canOperate: boolean }
const SchoolContext = createContext<Ctx | null>(null);
export const useSchoolOrg = () => { const c = useContext(SchoolContext); if (!c) throw new Error('useSchoolOrg outside school shell'); return c; };
const RANK = { VIEWER: 1, STAFF: 2, ADMIN: 3, OWNER: 4 } as const;
export const SCHOOL_KEY = 'hnw-school-org';
const SCHOOL_NAV = [
  { href: '/portal/school/overview', label: 'Overview', icon: Gauge },
  { href: '/portal/school/student-enrollment', label: 'Students', icon: Users },
  { href: '/portal/school/parental-consent', label: 'Parental consent', icon: ShieldCheck },
  { href: '/portal/school/camp-scheduling', label: 'Health camps', icon: CalendarDays },
  { href: '/portal/school/attendance', label: 'Attendance', icon: ClipboardList },
  { href: '/portal/school/aggregate-reports', label: 'Aggregate reports', icon: BookOpenCheck },
  { href: '/portal/school/expert-coordination', label: 'Experts & notices', icon: Stethoscope },
  { href: '/portal/school/safeguarding', label: 'Safeguarding', icon: ShieldAlert },
  { href: '/portal/school/profile', label: 'Profile & recognition', icon: School },
];

export function SchoolShell({ me, children }: { me: Me; children: ReactNode }) {
  const path = usePathname();
  const orgs = me.organizations.filter((o) => o.type === 'SCHOOL');
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => { setSelected(localStorage.getItem(SCHOOL_KEY)); }, []);
  if (!orgs.length) {
    return (
      <div className="mx-auto max-w-3xl p-6">
        <EmptyState icon={<HeartHandshake className="h-8 w-8" />} title="No school workspace yet" description="Register your school. HNW checks your recognition or affiliation and UDISE+ code first."
          action={<Link href="/partner/register?type=SCHOOL" className="text-sm font-semibold text-orange-600 hover:underline">Register a school</Link>} />
      </div>
    );
  }
  const org = orgs.find((o) => o.id === selected) ?? orgs[0]!;
  const rank = RANK[org.role];
  return (
    <SchoolContext.Provider value={{ org, orgs, canAdmin: rank >= RANK.ADMIN, canOperate: rank >= RANK.STAFF }}>
      <div className="mx-auto grid max-w-[1400px] grid-cols-[minmax(0,1fr)] gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
          <div className="overflow-hidden rounded-3xl bg-navy-900 text-white shadow-card">
            <div className="relative isolate p-5">
              <div aria-hidden className="absolute -right-10 -top-10 -z-10 h-32 w-32 rounded-full bg-sky-500/30 blur-2xl" />
              <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">School</p>
              <div className="mt-3 flex items-center gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-sky-500 to-orange text-white shadow"><School className="h-5 w-5" /></span>
                <div className="min-w-0"><h2 className="truncate font-semibold leading-tight">{org.displayName}</h2><p className="truncate text-xs text-white/60">{org.city} · {org.role.toLowerCase()}</p></div>
              </div>
              {orgs.length > 1 && (
                <label className="mt-3 block text-xs text-white/70">Switch school
                  <select value={org.id} onChange={(e) => { localStorage.setItem(SCHOOL_KEY, e.target.value); setSelected(e.target.value); }} className="mt-1 block w-full rounded-lg bg-white/10 px-2 py-1.5 text-sm text-white">
                    {orgs.map((o) => <option key={o.id} value={o.id} className="text-ink">{o.displayName}</option>)}
                  </select>
                </label>
              )}
              {org.verificationStatus !== 'VERIFIED' && <Link href={`/partner/${org.id}/verification`} className="mt-3 block rounded-xl bg-orange/20 px-3 py-2 text-xs text-orange-100 underline">Verification {org.verificationStatus.toLowerCase()}: add your recognition details</Link>}
            </div>
            <nav aria-label="School" className="flex gap-1 overflow-x-auto border-t border-white/10 p-2 lg:flex-col">
              {SCHOOL_NAV.map((n) => {
                const active = path.startsWith(n.href);
                return (
                  <Link key={n.href} href={n.href} aria-current={active ? 'page' : undefined} className={cn('relative flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm transition', active ? 'bg-white/10 font-semibold text-white' : 'text-white/70 hover:bg-white/5 hover:text-white')}>
                    {active && <span aria-hidden className="absolute inset-y-2 left-0 hidden w-1 rounded-full bg-sky-400 lg:block" />}
                    <n.icon className={cn('h-4 w-4', active ? 'text-sky-300' : '')} /> {n.label}
                  </Link>
                );
              })}
            </nav>
            <p className="flex gap-2 border-t border-white/10 p-4 text-[11px] text-white/60"><Lock className="h-4 w-4 shrink-0" /> Schools see attendance and totals only. Each child’s results go to their parents.</p>
          </div>
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
    </SchoolContext.Provider>
  );
}

export function SchoolHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-sky-600"><Megaphone className="h-3.5 w-3.5" aria-hidden /> School portal</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-navy sm:text-3xl">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-slate-600">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

/** The age band to show on content pages: the active child's when signed in, else school age. Parents can switch. */
export function useContentBand() {
  const me = useMe();
  const kids = useChildren(!!me.data);
  const [band, setBand] = useState<AgeBand | null>(null);
  const [stored, setStored] = useState<string | null>(null);
  useEffect(() => { setStored(localStorage.getItem(CHILD_KEY)); }, []);
  const list = kids.data?.children ?? [];
  const active = list.find((k) => k.id === stored) ?? list[0];
  return { band: band ?? active?.band ?? 'SCHOOL', setBand, child: active ?? null };
}

export function BandPicker({ band, setBand, child }: ReturnType<typeof useContentBand>) {
  return (
    <div className="space-y-2">
      <BandTabs bands={AGE_BANDS} value={band} onChange={setBand} labels={AGE_BAND_LABEL} />
      {child && <p className="text-xs text-slate-500">Showing ideas for {child.firstName}’s age group by default.</p>}
    </div>
  );
}
