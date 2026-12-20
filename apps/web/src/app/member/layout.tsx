'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { Activity, Bookmark, CalendarDays, Compass, HeartPulse, Home, LayoutGrid, LifeBuoy, Settings, Sparkles, Users, Wallet } from 'lucide-react';
import { cn } from '@hnw/ui';
import { useT } from '@/lib/i18n';

const NAV = [
  { href: '/member', label: 'Home', icon: Home },
  { href: '/member/health-summary', label: 'Health summary', icon: HeartPulse },
  { href: '/member/wealth-summary', label: 'Spending & savings', icon: Wallet },
  { href: '/member/calendar', label: 'Calendar', icon: CalendarDays },
  { href: '/member/activity-timeline', label: 'Activity', icon: Activity },
  { href: '/member/family-dashboard', label: 'Family', icon: Users },
  { href: '/member/personalized-recommendations', label: 'For you', icon: Sparkles },
  { href: '/member/saved-services', label: 'Saved', icon: Bookmark },
  { href: '/member/partner-directory', label: 'Partner directory', icon: Compass },
  { href: '/member/quick-actions', label: 'Quick actions', icon: LayoutGrid },
  { href: '/member/settings', label: 'Settings', icon: Settings },
  { href: '/member/help', label: 'Help', icon: LifeBuoy },
];
const SETTINGS = ['/member/settings', '/member/accessibility', '/member/account-deactivation', '/member/member-profile'];

export default function MemberLayout({ children }: { children: ReactNode }) {
  const path = usePathname();
  const tr = useT();
  if (path === '/member') return <>{children}</>;
  return (
    <div className="mx-auto grid max-w-7xl gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[220px_minmax(0,1fr)]">
      <nav aria-label="My HNW" className="flex gap-1 overflow-x-auto pb-1 lg:sticky lg:top-24 lg:flex-col lg:self-start lg:overflow-visible">
        {NAV.map((n) => {
          const active = n.href === '/member' ? false : path.startsWith(n.href) || (n.href === '/member/settings' && SETTINGS.includes(path));
          return (
            <Link key={n.href} href={n.href} aria-current={active ? 'page' : undefined} className={cn('flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition', active ? 'bg-navy text-white shadow-sm' : 'text-slate-600 hover:bg-white hover:text-navy')}>
              <n.icon className={cn('h-4 w-4', active ? 'text-orange-300' : 'text-slate-400')} />{tr(n.label)}
            </Link>
          );
        })}
      </nav>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
