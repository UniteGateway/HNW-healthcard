'use client';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, CircleDashed, XCircle } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, ErrorState, LoadingBlock, Notice, PageHeader, Table, Td } from '@hnw/ui';
import { CREDENTIAL_LABELS, type CredentialType } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDate, humanize } from '@/lib/format';
import { StatusBadge } from '@/components/status';
import { useOrg } from '../org-context';
import { CredentialForm } from '../credential-form';

interface Eval { ok: boolean; missing: string[]; pending: string[]; expired: string[] }
interface Summary {
  org: { verificationStatus: string; reviewNote: string | null };
  required: CredentialType[];
  orgCheck: { ok: boolean; problems: string[]; evaluation: Eval };
  credentials: Array<{ id: string; type: CredentialType; number: string; issuingAuthority: string; expiresAt: string | null; status: string; reviewNote: string | null; professionalId: string | null; resourceId: string | null }>;
  professionals: Array<{ id: string; name: string; role: string; check: { ok: boolean; problems: string[] } }>;
  resources: Array<{ id: string; title: string; kind: string; check: { ok: boolean; problems: string[] } }>;
}

export default function Verification() {
  const { org, role, canAdmin } = useOrg();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['compliance', org.id], queryFn: () => api<Summary>(`/orgs/${org.id}/compliance`) });
  const submit = useMutation({ mutationFn: () => api(`/orgs/${org.id}/submit-verification`, { method: 'POST' }), onSuccess: () => qc.invalidateQueries() });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} />;
  const s = q.data!;
  const ev = s.orgCheck.evaluation;
  const icon = (t: string) => ev.pending.includes(t) ? <CircleDashed className="h-4 w-4 text-warning" /> : ev.missing.includes(t) || ev.expired.includes(t) ? <XCircle className="h-4 w-4 text-danger" /> : <CheckCircle2 className="h-4 w-4 text-success" />;
  const orgCreds = s.credentials.filter((c) => !c.professionalId && !c.resourceId);
  const canSubmit = role === 'OWNER' && ['DRAFT', 'REJECTED'].includes(s.org.verificationStatus);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Compliance" title="Verification & licences" description="HNW checks facility licensing, accreditation and registrations before any listing goes live, and re-checks them at every booking approval." />
      {s.org.reviewNote && <Notice tone="warning" title="Note from HNW reviewer">{s.org.reviewNote}</Notice>}
      <Card>
        <CardHeader title="Organisation documents" action={<StatusBadge status={s.org.verificationStatus} />} />
        <CardBody className="space-y-4">
          <ul className="grid gap-2 sm:grid-cols-2">{s.required.map((t) => <li key={t} className="flex items-center gap-2 text-sm">{icon(t)} {CREDENTIAL_LABELS[t]}{ev.expired.includes(t) && <span className="text-xs text-danger">expired</span>}</li>)}</ul>
          {canSubmit && (
            <div className="flex flex-wrap items-center gap-3">
              <Button loading={submit.isPending} onClick={() => submit.mutate()}>Submit for verification</Button>
              {submit.error && <p className="text-sm text-danger">{(submit.error as Error).message}</p>}
            </div>
          )}
          {orgCreds.length > 0 && (
            <Table head={['Document', 'Number', 'Authority', 'Valid until', 'Status']}>
              {orgCreds.map((c) => <tr key={c.id}><Td>{CREDENTIAL_LABELS[c.type]}</Td><Td className="font-mono text-xs">{c.number}</Td><Td>{c.issuingAuthority}</Td><Td>{c.expiresAt ? fmtDate(c.expiresAt) : '—'}</Td><Td><StatusBadge status={c.status} />{c.reviewNote && <p className="text-xs text-slate-500">{c.reviewNote}</p>}</Td></tr>)}
            </Table>
          )}
        </CardBody>
      </Card>
      {canAdmin && (
        <Card>
          <CardHeader title="Add an organisation document" />
          <CardBody><CredentialForm orgId={org.id} suggested={[...ev.missing, ...ev.expired]} /></CardBody>
        </Card>
      )}
      {(s.professionals.length > 0 || s.resources.length > 0) && (
        <Card>
          <CardHeader title="Professionals and listings" description="Each needs its own registrations — e.g. medical council registration, AERB licence for radiation equipment, PC-PNDT for ultrasound." />
          <CardBody>
            <ul className="divide-y divide-navy-50 text-sm">
              {s.professionals.map((p) => <li key={p.id} className="py-2"><Link href={`/partner/${org.id}/professionals`} className="font-medium text-navy hover:underline">{p.name}</Link> <span className="text-slate-500">({humanize(p.role)})</span> — {p.check.ok ? <span className="text-success">ready</span> : <span className="text-warning">{p.check.problems.join('; ')}</span>}</li>)}
              {s.resources.map((r) => <li key={r.id} className="py-2"><Link href={`/partner/${org.id}/listings/${r.id}`} className="font-medium text-navy hover:underline">{r.title}</Link> — {r.check.ok ? <span className="text-success">documents complete</span> : <span className="text-warning">{r.check.problems.join('; ')}</span>}</li>)}
            </ul>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
