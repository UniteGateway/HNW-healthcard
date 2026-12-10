'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Send } from 'lucide-react';
import { Badge, Card, EmptyState, ErrorState, LoadingBlock, buttonClass } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDate } from '@/lib/format';

interface Ref { id: string; toSpecialty: string; label: string; urgency: 'ROUTINE' | 'SOON' | 'URGENT'; reason: string; createdAt: string; appointment: { id: string; code: string }; fromOrg: { displayName: string; city: string } }

function Refs() {
  const q = useQuery({ queryKey: ['referrals'], queryFn: () => api<Ref[]>('/opd/referrals') });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data!.length) return <EmptyState icon={<Send className="h-8 w-8" />} title="No referrals" description="When a doctor refers you to a specialist after an OPD visit, it appears here." />;
  return (
    <div className="space-y-3">
      {q.data!.map((r) => (
        <Card key={r.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 text-lg font-semibold text-navy">{r.label} <Badge tone={r.urgency === 'URGENT' ? 'danger' : r.urgency === 'SOON' ? 'warning' : 'neutral'}>{r.urgency === 'URGENT' ? 'Urgent' : r.urgency === 'SOON' ? 'Within 2 weeks' : 'Routine'}</Badge></p>
            <p className="mt-1 text-sm text-slate-600">{r.reason}</p>
            <p className="mt-1 text-xs text-slate-500">From {r.fromOrg.displayName} · <Link className="underline" href={`/hospitals/appointments/${r.appointment.id}`}>{r.appointment.code}</Link> · {fmtDate(r.createdAt)}</p>
          </div>
          <Link href={`/hospitals?specialty=${r.toSpecialty}`} className={buttonClass({ variant: 'accent' })}>Find {r.label}</Link>
        </Card>
      ))}
      <p className="text-xs text-slate-500">If the referral is urgent and you feel worse, do not wait for an appointment — go to an emergency department or call 112.</p>
    </div>
  );
}

export default function ReferralsPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange">Hospitals & OPD</p>
      <h1 className="mb-6 text-3xl font-bold tracking-tight text-navy">Specialist referrals</h1>
      <RequireAuth>{() => <Refs />}</RequireAuth>
    </div>
  );
}
