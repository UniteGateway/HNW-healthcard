'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ListFilter } from 'lucide-react';
import { Card, EmptyState, ErrorState, LoadingBlock, PageHeader } from '@hnw/ui';
import { api } from '@/lib/api';
import { TeleUrgentNotice } from '@/components/tele-ui';

const HINT: Record<string, string> = {
  'general-medicine': 'Fever, cough, infections, BP and sugar reviews',
  cardiology: 'Heart health, BP, cholesterol, reports',
  orthopaedics: 'Joint, back and sports injuries',
  paediatrics: 'Children (with a parent or guardian)',
  'obstetrics-gynaecology': 'Women’s health and pregnancy questions',
  dermatology: 'Skin, hair and nails — video works best',
  ent: 'Ear, nose and throat',
  ophthalmology: 'Eye complaints and reports',
  neurology: 'Headache, numbness, reports',
  endocrinology: 'Diabetes and thyroid',
  psychiatry: 'Mental health support',
};

export default function SpecialtyFilter() {
  const q = useQuery({ queryKey: ['tele', 'specialties'], queryFn: () => api<Array<{ slug: string; label: string; doctors: number; online: number }>>('/tele/specialties') });
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <PageHeader eyebrow="Telemedicine" title="Choose a specialty" description="Not sure? Start with General Medicine — the doctor will refer you to a specialist if needed." />
      <TeleUrgentNotice compact />
      {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : q.data!.length === 0 ? <EmptyState icon={<ListFilter className="h-8 w-8" />} title="No specialties yet" /> : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {q.data!.map((s) => (
            <Card key={s.slug} className="group p-5 transition hover:-translate-y-0.5 hover:shadow-lift">
              <Link href={`/telemedicine/available-doctors?specialty=${s.slug}`} className="flex items-start justify-between gap-3">
                <span>
                  <span className="block text-lg font-semibold text-navy group-hover:underline">{s.label}</span>
                  <span className="mt-1 block text-sm text-slate-600">{HINT[s.slug] ?? 'Consult a verified specialist'}</span>
                  <span className="mt-3 flex gap-3 text-xs"><span className="font-semibold text-emerald-700">{s.online} online</span><span className="text-slate-500">{s.doctors} doctor{s.doctors === 1 ? '' : 's'}</span></span>
                </span>
                <ArrowRight className="mt-1 h-5 w-5 text-orange transition group-hover:translate-x-1" aria-hidden />
              </Link>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
