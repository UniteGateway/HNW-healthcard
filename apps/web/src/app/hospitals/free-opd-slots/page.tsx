'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Gift } from 'lucide-react';
import { Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Notice, buttonClass } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import type { HospitalOrg, Slot } from '@/lib/opd';
import { HospitalContact, SlotPicker } from '@/components/opd-ui';
import { IMG, PageHero } from '@/components/visuals';

interface Free { membership: { tier: string; city: string } | null; hospitals: Array<{ org: HospitalOrg; remaining: number | null; benefitTitle?: string; slots: Slot[] }> }

function FreeSlots() {
  const q = useQuery({ queryKey: ['free-slots'], queryFn: () => api<Free>('/opd/free-slots') });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data!;
  if (!d.membership) return <EmptyState icon={<Gift className="h-8 w-8" />} title="No active membership" description="Free OPD visits come with Silver, Gold and Platinum cards at partner hospitals." action={<Link href="/membership/card-comparison" className={buttonClass({ variant: 'accent' })}>Compare cards</Link>} />;
  if (!d.hospitals.length) return <Notice tone="info">Your {d.membership.tier} card has no OPD benefit live in {d.membership.city} yet. Benefits appear only where HNW has an active agreement with a hospital.</Notice>;
  return (
    <div className="space-y-6">
      {d.hospitals.map((h) => (
        <Card key={h.org!.id}>
          <CardHeader title={<Link href={`/hospitals/${h.org!.id}`} className="hover:underline">{h.org!.displayName}</Link>} description={`${h.benefitTitle} · ${h.remaining ?? 'unlimited'} left this period`} />
          <CardBody className="space-y-4">
            <HospitalContact org={h.org!} />
            {h.remaining === 0 ? <Notice tone="warning">You have used all your free OPD visits for this period. You can still book open slots and pay the fee at the hospital.</Notice> : <SlotPicker slots={h.slots} canUseFree hrefFor={(s) => `/hospitals/book/${s.id}`} />}
          </CardBody>
        </Card>
      ))}
    </div>
  );
}

export default function FreeOpdSlotsPage() {
  return (
    <>
      <PageHero image={IMG.doctor} size="sm" eyebrow="Membership benefit" title="Free OPD slots" description="Slots that partner hospitals reserve for HNW members using an OPD benefit. Offered only where an active agreement covers your city." />
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6"><RequireAuth>{() => <FreeSlots />}</RequireAuth></div>
    </>
  );
}
