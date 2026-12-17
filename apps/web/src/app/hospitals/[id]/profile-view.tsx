'use client';
import Link from 'next/link';
import { Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Gift, MapPin, Star } from 'lucide-react';
import { Badge, Card, CardBody, CardHeader, ErrorState, LoadingBlock, Notice, Tabs } from '@hnw/ui';
import { api } from '@/lib/api';
import { useMe } from '@/lib/session';
import { useHospitalSlots, type HospitalProfile } from '@/lib/opd';
import { DoctorLine, HospitalContact, OpdUrgentNotice, SlotPicker, hospitalImage } from '@/components/opd-ui';
import { SaveButton } from '@/components/member-ui';

function View({ id }: { id: string }) {
  const sp = useSearchParams();
  const router = useRouter();
  const me = useMe().data;
  const h = useQuery({ queryKey: ['hospital', id], queryFn: () => api<HospitalProfile>(`/hospitals/${id}`) });
  const specialty = sp.get('specialty') ?? 'all';
  const slots = useHospitalSlots(h.data?.id, specialty === 'all' ? undefined : specialty, 7);
  const benefit = useQuery({ queryKey: ['opd-benefit', h.data?.id], enabled: !!me && !!h.data, queryFn: () => api<{ eligible: boolean; title?: string; remaining?: number | null }>(`/opd/benefit?orgId=${h.data!.id}`) });
  if (h.isLoading) return <div className="mx-auto max-w-7xl p-6"><LoadingBlock rows={8} /></div>;
  if (h.error) return <div className="mx-auto max-w-7xl p-6"><ErrorState error={h.error} /></div>;
  const o = h.data!;
  const doctors = o.departments.flatMap((d) => d.doctors.map((doc) => ({ ...doc, dept: d.name })));
  return (
    <div>
      <section className="relative isolate overflow-hidden bg-navy-900 text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={hospitalImage(o.id)} alt="" className="absolute inset-0 -z-20 h-full w-full object-cover" />
        <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-navy-900 via-navy-900/85 to-navy-900/40" />
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
          <Link href="/hospitals" className="text-sm text-white/70 hover:text-white">← All hospitals</Link>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {o.memberBenefit && <Badge tone="gold"><Gift className="mr-1 inline h-3 w-3" />HNW member benefit partner</Badge>}
            <Badge tone="success">HNW-verified licences</Badge>
            {o.isDemo && <Badge>Sample hospital</Badge>}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3"><h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{o.displayName}</h1><SaveButton kind="HOSPITAL" refId={o.id} /></div>
          <p className="mt-2 flex items-center gap-1.5 text-white/80"><MapPin className="h-4 w-4" aria-hidden />{o.addressLine}, {o.city}, {o.state} {o.pincode}</p>
          {o.ratingCount > 0 && <p className="mt-1 flex items-center gap-1 text-sm text-white/80"><Star className="h-4 w-4 fill-gold text-gold" aria-hidden />{o.ratingAvg.toFixed(1)} from {o.ratingCount} ratings</p>}
          <p className="mt-2 text-[11px] text-white/60">Representative photo — not the listed facility.</p>
        </div>
      </section>
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader title="Book an OPD appointment" description="Pick a time. You will confirm the details on the next screen." />
            <CardBody className="space-y-4">
              <Tabs value={specialty} onChange={(v) => router.replace(`/hospitals/${id}${v === 'all' ? '' : `?specialty=${v}`}`, { scroll: false })} items={[{ value: 'all', label: 'All' }, ...o.departments.map((d) => ({ value: d.specialty, label: d.name }))]} />
              {me && benefit.data?.eligible && <Notice tone="success">Your {benefit.data.title} covers visits here — {benefit.data.remaining ?? 'unlimited'} left this period. Gold slots are reserved for you.</Notice>}
              {me && benefit.data && !benefit.data.eligible && o.memberBenefit && <Notice tone="info">Member-reserved slots need an active HNW card with an OPD benefit at this hospital. You can book any white slot and pay the fee at the hospital.</Notice>}
              {slots.isLoading ? <LoadingBlock rows={4} /> : slots.error ? <ErrorState error={slots.error} /> : <SlotPicker slots={slots.data!} canUseFree={!!benefit.data?.eligible} hrefFor={(s) => (me ? `/hospitals/book/${s.id}` : `/login?next=/hospitals/book/${s.id}`)} />}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Departments" />
            <CardBody className="grid gap-3 sm:grid-cols-2">
              {o.departments.map((d) => (
                <div key={d.id} className="rounded-2xl bg-soft p-4">
                  <p className="font-semibold text-navy">{d.name}</p>
                  <p className="text-xs text-slate-500">{d.location}</p>
                  <p className="mt-1 text-sm text-slate-600">{d.doctors.length} doctor{d.doctors.length === 1 ? '' : 's'}</p>
                </div>
              ))}
            </CardBody>
          </Card>
        </div>
        <aside className="space-y-6">
          <Card className="p-5"><p className="mb-3 font-semibold text-navy">Contact</p><HospitalContact org={o} />{o.description && <p className="mt-3 text-sm text-slate-600">{o.description}</p>}</Card>
          <Card>
            <CardHeader title="Doctors" description="Registration checked by HNW" />
            <CardBody className="space-y-4">
              {doctors.map((d) => <Link key={`${d.id}-${d.dept}`} href={`/hospitals/doctors/${d.id}`} className="block rounded-xl p-1 hover:bg-soft"><DoctorLine d={d} /></Link>)}
            </CardBody>
          </Card>
          <OpdUrgentNotice />
        </aside>
      </div>
    </div>
  );
}

export function HospitalProfileView({ id }: { id: string }) {
  return <Suspense fallback={<div className="p-10"><LoadingBlock rows={6} /></div>}><View id={id} /></Suspense>;
}
