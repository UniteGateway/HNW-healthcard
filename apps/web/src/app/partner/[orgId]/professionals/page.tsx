'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { UserPlus, Users } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Notice, PageHeader, Select, Textarea } from '@hnw/ui';
import { CREDENTIAL_LABELS, StaffRole, professionalRequiredCredentials, type CredentialType } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDate, humanize } from '@/lib/format';
import { StatusBadge } from '@/components/status';
import { useOrg } from '../org-context';
import { CredentialForm } from '../credential-form';

interface Pro { id: string; fullName: string; role: keyof typeof StaffRole; specialty: string | null; qualifications: string | null; registrationCouncil: string | null; registrationNumber: string | null; yearsExperience: number; languages: string[]; verificationStatus: string; credentials: Array<{ id: string; type: CredentialType; status: string; expiresAt: string | null }>; resources: Array<{ id: string; title: string; status: string }> }

function AddPro({ orgId, onClose, pharmacy }: { orgId: string; onClose: () => void; pharmacy?: boolean }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ accountEmail: '', fullName: '', role: pharmacy ? 'PHARMACIST' : 'NURSE', specialty: '', qualifications: '', registrationCouncil: '', registrationNumber: '', yearsExperience: '0', languages: '', bio: '' });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const m = useMutation({
    mutationFn: () => api(`/orgs/${orgId}/professionals`, { method: 'POST', body: { ...f, accountEmail: pharmacy ? f.accountEmail : undefined, yearsExperience: Number(f.yearsExperience), languages: f.languages.split(',').map((s) => s.trim()).filter(Boolean), specialty: f.specialty || undefined, qualifications: f.qualifications || undefined, registrationCouncil: f.registrationCouncil || undefined, registrationNumber: f.registrationNumber || undefined, bio: f.bio || undefined } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['pros', orgId] }); onClose(); },
  });
  return (
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
      {pharmacy && <Field label="Their HNW account email" htmlFor="pe" required hint="Invite them under Staff & permissions first. Only this person can approve prescriptions." className="sm:col-span-2"><Input id="pe" type="email" value={f.accountEmail} onChange={set('accountEmail')} required /></Field>}
      <Field label="Full name" htmlFor="pn" required className="sm:col-span-2"><Input id="pn" value={f.fullName} onChange={set('fullName')} required /></Field>
      <Field label="Role" htmlFor="pr" required><Select id="pr" value={f.role} onChange={set('role')} disabled={pharmacy}>{Object.values(StaffRole).filter((r) => (pharmacy ? r === 'PHARMACIST' : r !== 'PHARMACIST')).map((r) => <option key={r} value={r}>{humanize(r)}</option>)}</Select></Field>
      <Field label="Specialty" htmlFor="ps"><Input id="ps" value={f.specialty} onChange={set('specialty')} /></Field>
      <Field label="Qualifications" htmlFor="pq"><Input id="pq" value={f.qualifications} onChange={set('qualifications')} /></Field>
      <Field label="Years of experience" htmlFor="py"><Input id="py" type="number" min={0} value={f.yearsExperience} onChange={set('yearsExperience')} /></Field>
      <Field label="Registration council" htmlFor="pc"><Input id="pc" value={f.registrationCouncil} onChange={set('registrationCouncil')} /></Field>
      <Field label="Registration number" htmlFor="prn"><Input id="prn" value={f.registrationNumber} onChange={set('registrationNumber')} /></Field>
      <Field label="Languages" htmlFor="pl" hint="Comma separated" className="sm:col-span-2"><Input id="pl" value={f.languages} onChange={set('languages')} /></Field>
      <Field label="Bio" htmlFor="pb" className="sm:col-span-2"><Textarea id="pb" rows={2} value={f.bio} onChange={set('bio')} /></Field>
      <p className="text-xs text-slate-500 sm:col-span-2">Required documents for this role: {professionalRequiredCredentials(f.role as keyof typeof StaffRole).map((c) => CREDENTIAL_LABELS[c]).join(', ')}.</p>
      {m.error && <Notice tone="danger" className="sm:col-span-2">{(m.error as Error).message}</Notice>}
      <div className="sm:col-span-2"><Button type="submit" loading={m.isPending}>Add professional</Button></div>
    </form>
  );
}

export default function Professionals() {
  const { org, canAdmin } = useOrg();
  const [adding, setAdding] = useState(false);
  const [docFor, setDocFor] = useState<Pro | null>(null);
  const q = useQuery({ queryKey: ['pros', org.id], queryFn: () => api<Pro[]>(`/orgs/${org.id}/professionals`) });
  const canAdd = canAdmin && !(org.type === 'DOCTOR_PRACTICE' && (q.data?.length ?? 0) > 0);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow={org.type === 'PHARMACY' ? 'Pharmacy' : 'Clinical staffing'} title={org.type === 'DOCTOR_PRACTICE' ? 'My professional profile' : org.type === 'PHARMACY' ? 'Registered pharmacists' : 'Professionals'} description={org.type === 'PHARMACY' ? 'Only a registered pharmacist linked to their HNW account, with a verified State Pharmacy Council registration, can approve prescriptions and answer member questions.' : 'Every clinician needs a verified council registration (and specialist qualification and indemnity where applicable) before they can be listed or approved for an engagement.'} actions={canAdd && <Button onClick={() => setAdding(true)}><UserPlus className="h-4 w-4" /> {org.type === 'PHARMACY' ? 'Add pharmacist' : 'Add professional'}</Button>} />
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} /> : !q.data?.length ? (
        <EmptyState icon={<Users className="h-8 w-8" />} title="No professionals yet" description="Add doctors, nurses, technicians and allied staff, then upload their registrations." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {q.data.map((p) => {
            const required = professionalRequiredCredentials(p.role);
            return (
              <Card key={p.id}>
                <CardHeader title={p.fullName} description={`${humanize(p.role)}${p.specialty ? ` · ${p.specialty}` : ''} · ${p.yearsExperience} yrs`} action={<StatusBadge status={p.verificationStatus} />} />
                <CardBody className="space-y-3 text-sm">
                  {p.registrationNumber && <p className="text-slate-600">{p.registrationCouncil} · {p.registrationNumber}</p>}
                  <ul className="space-y-1">
                    {required.map((t) => {
                      const c = p.credentials.find((x) => x.type === t && x.status !== 'REJECTED');
                      return <li key={t} className="flex items-center justify-between gap-2"><span>{CREDENTIAL_LABELS[t]}</span>{c ? <span className="flex items-center gap-1"><StatusBadge status={c.status} />{c.expiresAt && <span className="text-xs text-slate-500">to {fmtDate(c.expiresAt)}</span>}</span> : <span className="text-xs text-danger">missing</span>}</li>;
                    })}
                  </ul>
                  {p.resources.length > 0 && <p className="text-xs text-slate-500">Listed in: {p.resources.map((r) => r.title).join(', ')}</p>}
                  {canAdmin && <Button size="sm" variant="secondary" onClick={() => setDocFor(p)}>Add document</Button>}
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
      <Modal open={adding} onClose={() => setAdding(false)} title="Add professional"><AddPro orgId={org.id} pharmacy={org.type === 'PHARMACY'} onClose={() => setAdding(false)} /></Modal>
      <Modal open={!!docFor} onClose={() => setDocFor(null)} title={`Document for ${docFor?.fullName ?? ''}`}>
        {docFor && <CredentialForm orgId={org.id} professionalId={docFor.id} suggested={professionalRequiredCredentials(docFor.role)} onDone={() => setDocFor(null)} />}
      </Modal>
    </div>
  );
}
