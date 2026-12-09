'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell, Menu, X } from 'lucide-react';
import { useState } from 'react';
import { Button, cn } from '@hnw/ui';
import { isStaff, useLogout, useMe } from '@/lib/session';
import { LinkButton } from '@/components/link-button';
import { Wordmark } from './brand';

export function SiteHeader() {
  const { data: me } = useMe();
  const logout = useLogout();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const links = [
    { href: '/marketplace', label: 'Infrastructure Marketplace' },
    ...(me ? [{ href: '/marketplace/bookings', label: 'My bookings' }] : []),
    ...(me ? [{ href: '/partner', label: 'Provider portal' }] : [{ href: '/partner/register', label: 'Become a partner' }]),
    ...(isStaff(me) ? [{ href: '/admin/marketplace', label: 'Admin' }] : []),
    { href: '/roadmap', label: 'Roadmap' },
  ];
  return (
    <header className="sticky top-0 z-40 border-b border-navy-100/60 bg-white/80 backdrop-blur-xl">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:rounded-full focus:bg-white focus:px-4 focus:py-2">
        Skip to content
      </a>
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <Wordmark />
        <nav className="hidden items-center gap-1 md:flex" aria-label="Primary">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className={cn('rounded-full px-3 py-1.5 text-sm font-medium transition', path === l.href || path.startsWith(l.href + '/') ? 'bg-navy-50 text-navy' : 'text-slate-600 hover:text-navy')}>
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          {me ? (
            <>
              <Link href="/notifications" className="relative rounded-full p-2 text-slate-600 hover:bg-navy-50" aria-label={`Notifications (${me.unreadNotifications} unread)`}>
                <Bell className="h-5 w-5" />
                {me.unreadNotifications > 0 && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-orange" />}
              </Link>
              <span className="hidden text-sm text-slate-600 lg:inline">{me.name}</span>
              <Button variant="secondary" size="sm" onClick={logout}>Sign out</Button>
            </>
          ) : (
            <>
              <LinkButton href="/login" variant="ghost" size="sm">Sign in</LinkButton>
              <LinkButton href="/register" size="sm" className="hidden sm:inline-flex">Join HNW</LinkButton>
            </>
          )}
          <button className="rounded-full p-2 md:hidden" onClick={() => setOpen((o) => !o)} aria-label="Menu" aria-expanded={open}>
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>
      {open && (
        <nav className="border-t border-navy-50 px-4 py-2 md:hidden" aria-label="Mobile">
          {links.map((l) => (
            <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="block rounded-xl px-3 py-2 text-sm font-medium text-navy hover:bg-navy-50">
              {l.label}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-navy-100/60 bg-white">
      <div className="mx-auto max-w-7xl px-4 py-8 text-xs text-slate-500 sm:px-6">
        <p className="font-medium text-navy">HNW — Health &amp; Wealth · One Card for Health &amp; Wealth Solutions</p>
        <p className="mt-2 max-w-3xl">
          HNW is a marketplace facilitator. Clinical services are provided by independent, verified healthcare providers who remain responsible for clinical decisions.
          Availability is indicative and is never guaranteed. <strong>In an emergency call 112 (ambulance 108).</strong>
        </p>
        <p className="mt-2">Demo environment — all providers, professionals, credentials and bookings shown are fictional sample data.</p>
      </div>
    </footer>
  );
}
