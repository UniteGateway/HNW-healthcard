'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { CreditCard, ShieldCheck, Users } from 'lucide-react';
import { Card, CardBody, CardHeader, Notice, Stat, buttonClass } from '@hnw/ui';
import { api } from '@/lib/api';
import { FamilyEditor } from '@/components/family-editor';
import { MemberPage } from '@/components/member-ui';
import type { Family } from '@/lib/member';

function Inner() {
  const q = useQuery({ queryKey: ['family'], queryFn: () => api<Family>('/me/family') });
  const f = q.data;
  const cards = f?.members.filter((m) => m.card).length ?? 0;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Stat label="Family members" value={f?.members.length ?? '—'} icon={<Users className="h-5 w-5" />} />
        <Stat label="Family cards" value={f ? `${cards} / ${f.membership?.familySeats ?? 0}` : '—'} hint="issued / included in plan" icon={<CreditCard className="h-5 w-5" />} />
        <Stat label="Plan" value={f?.membership?.planName ?? 'None'} icon={<ShieldCheck className="h-5 w-5" />} />
      </div>
      {f?.membership && f.membership.familySeats === 0 && <Notice tone="info">Your {f.membership.planName} plan doesn&apos;t include family cards. You can still add family and book for them. <Link href="/membership/upgrade" className="font-semibold underline">Compare plans</Link>.</Notice>}
      {f && f.familyBenefits.length > 0 && (
        <Card><CardHeader title="Benefits your family can use" /><CardBody><ul className="flex flex-wrap gap-2">{f.familyBenefits.map((b) => <li key={b.code} className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">{b.title}</li>)}</ul><p className="mt-3 text-xs text-slate-500">Family cards share your plan&apos;s limits; they don&apos;t add more.</p></CardBody></Card>
      )}
      <FamilyEditor showCards />
      <Link href="/membership/family-card-management" className={buttonClass({ variant: 'ghost' })}>Manage family cards →</Link>
    </div>
  );
}

export default function FamilyDashboardPage() {
  return <MemberPage title="Family" description="Your family members, their cards and shared benefits.">{() => <Inner />}</MemberPage>;
}
