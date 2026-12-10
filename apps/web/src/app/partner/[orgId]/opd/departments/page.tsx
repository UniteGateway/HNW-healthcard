'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Input, LoadingBlock, Notice, PageHeader, Select } from '@hnw/ui';
import { SPECIALTIES } from '@hnw/validation';
import { api } from '@/lib/api';
import { humanize } from '@/lib/format';
import { useOrg } from '../../org-context';
import { OpdTabs } from '../opd-tabs';

interface Clin { id: string; fullName: string; role: string; specialty: string | null; verificationStatus: string }
interface Dept { id: string; name: string; specialty: string; location: string | null; isActive: boolean; doctors: Clin[]; upcomingSessions: number }

function DeptCard({ d, clinicians, canAdmin, orgId }: { d: Dept; clinicians: Clin[]; canAdmin: boolean; orgId: string }) {
  const qc = useQueryClient();
  const [ids, setIds] = useState(d.doctors.map((x) => x.id));
  const save = useMutation({ mutationFn: (body: object) => api(`/orgs/${orgId}/opd/departments/${d.id}`, { method: 'PATCH', body }), onSuccess: () => qc.invalidateQueries({ queryKey: ['opd-depts', orgId] }) });
  const eligible = clinicians.filter((c) => c.role !== 'PHYSIOTHERAPIST' || d.specialty === 'physiotherapy');
  const dirty = [...ids].sort().join() !== d.doctors.map((x) => x.id).sort().join();
  return (
    <Card>
      <CardHeader title={<span className="flex items-center gap-2">{d.name} {!d.isActive && <Badge>Inactive</Badge>}</span>} description={`${d.location ?? 'Location not set'} · ${d.upcomingSessions} upcoming session${d.upcomingSessions === 1 ? '' : 's'}`} action={canAdmin && <Button size="sm" variant="ghost" onClick={() => save.mutate({ isActive: !d.isActive })}>{d.isActive ? 'Deactivate' : 'Activate'}</Button>} />
      <CardBody className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Doctors in this OPD</p>
        <ul className="space-y-1.5">
          {eligible.map((c) => (
            <li key={c.id}>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" disabled={!canAdmin} checked={ids.includes(c.id)} onChange={(e) => setIds((v) => (e.target.checked ? [...v, c.id] : v.filter((x) => x !== c.id)))} />
                <span className="text-navy">{c.fullName}</span>
                <span className="text-xs text-slate-500">{humanize(c.role)}{c.specialty ? ` · ${c.specialty}` : ''}</span>
                {c.verificationStatus !== 'VERIFIED' && <Badge tone="warning">{humanize(c.verificationStatus)}</Badge>}
              </label>
            </li>
          ))}
          {eligible.length === 0 && <li className="text-sm text-slate-500">No eligible clinicians. Add physicians or surgeons under Professionals.</li>}
        </ul>
        {save.error && <Notice tone="danger">{(save.error as Error).message}</Notice>}
        {canAdmin && dirty && <Button size="sm" loading={save.isPending} onClick={() => save.mutate({ professionalIds: ids })}>Save roster</Button>}
      </CardBody>
    </Card>
  );
}

export default function Departments() {
  const { org, canAdmin } = useOrg();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['opd-depts', org.id], queryFn: () => api<{ departments: Dept[]; clinicians: Clin[] }>(`/orgs/${org.id}/opd/departments`) });
  const [specialty, setSpecialty] = useState('');
  const [location, setLocation] = useState('');
  const add = useMutation({ mutationFn: () => api(`/orgs/${org.id}/opd/departments`, { body: { specialty, location: location || undefined } }), onSuccess: () => { setSpecialty(''); setLocation(''); qc.invalidateQueries({ queryKey: ['opd-depts', org.id] }); } });
  const existing = new Set(q.data?.departments.map((d) => d.specialty));
  return (
    <div>
      <PageHeader eyebrow="Hospital OPD" title="Departments & doctors" description="Only physicians and surgeons with verified, in-date registrations can run an OPD. Physiotherapists only in Physiotherapy." />
      <OpdTabs orgId={org.id} />
      {canAdmin && (
        <Card className="mb-6 p-5">
          <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
            <label className="text-sm"><span className="mb-1 block text-slate-500">New department</span><Select value={specialty} onChange={(e) => setSpecialty(e.target.value)} className="w-60"><option value="">Choose a specialty</option>{SPECIALTIES.filter(([s]) => !existing.has(s)).map(([s, l]) => <option key={s} value={s}>{l}</option>)}</Select></label>
            <label className="text-sm"><span className="mb-1 block text-slate-500">Location</span><Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. OPD Block C" className="w-56" /></label>
            <Button type="submit" disabled={!specialty} loading={add.isPending}><Plus className="h-4 w-4" /> Add</Button>
          </form>
          {add.error && <Notice tone="danger" className="mt-3">{(add.error as Error).message}</Notice>}
        </Card>
      )}
      {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (
        <div className="grid gap-4 lg:grid-cols-2">{q.data!.departments.map((d) => <DeptCard key={d.id} d={d} clinicians={q.data!.clinicians} canAdmin={canAdmin} orgId={org.id} />)}</div>
      )}
    </div>
  );
}
