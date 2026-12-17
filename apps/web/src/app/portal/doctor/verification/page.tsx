'use client';
import { AlertTriangle, BadgeCheck, CheckCircle2, Clock3 } from 'lucide-react';
import { Badge, Card, CardBody, CardHeader, ErrorState, LoadingBlock, Notice, PageHeader, Table, Td } from '@hnw/ui';
import { fmtDate, humanize } from '@/lib/format';
import { StatusBadge } from '@/components/status';
import { useDoctorMe } from '../console-data';

export default function DoctorVerification() {
  const q = useDoctorMe();
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data!;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Doctor console" title="Verification" description="HNW checks your medical registration and the documents your role needs. You can see patients only while everything here is valid." />
      {d.check.ok ? (
        <div className="flex items-start gap-3 rounded-3xl bg-emerald-50 p-5 ring-1 ring-emerald-200">
          <BadgeCheck className="h-6 w-6 shrink-0 text-emerald-600" aria-hidden />
          <div><p className="font-semibold text-emerald-900">You’re verified</p><p className="text-sm text-emerald-900">Your registration and required documents are valid. You can take OPD patients{d.tele ? ', teleconsultations' : ''} and order tests.</p></div>
        </div>
      ) : (
        <Notice tone="danger" title="Action needed before you can see patients">
          <ul className="mt-1 list-disc pl-5">{d.check.problems.map((p) => <li key={p}>{p}</li>)}</ul>
          <p className="mt-2">Send the renewed document to your hospital or practice administrator. They upload it under Verification &amp; licences, and HNW reviews it.</p>
        </Notice>
      )}
      {d.check.expiringSoon.length > 0 && <Notice tone="warning">Expiring within 30 days: {d.check.expiringSoon.map(humanize).join(', ')}. Renew now so your sessions aren’t cancelled.</Notice>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Card><CardBody><p className="text-xs text-slate-500">Registration status</p><div className="mt-1"><StatusBadge status={d.professional.verificationStatus} /></div></CardBody></Card>
        <Card><CardBody><p className="text-xs text-slate-500">Organisation</p><p className="mt-1 text-sm font-medium text-navy">{d.org.displayName}</p><StatusBadge status={d.org.verificationStatus} /></CardBody></Card>
        <Card><CardBody><p className="text-xs text-slate-500">Telemedicine training</p><p className="mt-1 text-sm">{d.tele ? (d.tele.trainingDeclaredAt ? <span className="flex items-center gap-1 text-emerald-700"><CheckCircle2 className="h-4 w-4" aria-hidden />Declared {fmtDate(d.tele.trainingDeclaredAt)}</span> : <span className="flex items-center gap-1 text-amber-700"><Clock3 className="h-4 w-4" aria-hidden />Not declared yet</span>) : 'No teleconsultation profile'}</p></CardBody></Card>
      </div>
      <Card>
        <CardHeader title="Your documents" description="Read only. Your administrator adds and renews documents." />
        <CardBody>
          {d.credentials.length === 0 ? <p className="text-sm text-slate-500">No documents on file.</p> : (
            <Table head={['Document', 'Number', 'Issued by', 'Expires', 'Status']}>
              {d.credentials.map((c) => (
                <tr key={c.id}>
                  <Td className="font-medium">{humanize(c.type)}</Td>
                  <Td className="font-mono text-xs">{c.number}</Td>
                  <Td className="text-xs">{c.issuingAuthority}</Td>
                  <Td className="text-xs">{c.expiresAt ? fmtDate(c.expiresAt) : 'No expiry'}{c.expired && <Badge tone="danger" className="ml-1">Expired</Badge>}{c.expiringSoon && <Badge tone="warning" className="ml-1"><AlertTriangle className="mr-0.5 inline h-3 w-3" aria-hidden />Soon</Badge>}</Td>
                  <Td><StatusBadge status={c.status} />{c.reviewNote && <p className="text-xs text-slate-500">{c.reviewNote}</p>}</Td>
                </tr>
              ))}
            </Table>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
