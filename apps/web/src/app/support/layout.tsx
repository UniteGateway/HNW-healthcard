'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { BookOpen, Download, Gavel, KeyRound, LifeBuoy, Laptop, MessagesSquare, PhoneCall, ShieldCheck, Trash2 } from 'lucide-react';
import { cn } from '@hnw/ui';

const NAV = [
  { href: '/support', label: 'Help centre', icon: BookOpen },
  { href: '/support/support-ticket', label: 'My requests', icon: LifeBuoy },
  { href: '/support/live-chat', label: 'Live chat', icon: MessagesSquare },
  { href: '/support/grievance-tracker', label: 'Grievances', icon: Gavel },
  { href: '/support/emergency-directory', label: 'Emergency numbers', icon: PhoneCall },
  { href: '/support/privacy-dashboard', label: 'Privacy', icon: ShieldCheck },
  { href: '/support/data-export', label: 'Download my data', icon: Download },
  { href: '/support/data-deletion', label: 'Delete account', icon: Trash2 },
  { href: '/support/two-factor-authentication', label: 'Two-factor sign-in', icon: KeyRound },
  { href: '/support/device-sessions', label: 'Devices', icon: Laptop },
];

export default function SupportLayout({ children }: { children: ReactNode }) {
  const path = usePathname();
  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[230px_minmax(0,1fr)]">
      <nav aria-label="Help and privacy" className="flex gap-1 overflow-x-auto pb-1 lg:sticky lg:top-24 lg:flex-col lg:self-start lg:overflow-visible">
        {NAV.map((n) => {
          const active = n.href === '/support' ? path === '/support' : path.startsWith(n.href) || (n.href === '/support/support-ticket' && path.startsWith('/support/tickets'));
          return (
            <Link key={n.href} href={n.href} aria-current={active ? 'page' : undefined} className={cn('flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition', active ? 'bg-navy text-white shadow-sm' : 'text-slate-600 hover:bg-white hover:text-navy')}>
              <n.icon className={cn('h-4 w-4', active ? 'text-orange-300' : 'text-slate-400')} />{n.label}
            </Link>
          );
        })}
      </nav>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
