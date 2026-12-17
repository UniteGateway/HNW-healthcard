'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CreditCard, Pencil, Plus, Trash2, UserRound } from 'lucide-react';
import { Badge, Button, Card, EmptyState, Field, Input, LoadingBlock, Modal, Notice, Select } from '@hnw/ui';
import { FAMILY_RELATIONS, FAMILY_RELATION_LABEL, ageOn } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDate, humanize } from '@/lib/format';
import type { Family, FamilyMember } from '@/lib/member';

function MemberForm({ initial, onDone }: { initial?: FamilyMember; onDone: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ name: initial?.name ?? '', relation: initial?.relation ?? 'CHILD', dateOfBirth: initial?.dateOfBirth.slice(0, 10) ?? '', sex: initial?.sex ?? 'FEMALE', phone: initial?.phone ?? '', adultConsent: !!initial });
  const adult = f.dateOfBirth ? ageOn(f.dateOfBirth) >= 18 : false;
  const m = useMutation({
    mutationFn: () => api(initial ? `/me/family/${initial.id}` : '/me/family', { method: initial ? 'PATCH' : 'POST', body: { ...f, phone: f.phone || undefined } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['family'] }); onDone(); },
  });
  return (
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
      <Field label="Full name" htmlFor="f-name" required className="sm:col-span-2"><Input id="f-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <Field label="Relationship" htmlFor="f-rel" required><Select id="f-rel" value={f.relation} onChange={(e) => setF({ ...f, relation: e.target.value })}>{FAMILY_RELATIONS.map((r) => <option key={r} value={r}>{FAMILY_RELATION_LABEL[r]}</option>)}</Select></Field>
      <Field label="Date of birth" htmlFor="f-dob" required><Input id="f-dob" type="date" max={new Date().toISOString().slice(0, 10)} value={f.dateOfBirth} onChange={(e) => setF({ ...f, dateOfBirth: e.target.value })} /></Field>
      <Field label="Sex" htmlFor="f-sex" required><Select id="f-sex" value={f.sex} onChange={(e) => setF({ ...f, sex: e.target.value })}><option value="FEMALE">Female</option><option value="MALE">Male</option><option value="OTHER">Other</option></Select></Field>
      <Field label="Mobile (optional)" htmlFor="f-ph"><Input id="f-ph" type="tel" inputMode="numeric" maxLength={10} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value.replace(/\D/g, '') })} /></Field>
      {adult && !initial && (
        <label className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 sm:col-span-2">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-orange" checked={f.adultConsent} onChange={(e) => setF({ ...f, adultConsent: e.target.checked })} />
          {f.name || 'This person'} is an adult. I confirm they have agreed to be added to my HNW account and to me managing their card.
        </label>
      )}
      {m.error && <Notice tone="danger" className="sm:col-span-2">{(m.error as Error).message}</Notice>}
      <div className="sm:col-span-2"><Button type="submit" variant="accent" loading={m.isPending} disabled={f.name.length < 2 || !f.dateOfBirth || (adult && !initial && !f.adultConsent)}>{initial ? 'Save changes' : 'Add family member'}</Button></div>
    </form>
  );
}

/** Add, edit and remove family members; optionally issue cards. */
export function FamilyEditor({ showCards }: { showCards?: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['family'], queryFn: () => api<Family>('/me/family') });
  const [edit, setEdit] = useState<FamilyMember | 'new' | null>(null);
  const [confirm, setConfirm] = useState<FamilyMember | null>(null);
  const del = useMutation({ mutationFn: (id: string) => api(`/me/family/${id}`, { method: 'DELETE' }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['family'] }); setConfirm(null); } });
  const issue = useMutation({ mutationFn: (id: string) => api(`/me/family/${id}/card`, { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['family'] }) });
  if (q.isLoading) return <LoadingBlock rows={3} />;
  const fam = q.data!;
  const seatsLeft = (fam.membership?.familySeats ?? 0) - fam.seatsUsed;
  return (
    <div className="space-y-3">
      {issue.error && <Notice tone="danger">{(issue.error as Error).message}</Notice>}
      {fam.members.length === 0 ? <EmptyState icon={<UserRound />} title="No family members yet" description="Add your spouse, children or parents to manage their bookings and cards." /> : (
        <div className="grid gap-3 md:grid-cols-2">
          {fam.members.map((p) => (
            <Card key={p.id} className="p-4">
              <div className="flex items-start gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-gradient-to-br from-orange-100 to-gold/40 font-semibold text-navy">{p.name.split(' ').map((x) => x[0]).slice(0, 2).join('')}</span>
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-semibold text-navy">{p.name} {p.isDemo && <Badge tone="neutral">Sample</Badge>}</p>
                  <p className="text-slate-600">{FAMILY_RELATION_LABEL[p.relation as keyof typeof FAMILY_RELATION_LABEL] ?? humanize(p.relation)} · {p.age} yrs · {humanize(p.sex)}</p>
                  <p className="text-xs text-slate-500">Born {fmtDate(p.dateOfBirth)}</p>
                  {showCards && (p.card ? <Badge tone="success" className="mt-2"><CreditCard className="mr-1 inline h-3 w-3" />Card •••• {p.card.cardNumber.slice(-4)}</Badge> : fam.membership && fam.membership.familySeats > 0 ? <Button size="sm" variant="secondary" className="mt-2" disabled={seatsLeft <= 0} loading={issue.isPending && issue.variables === p.id} onClick={() => issue.mutate(p.id)}>Issue card</Button> : null)}
                </div>
                <div className="flex gap-1">
                  <Button variant="ghost" size="sm" aria-label={`Edit ${p.name}`} onClick={() => setEdit(p)}><Pencil className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="sm" aria-label={`Remove ${p.name}`} onClick={() => setConfirm(p)}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
      <Button variant="secondary" onClick={() => setEdit('new')}><Plus className="h-4 w-4" /> Add family member</Button>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit === 'new' ? 'Add a family member' : 'Edit family member'}>
        {edit && <MemberForm initial={edit === 'new' ? undefined : edit} onDone={() => setEdit(null)} />}
      </Modal>
      <Modal open={!!confirm} onClose={() => setConfirm(null)} title={`Remove ${confirm?.name}?`}>
        <p className="text-sm text-slate-600">{confirm?.card ? 'Their family card stops working straight away. ' : ''}Bookings already made for them are not cancelled.</p>
        <div className="mt-4 flex gap-2"><Button variant="danger" loading={del.isPending} onClick={() => confirm && del.mutate(confirm.id)}>Remove</Button><Button variant="ghost" onClick={() => setConfirm(null)}>Keep</Button></div>
      </Modal>
    </div>
  );
}
