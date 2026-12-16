'use client';
import Link from 'next/link';
import { Award, Lock } from 'lucide-react';
import { Card, CardBody, EmptyState, LoadingBlock, buttonClass, cn } from '@hnw/ui';
import { RequireAuth } from '@/lib/session';
import { useDonor } from '@/lib/blood';
import { MemberPage } from '@/components/blood-ui';

function Recognition() {
  const q = useDonor();
  if (q.isLoading) return <LoadingBlock rows={4} />;
  const r = q.data?.recognition;
  if (!q.data?.donor || !r) return <EmptyState icon={<Award className="h-8 w-8" />} title="Register as a donor to start earning badges" action={<Link href="/blood-bank/donor-registration" className={buttonClass({ variant: 'accent', size: 'sm' })}>Register</Link>} />;
  const next = r.badges.find((b) => !b.earned);
  return (
    <div className="space-y-6">
      <Card className="overflow-hidden"><CardBody className="flex flex-wrap items-center gap-6 bg-gradient-to-r from-navy to-navy-700 p-6 text-white">
        <div><p className="text-sm text-white/70">Donations</p><p className="text-5xl font-bold">{r.donations}</p></div>
        {next ? (
          <div className="min-w-[200px] flex-1">
            <p className="text-sm text-white/80">{next.count - r.donations} more to reach <strong>{next.name}</strong></p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/15" role="progressbar" aria-valuenow={r.donations} aria-valuemax={next.count} aria-label="Progress to next badge"><div className="h-full rounded-full bg-gold" style={{ width: `${Math.min(100, (r.donations / next.count) * 100)}%` }} /></div>
          </div>
        ) : <p className="text-sm">You’ve earned every badge. Thank you.</p>}
      </CardBody></Card>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {r.badges.map((b) => (
          <Card key={b.count} className={cn(!b.earned && 'opacity-60')}><CardBody className="flex items-center gap-4">
            <span className={cn('grid h-14 w-14 shrink-0 place-items-center rounded-full', b.earned ? 'bg-gradient-to-br from-gold to-orange text-white shadow' : 'bg-slate-100 text-slate-400')}>{b.earned ? <Award className="h-7 w-7" /> : <Lock className="h-6 w-6" />}</span>
            <div><p className="font-semibold text-navy">{b.name}</p><p className="text-sm text-slate-600">{b.text}</p><p className="text-xs text-slate-500">{b.count} donation{b.count === 1 ? '' : 's'}{b.earned ? ' · earned' : ''}</p></div>
          </CardBody></Card>
        ))}
      </div>
      <p className="text-xs text-slate-500">Badges are a thank-you only. Donation is voluntary and unpaid; badges carry no money, discounts or rewards.</p>
    </div>
  );
}
export default function DonorRecognition() {
  return <MemberPage title="Donor recognition" description="Badges that celebrate your voluntary donations."><RequireAuth>{() => <Recognition />}</RequireAuth></MemberPage>;
}
