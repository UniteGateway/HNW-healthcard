'use client';
import Link from 'next/link';
import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { Card, EmptyState, ErrorState, LoadingBlock, PageHeader } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { ago } from '@/lib/format';

interface N { id: string; title: string; body: string; link: string | null; readAt: string | null; createdAt: string }

function List() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['notifications'], queryFn: () => api<N[]>('/me/notifications') });
  useEffect(() => {
    if (q.data?.some((n) => !n.readAt)) api('/me/notifications/read', { method: 'POST' }).then(() => qc.invalidateQueries({ queryKey: ['me'] }));
  }, [q.data, qc]);
  if (q.isLoading) return <LoadingBlock />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data?.length) return <EmptyState icon={<Bell className="h-8 w-8" />} title="You're all caught up" description="Booking updates, approvals and settlements will appear here." />;
  return (
    <Card className="divide-y divide-navy-50">
      {q.data.map((n) => (
        <div key={n.id} className="flex items-start justify-between gap-4 px-5 py-4">
          <div>
            <p className="font-medium text-navy">{!n.readAt && <span className="mr-2 inline-block h-2 w-2 rounded-full bg-orange" aria-label="unread" />}{n.title}</p>
            <p className="text-sm text-slate-600">{n.body}</p>
            {n.link && <Link href={n.link} className="text-sm font-medium text-navy underline">Open</Link>}
          </div>
          <p className="shrink-0 text-xs text-slate-400">{ago(n.createdAt)}</p>
        </div>
      ))}
    </Card>
  );
}

export default function NotificationsPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <PageHeader title="Notifications" />
      <RequireAuth>{() => <List />}</RequireAuth>
    </div>
  );
}
