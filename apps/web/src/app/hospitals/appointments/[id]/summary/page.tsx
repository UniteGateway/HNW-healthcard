'use client';
import Link from 'next/link';
import { use } from 'react';
import { Printer } from 'lucide-react';
import { Button, Card, ErrorState, LoadingBlock, Notice } from '@hnw/ui';
import { RequireAuth } from '@/lib/session';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { isSummary, useAppointment } from '@/lib/opd';

function SummaryView({ id }: { id: string }) {
  const q = useAppointment(id);
  if (q.isLoading) return <LoadingBlock rows={8} />;
  if (q.error) return <ErrorState error={q.error} />;
  const a = q.data!;
  if (!a.summary) return <Notice tone="info">The doctor has not recorded a summary yet. <Link className="underline" href={`/hospitals/appointments/${id}`}>Back</Link></Notice>;
  if (!isSummary(a.summary)) return <Notice tone="warning">Clinical details are visible only to the patient and the treating clinicians.</Notice>;
  const s = a.summary;
  const v = s.vitals ?? {};
  const vitals = [
    v.bpSystolic && v.bpDiastolic ? ['Blood pressure', `${v.bpSystolic}/${v.bpDiastolic} mmHg`] : null,
    v.pulse ? ['Pulse', `${v.pulse} /min`] : null,
    v.temperatureC ? ['Temperature', `${v.temperatureC} °C`] : null,
    v.spo2 ? ['SpO₂', `${v.spo2}%`] : null,
    v.weightKg ? ['Weight', `${v.weightKg} kg`] : null,
  ].filter(Boolean) as string[][];
  const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
    <section className="border-t border-navy-50 pt-4"><h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">{title}</h2><div className="mt-1 whitespace-pre-line text-[15px] text-navy">{children}</div></section>
  );
  return (
    <Card className="space-y-4 p-6 sm:p-8 print:shadow-none print:ring-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange">Consultation summary</p>
          <h1 className="mt-1 text-2xl font-bold text-navy">{s.hospitalName}</h1>
          <p className="text-sm text-slate-600">{s.doctorName} · {a.department.name} · {fmtDateTime(s.recordedAt)}</p>
          {a.patient && <p className="mt-1 text-sm text-slate-600">Patient: <span className="font-medium text-navy">{a.patient.name}</span> · {a.code}</p>}
        </div>
        <Button variant="secondary" size="sm" className="print:hidden" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print</Button>
      </div>
      {vitals.length > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {vitals.map(([k, val]) => <div key={k} className="rounded-xl bg-soft p-3"><p className="text-[11px] text-slate-500">{k}</p><p className="font-semibold text-navy">{val}</p></div>)}
        </div>
      )}
      <Section title="Reason for visit">{s.chiefComplaint}</Section>
      {s.findings && <Section title="Findings">{s.findings}</Section>}
      <Section title="Doctor’s assessment">{s.assessment}</Section>
      <Section title="Advice">{s.advice}</Section>
      {s.followUpOn && <Section title="Follow-up">Around {fmtDate(s.followUpOn)}. <Link className="text-orange-600 underline print:no-underline" href={`/hospitals/${a.org.id}?specialty=${a.department.specialty}`}>Book a follow-up</Link></Section>}
      {a.referrals.length > 0 && <Section title="Referrals">{a.referrals.map((r) => `${r.label} (${r.urgency.toLowerCase()})${r.reason ? ` — ${r.reason}` : ''}`).join('\n')}</Section>}
      <p className="border-t border-navy-50 pt-4 text-xs text-slate-500">Recorded by the treating doctor. This summary is not a prescription. Prescriptions are issued separately by the doctor under applicable regulations. If your symptoms get worse, seek care promptly; in an emergency call 112.</p>
      {a.isDemo && <p className="text-xs text-slate-400">Sample record — fictional data.</p>}
    </Card>
  );
}

export default function SummaryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <Link href={`/hospitals/appointments/${id}`} className="text-sm text-slate-500 hover:text-navy print:hidden">← Appointment</Link>
      <div className="mt-3"><RequireAuth>{() => <SummaryView id={id} />}</RequireAuth></div>
    </div>
  );
}
