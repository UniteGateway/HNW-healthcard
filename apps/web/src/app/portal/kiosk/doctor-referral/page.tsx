'use client';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Stethoscope } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Field, LoadingBlock, Notice, Table, Td, Textarea } from '@hnw/ui';
import { MEASUREMENT_LABELS, REFERRAL_URGENCY_LABELS, SPECIALTIES, specialtyLabel, type MeasurementType, type ReferralUrgency } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { ago } from '@/lib/format';
import { KioskHeader, LiveKioskGate, NoSession, useCurrentSession, useKiosk } from '@/components/kiosk-ui';

interface Row { id: string; code: string; holder: string; kiosk: string; completedAt: string | null; referral: { urgency: string; status: string } | null }

function History() {
  const { org } = useKiosk();
  const q = useQuery({ queryKey: ['kiosk', org.id, 'sessions', 'ALL'], queryFn: () => api<Row[]>(`/orgs/${org.id}/kiosk/sessions`) });
  if (q.isLoading) return <LoadingBlock rows={3} />;
  if (q.error) return <ErrorState error={q.error} />;
  const rows = q.data!.filter((r) => r.referral).slice(0, 20);
  return (
    <Card>
      <CardHeader title="Recent suggestions" description="Whether the member booked is their own business; you see only what they chose to tell HNW." />
      {rows.length ? (
        <Table head={['Visit', 'Member', 'Kiosk', 'Suggested', 'Member’s response']}>
          {rows.map((r) => (
            <tr key={r.id}>
              <Td className="font-mono text-xs">{r.code}<span className="block font-sans text-slate-500">{r.completedAt ? ago(r.completedAt) : 'open'}</span></Td>
              <Td>{r.holder}</Td><Td>{r.kiosk.replace(' (Sample)', '')}</Td>
              <Td><Badge tone={r.referral!.urgency === 'URGENT' ? 'danger' : 'warning'}>{REFERRAL_URGENCY_LABELS[r.referral!.urgency as ReferralUrgency]}</Badge></Td>
              <Td>{r.referral!.status === 'BOOKED' ? 'Saw a doctor' : r.referral!.status === 'DISMISSED' ? 'Not needed' : 'No response yet'}</Td>
            </tr>
          ))}
        </Table>
      ) : <CardBody><p className="text-sm text-slate-500">No suggestions yet.</p></CardBody>}
    </Card>
  );
}

function Refer() {
  const sp = useSearchParams();
  const router = useRouter();
  const qc = useQueryClient();
  const { id, session, loading } = useCurrentSession(sp);
  const [specialty, setSpecialty] = useState('general-medicine');
  const [urgency, setUrgency] = useState<ReferralUrgency | null>(null);
  const [note, setNote] = useState('');
  const save = useMutation({
    mutationFn: (u: ReferralUrgency) => api(`/kiosk/sessions/${id}/referral`, { body: { specialty, urgency: u, note: note || undefined } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['kiosk'] }); router.push(`/portal/kiosk/measurement-result?session=${id}`); },
  });
  if (loading) return <LoadingBlock rows={5} />;
  if (!id) return <div className="space-y-6"><NoSession text="Suggestions are made during a visit, from its readings." /><History /></div>;
  if (session.error) return <ErrorState error={session.error} />;
  const s = session.data!;
  if (s.referral) return <div className="space-y-6"><Notice tone="success" title="Suggestion recorded">{s.referral.urgency === 'URGENT' ? 'Emergency care advised.' : `${s.holder} was advised to see a ${s.referral.specialtyLabel} doctor — ${REFERRAL_URGENCY_LABELS[s.referral.urgency as ReferralUrgency].toLowerCase()}.`} They’ve been notified in the app.</Notice><History /></div>;
  const urgent = s.readings.some((r) => r.flag === 'URGENT');
  const flagged = s.readings.filter((r) => r.flag !== 'NORMAL');
  const u: ReferralUrgency = urgent ? 'URGENT' : urgency ?? (s.suggestion?.urgency ?? 'ROUTINE');
  const allowed: ReferralUrgency[] = urgent ? ['URGENT'] : flagged.length || (s.bmi && s.bmi.flag !== 'NORMAL') ? ['SOON', 'ROUTINE'] : ['ROUTINE'];
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card>
          <CardHeader title={`Suggestion for ${s.holder}`} description="You can suggest; you can’t book, diagnose or recommend a particular doctor or hospital. The member chooses." />
          <CardBody className="space-y-5">
            {urgent && <Notice tone="danger" title="Emergency advice"><span className="flex gap-2"><AlertTriangle className="h-4 w-4 shrink-0" /> A reading needs urgent attention. Advise emergency care now; call 108 if there’s chest pain, breathlessness, confusion or fainting.</span></Notice>}
            <fieldset className="space-y-2"><legend className="mb-1 text-sm font-medium text-navy">How soon</legend>
              {allowed.map((a) => <label key={a} className="flex items-center gap-2 text-sm"><input type="radio" name="urgency" checked={u === a} onChange={() => setUrgency(a)} /> {REFERRAL_URGENCY_LABELS[a]}</label>)}
            </fieldset>
            {u !== 'URGENT' && (
              <Field label="Kind of doctor" htmlFor="spec" hint="A general physician is the right first stop for screening results.">
                <select id="spec" value={specialty} onChange={(e) => setSpecialty(e.target.value)} className="block w-full rounded-xl border-0 bg-white px-3 py-2.5 text-sm ring-1 ring-inset ring-navy-100">
                  {SPECIALTIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </Field>
            )}
            <Field label="Note for the member (optional)" htmlFor="note" hint="Facts only, e.g. “BP high on two readings, 5 minutes apart”. No diagnosis."><Textarea id="note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
            {save.error && <p role="alert" className="text-sm text-red-700">{save.error instanceof ApiError ? save.error.message : 'Could not save'}</p>}
            <Button variant={u === 'URGENT' ? 'danger' : 'accent'} loading={save.isPending} onClick={() => save.mutate(u)}><Stethoscope className="h-4 w-4" /> {u === 'URGENT' ? 'Record emergency advice' : `Suggest a ${specialtyLabel(specialty)} doctor`}</Button>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Why" />
          <CardBody>
            {flagged.length || (s.bmi && s.bmi.flag !== 'NORMAL') ? (
              <ul className="space-y-2 text-sm">
                {flagged.map((r) => <li key={r.id}><span className="font-semibold text-navy">{MEASUREMENT_LABELS[r.type as MeasurementType]}: {r.display}</span><span className="block text-slate-600">{r.label}</span></li>)}
                {s.bmi && s.bmi.flag !== 'NORMAL' && <li><span className="font-semibold text-navy">BMI {s.bmi.bmi}</span><span className="block text-slate-600">{s.bmi.label}</span></li>}
              </ul>
            ) : <p className="text-sm text-slate-600">All readings are in the usual range. Only a routine check-up can be suggested.</p>}
            <p className="mt-4 text-xs text-slate-500">Your earnings never depend on suggestions. HNW pays the same visit fee whether or not you suggest a doctor.</p>
          </CardBody>
        </Card>
      </div>
      <History />
    </div>
  );
}

export default function DoctorReferral() {
  return (
    <div>
      <KioskHeader title="Doctor referral" description="Suggest a doctor when a screening reading is outside the usual range." />
      <LiveKioskGate><Suspense fallback={<LoadingBlock rows={5} />}><Refer /></Suspense></LiveKioskGate>
    </div>
  );
}
