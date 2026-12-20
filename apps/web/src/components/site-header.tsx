'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Bell, ChevronDown, LayoutDashboard, LogOut, Menu, Search, ShieldCheck, CalendarClock, X, Phone, Stethoscope, Home, QrCode, ShieldCheck as Shield, Video, Radio, FlaskConical, FolderLock, LifeBuoy, Settings, Users, CalendarDays, Globe, ShoppingBag, UserRound } from 'lucide-react';
import { cn } from '@hnw/ui';
import { useLang, useT } from '@/lib/i18n';
import { api } from '@/lib/api';
import { isStaff, useLogout, useMe } from '@/lib/session';
import { LinkButton } from '@/components/link-button';
import { Logo, Wordmark } from './brand';

interface NavItem { label: string; href: string; desc?: string; live?: boolean }
const MENUS: Array<{ label: string; href?: string; items?: NavItem[] }> = [
  { label: 'Home', href: '/' },
  { label: 'About HNW', href: '/about-hnw' },
  {
    label: 'Health Solutions',
    items: [
      { label: 'Infrastructure Marketplace', href: '/marketplace', desc: 'OTs, doctors & staff, hospital beds, diagnostics', live: true },
      { label: 'Hospitals & OPD', href: '/hospitals', desc: 'Find hospitals and book OPD slots', live: true },
      { label: 'Telemedicine', href: '/telemedicine', desc: 'Consult doctors online', live: true },
      { label: 'Labs & Diagnostics', href: '/diagnostics', desc: 'Tests, scans and reports', live: true },
      { label: 'Pharmacy', href: '/pharmacy', desc: 'Medicines with valid prescriptions' },
      { label: 'Blood Bank', href: '/blood-bank', desc: 'Availability and donors' },
    ],
  },
  {
    label: 'Wealth Solutions',
    items: [
      { label: 'Wealth & Finance', href: '/wealth', desc: 'Loans, insurance & savings via licensed partners' },
      { label: 'HNWmart', href: '/mart', desc: 'Health & lifestyle marketplace' },
      { label: 'Rewards & Referrals', href: '/rewards', desc: 'Transparent, capped campaigns' },
      { label: 'Wellness & Fitness', href: '/wellness', desc: 'Plans, trackers and challenges' },
    ],
  },
  {
    label: 'Membership',
    items: [
      { label: 'Membership plans', href: '/membership', desc: 'Oxygen, Silver, Gold, Platinum', live: true },
      { label: 'Compare cards', href: '/membership/card-comparison', live: true },
      { label: 'My digital card', href: '/membership/digital-card', live: true },
      { label: 'Gift a card', href: '/gift-a-card', live: true },
      { label: 'Corporate membership', href: '/corporate-membership', live: true },
    ],
  },
  {
    label: 'Partners',
    items: [
      { label: 'Become a partner', href: '/partner/register', desc: 'Hospitals, labs, doctors, agencies, equipment', live: true },
      { label: 'Provider portal', href: '/partner', desc: 'Manage listings, requests and settlements', live: true },
      { label: 'Partner categories', href: '/partner-categories', live: true },
      { label: 'Sales partner programme', href: '/agents', desc: 'Earn commission selling HNW cards', live: true },
      { label: 'Sales partner dashboard', href: '/agents/dashboard', live: true },
    ],
  },
];

