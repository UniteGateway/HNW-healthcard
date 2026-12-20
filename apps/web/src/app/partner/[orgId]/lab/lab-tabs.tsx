'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@hnw/ui';

export function LabTabs({ orgId }: { orgId: string }) {
  const path = usePathname();
  const base = `/partner/${orgId}/lab`;
  const items = [
    [base, 'Today'],
    [`${base}/check-in`, 'Check-in'],
    [`${base}/collection`, 'Home collection'],
    [`${base}/reports`, 'Reports to release'],
    [`${base}/tests`, 'Test catalogue'],
    [`${base}/slots`, 'Free slot allocation'],
    [`${base}/calendar`, 'Calendar'],
    [`${base}/capacity`, 'Equipment capacity'],
    [`${base}/settlements`, 'Settlements'],
    [`${base}/analytics`, 'Analytics'],
  ] as const;
  return (
    <nav aria-label="Lab" className="mb-5 flex gap-1 overflow-x-auto rounded-full bg-navy-50 p-1">
      {items.map(([href, label]) => {
        const active = href === base ? path === base : path.startsWith(href);
        return <Link key={href} href={href} aria-current={active ? 'page' : undefined} className={cn('shrink-0 rounded-full px-4 py-2 text-sm font-medium transition', active ? 'bg-white text-navy shadow-sm' : 'text-slate-600 hover:text-navy')}>{label}</Link>;
      })}
    </nav>
  );
}
