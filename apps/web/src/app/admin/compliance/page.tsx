'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Badge, Card, CardBody, CardHeader, ErrorState, LoadingBlock, PageHeader, Stat, Table, Td } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtDate, humanize } from '@/lib/format';

interface C {
  summary: Record<'expiredCredentials' | 'expiringCredentials' | 'providersWithoutValidLicence' | 'grievancesOverdue' | 'grievancesUnacknowledged' | 'deletionsDue' | 'identityChecksWaiting' | 'doctorsWithoutTeleTraining' | 'recordAccesses30' | 'consentWithdrawals30' | 'benefitAgreementsNotActive', number>;
  credentials: Array<{ id: string; type: string; holder: string; holderKind: 'DOCTOR' | 'PROVIDER'; org: { id: string; displayName: string; type: string }; expiresAt: string; expired: boolean }>;
  unlicensed: Array<{ id: string; name: string; type: string; expired: string[]; missing: string[] }>;
  grievances: Array<{ id: string; code: string; resolveBy: string; overdue: boolean; acknowledged: boolean }>;
  teleUntrained: Array<{ id: string; name: string; org: string }>;
  deletions: Array<{ id: string; scheduledFor: string; due: boolean }>;
}

export default function Compliance() {
  const q = useQuery({ queryKey: ['admin', 'compliance'], queryFn: () => api<C>('/admin/compliance') });
  if (q.isLoading) return <LoadingBlock rows={8} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const c = q.data!;
  const s = c.summary;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="HNW administration · trust & safety" title="Compliance" description="Licences, credentials, grievance deadlines, privacy requests and clinical governance in one place." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Credentials expired" value={s.expiredCredentials} tone={s.expiredCredentials ? 'alert' : 'default'} hint={`${s.expiringCredentials} more expire within 30 days`} />
        <Stat label="Verified providers without a valid licence" value={s.providersWithoutValidLicence} tone={s.providersWithoutValidLicence ? 'alert' : 'default'} />
        <Stat label="Grievances overdue" value={s.grievancesOverdue} tone={s.grievancesOverdue ? 'alert' : 'default'} hint={`${s.grievancesUnacknowledged} not acknowledged within 48 hours`} />
        <Stat label="Deletions due" value={s.deletionsDue} tone={s.deletionsDue ? 'alert' : 'default'} />
        <Stat label="Identity checks waiting > 7 days" value={s.identityChecksWaiting} accent="gold" />
        <Stat label="Tele doctors without declared training" value={s.doctorsWithoutTeleTraining} accent="gold" />
        <Stat label="Record views by providers (30 days)" value={s.recordAccesses30} accent="navy" hint="Each one is shown to the member" />
        <Stat label="Benefit agreements not active" value={s.benefitAgreementsNotActive} accent="navy" hint="Their benefits stay hidden from members" />
      </div>

      <Card>
        <CardHeader title="Credentials expired or expiring within 30 days" />
        <CardBody className="p-0">
          {c.credentials.length === 0 ? <p className="px-5 py-4 text-sm text-slate-500">Nothing expires in the next 30 days.</p> : (
            <Table head={['Holder', 'Credential', 'Organisation', 'Expires']} className="rounded-none ring-0">
              {c.credentials.map((x) => (
                <tr key={x.id}><Td>{x.holder}<div className="text-xs text-slate-500">{x.holderKind === 'DOCTOR' ? 'Doctor' : 'Provider'}</div></Td><Td>{humanize(x.type)}</Td><Td>{x.org.displayName}</Td><Td className="whitespace-nowrap">{fmtDate(x.expiresAt)} {x.expired ? <Badge tone="danger">Expired</Badge> : <Badge tone="warning">Soon</Badge>}</Td></tr>
              ))}
            </Table>
          )}
        </CardBody>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Verified providers without a valid licence" description="Suspend them or ask for renewed documents." action={<Link href="/admin/hospitals" className="text-sm text-navy hover:underline">Hospitals</Link>} />
          <CardBody className="p-0">
            {c.unlicensed.length === 0 ? <p className="px-5 py-4 text-sm text-slate-500">Every verified provider holds its required licences.</p> : (
              <ul className="divide-y divide-slate-100 text-sm">{c.unlicensed.map((u) => <li key={u.id} className="px-5 py-2.5"><div className="font-medium text-navy">{u.name} <span className="font-normal text-slate-500">· {humanize(u.type)}</span></div><div className="text-xs text-red-600">{[...u.expired.map((x) => `${humanize(x)} expired`), ...u.missing.map((x) => `${humanize(x)} missing`)].join(' · ')}</div></li>)}</ul>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Open grievances" description="Acknowledge in 48 hours, resolve in 30 days." action={<Link href="/admin/marketplace/support" className="text-sm text-navy hover:underline">Support desk</Link>} />
          <CardBody className="p-0">
            {c.grievances.length === 0 ? <p className="px-5 py-4 text-sm text-slate-500">No open grievances.</p> : (
              <ul className="divide-y divide-slate-100 text-sm">{c.grievances.map((g) => <li key={g.id} className="flex items-center justify-between px-5 py-2.5"><span className="font-mono text-xs">{g.code}</span><span className="flex items-center gap-2">{!g.acknowledged && <Badge tone="warning">Not acknowledged</Badge>}{g.overdue ? <Badge tone="danger">Overdue</Badge> : <span className="text-xs text-slate-500">due {fmtDate(g.resolveBy)}</span>}</span></li>)}</ul>
            )}
          </CardBody>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Teleconsulting without declared training" description="India's telemedicine guidelines expect a completed course." />
          <CardBody className="p-0">
            {c.teleUntrained.length === 0 ? <p className="px-5 py-4 text-sm text-slate-500">Every active tele doctor has declared training.</p> : (
              <ul className="divide-y divide-slate-100 text-sm">{c.teleUntrained.map((t) => <li key={t.id} className="px-5 py-2.5">{t.name} <span className="text-slate-500">· {t.org}</span></li>)}</ul>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Deletion requests" action={<Link href="/admin/marketplace/privacy" className="text-sm text-navy hover:underline">Privacy desk</Link>} />
          <CardBody className="p-0">
            {c.deletions.length === 0 ? <p className="px-5 py-4 text-sm text-slate-500">No pending deletion requests.</p> : (
              <ul className="divide-y divide-slate-100 text-sm">{c.deletions.map((d) => <li key={d.id} className="flex justify-between px-5 py-2.5"><span>Scheduled {fmtDate(d.scheduledFor)}</span>{d.due ? <Badge tone="danger">Due</Badge> : <Badge tone="neutral">Waiting period</Badge>}</li>)}</ul>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
