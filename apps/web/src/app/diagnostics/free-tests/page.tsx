'use client';
import Link from 'next/link';
import { Gift, Lock } from 'lucide-react';
import { Badge, Card, CardBody, EmptyState, ErrorState, LoadingBlock, PageHeader, buttonClass } from '@hnw/ui';
import { RequireAuth } from '@/lib/session';
import { formatINR } from '@/lib/format';
import { useEntitlements } from '@/lib/labs';

function Inner() {
  const q = useEntitlements();
  if (q.isLoading) return <LoadingBlock rows={5} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data!;
  if (!d.member) return <EmptyState icon={<Gift className="h-8 w-8" />} title="No active membership" description="HNW membership cards include preventive health checks at partner labs in selected cities." action={<Link href="/membership" className={buttonClass({ variant: 'accent' })}>See membership plans</Link>} />;
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">{d.tier} card{d.city && ` · ${d.city}`}. Benefits are available only where HNW has a signed agreement with a partner lab.</p>
      {d.items.length === 0 && <EmptyState icon={<Gift className="h-8 w-8" />} title="No diagnostics benefits on your plan" />}
      {d.items.map((i) => (
        <Card key={i.id} className={i.live ? '' : 'opacity-80'}>
          <CardBody className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex gap-4">
              <span className={i.live ? 'grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gold text-white' : 'grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-slate-100 text-slate-500'}>{i.live ? <Gift className="h-6 w-6" /> : <Lock className="h-6 w-6" />}</span>
              <div>
                <p className="font-semibold text-navy">{i.title}</p>
                <p className="text-sm text-slate-600">{i.description}</p>
                {i.restrictions && <p className="mt-1 text-xs text-slate-500">{i.restrictions}</p>}
                {i.live ? (
                  <p className="mt-2 text-sm text-navy"><span className="font-semibold">{i.remaining ?? '∞'}</span> of {i.limit ?? '∞'} left this {i.period.toLowerCase()} · at {i.lab?.displayName}, {i.lab?.city}</p>
                ) : <p className="mt-2"><Badge tone="neutral">Not available yet</Badge> <span className="text-xs text-slate-500">{i.reason ?? 'No signed partner agreement'}</span></p>}
              </div>
            </div>
            {i.live && i.tests.length > 0 && (i.remaining ?? 1) > 0 && (
              <div className="flex flex-col items-end gap-2">
                {i.tests.map((t) => <Link key={t.id} href={`/diagnostics/book?lab=${i.lab!.id}&tests=${t.id}`} className={buttonClass({ variant: 'accent', size: 'sm' })}>Book {t.name} <span className="line-through opacity-70">{formatINR(t.pricePaise)}</span></Link>)}
              </div>
            )}
          </CardBody>
        </Card>
      ))}
      <p className="text-xs text-slate-500">Proposed benefits such as free MRI/CT stay switched off until a signed imaging partner agreement and clinical ordering rules are in place.</p>
    </div>
  );
}
export default function FreeTests() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <PageHeader eyebrow="Membership benefits" title="Member health checks" description="Diagnostics included with your HNW card." />
      <RequireAuth>{() => <Inner />}</RequireAuth>
    </div>
  );
}
