'use client';
import { useQuery } from '@tanstack/react-query';
import { Clock3, Home, ShieldCheck, Syringe } from 'lucide-react';
import { EmptyState, ErrorState, LoadingBlock } from '@hnw/ui';
import { api } from '@/lib/api';
import type { LabHit } from '@/lib/labs';
import { LabCard } from '@/components/lab-ui';
import { IMG, PageHero } from '@/components/visuals';

export default function HomeCollection() {
  const labs = useQuery({ queryKey: ['labs', 'search', 'home'], queryFn: () => api<LabHit[]>('/labs?home=true') });
  return (
    <>
      <PageHero image={IMG.nursing} eyebrow="Home sample collection" title="Give your sample at home" description="A trained phlebotomist from the lab visits at the time you choose, with sealed single-use kits. Your report arrives in the app." />
      <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6">
        <section className="grid gap-4 md:grid-cols-4">
          {[
            { icon: Clock3, t: 'Early-morning slots', d: 'From 7 am, so fasting tests are easy.' },
            { icon: Syringe, t: 'Sealed single-use kits', d: 'Opened in front of you.' },
            { icon: ShieldCheck, t: 'Verified labs only', d: 'Licences checked by HNW.' },
            { icon: Home, t: 'Blood and urine tests', d: 'Scans and ECG need a visit.' },
          ].map((x) => <div key={x.t} className="rounded-2xl bg-white p-5 shadow-card ring-1 ring-navy-100/60"><x.icon className="h-5 w-5 text-orange" /><p className="mt-2 font-semibold text-navy">{x.t}</p><p className="text-sm text-slate-600">{x.d}</p></div>)}
        </section>
        <section>
          <h2 className="mb-3 text-xl font-semibold text-navy">Labs that collect at home</h2>
          <p className="mb-4 text-sm text-slate-600">Choose a lab, add tests, then pick “Home sample collection” when booking.</p>
          {labs.isLoading ? <LoadingBlock rows={4} /> : labs.error ? <ErrorState error={labs.error} onRetry={() => labs.refetch()} /> : !labs.data!.length ? <EmptyState icon={<Home className="h-8 w-8" />} title="No labs offer home collection yet" /> : <div className="grid gap-4 lg:grid-cols-2">{labs.data!.map((l) => <LabCard key={l.id} l={l} />)}</div>}
        </section>
      </div>
    </>
  );
}
