'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { FileText, Pill } from 'lucide-react';
import { Card, EmptyState, ErrorState, LoadingBlock, Notice, PageHeader, buttonClass } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import type { RxBody } from '@/lib/tele';

interface Rx { id: string; code: string; issuedAt: string; validUntil: string; consult: { id: string; code: string }; body: RxBody }

function Inner() {
  const q = useQuery({ queryKey: ['tele', 'prescriptions'], queryFn: () => api<Rx[]>('/tele/prescriptions') });
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <PageHeader eyebrow="Telemedicine" title="My e-prescriptions" description="Prescriptions issued after your teleconsultations. Show the code at any licensed pharmacy." />
      <Notice tone="info">Medicines must be dispensed by a licensed pharmacy. Online pharmacy ordering arrives with the Pharmacy module.</Notice>
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : q.data!.length === 0 ? (
        <EmptyState icon={<Pill className="h-8 w-8" />} title="No prescriptions yet" description="When a doctor prescribes after a teleconsultation, it appears here." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {q.data!.map((r) => {
            const valid = new Date(r.validUntil) > new Date();
            return (
              <Card key={r.id} className="flex flex-col p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-2xl bg-orange-50 text-orange-600"><FileText className="h-5 w-5" aria-hidden /></span><div><p className="font-mono font-semibold text-navy">{r.code}</p><p className="text-sm text-slate-500">{r.body.doctor.name}</p></div></div>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${valid ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{valid ? `Valid to ${fmtDate(r.validUntil)}` : 'Expired'}</span>
                </div>
                <p className="mt-3 text-sm font-medium text-navy">{r.body.diagnosis}</p>
                <ul className="mt-2 space-y-1 text-sm text-slate-600">{r.body.items.map((it, i) => <li key={i}>• {it.name}{it.strength ? ` ${it.strength}` : ''} — {it.frequency}, {it.durationDays} days</li>)}</ul>
                <div className="mt-4 flex flex-wrap gap-2 border-t border-navy-50 pt-4">
                  <Link href={`/telemedicine/prescriptions/${r.id}`} className={buttonClass({ variant: 'secondary', size: 'sm' })}>View and print</Link>
                  <Link href={`/telemedicine/consultations/${r.consult.id}`} className={buttonClass({ variant: 'ghost', size: 'sm' })}>Consultation {r.consult.code}</Link>
                </div>
                <p className="mt-2 text-xs text-slate-400">Issued {fmtDate(r.issuedAt)}</p>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function EPrescriptions() {
  return <RequireAuth>{() => <Inner />}</RequireAuth>;
}
