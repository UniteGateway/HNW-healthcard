'use client';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { HandHeart } from 'lucide-react';
import { Badge, Button, Card, CardBody, EmptyState, ErrorState, LoadingBlock, Notice, buttonClass } from '@hnw/ui';
import { BLOOD_COMPONENT_LABEL, BLOOD_GROUP_LABEL } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { useDonor, type Matching } from '@/lib/blood';
import { GroupChip, MemberPage } from '@/components/blood-ui';

function Inner() {
  const qc = useQueryClient();
  const donor = useDonor();
  const q = useQuery({ queryKey: ['blood', 'matching'], queryFn: () => api<Matching>('/blood/matching'), enabled: !!donor.data?.donor });
  const respond = useMutation({ mutationFn: ({ id, willing }: { id: string; willing: boolean }) => api(`/blood/matching/${id}`, { method: 'POST', body: { willing } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['blood', 'matching'] }) });
  if (donor.isLoading) return <LoadingBlock rows={4} />;
  if (!donor.data?.donor) return <EmptyState icon={<HandHeart className="h-8 w-8" />} title="Register as a donor to see patients near you" action={<Link href="/blood-bank/donor-registration" className={buttonClass({ variant: 'accent', size: 'sm' })}>Register</Link>} />;
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} />;
  const m = q.data!;
  return (
    <div className="space-y-4">
      <Notice title={`Requests in ${m.city} that ${m.bloodGroup ? BLOOD_GROUP_LABEL[m.bloodGroup] : 'your'} blood can help`}>
        Patients are never named. If you say you can help, the blood centre — not the family — contacts you to book. {!m.availableForAlerts && 'You have alerts switched off; you can still respond here.'}
        {m.nextEligible && !m.permanentlyDeferred && ` You can next donate from ${fmtDate(m.nextEligible)}.`}
      </Notice>
      {respond.error && <Notice tone="danger">{respond.error instanceof ApiError ? respond.error.message : 'Could not save'}</Notice>}
      {!m.bloodGroup ? <EmptyState title="Your blood group isn’t known yet" description="Add it in your donor details, or donate once and the centre will confirm it." /> : m.requests.length === 0 ? <EmptyState icon={<HandHeart className="h-8 w-8" />} title="No open requests you can help with right now" description="We’ll alert you when a patient near you needs your group." /> : (
        <div className="grid gap-4 md:grid-cols-2">
          {m.requests.map((r) => (
            <Card key={r.id}><CardBody className="space-y-3">
              <div className="flex items-center gap-3">
                <GroupChip group={r.bloodGroup} />
                <div className="min-w-0 flex-1"><p className="font-semibold text-navy">{r.units} × {BLOOD_COMPONENT_LABEL[r.component]}</p><p className="text-sm text-slate-500">at {r.bank}, {r.city}</p></div>
                {r.urgency === 'URGENT' && <Badge tone="danger">Urgent</Badge>}{r.isDemo && <Badge tone="gold">Sample</Badge>}
              </div>
              <p className="text-sm text-slate-600">Needed by {fmtDateTime(r.neededBy)}{!r.canHelpInTime && ' — you can’t donate again before then, but thank you.'}</p>
              {r.myResponse ? <Badge tone={r.myResponse === 'WILLING' ? 'success' : 'neutral'}>{r.myResponse === 'WILLING' ? 'You said you can help — the centre will call' : 'You said not this time'}</Badge> : (
                <div className="flex gap-2">
                  <Button size="sm" variant="accent" disabled={respond.isPending || !r.canHelpInTime || m.permanentlyDeferred} onClick={() => respond.mutate({ id: r.id, willing: true })}>I can help</Button>
                  <Button size="sm" variant="secondary" disabled={respond.isPending} onClick={() => respond.mutate({ id: r.id, willing: false })}>Not this time</Button>
                </div>
              )}
            </CardBody></Card>
          ))}
        </div>
      )}
    </div>
  );
}
export default function DonorMatching() {
  return <MemberPage title="Patients near you" description="Anonymous requests from licensed blood centres in your city that your group can help."><RequireAuth>{() => <Inner />}</RequireAuth></MemberPage>;
}
