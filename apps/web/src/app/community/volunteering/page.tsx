'use client';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, MapPin } from 'lucide-react';
import { Badge, Button, Card, CardBody, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Notice, Select } from '@hnw/ui';
import { CLINICAL_SKILLS, VOLUNTEER_SKILL_LABEL, type VolunteerSkill } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { CommPage } from '@/components/community-ui';
import { useData } from '@/components/wellness-ui';

interface Opp { id: string; title: string; organiser: string; city: string; startsAt: string; description: string; skills: VolunteerSkill[]; slots: number; taken: number; isDemo: boolean; mine: { status: string; skill: string; hours: number } | null }

function SignUp({ o, onClose }: { o: Opp; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ skill: o.skills[0]!, hours: '3', ok: false });
  const m = useMutation({ mutationFn: () => api<{ status: string }>(`/community/volunteering/${o.id}`, { method: 'POST', body: { skill: f.skill, hours: Number(f.hours), consent: f.ok } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['comm'] }); onClose(); } });
  return (
    <Modal open onClose={onClose} title={`Volunteer: ${o.title}`} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="accent" disabled={!f.ok} loading={m.isPending} onClick={() => m.mutate()}>Sign up</Button></>}>
      <div className="space-y-3">
        <Field label="Role" htmlFor="s"><Select id="s" value={f.skill} onChange={(e) => setF({ ...f, skill: e.target.value as VolunteerSkill })}>{o.skills.map((s) => <option key={s} value={s}>{VOLUNTEER_SKILL_LABEL[s]}</option>)}</Select></Field>
        {(CLINICAL_SKILLS as readonly string[]).includes(f.skill) && <Notice tone="info">Clinical roles are confirmed only after we match a verified professional registration on your HNW account.</Notice>}
        <Field label="Hours you can give" htmlFor="h"><Input id="h" type="number" min={1} max={12} value={f.hours} onChange={(e) => setF({ ...f, hours: e.target.value })} /></Field>
        <label className="flex gap-2 text-sm"><input type="checkbox" className="mt-1" checked={f.ok} onChange={(e) => setF({ ...f, ok: e.target.checked })} /> Share my name and phone with the organiser, and I agree to follow the organiser’s safety and child-safeguarding rules.</label>
        {m.error && <Notice tone="warning">{(m.error as ApiError).message}</Notice>}
      </div>
    </Modal>
  );
}

function Body() {
  const qc = useQueryClient();
  const q = useData<Opp[]>('/community/volunteering', 'comm');
  const [pick, setPick] = useState<Opp | null>(null);
  const out = useMutation({ mutationFn: (id: string) => api(`/community/volunteering/${id}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['comm'] }) });
  if (q.isLoading) return <LoadingBlock rows={3} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data!.length) return <EmptyState title="No opportunities right now" description="Check back soon." />;
  return (
    <>
      <div className="grid gap-4 md:grid-cols-3">
        {q.data!.map((o) => (
          <Card key={o.id}><CardBody className="flex h-full flex-col gap-2">
            <p className="flex flex-wrap gap-2">{o.mine && <Badge tone={o.mine.status === 'CONFIRMED' ? 'success' : 'warning'}>{o.mine.status === 'CONFIRMED' ? 'You’re signed up' : 'Awaiting verification'}</Badge>}</p>
            <h2 className="font-semibold text-navy">{o.title}</h2>
            <p className="text-sm text-slate-500">{o.organiser}</p>
            <p className="flex-1 text-sm text-slate-600">{o.description}</p>
            <p className="flex items-center gap-1 text-sm text-slate-500"><CalendarDays className="h-4 w-4" />{fmtDateTime(o.startsAt)}</p>
            <p className="flex items-center gap-1 text-sm text-slate-500"><MapPin className="h-4 w-4" />{o.city}</p>
            <p className="text-xs text-slate-500">{o.slots - o.taken} of {o.slots} places left · Roles: {o.skills.map((s) => VOLUNTEER_SKILL_LABEL[s].replace(/ \(.*\)/, '')).join(', ')}</p>
            {o.mine ? <Button size="sm" variant="ghost" onClick={() => out.mutate(o.id)}>Withdraw</Button> : <Button size="sm" variant="accent" disabled={o.taken >= o.slots} onClick={() => setPick(o)}>{o.taken >= o.slots ? 'Full' : 'Volunteer'}</Button>}
          </CardBody></Card>
        ))}
      </div>
      {pick && <SignUp o={pick} onClose={() => setPick(null)} />}
    </>
  );
}

export default function Volunteering() {
  return <CommPage title="Volunteer" description="Give a few hours at health camps, blood drives and school talks."><Body /></CommPage>;
}
