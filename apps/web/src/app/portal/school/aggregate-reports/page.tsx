'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { EyeOff, Lock } from 'lucide-react';
import { Card, CardBody, CardHeader, ErrorState, Field, LoadingBlock, Notice, Select, Stat, Table, Td } from '@hnw/ui';
import { SCREENING_KIND_LABEL, SCREENING_OUTCOMES, SCREENING_OUTCOME_LABEL, type ChildScreeningKind, type ChildScreeningOutcome } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { SchoolHeader, useSchoolOrg } from '@/components/bsquare-ui';

interface Report { camps: Array<{ id: string; code: string; title: string; date: string; status: string }>; minGroup: number; attendance: Record<'PRESENT' | 'ABSENT' | 'EXCUSED', number>; kinds: Array<{ kind: ChildScreeningKind; screened: number | null; hidden: boolean; outcomes: Record<ChildScreeningOutcome, number | null> }>; note: string }

const Cell = ({ v }: { v: number | null }) => (v == null ? <span className="inline-flex items-center gap-1 text-slate-400" title="Hidden: too few children"><EyeOff className="h-3.5 w-3.5" aria-hidden /><span className="sr-only">Hidden</span>—</span> : <>{v}</>);

export default function ReportsPage() {
  const { org } = useSchoolOrg();
  const [campId, setCampId] = useState('');
  const q = useQuery({ queryKey: ['school', org.id, 'reports', campId], queryFn: () => api<Report>(`/schools/${org.id}/reports${campId ? `?campId=${campId}` : ''}`) });
  const all = useQuery({ queryKey: ['school', org.id, 'reports', ''], queryFn: () => api<Report>(`/schools/${org.id}/reports`) });
  return (
    <div className="space-y-6">
      <SchoolHeader title="Aggregate reports" description="Totals for planning, such as how many children were advised an eye check. Never names or individual results." />
      <Notice tone="info" title="Privacy by design"><span className="inline-flex items-start gap-1"><Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />Any group of fewer than {q.data?.minGroup ?? 5} children is hidden, so no child can be singled out. Each viewing is logged.</span></Notice>
      <Field label="Camp" htmlFor="rc" className="max-w-md"><Select id="rc" value={campId} onChange={(e) => setCampId(e.target.value)}><option value="">All confirmed and completed camps</option>{all.data?.camps.map((c) => <option key={c.id} value={c.id}>{fmtDate(c.date)} · {c.title}</option>)}</Select></Field>
      {q.isLoading ? <LoadingBlock rows={5} /> : q.error || !q.data ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat label="Attended" value={q.data.attendance.PRESENT} accent="green" />
            <Stat label="Absent" value={q.data.attendance.ABSENT} accent="navy" />
            <Stat label="Excused" value={q.data.attendance.EXCUSED} accent="gold" />
          </div>
          <Card>
            <CardHeader title="Screening outcomes" description={q.data.note} />
            {q.data.kinds.length ? (
              <Table head={['Check', 'Children screened', ...SCREENING_OUTCOMES.map((o) => SCREENING_OUTCOME_LABEL[o])]}>
                {q.data.kinds.map((k) => <tr key={k.kind}><Td className="font-medium">{SCREENING_KIND_LABEL[k.kind]}</Td><Td><Cell v={k.screened} /></Td>{SCREENING_OUTCOMES.map((o) => <Td key={o}><Cell v={k.outcomes[o]} /></Td>)}</tr>)}
              </Table>
            ) : <CardBody><p className="text-sm text-slate-500">No released results yet.</p></CardBody>}
          </Card>
        </>
      )}
    </div>
  );
}
