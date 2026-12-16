'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, PageHeader, Textarea } from '@hnw/ui';
import { api, ApiError } from '@/lib/api';
import { useCorp } from '@/components/corporate-ui';

interface Org { id: string; displayName: string; legalName: string; gstin: string | null; contactEmail: string; contactPhone: string; addressLine: string; city: string; state: string; pincode: string; description: string | null; verificationStatus: string; reviewNote: string | null }

export default function CorporateProfile() {
  const { org, canAdmin } = useCorp();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['org', org.id], queryFn: () => api<Org>(`/orgs/${org.id}`) });
  const [f, setF] = useState({ displayName: '', contactEmail: '', contactPhone: '', description: '' });
  useEffect(() => { if (q.data) setF({ displayName: q.data.displayName, contactEmail: q.data.contactEmail, contactPhone: q.data.contactPhone, description: q.data.description ?? '' }); }, [q.data]);
  const save = useMutation({ mutationFn: () => api(`/corporate/${org.id}/profile`, { method: 'PATCH', body: f }), onSuccess: () => qc.invalidateQueries({ queryKey: ['org', org.id] }) });
  if (q.isLoading) return <LoadingBlock rows={5} />;
  if (q.error) return <ErrorState error={q.error} />;
  const o = q.data!;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Company profile" title={o.displayName} description="Details used on your invoices and shown to your team." />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.3fr_1fr]">
        <Card>
          <CardHeader title="Contact details" />
          <CardBody>
            <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
              <Field label="Display name" htmlFor="dn" className="sm:col-span-2"><Input id="dn" value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} disabled={!canAdmin} /></Field>
              <Field label="HR contact email" htmlFor="ce"><Input id="ce" type="email" value={f.contactEmail} onChange={(e) => setF({ ...f, contactEmail: e.target.value })} disabled={!canAdmin} /></Field>
              <Field label="HR contact phone" htmlFor="cp"><Input id="cp" value={f.contactPhone} onChange={(e) => setF({ ...f, contactPhone: e.target.value })} disabled={!canAdmin} /></Field>
              <Field label="About the company" htmlFor="ds" className="sm:col-span-2"><Textarea id="ds" rows={3} maxLength={600} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} disabled={!canAdmin} /></Field>
              {canAdmin && <div className="sm:col-span-2 flex items-center gap-3"><Button type="submit" loading={save.isPending}>Save</Button>{save.isSuccess && <span className="text-sm text-emerald-700" role="status">Saved</span>}{save.error && <span className="text-sm text-danger">{save.error instanceof ApiError ? save.error.message : 'Could not save'}</span>}</div>}
            </form>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Registered details" description="Changes go through HNW verification" />
          <CardBody className="space-y-2 text-sm">
            <p><span className="text-slate-500">Legal name</span><br />{o.legalName}</p>
            <p><span className="text-slate-500">GSTIN</span><br />{o.gstin ?? <span className="text-amber-700">Not added: needed for invoices</span>}</p>
            <p><span className="text-slate-500">Registered address</span><br />{o.addressLine}, {o.city}, {o.state} {o.pincode}</p>
            <p className="flex items-center gap-2"><span className="text-slate-500">Verification</span><Badge tone={o.verificationStatus === 'VERIFIED' ? 'success' : 'warning'}>{o.verificationStatus.toLowerCase()}</Badge></p>
            {o.reviewNote && <p className="text-xs text-slate-600">HNW note: {o.reviewNote}</p>}
            <div className="flex flex-wrap gap-3 pt-2">
              <Link href={`/partner/${org.id}/verification`} className="font-semibold text-orange-600 hover:underline">Documents & verification</Link>
              <Link href={`/partner/${org.id}/staff`} className="font-semibold text-navy hover:underline">Team access</Link>
            </div>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
