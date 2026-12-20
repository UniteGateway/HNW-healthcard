'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Phone, Search, Stethoscope } from 'lucide-react';
import { Badge, Button, Card, CardBody, EmptyState, Notice, Textarea } from '@hnw/ui';
import { specialtyLabel } from '@hnw/validation';
import { api } from '@/lib/api';
import type { TeleDoctor } from '@/lib/tele';
import { formatINR } from '@/lib/format';
import { AiNote, AiShell } from '@/components/ai-ui';

interface Res { emergency: boolean; message: string | null; specialty: string | null; matched?: boolean; doctors: TeleDoctor[]; ranking: string }
const STATUS: Record<string, { label: string; tone: 'success' | 'warning' | 'info' | 'neutral' }> = { ONLINE: { label: 'Online now', tone: 'success' }, BUSY: { label: 'Busy', tone: 'warning' }, SCHEDULED: { label: 'Scheduled', tone: 'info' }, OFFLINE: { label: 'Offline', tone: 'neutral' } };

export default function DoctorMatchingPage() {
  const [c, setC] = useState('');
  const m = useMutation({ mutationFn: () => api<Res>('/ai/doctor-match', { method: 'POST', body: { concern: c } }) });
  const r = m.data;
  return (
    <AiShell title="Find the right doctor" description="Describe your concern and we suggest a specialty and doctors who can see you soonest.">
      <div className="space-y-4">
        <Card><CardBody>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
            <Textarea aria-label="Your concern" rows={3} maxLength={500} placeholder="e.g. knee pain when climbing stairs for two weeks" value={c} onChange={(e) => setC(e.target.value)} />
            <Button type="submit" variant="accent" loading={m.isPending} disabled={c.trim().length < 2}><Search className="h-4 w-4" /> Suggest doctors</Button>
          </form>
        </CardBody></Card>
        {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
        {r?.emergency && (
          <Notice tone="danger" title="Get help now"><p>{r.message}</p><p className="mt-2 flex gap-3 font-semibold"><a href="tel:112" className="inline-flex items-center gap-1 underline"><Phone className="h-4 w-4" /> 112</a><a href="tel:108" className="underline">108</a></p></Notice>
        )}
        {r && !r.emergency && (
          <>
            <p className="text-sm text-slate-700">Suggested specialty: <span className="font-semibold text-navy">{specialtyLabel(r.specialty)}</span>{!r.matched && ' (a general physician can guide you and refer you if needed)'}</p>
            {!r.doctors.length ? <EmptyState icon={<Stethoscope />} title="No doctors available online" description="Try booking an OPD visit instead." action={<Link className="font-medium text-orange-700 underline" href={`/hospitals?specialty=${r.specialty}`}>Find a hospital</Link>} /> : (
              <div className="grid gap-3 md:grid-cols-2">{r.doctors.map((d) => (
                <Card key={d.id}><CardBody className="space-y-1 text-sm">
                  <p className="flex items-center justify-between gap-2"><Link href={`/telemedicine/doctors/${d.id}`} className="font-semibold text-navy hover:underline">{d.name}</Link><Badge tone={STATUS[d.status]?.tone ?? 'neutral'}>{STATUS[d.status]?.label ?? d.status}</Badge></p>
                  <p className="text-slate-600">{d.specialtyLabel} · {d.org.displayName}, {d.org.city}</p>
                  <p className="text-xs text-slate-500">{d.yearsExperience} yrs · ★ {d.ratingAvg.toFixed(1)} ({d.ratingCount}) · {formatINR(d.feePaise)}{d.waitMinutes != null ? ` · about ${d.waitMinutes} min wait` : ''}</p>
                </CardBody></Card>))}
              </div>
            )}
            <Link href={`/hospitals?specialty=${r.specialty}`} className="inline-block text-sm font-medium text-orange-700 underline">Prefer in person? Find an OPD for {specialtyLabel(r.specialty)}</Link>
            <Notice tone="info" title="How doctors are ordered">{r.ranking}</Notice>
          </>
        )}
        <AiNote>The suggestion is based on the words you typed. It is not a diagnosis; the doctor will decide what you need.</AiNote>
      </div>
    </AiShell>
  );
}
