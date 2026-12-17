'use client';
import Link from 'next/link';
import { use } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Languages } from 'lucide-react';
import { Card, CardBody, CardHeader, ErrorState, LoadingBlock } from '@hnw/ui';
import { api } from '@/lib/api';
import { useMe } from '@/lib/session';
import type { Doctor, HospitalOrg, Slot } from '@/lib/opd';
import { DoctorLine, HospitalContact, OpdUrgentNotice, SlotPicker } from '@/components/opd-ui';

type D = Doctor & { org: HospitalOrg; departments: Array<{ id: string; name: string; specialty: string }> };

export default function DoctorAvailability({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const me = useMe().data;
  const d = useQuery({ queryKey: ['doctor', id], queryFn: () => api<D>(`/hospitals/doctors/${id}`) });
  const slots = useQuery({ queryKey: ['doctor-slots', id], queryFn: () => api<Slot[]>(`/hospitals/doctors/${id}/slots?days=14`) });
  const benefit = useQuery({ queryKey: ['opd-benefit', d.data?.org.id], enabled: !!me && !!d.data, queryFn: () => api<{ eligible: boolean }>(`/opd/benefit?orgId=${d.data!.org.id}`) });
  if (d.isLoading) return <div className="mx-auto max-w-6xl p-6"><LoadingBlock rows={8} /></div>;
  if (d.error) return <div className="mx-auto max-w-6xl p-6"><ErrorState error={d.error} /></div>;
  const doc = d.data!;
  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10 sm:px-6 lg:grid-cols-[1fr_320px]">
      <div className="min-w-0 space-y-6">
        <div>
          <Link href={`/hospitals/${doc.org.id}`} className="text-sm text-slate-500 hover:text-navy">← {doc.org.displayName}</Link>
          <p className="mt-3 text-xs font-semibold uppercase tracking-[0.2em] text-orange">Doctor availability</p>
          <div className="mt-3"><DoctorLine d={doc} /></div>
          {doc.bio && <p className="mt-3 max-w-2xl text-sm text-slate-600">{doc.bio}</p>}
          <p className="mt-2 flex items-center gap-1.5 text-sm text-slate-600"><Languages className="h-4 w-4" aria-hidden /> {doc.languages.join(', ')}</p>
        </div>
        <Card>
          <CardHeader title="Next 14 days" description={doc.departments.map((x) => x.name).join(' · ')} />
          <CardBody>{slots.isLoading ? <LoadingBlock rows={4} /> : slots.error ? <ErrorState error={slots.error} /> : <SlotPicker slots={slots.data!} showDoctor={false} canUseFree={!!benefit.data?.eligible} hrefFor={(s) => (me ? `/hospitals/book/${s.id}` : `/login?next=/hospitals/book/${s.id}`)} />}</CardBody>
        </Card>
      </div>
      <aside className="space-y-6">
        <Card className="p-5"><p className="mb-1 font-semibold text-navy">{doc.org.displayName}</p><HospitalContact org={doc.org} /></Card>
        <Card className="p-5 text-sm text-slate-600"><p className="font-semibold text-navy">Registration</p><p className="mt-1">{doc.registrationCouncil ?? 'Medical council'} registration verified by HNW against the hospital’s records.{doc.isDemo && ' Sample profile — not a real practitioner.'}</p></Card>
        <OpdUrgentNotice />
      </aside>
    </div>
  );
}
