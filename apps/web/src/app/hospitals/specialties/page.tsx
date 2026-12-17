'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Stethoscope } from 'lucide-react';
import { Card, ErrorState, LoadingBlock } from '@hnw/ui';
import { SPECIALTIES } from '@hnw/validation';
import { api } from '@/lib/api';
import { IMG, PageHero } from '@/components/visuals';

export default function Specialties() {
  const q = useQuery({ queryKey: ['specialties'], queryFn: () => api<Array<{ specialty: string; label: string; hospitals: number }>>('/hospitals/specialties') });
  const count = new Map((q.data ?? []).map((s) => [s.specialty, s.hospitals]));
  return (
    <>
      <PageHero image={IMG.doctorClinic} size="sm" eyebrow="Hospitals & OPD" title="Specialties" description="Choose a specialty to see hospitals with OPD clinics for it." />
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {SPECIALTIES.map(([slug, label]) => {
              const n = count.get(slug) ?? 0;
              return (
                <Card key={slug} className={n ? 'transition hover:-translate-y-0.5 hover:shadow-lift' : 'opacity-60'}>
                  <Link href={n ? `/hospitals?specialty=${slug}` : '#'} aria-disabled={!n} className="flex items-center gap-3 p-4">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-navy-50 text-navy"><Stethoscope className="h-5 w-5" aria-hidden /></span>
                    <span><span className="block font-semibold text-navy">{label}</span><span className="text-xs text-slate-500">{n ? `${n} hospital${n === 1 ? '' : 's'}` : 'Not yet on HNW'}</span></span>
                  </Link>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
