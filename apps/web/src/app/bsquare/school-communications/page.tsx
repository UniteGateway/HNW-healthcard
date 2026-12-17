'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link2, Megaphone, School, Unlink } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Field, Input, LoadingBlock, Modal, Notice, Select } from '@hnw/ui';
import { api, ApiError } from '@/lib/api';
import { fmtDate, ago } from '@/lib/format';
import { noticeLabel, useChildren, type ChildView, type Invite, type Notice as SchoolNotice } from '@/lib/bsquare';
import { BsqPage } from '@/components/bsquare-ui';

function LinkForm({ kids, invite, onDone }: { kids: ChildView[]; invite?: Invite; onDone: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ childId: kids[0]?.id ?? '', inviteCode: '', screening: true, communications: true });
  const m = useMutation({
    mutationFn: () => api<{ school: string }>('/bsq/link', { method: 'POST', body: { childId: f.childId, screening: f.screening, communications: f.communications, ...(invite ? { enrolmentId: invite.enrolmentId } : { inviteCode: f.inviteCode }) } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['bsq'] }); onDone(); },
  });
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
      {invite && <p className="rounded-2xl bg-soft p-3 text-sm text-slate-700"><span className="font-semibold">{invite.school}</span> invited you for <span className="font-semibold">{invite.studentName}</span>, class {invite.classSection}.</p>}
      <Field label="Which child is this?" htmlFor="lc"><Select id="lc" value={f.childId} onChange={(e) => setF({ ...f, childId: e.target.value })}>{kids.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</Select></Field>
      {!invite && <Field label="Invite code from the school" htmlFor="lcode"><Input id="lcode" value={f.inviteCode} onChange={(e) => setF({ ...f, inviteCode: e.target.value.toUpperCase() })} placeholder="e.g. 7KQ2M9XA" required minLength={4} maxLength={20} autoComplete="off" /></Field>}
      <fieldset className="space-y-2 rounded-2xl bg-soft p-3 text-sm">
        <legend className="sr-only">What the school may do</legend>
        <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={f.screening} onChange={(e) => setF({ ...f, screening: e.target.checked })} /> <span><span className="font-medium">Health screening at school camps.</span> Verified doctors may check my child; only I see the results. The school sees attendance only.</span></label>
        <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={f.communications} onChange={(e) => setF({ ...f, communications: e.target.checked })} /> <span><span className="font-medium">School notices.</span> Camp dates and health messages from the school.</span></label>
        <p className="text-xs text-slate-500">You can change either choice later in Parental consent.</p>
      </fieldset>
      {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
      <Button type="submit" variant="accent" loading={m.isPending} disabled={!f.childId}><Link2 className="h-4 w-4" /> Link school</Button>
    </form>
  );
}

function Comms({ kids }: { kids: ChildView[] }) {
  const qc = useQueryClient();
  const list = useChildren();
  const msgs = useQuery({ queryKey: ['bsq', 'messages'], queryFn: () => api<{ notices: SchoolNotice[]; linked: number; consented: number }>('/bsq/messages') });
  const [open, setOpen] = useState<Invite | 'code' | null>(null);
  const decline = useMutation({ mutationFn: (id: string) => api(`/bsq/invites/${id}/decline`, { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['bsq'] }) });
  const unlink = useMutation({ mutationFn: (v: { child: string; e: string }) => api(`/bsq/children/${v.child}/schools/${v.e}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['bsq'] }) });
  const invites = list.data?.invites ?? [];
  const linked = (list.data?.children ?? []).flatMap((c) => c.schools.map((s) => ({ ...s, child: c })));
  return (
    <div className="space-y-6">
      <Card id="invites">
        <CardHeader title="School invitations" description="Schools invite parents using the mobile number on school records." action={<Button size="sm" variant="secondary" onClick={() => setOpen('code')} disabled={!kids.length}>I have a code</Button>} />
        <CardBody>
          {invites.length ? <ul className="divide-y divide-navy-50">{invites.map((i) => (
            <li key={i.enrolmentId} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-sm"><span className="font-semibold text-navy">{i.school}</span>, {i.city}<span className="block text-slate-500">For {i.studentName} · class {i.classSection} · expires {fmtDate(i.expiresAt)}</span></span>
              <span className="flex gap-2"><Button size="sm" variant="accent" onClick={() => setOpen(i)} disabled={!kids.length}>Review & link</Button><Button size="sm" variant="ghost" loading={decline.isPending && decline.variables === i.enrolmentId} onClick={() => decline.mutate(i.enrolmentId)}>Not my child</Button></span>
            </li>
          ))}</ul> : <p className="text-sm text-slate-500">No pending invitations.</p>}
          {!kids.length && invites.length > 0 && <Notice tone="info" className="mt-3">Add your child to BSquare first, then link the school.</Notice>}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Linked schools" />
        <CardBody>
          {linked.length ? <ul className="divide-y divide-navy-50">{linked.map((l) => (
            <li key={l.enrolmentId} className="flex items-center justify-between gap-2 py-3 text-sm">
              <span className="flex items-center gap-2"><School className="h-4 w-4 text-sky-600" aria-hidden /><span><span className="font-medium text-navy">{l.school}</span><span className="block text-slate-500">{l.child.firstName} · class {l.classSection}</span></span></span>
              <Button size="sm" variant="ghost" loading={unlink.isPending && unlink.variables?.e === l.enrolmentId} onClick={() => unlink.mutate({ child: l.child.id, e: l.enrolmentId })}><Unlink className="h-4 w-4" /> Unlink</Button>
            </li>
          ))}</ul> : <p className="text-sm text-slate-500">No schools linked.</p>}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Messages from school" description={msgs.data && msgs.data.linked > msgs.data.consented ? 'Some linked children don’t have school-notice consent, so their schools can’t message you.' : undefined} />
        <CardBody>
          {msgs.isLoading ? <LoadingBlock rows={3} /> : msgs.data?.notices.length ? (
            <ul className="space-y-3">{msgs.data.notices.map((n) => (
              <li key={n.id} className="rounded-2xl bg-soft p-4">
                <div className="flex flex-wrap items-center gap-2"><Megaphone className="h-4 w-4 text-orange" aria-hidden /><p className="font-semibold text-navy">{n.title}</p><Badge tone="neutral">{noticeLabel(n.kind)}</Badge></div>
                <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{n.body}</p>
                <p className="mt-2 text-xs text-slate-500">{n.school} · {ago(n.createdAt)}{n.eventOn && ` · on ${fmtDate(n.eventOn)}`}{n.classes.length > 0 && ` · classes ${n.classes.join(', ')}`}</p>
              </li>
            ))}</ul>
          ) : <EmptyState icon={<Megaphone className="h-8 w-8" />} title="No messages" description="Notices from linked schools appear here." />}
        </CardBody>
      </Card>
      <Modal open={!!open} onClose={() => setOpen(null)} title={open === 'code' ? 'Link with an invite code' : 'Link this school'}>
        {open && <LinkForm kids={kids} invite={open === 'code' ? undefined : open} onDone={() => setOpen(null)} />}
      </Modal>
    </div>
  );
}

export default function CommsPage() {
  return <BsqPage title="School communications" description="Invitations, linked schools and notices. Schools never see your child’s health results." needChild={false}>{(_c, _me, all) => <Comms kids={all} />}</BsqPage>;
}
