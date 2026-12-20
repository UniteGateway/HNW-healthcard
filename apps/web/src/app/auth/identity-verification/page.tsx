'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Field, Input, LoadingBlock, Notice, PageHeader, Select } from '@hnw/ui';
import { ID_DOC_LABEL, ID_DOC_TYPES, identitySchema } from '@hnw/validation';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDateTime, humanize } from '@/lib/format';

interface Check { id: string; docType: keyof typeof ID_DOC_LABEL; last4: string; nameOnDoc: string; status: string; provider: string; note: string | null; createdAt: string; reviewedAt: string | null }

function Inner() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['identity'], queryFn: () => api<Check[]>('/me/identity') });
  const [f, setF] = useState({ docType: 'PAN' as (typeof ID_DOC_TYPES)[number], number: '', nameOnDoc: '', consent: false });
  const parsed = identitySchema.safeParse(f);
  const m = useMutation({ mutationFn: () => api('/me/identity', { method: 'POST', body: f }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['identity'] }); setF({ ...f, number: '', consent: false }); } });
  const pending = q.data?.some((c) => c.status === 'SUBMITTED');
  const verified = q.data?.find((c) => c.status === 'VERIFIED');
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <Card>
        <CardHeader title="Verify with a document" />
        <CardBody>
          <Notice tone="warning" className="mb-4">Test mode: a licensed verification partner (such as DigiLocker) is not connected yet. A sandbox checks the document format and that the name matches your account; if it does not match, a person at HNW reviews it. This is not legal KYC. We never store full ID numbers, only the last 4 characters.</Notice>
          {verified ? <Notice tone="success">Your identity is verified ({ID_DOC_LABEL[verified.docType]} •••• {verified.last4}).</Notice> : pending ? <Notice tone="info">You have a request waiting for an HNW reviewer. We will notify you when it is decided.</Notice> : (
            <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
              <Field label="Document" htmlFor="i-doc"><Select id="i-doc" value={f.docType} onChange={(e) => setF({ ...f, docType: e.target.value as typeof f.docType, number: '' })}>{ID_DOC_TYPES.map((d) => <option key={d} value={d}>{ID_DOC_LABEL[d]}</option>)}</Select></Field>
              <Field label={f.docType === 'AADHAAR' ? 'Last 4 digits of your Aadhaar' : 'Document number'} htmlFor="i-no" required
                hint={f.docType === 'AADHAAR' ? 'Never enter your full Aadhaar number here.' : 'Only the last 4 characters are kept.'}
                error={f.number && !parsed.success ? parsed.error.issues.find((i) => i.path[0] === 'number')?.message : undefined}>
                <Input id="i-no" autoComplete="off" maxLength={f.docType === 'AADHAAR' ? 4 : 20} value={f.number} onChange={(e) => setF({ ...f, number: e.target.value.toUpperCase() })} />
              </Field>
              <Field label="Name as printed on the document" htmlFor="i-name" required><Input id="i-name" value={f.nameOnDoc} onChange={(e) => setF({ ...f, nameOnDoc: e.target.value })} /></Field>
              <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-orange" checked={f.consent} onChange={(e) => setF({ ...f, consent: e.target.checked })} /> I agree to HNW and its verification partner checking this document to confirm my identity. See the <Link href="/legal-and-privacy?doc=privacy" className="underline">privacy notice</Link>.</label>
              {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
              <Button type="submit" variant="accent" loading={m.isPending} disabled={!parsed.success}>Submit for verification</Button>
            </form>
          )}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Your requests" />
        <CardBody>
          {q.isLoading ? <LoadingBlock rows={2} /> : !q.data?.length ? <EmptyState icon={<ShieldCheck />} title="Not verified yet" description="Verification is optional, but some partners ask for it." /> : (
            <ul className="space-y-3 text-sm">{q.data.map((c) => (
              <li key={c.id} className="rounded-xl border border-navy-50 p-3">
                <p className="font-semibold text-navy">{ID_DOC_LABEL[c.docType]} •••• {c.last4}</p>
                <p className="text-slate-600">{c.nameOnDoc}</p>
                <p className="mt-1 flex items-center gap-2 text-xs text-slate-500"><Badge tone={c.status === 'VERIFIED' ? 'success' : c.status === 'REJECTED' ? 'danger' : 'warning'}>{humanize(c.status)}</Badge>{fmtDateTime(c.createdAt)} · {c.provider}</p>
                {c.note && <p className="mt-1 text-xs text-slate-600">{c.note}</p>}
              </li>))}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

export default function IdentityVerificationPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <PageHeader eyebrow="Account" title="Identity verification" description="Optional. Confirms you are who you say you are, for partners that require it." />
      <RequireAuth>{() => <Inner />}</RequireAuth>
    </div>
  );
}
