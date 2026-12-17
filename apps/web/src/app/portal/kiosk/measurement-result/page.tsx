'use client';
import Link from 'next/link';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Printer, Stethoscope } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, LoadingBlock, Notice, Table, Td } from '@hnw/ui';
import { REFERRAL_URGENCY_LABELS, type ReferralUrgency } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { ago, fmtDateTime } from '@/lib/format';
import { KioskHeader, LiveKioskGate, NoSession, ReadingList, UrgentBanner, useCurrentSession, useKiosk, type Session } from '@/components/kiosk-ui';
import { LinkButton } from '@/components/link-button';

interface Row { id: string; code: string; status: string; holder: string; kiosk: string; startedAt: string; completedAt: string | null; readings: number; attention: number; referral: { urgency: string } | null }

function Recent() {
  const { org } = useKiosk();
  const q = useQuery({ queryKey: ['kiosk', org.id, 'sessions', 'COMPLETED'], queryFn: () => api<Row[]>(`/orgs/${org.id}/kiosk/sessions?status=COMPLETED`) });
  if (q.isLoading) return <LoadingBlock rows={3} />;
  if (q.error) return <ErrorState error={q.error} />;
  const rows = q.data!.slice(0, 20);
  return (
    <Card>
      <CardHeader title="Completed visits" description="You can reopen a result for 12 hours to go through it with the member. After that only counts are shown." />
      {rows.length ? (
        <Table head={['Visit', 'Member', 'Kiosk', 'Readings', 'Outside range', '']}>
          {rows.map((r) => {
            const fresh = r.completedAt && Date.now() - new Date(r.completedAt).getTime() < 12 * 3_600_000;
            return (
              <tr key={r.id}>
                <Td className="font-mono text-xs">{r.code}<span className="block font-sans text-slate-500">{r.completedAt ? ago(r.completedAt) : ''}</span></Td>
                <Td>{r.holder}</Td><Td>{r.kiosk.replace(' (Sample)', '')}</Td><Td className="tabular-nums">{r.readings}</Td>
                <Td>{r.attention ? <Badge tone="warning">{r.attention}</Badge> : <span className="text-slate-400">0</span>}</Td>
                <Td>{fresh ? <Link href={`/portal/kiosk/measurement-result?session=${r.id}`} className="text-sm font-semibold text-orange-600 hover:underline">Open</Link> : <span className="text-xs text-slate-400">Closed to you</span>}</Td>
              </tr>
            );
          })}
        </Table>
      ) : <CardBody><p className="text-sm text-slate-500">No completed visits yet.</p></CardBody>}
    </Card>
  );
}

function Result() {
  const sp = useSearchParams();
  const qc = useQueryClient();
  const { id, session, loading } = useCurrentSession(sp);
  const complete = useMutation({ mutationFn: () => api<Session>(`/kiosk/sessions/${id}/complete`, { method: 'POST' }), onSuccess: (s) => { qc.setQueryData(['kiosk', 'session', id], s); qc.invalidateQueries({ queryKey: ['kiosk'] }); } });
  if (loading) return <LoadingBlock rows={6} />;
  if (!id) return <div className="space-y-6"><NoSession /><Recent /></div>;
  if (session.error) return <ErrorState error={session.error} />;
  const s = session.data!;
  if (!s.visible) return <Notice tone="info" title="Result closed">This visit finished more than 12 hours ago. The member can see their readings in the HNW app.</Notice>;
  const urgent = s.readings.some((r) => r.flag === 'URGENT');
  const done = s.status === 'COMPLETED';
  return (
    <div className="space-y-6">
      {urgent && !s.referral && <UrgentBanner />}
      {done && <Notice tone="success" title="Visit complete"><span className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> The readings are saved to {s.holder}’s HNW record and they’ve been notified. Only they can see them from now on.</span></Notice>}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card>
          <CardHeader title={`Results for ${s.holder}`} description={`Visit ${s.code} · ${s.kiosk.name.replace(' (Sample)', '')} · ${fmtDateTime(s.startedAt)}`} action={<Button size="sm" variant="ghost" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print</Button>} />
          <CardBody><ReadingList readings={s.readings} bmi={s.bmi} /></CardBody>
          <CardBody className="border-t border-navy-50 text-xs text-slate-500">{s.note}</CardBody>
        </Card>
        <div className="space-y-4">
          <Card>
            <CardHeader title="Next step" />
            <CardBody className="space-y-3 text-sm text-slate-700">
              {s.referral ? (
                <p className="flex items-start gap-2"><Stethoscope className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" /> {s.referral.urgency === 'URGENT' ? 'Emergency care advised.' : `Suggested: see a ${s.referral.specialtyLabel} doctor — ${REFERRAL_URGENCY_LABELS[s.referral.urgency as ReferralUrgency].toLowerCase()}.`}</p>
              ) : s.suggestion ? (
                <>
                  <p>{s.suggestion.urgency === 'URGENT' ? 'A reading needs urgent attention. Record the emergency advice before finishing.' : 'Some readings are outside the usual range. Suggest the member sees a doctor; they decide where and when.'}</p>
                  {!done && <LinkButton href={`/portal/kiosk/doctor-referral?session=${s.id}`} variant={s.suggestion.urgency === 'URGENT' ? 'danger' : 'secondary'} size="sm"><Stethoscope className="h-4 w-4" /> {s.suggestion.urgency === 'URGENT' ? 'Record emergency advice' : 'Suggest a doctor'}</LinkButton>}
                </>
              ) : <p>All readings are in the usual range. No doctor visit is needed because of today’s checks.</p>}
            </CardBody>
          </Card>
          {!done && s.status === 'OPEN' && (
            <Card><CardBody className="space-y-3">
              <p className="text-sm text-slate-700">Go through each reading with the member, then finish. They’ll get the results in their app.</p>
              {complete.error && <p role="alert" className="text-sm text-red-700">{complete.error instanceof ApiError ? complete.error.message : 'Could not finish the visit'}</p>}
              <div className="flex flex-wrap gap-2">
                <LinkButton href={`/portal/kiosk/vital-capture?session=${s.id}`} variant="secondary">Add another reading</LinkButton>
                <Button variant="accent" loading={complete.isPending} disabled={!s.readings.length} onClick={() => complete.mutate()}>Finish visit</Button>
              </div>
            </CardBody></Card>
          )}
          {done && <LinkButton href="/portal/kiosk/card-scan" variant="accent" className="w-full">Next member</LinkButton>}
        </div>
      </div>
    </div>
  );
}

export default function MeasurementResult() {
  return (
    <div>
      <KioskHeader title="Measurement result" description="Each reading compared with published screening ranges — a check, not a diagnosis." />
      <LiveKioskGate><Suspense fallback={<LoadingBlock rows={6} />}><Result /></Suspense></LiveKioskGate>
    </div>
  );
}
