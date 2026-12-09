'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, PageHeader, Table, Td } from '@hnw/ui';
import { CREDENTIAL_LABELS, type CredentialType } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDate, humanize } from '@/lib/format';
import { ReviewButtons } from '../review-buttons';

interface Ev { ok: boolean; missing: CredentialType[]; pending: CredentialType[]; expired: CredentialType[] }
interface V {
  organizations: Array<{ id: string; displayName: string; legalName: string; type: string; city: string; gstin: string | null; updatedAt: string; evaluation: Ev }>;
  credentials: Array<{ id: string; type: CredentialType; number: string; issuingAuthority: string; issuedAt: string | null; expiresAt: string | null; documentRef: string | null; createdAt: string; org: { id: string; displayName: string; type: string }; professional: { fullName: string; role: string } | null; resource: { title: string } | null }>;
  professionals: Array<{ id: string; fullName: string; role: string; registrationCouncil: string | null; registrationNumber: string | null; org: { displayName: string }; evaluation: Ev }>;
}

export default function Verifications() {
  const q = useQuery({ queryKey: ['admin', 'verifications'], queryFn: () => api<V>('/admin/verifications') });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} />;
  const v = q.data!;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Compliance" title="Provider verification" description="Verify each licence against the issuing authority's register before approving. Organisations can be approved only once all mandatory documents are verified." />
      <Card>
        <CardHeader title={`Documents awaiting review (${v.credentials.length})`} />
        <CardBody>
          {v.credentials.length === 0 ? <EmptyState title="All caught up" /> : (
            <Table head={['Document', 'Holder', 'Number / authority', 'Validity', 'Decision']}>
              {v.credentials.map((c) => (
                <tr key={c.id}>
                  <Td className="font-medium text-navy">{CREDENTIAL_LABELS[c.type]}{c.documentRef && <p className="font-mono text-[11px] text-slate-500">{c.documentRef}</p>}</Td>
                  <Td><Link href={`/partner/${c.org.id}/verification`} className="underline">{c.org.displayName}</Link>{c.professional && <p className="text-xs">{c.professional.fullName} ({humanize(c.professional.role)})</p>}{c.resource && <p className="text-xs">{c.resource.title}</p>}</Td>
                  <Td className="text-xs"><span className="font-mono">{c.number}</span><br />{c.issuingAuthority}</Td>
                  <Td className="text-xs">{c.issuedAt ? fmtDate(c.issuedAt) : '—'} → {c.expiresAt ? fmtDate(c.expiresAt) : 'no expiry'}</Td>
                  <Td><ReviewButtons path={`/admin/credentials/${c.id}/review`} /></Td>
                </tr>
              ))}
            </Table>
          )}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title={`Organisations submitted for verification (${v.organizations.length})`} />
        <CardBody>
          {v.organizations.length === 0 ? <EmptyState title="No organisations waiting" /> : (
            <ul className="divide-y divide-navy-50">
              {v.organizations.map((o) => (
                <li key={o.id} className="flex flex-col gap-2 py-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="text-sm"><Link href={`/partner/${o.id}`} className="font-medium text-navy underline">{o.displayName}</Link> <span className="text-slate-500">· {humanize(o.type)} · {o.city} · {o.legalName}{o.gstin && ` · GSTIN ${o.gstin}`}</span>
                    <p className={o.evaluation.ok ? 'text-xs text-success' : 'text-xs text-warning'}>{o.evaluation.ok ? 'All mandatory documents verified' : [...o.evaluation.missing.map((m) => `missing ${CREDENTIAL_LABELS[m]}`), ...o.evaluation.pending.map((m) => `${CREDENTIAL_LABELS[m]} pending`), ...o.evaluation.expired.map((m) => `${CREDENTIAL_LABELS[m]} expired`)].join(' · ')}</p>
                  </div>
                  <ReviewButtons path={`/admin/orgs/${o.id}/review`} allow={['APPROVE', 'REJECT', 'SUSPEND']} />
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title={`Professionals pending (${v.professionals.length})`} description="Professionals are verified automatically once every role-required document is verified." />
        <CardBody>
          {v.professionals.length === 0 ? <p className="text-sm text-slate-500">None.</p> : (
            <ul className="space-y-1 text-sm">{v.professionals.map((p) => <li key={p.id}><strong className="text-navy">{p.fullName}</strong> — {humanize(p.role)}, {p.org.displayName}{p.registrationNumber && ` · ${p.registrationCouncil} ${p.registrationNumber}`} · <span className="text-warning">{[...p.evaluation.missing, ...p.evaluation.pending, ...p.evaluation.expired].map((t) => CREDENTIAL_LABELS[t]).join(', ')}</span></li>)}</ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
