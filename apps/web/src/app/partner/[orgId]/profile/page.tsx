'use client';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Lock } from 'lucide-react';
import { orgProfileSchema } from '@hnw/validation';
import { Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Notice, PageHeader, Textarea } from '@hnw/ui';
import { api } from '@/lib/api';
import { humanize } from '@/lib/format';
import { StatusBadge } from '@/components/status';
import { useOrg } from '../org-context';

interface FullOrg { id: string; displayName: string; legalName: string; type: string; gstin: string | null; contactEmail: string; contactPhone: string; addressLine: string; city: string; state: string; pincode: string; description: string | null; verificationStatus: string; ratingAvg: number; ratingCount: number; isDemo: boolean }

export default function OrgProfile() {
  const { org, canAdmin } = useOrg();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['org', org.id, 'full'], queryFn: () => api<FullOrg>(`/orgs/${org.id}`) });
  const [f, setF] = useState({ description: '', contactEmail: '', contactPhone: '', addressLine: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  useEffect(() => { if (q.data) setF({ description: q.data.description ?? '', contactEmail: q.data.contactEmail, contactPhone: q.data.contactPhone, addressLine: q.data.addressLine }); }, [q.data]);
  const save = useMutation({
    mutationFn: () => api(`/orgs/${org.id}/profile`, { method: 'PATCH', body: f }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['org', org.id] }); },
  });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const o = q.data!;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const r = orgProfileSchema.safeParse(f);
    if (!r.success) { setErrors(Object.fromEntries(r.error.issues.map((i) => [String(i.path[0]), i.message]))); return; }
    setErrors({});
    save.mutate();
  };
  const set = (k: keyof typeof f, v: string) => { setF((x) => ({ ...x, [k]: v })); save.reset(); };
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Workspace" title="Profile" description="What members and partners see about your organisation, and how HNW contacts you." />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px] [&>*]:min-w-0">
        <Card>
          <CardHeader title="Public details" description={canAdmin ? 'Changes show on your public pages straight away.' : 'Only owners and administrators can edit these.'} />
          <CardBody>
            <form className="space-y-4" onSubmit={submit} noValidate>
              <Field label="About" htmlFor="p-about" hint="Departments, specialties, facilities. Up to 1,000 characters." error={errors.description}><Textarea id="p-about" rows={5} maxLength={1000} value={f.description} disabled={!canAdmin} onChange={(e) => set('description', e.target.value)} /></Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Contact email" htmlFor="p-email" required error={errors.contactEmail}><Input id="p-email" type="email" value={f.contactEmail} disabled={!canAdmin} onChange={(e) => set('contactEmail', e.target.value)} /></Field>
                <Field label="Contact phone" htmlFor="p-phone" required error={errors.contactPhone}><Input id="p-phone" type="tel" value={f.contactPhone} disabled={!canAdmin} onChange={(e) => set('contactPhone', e.target.value)} /></Field>
              </div>
              <Field label="Street address" htmlFor="p-addr" required error={errors.addressLine}><Input id="p-addr" value={f.addressLine} disabled={!canAdmin} onChange={(e) => set('addressLine', e.target.value)} /></Field>
              {save.error && <Notice tone="danger">{(save.error as Error).message}</Notice>}
              {save.isSuccess && <Notice tone="success">Saved.</Notice>}
              {canAdmin && <Button type="submit" variant="accent" loading={save.isPending}>Save changes</Button>}
            </form>
          </CardBody>
        </Card>
        <div className="space-y-4">
          <Card>
            <CardBody className="space-y-3 text-sm">
              <div className="flex items-center gap-2 font-semibold text-navy"><Building2 className="h-4 w-4" aria-hidden />{o.displayName}</div>
              <div className="flex flex-wrap gap-2"><StatusBadge status={o.verificationStatus} />{o.isDemo && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">Sample</span>}</div>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs">
                <dt className="text-slate-500">Type</dt><dd>{humanize(o.type)}</dd>
                <dt className="text-slate-500">Legal name</dt><dd>{o.legalName}</dd>
                <dt className="text-slate-500">GSTIN</dt><dd className="font-mono">{o.gstin ?? '—'}</dd>
                <dt className="text-slate-500">City</dt><dd>{o.city}, {o.state} {o.pincode}</dd>
                <dt className="text-slate-500">Rating</dt><dd>{o.ratingCount ? `${o.ratingAvg.toFixed(1)} from ${o.ratingCount}` : 'No ratings yet'}</dd>
              </dl>
            </CardBody>
          </Card>
          <Notice tone="info" title="Locked details"><span className="flex gap-2"><Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />Legal name, GSTIN, city and type were checked during verification. To change them, contact HNW partner support so the licences can be checked again.</span></Notice>
        </div>
      </div>
    </div>
  );
}
