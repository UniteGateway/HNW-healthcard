'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { Card, CardBody, CardHeader, ErrorState, LoadingBlock, PageHeader, Stat } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtDate, humanize } from '@/lib/format';
import { useOrg } from '../org-context';

interface P {
  ratings: { count: number; overall: number | null; quality: number | null; punctuality: number | null; compliance: number | null; communication: number | null };
  distribution: Array<{ stars: number; count: number }>;
  acceptanceRate: number | null; medianResponseHours: number | null; providerCancellationRate: number | null; completed: number;
  recentReviews: Array<{ id: string; bookingId: string; code: string; overall: number; comment: string | null; providerResponse: string | null; createdAt: string; reviewer: string }>;
}

export default function Performance() {
  const { org } = useOrg();
  const q = useQuery({ queryKey: ['perf', org.id], queryFn: () => api<P>(`/orgs/${org.id}/performance`) });
  if (q.isLoading) return <LoadingBlock rows={5} />;
  if (q.error) return <ErrorState error={q.error} />;
  const p = q.data!;
  const max = Math.max(1, ...p.distribution.map((d) => d.count));
  const v = (x: number | null, s = '') => (x === null ? '—' : `${x}${s}`);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Quality" title="Ratings & performance" description="Ratings come only from completed engagements. Response time and cancellations are visible to requesters on your public profile." />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Overall rating" value={v(p.ratings.overall)} hint={`${p.ratings.count} reviews`} />
        <Stat label="Acceptance rate" value={v(p.acceptanceRate, '%')} hint="Incl. requests left to expire" />
        <Stat label="Median response" value={v(p.medianResponseHours, ' h')} />
        <Stat label="Provider cancellations" value={v(p.providerCancellationRate, '%')} hint={`${p.completed} completed`} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <Card>
          <CardHeader title="Rating breakdown" />
          <CardBody className="space-y-2 text-sm">
            {[...p.distribution].reverse().map((d) => (
              <div key={d.stars} className="flex items-center gap-2"><span className="w-6">{d.stars}★</span><div className="h-2 flex-1 rounded-full bg-navy-50"><div className="h-2 rounded-full bg-navy" style={{ width: `${(d.count / max) * 100}%` }} /></div><span className="w-6 text-right">{d.count}</span></div>
            ))}
            <dl className="mt-4 grid grid-cols-2 gap-2">
              {(['quality', 'punctuality', 'compliance', 'communication'] as const).map((k) => <div key={k}><dt className="text-xs text-slate-500">{humanize(k)}</dt><dd className="font-semibold text-navy">{v(p.ratings[k])}</dd></div>)}
            </dl>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Recent reviews" description="Respond from the booking page" />
          <CardBody>
            {p.recentReviews.length === 0 ? <p className="text-sm text-slate-500">No reviews yet.</p> : (
              <ul className="divide-y divide-navy-50">
                {p.recentReviews.map((r) => (
                  <li key={r.id} className="py-3 text-sm">
                    <p className="flex items-center gap-1 font-medium text-navy">{Array.from({ length: r.overall }, (_, i) => <Star key={i} className="h-3.5 w-3.5 fill-gold text-gold" />)}<span className="ml-2 text-xs font-normal text-slate-500">{r.reviewer === 'MEMBER' ? 'HNW member' : 'Organisation'} · {fmtDate(r.createdAt)} · <Link href={`/partner/${org.id}/bookings/${r.bookingId}`} className="underline">{r.code}</Link></span></p>
                    {r.comment && <p className="mt-1 text-slate-700">{r.comment}</p>}
                    {r.providerResponse && <p className="mt-1 border-l-2 border-gold pl-2 text-slate-600">Your response: {r.providerResponse}</p>}
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
