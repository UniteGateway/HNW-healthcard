'use client';
import Link from 'next/link';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Activity, CreditCard, FileText, FlaskConical, Hospital, LifeBuoy, LogIn, Share2, Store, Truck, Users, Video } from 'lucide-react';
import { Button, Card, CardBody, EmptyState, ErrorState, LoadingBlock } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { MemberPage } from '@/components/member-ui';

interface Item { at: string; kind: string; title: string; detail: string; href: string }
const ICON: Record<string, typeof Activity> = { membership: CreditCard, opd: Hospital, tele: Video, lab: FlaskConical, record: FileText, share: Share2, support: LifeBuoy, signin: LogIn, booking: Store, card: Truck, family: Users };

function Inner() {
  const q = useInfiniteQuery({
    queryKey: ['timeline'],
    initialPageParam: '' as string,
    queryFn: ({ pageParam }) => api<{ items: Item[]; nextCursor: string | null }>(`/member/timeline${pageParam ? `?before=${encodeURIComponent(pageParam)}` : ''}`),
    getNextPageParam: (p) => p.nextCursor ?? undefined,
  });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const items = q.data!.pages.flatMap((p) => p.items);
  if (!items.length) return <EmptyState icon={<Activity />} title="No activity yet" description="Bookings, payments and sign-ins will appear here." />;
  let lastDay = '';
  return (
    <Card><CardBody>
      <ol className="relative ml-3 border-l border-navy-100">
        {items.map((it, i) => {
          const day = new Date(it.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
          const head = day !== lastDay; lastDay = day;
          const Icon = ICON[it.kind] ?? Activity;
          return (
            <li key={`${it.at}-${i}`} className="ml-6 pb-4">
              {head && <p className="-ml-6 mb-2 pl-6 pt-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{day}</p>}
              <span className="absolute -left-3.5 grid h-7 w-7 place-items-center rounded-full bg-white ring-2 ring-navy-100"><Icon className="h-3.5 w-3.5 text-navy" /></span>
              <Link href={it.href} className="block rounded-xl p-2 hover:bg-soft">
                <p className="text-sm font-medium text-navy">{it.title}</p>
                <p className="text-xs text-slate-500">{it.detail} · {fmtDateTime(it.at)}</p>
              </Link>
            </li>
          );
        })}
      </ol>
      {q.hasNextPage && <Button variant="secondary" loading={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>Load older activity</Button>}
    </CardBody></Card>
  );
}

export default function ActivityTimelinePage() {
  return <MemberPage title="Activity" description="Everything you’ve done with HNW, newest first. Only you can see this.">{() => <Inner />}</MemberPage>;
}
