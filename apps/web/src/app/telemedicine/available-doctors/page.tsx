'use client';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Search, UserRoundSearch } from 'lucide-react';
import { Button, EmptyState, ErrorState, Input, LoadingBlock, PageHeader, Select, Tabs } from '@hnw/ui';
import { SPECIALTIES } from '@hnw/validation';
import { qs } from '@/lib/api';
import { useMe } from '@/lib/session';
import { useTeleBenefit, useTeleDoctors } from '@/lib/tele';
import { DoctorCard, TeleUrgentNotice } from '@/components/tele-ui';
import { useRealtime } from '@/lib/realtime';

const LANGS = ['English', 'Hindi', 'Marathi', 'Tamil', 'Telugu', 'Kannada', 'Bengali', 'Malayalam', 'Gujarati'];

function Inner() {
  const sp = useSearchParams();
  const router = useRouter();
  const me = useMe().data;
  useRealtime();
  const status = sp.get('status') ?? '';
  const specialty = sp.get('specialty') ?? '';
  const language = sp.get('language') ?? '';
  const q = sp.get('q') ?? '';
  const [text, setText] = useState(q);
  const set = (patch: Record<string, string>) => router.replace(`/telemedicine/available-doctors${qs({ status, specialty, language, q, ...patch })}`, { scroll: false });
  const all = useTeleDoctors({ specialty: specialty || undefined, language: language || undefined, q: q || undefined });
  const benefit = useTeleBenefit(!!me);
  const covered = new Set(benefit.data?.eligible ? benefit.data.orgIds : []);
  const rows = (all.data ?? []).filter((d) => !status || d.status === status);
  const count = (s: string) => (all.data ?? []).filter((d) => d.status === s).length;
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <PageHeader eyebrow="Telemedicine" title="Available doctors" description="Live status updates every few seconds. Online doctors take patients in order; busy doctors are on a call and will take you next." />
      <div className="grid gap-3 rounded-3xl bg-white p-3 shadow-card ring-1 ring-navy-100/60 md:grid-cols-[1fr_220px_180px_auto]">
        <form onSubmit={(e) => { e.preventDefault(); set({ q: text }); }} className="contents">
          <Input aria-label="Doctor name" placeholder="Search by doctor name" value={text} onChange={(e) => setText(e.target.value)} />
          <Select aria-label="Specialty" value={specialty} onChange={(e) => set({ specialty: e.target.value })}><option value="">All specialties</option>{SPECIALTIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
          <Select aria-label="Language" value={language} onChange={(e) => set({ language: e.target.value })}><option value="">Any language</option>{LANGS.map((l) => <option key={l}>{l}</option>)}</Select>
          <Button type="submit"><Search className="h-4 w-4" /> Search</Button>
        </form>
      </div>
      <Tabs
        value={status}
        onChange={(v) => set({ status: v })}
        items={[
          { value: '', label: 'All', count: all.data?.length },
          { value: 'ONLINE', label: 'Online', count: count('ONLINE') },
          { value: 'BUSY', label: 'Busy', count: count('BUSY') },
          { value: 'SCHEDULED', label: 'Scheduled', count: count('SCHEDULED') },
          { value: 'OFFLINE', label: 'Offline', count: count('OFFLINE') },
        ]}
      />
      <TeleUrgentNotice compact />
      {all.isLoading ? <LoadingBlock rows={6} /> : all.error ? <ErrorState error={all.error} onRetry={() => all.refetch()} /> : rows.length === 0 ? (
        <EmptyState icon={<UserRoundSearch className="h-8 w-8" />} title="No doctors match" description="Try another specialty or status. Offline and scheduled doctors can still be booked for a later time." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{rows.map((d) => <DoctorCard key={d.id} d={d} covered={covered.has(d.org.id)} />)}</div>
      )}
    </div>
  );
}

export default function AvailableDoctors() {
  return <Suspense fallback={<div className="p-10"><LoadingBlock rows={6} /></div>}><Inner /></Suspense>;
}