function Dropdown({ label, items, active }: { label: string; items: NavItem[]; active: boolean }) {
  const tr = useT();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  return (
    <div ref={ref} className="relative" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        className={cn('relative flex items-center gap-1 whitespace-nowrap px-2 py-2 text-sm font-medium transition xl:px-3 xl:text-[15px]', active ? 'text-navy' : 'text-slate-700 hover:text-navy')}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
      >
        {tr(label)} <ChevronDown className={cn('h-4 w-4 transition', open && 'rotate-180')} />
        {active && <span className="absolute inset-x-3 -bottom-0.5 h-[3px] rounded-full bg-orange" />}
      </button>
      {open && (
        <div className="absolute left-1/2 top-full z-50 w-80 -translate-x-1/2 pt-2">
          <div className="rounded-2xl bg-white p-2 shadow-lift ring-1 ring-navy-100/70">
            {items.map((i) => (
              <Link key={i.href} href={i.href} className="flex items-start justify-between gap-3 rounded-xl px-3 py-2.5 hover:bg-soft">
                <span>
                  <span className="block text-sm font-semibold text-navy">{tr(i.label)}</span>
                  {i.desc && <span className="block text-xs text-slate-500">{tr(i.desc)}</span>}
                </span>
                {i.live ? <span className="mt-0.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">{tr('Live')}</span> : <span className="mt-0.5 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500">{tr('Soon')}</span>}
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function LangSwitch({ className = 'hidden md:flex lg:hidden xl:flex text-navy ring-navy-100', dark = false }: { className?: string; dark?: boolean }) {
  const { lang, setLang } = useLang();
  const tr = useT();
  const { data: me } = useMe();
  return (
    <label className={cn('items-center gap-1 rounded-full px-2 text-sm ring-1', className)}>
      <Globe className="h-4 w-4 text-slate-500" aria-hidden />
      <span className="sr-only">{tr('Language')}</span>
      <select value={lang} onChange={(e) => { const l = e.target.value as 'en' | 'hi' | 'mr'; setLang(l); if (me) void api('/me/details', { method: 'PATCH', body: { language: l } }).catch(() => {}); }} className={cn('h-9 bg-transparent pr-1 text-sm focus:outline-none', dark && '[&>option]:text-navy')}>
        <option value="en">English</option>
        <option value="hi">हिन्दी</option>
        <option value="mr">मराठी</option>
      </select>
    </label>
  );
}

function AccountMenu() {
  const tr = useT();
  const { data: me } = useMe();
  const logout = useLogout();
  const [open, setOpen] = useState(false);
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);
  if (!me) return null;
  const initials = me.name.replace(/\(.*\)/, '').trim().split(/\s+/).filter((w) => !/^(dr|mr|mrs|ms|miss|shri|smt|prof)\.?$/i.test(w)).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return (
    <div className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex items-center gap-2 rounded-full py-1 pl-1 pr-3 ring-1 ring-navy-100 hover:bg-soft">
        <span className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-navy-500 to-navy text-xs font-bold text-white">{initials}</span>
        <span className="hidden max-w-[9rem] truncate text-sm font-medium text-navy 2xl:inline">{me.name.replace(/\s*\(.*\)/, "")}</span>
        <ChevronDown className="h-4 w-4 text-slate-500" />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 max-h-[80vh] w-64 overflow-y-auto rounded-2xl bg-white p-2 shadow-lift ring-1 ring-navy-100/70">
          <p className="px-3 py-2 text-xs text-slate-500">{tr('Signed in as')}<br /><span className="font-medium text-navy">{me.email}</span></p>
          <Link href="/member" className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-navy hover:bg-soft"><Home className="h-4 w-4" /> {tr('My HNW')}</Link>
          <Link href="/membership/digital-card" className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-navy hover:bg-soft"><QrCode className="h-4 w-4" /> {tr('Digital card')}</Link>
          <Link href="/member/calendar" className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-navy hover:bg-soft"><CalendarDays className="h-4 w-4" /> {tr('Calendar')}</Link>
          <Link href="/member/family-dashboard" className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-navy hover:bg-soft"><Users className="h-4 w-4" /> {tr('Family')}</Link>
          <Link href="/hospitals/upcoming-appointments" className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-navy hover:bg-soft"><Stethoscope className="h-4 w-4" /> {tr('My appointments')}</Link>
          <Link href="/telemedicine/consultation-history" className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-navy hover:bg-soft"><Video className="h-4 w-4" /> {tr('My teleconsultations')}</Link>
          <Link href="/diagnostics/bookings" className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-navy hover:bg-soft"><FlaskConical className="h-4 w-4" /> {tr('My lab tests')}</Link>
          <Link href="/diagnostics/records" className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-navy hover:bg-soft"><FolderLock className="h-4 w-4" /> {tr('Medical records')}</Link>
          {me.organizations.length > 0 && <Link href="/portal/doctor" className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-navy hover:bg-soft"><Radio className="h-4 w-4" /> {tr('Doctor console')}</Link>}
          <Link href="/marketplace/bookings" className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-navy hover:bg-soft"><CalendarClock className="h-4 w-4" /> {tr('My bookings')}</Link>
          <Link href="/partner" className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-navy hover:bg-soft"><LayoutDashboard className="h-4 w-4" /> {tr('Provider portal')}</Link>
          {isStaff(me) && <Link href="/admin" className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-navy hover:bg-soft"><ShieldCheck className="h-4 w-4" /> {tr('HNW admin console')}</Link>}
          <Link href="/member/settings" className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-navy hover:bg-soft"><Settings className="h-4 w-4" /> {tr('Settings')}</Link>
          <Link href="/support/privacy-dashboard" className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-navy hover:bg-soft"><Shield className="h-4 w-4" /> {tr('Privacy & security')}</Link>
          <Link href="/support" className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-navy hover:bg-soft"><LifeBuoy className="h-4 w-4" /> {tr('Help & support')}</Link>
          <button onClick={logout} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-danger hover:bg-red-50"><LogOut className="h-4 w-4" /> {tr('Sign out')}</button>
        </div>
      )}
    </div>
  );
}

export function SiteHeader() {
  const tr = useT();
  const { data: me } = useMe();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const isActive = (m: (typeof MENUS)[number]) => (m.href ? (m.href === '/' ? path === '/' : path.startsWith(m.href)) : !!m.items?.some((i) => path.startsWith(i.href)));
  return (
    <header className="no-print glass sticky top-0 z-40 border-b border-black/[0.06]">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-50 focus:rounded-full focus:bg-white focus:px-4 focus:py-2">{tr('Skip to content')}</a>
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:h-[68px]">
        <Wordmark />
        <nav className="hidden items-center lg:flex" aria-label="Primary">
          {MENUS.map((m) =>
            m.items ? (
              <Dropdown key={m.label} label={m.label} items={m.items} active={isActive(m)} />
            ) : (
              <Link key={m.label} href={m.href!} className={cn('relative whitespace-nowrap px-2 py-2 text-sm font-medium xl:px-3 xl:text-[15px]', m.label === 'About HNW' && 'hidden 2xl:block', isActive(m) ? 'text-navy' : 'text-slate-700 hover:text-navy')}>
                {tr(m.label)}
                {isActive(m) && <span className="absolute inset-x-3 -bottom-0.5 h-[3px] rounded-full bg-orange" />}
              </Link>
            ),
          )}
        </nav>
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <LangSwitch />
          <Link href="/marketplace/search" aria-label="Search" className="hidden h-10 w-10 sm:grid place-items-center rounded-full bg-black/[0.04] text-navy hover:bg-black/[0.08]"><Search className="h-[18px] w-[18px]" /></Link>
          {me ? (
            <>
              <Link href="/notifications" className="relative grid h-10 w-10 place-items-center rounded-full text-navy hover:bg-soft" aria-label={`Notifications (${me.unreadNotifications} unread)`}>
                <Bell className="h-5 w-5" />
                {me.unreadNotifications > 0 && <span className="absolute right-1.5 top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-orange px-1 text-[10px] font-bold text-white">{me.unreadNotifications > 9 ? '9+' : me.unreadNotifications}</span>}
              </Link>
              <AccountMenu />
            </>
          ) : (
            <>
              <LinkButton href="/login" variant="secondary" className="hidden px-6 sm:inline-flex">{tr('Login')}</LinkButton>
              <LinkButton href="/register" variant="accent" className="px-6">{tr('Join HNW')}</LinkButton>
            </>
          )}
          <button className="grid h-10 w-10 place-items-center rounded-full lg:hidden" onClick={() => setOpen((o) => !o)} aria-label="Menu" aria-expanded={open}>
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>
      {open && (
        <nav className="max-h-[75vh] overflow-y-auto border-t border-black/[0.06] bg-white/95 px-4 py-3 lg:hidden" aria-label="Mobile">
          <Link href="/marketplace/search" className="flex items-center gap-2 rounded-xl px-3 py-2 font-semibold text-navy hover:bg-soft sm:hidden"><Search className="h-4 w-4" /> Search</Link>
          {MENUS.map((m) => (
            <div key={m.label} className="py-1">
              {m.href ? (
                <Link href={m.href} className="block rounded-xl px-3 py-2 font-semibold text-navy hover:bg-soft">{tr(m.label)}</Link>
              ) : (
                <>
                  <p className="px-3 pt-2 text-xs font-semibold uppercase tracking-wider text-orange">{tr(m.label)}</p>
                  {m.items!.map((i) => <Link key={i.href} href={i.href} className="block rounded-xl px-3 py-2 text-sm text-navy hover:bg-soft">{tr(i.label)}</Link>)}
                </>
              )}
            </div>
          ))}
          {!me && <LinkButton href="/login" variant="secondary" className="mt-2 w-full">{tr('Login')}</LinkButton>}
        </nav>
      )}
    </header>
  );
}

const FOOT = [
  { h: 'Health', l: [['Health solutions', '/health-solutions'], ['Infrastructure Marketplace', '/marketplace'], ['Hospital network', '/hospital-network'], ['Doctor network', '/doctor-network'], ['Diagnostic network', '/diagnostic-network'], ['Telemedicine', '/telemedicine'], ['Health camps & events', '/health-camp-and-events']] },
  { h: 'Wealth & Lifestyle', l: [['Wealth solutions', '/wealth-solutions'], ['HNWmart', '/mart'], ['Rewards', '/rewards'], ['Wellness', '/wellness'], ['BSquare Children', '/bsquare'], ['News & blog', '/news-and-blog']] },
  { h: 'Membership', l: [['How HNW works', '/how-hnw-works'], ['Plans', '/membership'], ['Benefits', '/membership-benefits'], ['Compare cards', '/membership-comparison'], ['Gift a card', '/gift-a-card'], ['Corporate', '/corporate-membership'], ['Success stories', '/success-stories']] },
  { h: 'Company', l: [['About HNW', '/about-hnw'], ['Partner categories', '/partner-categories'], ['Become a partner', '/partner/register'], ['Sales partner programme', '/agents'], ['Careers', '/careers'], ['Contact us', '/contact-us'], ['FAQ', '/faq'], ['Help centre', '/support'], ['Grievances', '/support/grievance-tracker'], ['Emergency numbers', '/support/emergency-directory'], ['Legal & privacy', '/legal-and-privacy'], ['Roadmap', '/roadmap']] },
];

export function SiteFooter() {
  return (
    <footer className="no-print mt-20 bg-navy-900 text-navy-100">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <div className="grid gap-10 lg:grid-cols-[1.3fr_repeat(4,1fr)]">
          <div>
            <Logo tone="light" className="h-12 w-auto" />
            <p className="mt-4 max-w-xs text-sm text-navy-200">One Card for Health &amp; Wealth Solutions — a membership ecosystem for health, wellness, finance and lifestyle.</p>
            <p className="mt-5 inline-flex items-center gap-2 rounded-full bg-red-500/15 px-3 py-1.5 text-xs font-semibold text-red-200 ring-1 ring-red-400/30"><Phone className="h-3.5 w-3.5" /> Emergency? Call 112 · Ambulance 108</p>
            <div className="mt-4"><LangSwitch className="inline-flex text-white ring-white/30" dark /></div>
          </div>
          {FOOT.map((c) => (
            <div key={c.h}>
              <p className="text-sm font-semibold text-white">{c.h}</p>
              <ul className="mt-3 space-y-2 text-sm">{c.l.map(([t, h]) => <li key={h}><Link href={h} className="text-navy-200 hover:text-white">{t}</Link></li>)}</ul>
            </div>
          ))}
        </div>
        <div className="mt-12 border-t border-white/10 pt-6 text-xs text-navy-300">
          <p className="max-w-4xl">HNW is a marketplace facilitator. Clinical services are provided by independent, verified healthcare providers who remain responsible for clinical decisions. Availability is indicative and is never guaranteed. Regulated lending, insurance and investment products are offered only by licensed partners.</p>
          <p className="mt-2">Demo environment — all providers, professionals, credentials and bookings shown are fictional sample data. Photography: <a className="underline hover:text-white" href="/images/CREDITS.md">Pexels &amp; Unsplash (free licences)</a>.</p>
          <p className="mt-2">© {new Date().getFullYear()} HNW — Health &amp; Wealth · www.hnw.one</p>
        </div>
      </div>
    </footer>
  );
}

const TABS = [
  { href: '/member', label: 'Home', icon: Home, match: (p: string) => p === '/member' || p.startsWith('/member/') },
  { href: '/health-solutions', label: 'Care', icon: Stethoscope, match: (p: string) => ['/health-solutions', '/hospitals', '/telemedicine', '/diagnostics', '/pharmacy', '/records', '/blood-bank'].some((x) => p.startsWith(x)) },
  { href: '/membership/digital-card', label: 'Card', icon: QrCode, match: (p: string) => p.startsWith('/membership') },
  { href: '/mart', label: 'Shop', icon: ShoppingBag, match: (p: string) => p.startsWith('/mart') || p.startsWith('/rewards') },
  { href: '/member/settings', label: 'Me', icon: UserRound, match: (p: string) => p.startsWith('/notifications') || p.startsWith('/support') || p.startsWith('/agents') },
];
const NO_TABS = ['/admin', '/partner', '/portal', '/login', '/register', '/auth'];

/** iOS-style bottom tab bar for signed-in members on phones. Hidden on staff and provider consoles. */
export function MobileTabBar() {
  const { data: me } = useMe();
  const path = usePathname();
  if (!me || NO_TABS.some((x) => path.startsWith(x))) return null;
  return (
    <>
      <div aria-hidden className="h-[calc(64px+env(safe-area-inset-bottom))] lg:hidden" />
      <nav aria-label="Quick navigation" className="no-print glass fixed inset-x-0 bottom-0 z-40 border-t border-black/[0.08] pb-safe lg:hidden">
        <ul className="mx-auto grid h-16 max-w-md grid-cols-5">
          {TABS.map((t) => {
            const active = t.match(path);
            return (
              <li key={t.href}>
                <Link href={t.href} aria-current={active ? 'page' : undefined} className={cn('flex h-full flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition active:scale-95', active ? 'text-orange-600' : 'text-slate-500')}>
                  <t.icon className={cn('h-6 w-6', active && 'stroke-[2.25]')} aria-hidden />
                  {t.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
