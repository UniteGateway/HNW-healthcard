'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, MapPin } from 'lucide-react';
import type { ReactNode } from 'react';
import { Badge, EmptyState, ErrorState, LoadingBlock } from '@hnw/ui';
import { api, qs } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { LabBookingBadge, RxBadge } from '@/components/lab-ui';
import type { LabQueueItem } from './lab-data';

/** A list of this lab's bookings matching a filter, linking to the booking page. */
export function QueueList({ orgId, filter, empty, showAddress }: { orgId: string; filter: Record<string, string | undefined>; empty: ReactNode; showAddress?: boolean }) {
  const q = useQuery({ queryKey: ['lab', orgId, 'bookings', filter], queryFn: () => api<LabQueueItem[]>(`/orgs/${orgId}/lab/bookings${qs(filter)}`), refetchInterval: 20_000 });
  if (q.isLoading) return <LoadingBlock rows={5} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data!.length) return <>{empty}</>;
  return (
    <div className="space-y-2">
      {q.data!.map((b) => (
        <Link key={b.id} href={`/partner/${orgId}/lab/bookings/${b.id}`} className="flex flex-wrap items-center gap-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-navy-100/60 transition hover:shadow-lift">
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-navy">{b.patient ? `${b.patient.name} · ${b.patient.age} yrs` : 'Patient'} <span className="font-mono text-xs font-normal text-slate-500">{b.code}</span></p>
            <p className="text-sm text-slate-600">{fmtDateTime(b.startsAt)} · {b.tests.join(', ')}</p>
            {showAddress && b.patient?.address && <p className="mt-1 flex items-start gap-1 text-sm text-slate-600"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-orange" />{b.patient.address}, {b.patient.pincode} · {b.patient.phone}</p>}
            <div className="mt-1 flex flex-wrap gap-1.5"><LabBookingBadge status={b.status} /><RxBadge status={b.rxStatus} />{b.covered && <Badge tone="gold">Member benefit</Badge>}</div>
          </div>
          <ArrowRight className="h-4 w-4 text-slate-400" />
        </Link>
      ))}
    </div>
  );
}
export const NoneEmpty = ({ title, description }: { title: string; description?: string }) => <EmptyState title={title} description={description} />;
