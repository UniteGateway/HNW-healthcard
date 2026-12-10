'use client';
import Link from 'next/link';
import { useState } from 'react';
import { FileSearch, MessagesSquare } from 'lucide-react';
import { Card, EmptyState, ErrorState, LoadingBlock, PageHeader, Select } from '@hnw/ui';
import { SPECIALTIES } from '@hnw/validation';
import { formatINR } from '@/lib/format';
import { useTeleDoctors } from '@/lib/tele';
import { Avatar, StatusPill, TeleUrgentNotice } from '@/components/tele-ui';
import { IMG, PageHero } from '@/components/visuals';

export default function SecondOpinion() {
  const [specialty, setSpecialty] = useState('');
  const q = useTeleDoctors({ specialty: specialty || undefined });
  const docs = (q.data ?? []).filter((d) => d.acceptsSecondOpinion);
  return (
    <>
      <PageHero image={IMG.doctorClinic} size="sm" eyebrow="Telemedicine" title="Get a second opinion from a specialist" description="Describe your diagnosis or the treatment you have been advised and share your reports. A specialist replies in writing, usually within 48 hours." />
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <div className="grid gap-4 md:grid-cols-3">
          {[
            ['Share your case', 'What you were told, what you were advised, and your question.'],
            ['Add reports', 'Type or paste results; revoke access whenever you want.'],
            ['Written opinion', 'The specialist reviews and replies. A second opinion does not include a prescription.'],
          ].map(([t, d], i) => (
            <Card key={t} className="p-5"><span className="grid h-9 w-9 place-items-center rounded-full bg-navy text-sm font-bold text-white">{i + 1}</span><h3 className="mt-3 font-semibold text-navy">{t}</h3><p className="mt-1 text-sm text-slate-600">{d}</p></Card>
          ))}
        </div>
        <TeleUrgentNotice compact />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold text-navy">Specialists who give second opinions</h2>
          <Select aria-label="Specialty" value={specialty} onChange={(e) => setSpecialty(e.target.value)} className="w-56"><option value="">All specialties</option>{SPECIALTIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
        </div>
        {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : docs.length === 0 ? (
          <EmptyState icon={<FileSearch className="h-8 w-8" />} title="No specialists in this area yet" />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {docs.map((d) => (
              <Card key={d.id} className="flex flex-col p-5">
                <div className="flex items-start gap-3"><Avatar name={d.name} status={d.status} /><div className="min-w-0"><p className="font-semibold text-navy">{d.name}</p><p className="text-sm text-slate-600">{d.specialtyLabel}</p><p className="text-xs text-slate-500">{d.yearsExperience} yrs · {d.org.displayName}</p></div></div>
                <div className="mt-3"><StatusPill status={d.status} next={d.nextOnlineAt} /></div>
                <div className="mt-4 flex items-center justify-between border-t border-navy-50 pt-4">
                  <span className="text-sm font-semibold text-navy">{formatINR(d.feePaise)}</span>
                  <Link href={`/telemedicine/doctors/${d.id}?kind=SECOND_OPINION`} className="inline-flex items-center gap-1.5 rounded-full bg-orange px-4 py-2 text-sm font-semibold text-white hover:bg-orange-600"><MessagesSquare className="h-4 w-4" aria-hidden /> Send my case</Link>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
