'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { MessageCircle, ThumbsUp, Users } from 'lucide-react';
import { Badge, Card, CardBody, cn } from '@hnw/ui';
import { RequireAuth } from '@/lib/session';
import { ago } from '@/lib/format';

const NAV = [
  { href: '/community', label: 'Home', exact: true },
  { href: '/community/groups', label: 'Groups' },
  { href: '/community/discussion-feed', label: 'Discussions' },
  { href: '/community/create-post', label: 'New post' },
  { href: '/community/events', label: 'Events' },
  { href: '/community/health-camp-registration', label: 'Health camps' },
  { href: '/community/event-ticket', label: 'My tickets' },
  { href: '/community/volunteering', label: 'Volunteer' },
  { href: '/community/csr', label: 'CSR' },
  { href: '/community/adoption-information', label: 'Adoption info' },
  { href: '/community/safety-reporting', label: 'Report a concern' },
];

export function CommNav() {
  const path = usePathname();
  return (
    <nav aria-label="Community" className="-mx-1 flex gap-1 overflow-x-auto pb-1">
      {NAV.map((n) => {
        const active = n.exact ? path === n.href : path.startsWith(n.href);
        return <Link key={n.href} href={n.href} aria-current={active ? 'page' : undefined} className={cn('shrink-0 rounded-full px-3.5 py-1.5 text-sm transition', active ? 'bg-violet-700 text-white' : 'bg-white text-slate-700 ring-1 ring-navy-100 hover:bg-violet-50')}>{n.label}</Link>;
      })}
    </nav>
  );
}

export function CommPage({ title, description, children, actions, open }: { title: ReactNode; description?: ReactNode; children: ReactNode; actions?: ReactNode; open?: boolean }) {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <CommNav />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-violet-700"><Users className="h-3.5 w-3.5" aria-hidden /> Community</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-navy">{title}</h1>
          {description && <p className="mt-1 max-w-3xl text-slate-600">{description}</p>}
        </div>
        {actions}
      </header>
      {open ? children : <RequireAuth>{() => children}</RequireAuth>}
    </div>
  );
}

export interface PostView { id: string; code: string; title: string; body: string; group: { slug: string; name: string }; createdAt: string; helpful: number; comments: number; cureClaim: boolean; status: string; isDemo: boolean; author: string; anonymous: boolean; mine: boolean; reacted: boolean }

export function CureClaimNote() {
  return <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200">This post mentions a cure or stopping treatment. Personal experiences aren’t medical advice — never stop or change medicine without your doctor.</p>;
}

export function PostCard({ p }: { p: PostView }) {
  return (
    <Link href={`/community/post-details?code=${p.code}`} className="group block">
      <Card className="transition group-hover:-translate-y-0.5 group-hover:shadow-lift"><CardBody className="space-y-2">
        <p className="flex flex-wrap items-center gap-2 text-xs text-slate-500"><Badge tone="info">{p.group.name}</Badge><span>{p.author}{p.anonymous && ' (anonymous)'}</span><span>· {ago(p.createdAt)}</span>{p.mine && <Badge tone="neutral">You</Badge>}</p>
        <h2 className="font-semibold text-navy group-hover:text-violet-700">{p.title}</h2>
        <p className="line-clamp-2 text-sm text-slate-600">{p.body}</p>
        {p.cureClaim && <CureClaimNote />}
        <p className="flex gap-4 text-xs text-slate-500"><span className="flex items-center gap-1"><ThumbsUp className="h-3.5 w-3.5" />{p.helpful} helpful</span><span className="flex items-center gap-1"><MessageCircle className="h-3.5 w-3.5" />{p.comments}</span></p>
      </CardBody></Card>
    </Link>
  );
}

export interface EventView { id: string; slug: string; title: string; summary: string; city: string | null; location: string | null; startsAt: string | null; capacity: number | null; taken: number; image: string | null; isDemo: boolean; healthCamp: boolean; past: boolean; ticket: string | null }
