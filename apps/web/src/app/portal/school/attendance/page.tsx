'use client';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { QrCode, Save } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Notice, Select, Table, Td } from '@hnw/ui';
import { SCREENING_KIND_LABEL, type ChildScreeningKind } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { useSchool, type Camp } from '@/lib/bsquare';
import { SchoolHeader, useSchoolOrg } from '@/components/bsquare-ui';

type Mark = 'PRESENT' | 'ABSENT' | 'EXCUSED';
interface Roster { camp: { id: string; code: string; title: string; date: string; status: string; classes: string[]; kinds: ChildScreeningKind[]; canMark: boolean }; students: Array<{ id: string; studentRef: string; studentName: string; classSection: string; eligible: boolean; status: Mark | null }> }
const MARKS: Array<[Mark, string]> = [['PRESENT', 'Present'], ['ABSENT', 'Absent'], ['EXCUSED', 'Excused']];

function RosterView({ orgId, campId, canOperate }: { orgId: string; campId: string; canOperate: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['school', orgId, 'roster', campId], queryFn: () => api<Roster>(`/schools/${orgId}/camps/${campId}/roster`) });
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const [qr, setQr] = useState('');
  useEffect(() => { setMarks({}); }, [campId]);
  const save = useMutation({ mutationFn: () => api<{ saved: number; refused: string[]; note?: string }>(`/schools/${orgId}/camps/${campId}/attendance`, { method: 'PUT', body: { entries: Object.entries(marks).map(([enrolmentId, status]) => ({ enrolmentId, status })) } }), onSuccess: () => { setMarks({}); qc.invalidateQueries({ queryKey: ['school', orgId] }); } });
  const scan = useMutation({ mutationFn: () => api<{ enrolmentId: string; studentName: string; classSection: string }>(`/schools/${orgId}/camps/${campId}/card`, { method: 'POST', body: { qrToken: qr.replace(/^hnw-bsq:/, '').trim() } }), onSuccess: (r) => { setMarks((m) => ({ ...m, [r.enrolmentId]: 'PRESENT' })); setQr(''); } });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error || !q.data) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const { camp, students } = q.data;
  const eligible = students.filter((s) => s.eligible).length;
  const status = (s: Roster['students'][number]) => marks[s.id] ?? s.status;
  const edit = canOperate && camp.canMark;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 text-sm"><Badge tone="info">{students.length} students in {camp.classes.join(', ')}</Badge><Badge tone="success">{eligible} with screening consent</Badge><Badge tone="neutral">{camp.kinds.map((k) => SCREENING_KIND_LABEL[k]).join(', ')}</Badge></div>
      {!camp.canMark && <Notice tone="info">Attendance opens on {fmtDate(camp.date)}, once the provider has confirmed.</Notice>}
      {edit && (
        <Card><CardBody>
          <form onSubmit={(e) => { e.preventDefault(); scan.mutate(); }} className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <Field label="Scan or type a BSquare card code" htmlFor="qr" className="flex-1"><Input id="qr" value={qr} onChange={(e) => setQr(e.target.value)} placeholder="Code from the child’s card QR" autoComplete="off" /></Field>
            <Button type="submit" variant="secondary" loading={scan.isPending} disabled={!qr.trim()}><QrCode className="h-4 w-4" /> Mark present</Button>
          </form>
          {scan.data && <p className="mt-2 text-sm text-emerald-700">{scan.data.studentName} ({scan.data.classSection}) marked present — save to keep it.</p>}
          {scan.error && <Notice tone="danger" className="mt-2">{(scan.error as ApiError).message}</Notice>}
        </CardBody></Card>
      )}
      <Card>
        <Table head={['Student', 'Class', 'Consent', 'Attendance']}>
          {students.map((s) => (
            <tr key={s.id}>
              <Td><span className="font-medium text-navy">{s.studentName}</span><span className="block text-xs text-slate-500">{s.studentRef}</span></Td>
              <Td>{s.classSection}</Td>
              <Td>{s.eligible ? <Badge tone="success">Screening OK</Badge> : <Badge tone="neutral">No consent</Badge>}</Td>
              <Td>
                {edit ? (
                  <span role="radiogroup" aria-label={`Attendance for ${s.studentName}`} className="flex gap-1">
                    {MARKS.map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={status(s) === v} disabled={v === 'PRESENT' && !s.eligible} onClick={() => setMarks({ ...marks, [s.id]: v })} className={`rounded-full px-2.5 py-1 text-xs ring-1 disabled:cursor-not-allowed disabled:opacity-40 ${status(s) === v ? 'bg-navy text-white ring-navy' : 'ring-navy-100 hover:bg-navy-50'}`}>{l}</button>)}
                  </span>
                ) : status(s) ? <Badge tone={status(s) === 'PRESENT' ? 'success' : 'neutral'}>{MARKS.find(([v]) => v === status(s))![1]}</Badge> : <span className="text-slate-400">—</span>}
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
      {edit && <div className="flex items-center gap-3"><Button variant="accent" onClick={() => save.mutate()} loading={save.isPending} disabled={!Object.keys(marks).length}><Save className="h-4 w-4" /> Save {Object.keys(marks).length || ''} marks</Button>{save.data && <span className="text-sm text-emerald-700">Saved {save.data.saved}.{save.data.note && ` ${save.data.note}`}</span>}</div>}
      {save.error && <Notice tone="danger">{(save.error as ApiError).message}</Notice>}
    </div>
  );
}

export default function AttendancePage() {
  const { org, canOperate } = useSchoolOrg();
  const camps = useSchool<{ camps: Camp[] }>(org.id, 'camps');
  const usable = (camps.data?.camps ?? []).filter((c) => ['CONFIRMED', 'COMPLETED'].includes(c.status));
  const [campId, setCampId] = useState('');
  const active = campId || usable[0]?.id || '';
  return (
    <div className="space-y-6">
      <SchoolHeader title="Camp attendance" description="Mark who attended. Students without a parent’s screening consent can’t be marked present, so they won’t be checked." />
      {camps.isLoading ? <LoadingBlock rows={3} /> : usable.length ? (
        <>
          <Field label="Camp" htmlFor="camp" className="max-w-md"><Select id="camp" value={active} onChange={(e) => setCampId(e.target.value)}>{usable.map((c) => <option key={c.id} value={c.id}>{fmtDate(c.date)} · {c.title} ({c.code})</option>)}</Select></Field>
          <RosterView orgId={org.id} campId={active} canOperate={canOperate} />
        </>
      ) : <Card><CardHeader title="No confirmed camps" /><CardBody><p className="text-sm text-slate-500">Attendance is available for camps the provider has confirmed.</p></CardBody></Card>}
    </div>
  );
}
