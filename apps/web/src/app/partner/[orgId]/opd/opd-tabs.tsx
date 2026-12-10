'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@hnw/ui';

export function OpdTabs({ orgId }: { orgId: string }) {
  const path = usePathname();
  const base = `/partner/${orgId}/opd`;
  const items = [
    [base, 'Today’s queue'],
    [`${base}/check-in`, 'Front-desk check-in'],
    [`${base}/sessions`, 'OPD sessions'],
    [`${base}/departments`, 'Departments & doctors'],
  ] as const;
  return (
    <nav aria-label="OPD" className="mb-5 flex gap-1 overflow-x-auto rounded-full bg-navy-50 p-1">
      {items.map(([href, label]) => {
        const active = href === base ? path === base : path.startsWith(href);
        return <Link key={href} href={href} aria-current={active ? 'page' : undefined} className={cn('shrink-0 rounded-full px-4 py-2 text-sm font-medium transition', active ? 'bg-white text-navy shadow-sm' : 'text-slate-600 hover:text-navy')}>{label}</Link>;
      })}
    </nav>
  );
}
