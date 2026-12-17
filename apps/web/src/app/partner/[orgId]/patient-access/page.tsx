'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Eye, ShieldAlert } from 'lucide-react';
import { Badge, Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Notice, PageHeader, Select, Table, Td } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtDateTime, humanize } from '@/lib/format';
import { useOrg } from '../org-context';

interface Person { id: string | null; name: string; role: string; count?: number }
interface Access { days: number; events: Array<{ id: string; at: string; action: string; label: string; ref: string | null; entityType: string; by: Person }>; people: Person[] }

const ROLE_LABEL: Record<string, string> = { HNW_STAFF: 'HNW staff', FORMER_STAFF: 'No longer on team' };

export default function PatientAccess() {
  const { org } = useOrg();
  const [days, setDays] = useState('30');
  const [staff, setStaff] = useState('');
  const q = useQuery({ queryKey: ['patient-access', org.id, days, staff], queryFn: () => api<Access>(`/orgs/${org.id}/patient-access?days=${days}${staff ? `&staff=${staff}` : ''}`) });
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Privacy" title="Patient access log" description="Every time someone at your organisation opens patient details, a visit summary, a consultation or a report, it is recorded here." />
      <Notice tone="info">Patient names are never shown in this log, only booking references. Use it to check that only the people treating a patient look at their details.</Notice>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm text-slate-600">Period
          <Select className="mt-1 w-40" value={days} onChange={(e) => setDays(e.target.value)}><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></Select>
        </label>
        {q.data && q.data.people.length > 0 && (
          <label className="text-sm text-slate-600">Person
            <Select className="mt-1 w-56" value={staff} onChange={(e) => setStaff(e.target.value)}><option value="">Everyone</option>{q.data.people.map((p) => <option key={p.id ?? 'x'} value={p.id ?? ''}>{p.name}</option>)}</Select>
          </label>
        )}
      </div>
      {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (
        <div className="grid gap-6 lg:grid-cols-[280px_1fr] [&>*]:min-w-0">
          <Card>
            <CardHeader title="By person" />
            <CardBody>
              {q.data!.people.length === 0 ? <p className="text-sm text-slate-500">No access recorded.</p> : (
                <ul className="space-y-2">
                  {q.data!.people.map((p) => (
                    <li key={p.id ?? 'x'} className="flex items-center justify-between gap-2 text-sm">
                      <span className="min-w-0"><span className="block truncate font-medium text-navy">{p.name}</span><span className="text-xs text-slate-500">{ROLE_LABEL[p.role] ?? humanize(p.role)}</span></span>
                      <span className="tabular-nums text-slate-700">{p.count}</span>
                    </li>
                  ))}
                </ul>
              )}
              {q.data!.people.some((p) => p.role === 'FORMER_STAFF') && <p className="mt-3 flex gap-1.5 text-xs text-amber-800"><ShieldAlert className="h-4 w-4 shrink-0" aria-hidden />Someone who has since left your team appears in this period.</p>}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={`Recent access (${q.data!.events.length})`} description="The latest 200 entries." />
            <CardBody>
              {q.data!.events.length === 0 ? <EmptyState icon={<Eye className="h-8 w-8" />} title="Nothing recorded" description="No one has opened patient details in this period." /> : (
                <Table head={['When', 'Who', 'What', 'Reference']}>
                  {q.data!.events.map((e) => (
                    <tr key={e.id}>
                      <Td className="whitespace-nowrap text-xs">{fmtDateTime(e.at)}</Td>
                      <Td><p className="text-sm text-navy">{e.by.name}</p>{e.by.role === 'HNW_STAFF' && <Badge tone="info">HNW staff</Badge>}</Td>
                      <Td className="text-sm">{e.label}</Td>
                      <Td className="font-mono text-xs">{e.ref ?? '—'}</Td>
                    </tr>
                  ))}
                </Table>
              )}
            </CardBody>
          </Card>
        </div>
      )}
    </div>
  );
}
