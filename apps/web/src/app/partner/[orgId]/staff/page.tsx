'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck, UserPlus } from 'lucide-react';
import { ORG_ROLE_HELP, ORG_ROLE_LABEL, ORG_ROLE_LIST, canManageRole, type OrgRoleName } from '@hnw/validation';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Notice, PageHeader, Select, Table, Td } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtDate, humanize } from '@/lib/format';
import { useOrg } from '../org-context';

interface Member { id: string; role: OrgRoleName; since: string; self: boolean; name: string; email: string; twoFactor: boolean; disabled: boolean; clinician: { name: string; role: string } | null }
interface Staff { myRole: OrgRoleName | 'VIEWER'; members: Member[] }

export default function StaffPage() {
  const { org, role } = useOrg();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['staff', org.id], queryFn: () => api<Staff>(`/orgs/${org.id}/staff`) });
  const [email, setEmail] = useState('');
  const [newRole, setNewRole] = useState<OrgRoleName>('STAFF');
  const [removing, setRemoving] = useState<Member | null>(null);
  const done = () => qc.invalidateQueries({ queryKey: ['staff', org.id] });
  const add = useMutation({ mutationFn: () => api(`/orgs/${org.id}/staff`, { body: { email, role: newRole } }), onSuccess: () => { setEmail(''); done(); } });
  const change = useMutation({ mutationFn: (v: { id: string; role: OrgRoleName }) => api(`/orgs/${org.id}/staff/${v.id}`, { method: 'PATCH', body: { role: v.role } }), onSuccess: done });
  const remove = useMutation({ mutationFn: (id: string) => api(`/orgs/${org.id}/staff/${id}`, { method: 'DELETE' }), onSuccess: () => { setRemoving(null); done(); } });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const s = q.data!;
  const actor = role as OrgRoleName | null;
  const assignable = ORG_ROLE_LIST.filter((r) => canManageRole(actor, r));
  const noTwoFactor = s.members.filter((m) => (m.role === 'OWNER' || m.role === 'ADMIN') && !m.twoFactor).length;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Workspace" title="Staff & permissions" description="Who can use this workspace and what they can do. Every change is recorded and the person is notified." />
      {noTwoFactor > 0 && <Notice tone="warning">{noTwoFactor} owner{noTwoFactor > 1 ? 's or administrators have' : ' or administrator has'} not turned on two-factor sign-in. Ask them to turn it on in Settings → Security.</Notice>}
      {assignable.length > 0 && (
        <Card>
          <CardHeader title="Add someone" description="They need an HNW account first. Ask them to sign up with their work email." />
          <CardBody>
            <form className="grid gap-3 sm:grid-cols-[1fr_200px_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
              <Field label="Email" htmlFor="s-email"><Input id="s-email" type="email" value={email} onChange={(e) => { setEmail(e.target.value); add.reset(); }} placeholder="name@hospital.example" /></Field>
              <Field label="Role" htmlFor="s-role"><Select id="s-role" value={newRole} onChange={(e) => setNewRole(e.target.value as OrgRoleName)}>{assignable.map((r) => <option key={r} value={r}>{ORG_ROLE_LABEL[r]}</option>)}</Select></Field>
              <Button type="submit" variant="accent" loading={add.isPending} disabled={!email}><UserPlus className="h-4 w-4" aria-hidden />Add</Button>
            </form>
            {add.error && <Notice tone="danger" className="mt-3">{(add.error as Error).message}</Notice>}
            {add.isSuccess && <Notice tone="success" className="mt-3">Added. They’ll see this workspace the next time they open HNW.</Notice>}
          </CardBody>
        </Card>
      )}
      <Card>
        <CardHeader title={`Team (${s.members.length})`} />
        <CardBody>
          {s.members.length === 0 ? <EmptyState title="No one yet" /> : (
            <Table head={['Person', 'Role', 'Two-factor', 'Since', '']}>
              {s.members.map((m) => {
                const editable = !m.self && canManageRole(actor, m.role);
                return (
                  <tr key={m.id}>
                    <Td><p className="font-medium text-navy">{m.name}{m.self && <span className="ml-1 text-xs text-slate-500">(you)</span>}</p><p className="text-xs text-slate-500">{m.email}</p>{m.clinician && <p className="text-xs text-slate-500">Clinician: {humanize(m.clinician.role)}</p>}{m.disabled && <Badge tone="danger">Account disabled</Badge>}</Td>
                    <Td>
                      {editable ? (
                        <Select aria-label={`Role for ${m.name}`} value={m.role} disabled={change.isPending} onChange={(e) => change.mutate({ id: m.id, role: e.target.value as OrgRoleName })} className="w-40">
                          {ORG_ROLE_LIST.filter((r) => canManageRole(actor, r)).map((r) => <option key={r} value={r}>{ORG_ROLE_LABEL[r]}</option>)}
                        </Select>
                      ) : <Badge tone={m.role === 'OWNER' ? 'orange' : 'neutral'}>{ORG_ROLE_LABEL[m.role]}</Badge>}
                    </Td>
                    <Td>{m.twoFactor ? <Badge tone="success">On</Badge> : <span className="text-xs text-slate-500">Off</span>}</Td>
                    <Td className="text-xs">{fmtDate(m.since)}</Td>
                    <Td>{editable && <Button size="sm" variant="ghost" onClick={() => setRemoving(m)}>Remove</Button>}</Td>
                  </tr>
                );
              })}
            </Table>
          )}
          {change.error && <Notice tone="danger" className="mt-3">{(change.error as Error).message}</Notice>}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="What each role can do" />
        <CardBody>
          <ul className="grid gap-3 sm:grid-cols-2">
            {ORG_ROLE_LIST.map((r) => <li key={r} className="flex gap-3 rounded-2xl bg-soft p-4"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-orange" aria-hidden /><div><p className="text-sm font-semibold text-navy">{ORG_ROLE_LABEL[r]}</p><p className="text-xs text-slate-600">{ORG_ROLE_HELP[r]}</p></div></li>)}
          </ul>
          <p className="mt-3 text-xs text-slate-500">Only clinicians linked to a verified registration can write visit notes, prescriptions or test orders, whatever their workspace role.</p>
        </CardBody>
      </Card>
      <Modal open={!!removing} onClose={() => setRemoving(null)} title={`Remove ${removing?.name}?`}>
        <p className="text-sm text-slate-600">They lose access to this workspace straight away. Their past actions stay in the audit log.</p>
        {remove.error && <Notice tone="danger" className="mt-3">{(remove.error as Error).message}</Notice>}
        <div className="mt-4 flex justify-end gap-2"><Button variant="ghost" onClick={() => setRemoving(null)}>Cancel</Button><Button variant="danger" loading={remove.isPending} onClick={() => removing && remove.mutate(removing.id)}>Remove</Button></div>
      </Modal>
    </div>
  );
}
