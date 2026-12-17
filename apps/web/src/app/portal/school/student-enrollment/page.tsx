'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, RefreshCw, Search, UserMinus, UserPlus } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, Field, Input, LoadingBlock, Modal, Notice, Select, Table, Td, Textarea } from '@hnw/ui';
import { ENROLMENT_STATUS_LABEL, ENROLMENT_STATUSES, parseStudentRows } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import type { StudentRow } from '@/lib/bsquare';
import { SchoolHeader, useSchoolOrg } from '@/components/bsquare-ui';

const TONE = { INVITED: 'warning', LINKED: 'success', DECLINED: 'neutral', WITHDRAWN: 'neutral' } as const;

function AddStudents({ orgId, onDone }: { orgId: string; onDone: () => void }) {
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const parsed = parseStudentRows(text);
  const m = useMutation({ mutationFn: () => api<{ created: Array<{ studentRef: string; studentName: string; inviteCode: string }>; skipped: Array<{ studentRef: string; reason: string }>; note: string }>(`/schools/${orgId}/students`, { method: 'POST', body: { rows: parsed.ok } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['school', orgId] }) });
  if (m.data) return (
    <div className="space-y-3 text-sm">
      <Notice tone="success" title={`${m.data.created.length} added${m.data.skipped.length ? `, ${m.data.skipped.length} skipped` : ''}`}>{m.data.note}</Notice>
      {m.data.created.length > 0 && <div className="max-h-64 overflow-auto rounded-2xl ring-1 ring-navy-100"><Table head={['Student ID', 'Name', 'Invitation code']}>{m.data.created.map((c) => <tr key={c.studentRef}><Td>{c.studentRef}</Td><Td>{c.studentName}</Td><Td className="font-mono font-semibold">{c.inviteCode}</Td></tr>)}</Table></div>}
      {m.data.skipped.map((s) => <p key={s.studentRef} className="text-slate-500">{s.studentRef}: {s.reason}</p>)}
      <Button onClick={onDone}>Done</Button>
    </div>
  );
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
      <Field label="Paste rows from your spreadsheet" htmlFor="rows" hint="One student per line: student ID, name, class-section, guardian mobile. Commas or tabs both work.">
        <Textarea id="rows" rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder={'SPS-1042, Riya Patil (Sample), 3-B, 9876500001\nSPS-1043, Kabir Rao (Sample), 3-B, 9876500002'} className="font-mono text-xs" />
      </Field>
      {text && <p className="text-sm text-slate-600">{parsed.ok.length} ready{parsed.errors.length ? `, ${parsed.errors.length} with problems` : ''}.</p>}
      {parsed.errors.slice(0, 5).map((e) => <p key={e.line} className="text-sm text-rose-700">Line {e.line}: {e.message}</p>)}
      <p className="text-xs text-slate-500">HNW stores only the last 4 digits of the mobile plus a one-way fingerprint, so a parent can link only from that number.</p>
      {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
      <Button type="submit" variant="accent" loading={m.isPending} disabled={!parsed.ok.length}><UserPlus className="h-4 w-4" /> Add {parsed.ok.length || ''} students</Button>
    </form>
  );
}

export default function StudentsPage() {
  const { org, canOperate, canAdmin } = useSchoolOrg();
  const qc = useQueryClient();
  const [filter, setFilter] = useState({ classSection: '', status: '', q: '' });
  const [adding, setAdding] = useState(false);
  const [code, setCode] = useState<{ name: string; code: string } | null>(null);
  const qs = new URLSearchParams(Object.entries(filter).filter(([, v]) => v)).toString();
  const q = useQuery({ queryKey: ['school', org.id, 'students', qs], queryFn: () => api<{ classes: string[]; students: StudentRow[] }>(`/schools/${org.id}/students${qs ? `?${qs}` : ''}`) });
  const reinvite = useMutation({ mutationFn: (s: StudentRow) => api<{ inviteCode: string }>(`/schools/${org.id}/students/${s.id}/reinvite`, { method: 'POST' }).then((r) => ({ ...r, name: s.studentName })), onSuccess: (r) => { setCode({ name: r.name, code: r.inviteCode }); qc.invalidateQueries({ queryKey: ['school', org.id] }); } });
  const withdraw = useMutation({ mutationFn: (id: string) => api(`/schools/${org.id}/students/${id}/withdraw`, { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['school', org.id] }) });
  return (
    <div className="space-y-6">
      <SchoolHeader title="Student enrolment" description="Invite families to link their child. The school sees whether a parent has linked and consented, never health results." actions={canOperate && <Button variant="accent" onClick={() => setAdding(true)}><UserPlus className="h-4 w-4" /> Add students</Button>} />
      <Card>
        <CardBody className="grid gap-3 sm:grid-cols-3">
          <Field label="Search" htmlFor="sq"><div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><Input id="sq" className="pl-9" placeholder="Name or student ID" value={filter.q} onChange={(e) => setFilter({ ...filter, q: e.target.value })} /></div></Field>
          <Field label="Class" htmlFor="sc"><Select id="sc" value={filter.classSection} onChange={(e) => setFilter({ ...filter, classSection: e.target.value })}><option value="">All classes</option>{q.data?.classes.map((c) => <option key={c}>{c}</option>)}</Select></Field>
          <Field label="Status" htmlFor="ss"><Select id="ss" value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value })}><option value="">Any</option>{ENROLMENT_STATUSES.map((s) => <option key={s} value={s}>{ENROLMENT_STATUS_LABEL[s]}</option>)}</Select></Field>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title={q.data ? `${q.data.students.length} students` : 'Students'} />
        {q.isLoading ? <CardBody><LoadingBlock rows={6} /></CardBody> : q.error ? <CardBody><ErrorState error={q.error} onRetry={() => q.refetch()} /></CardBody> : q.data!.students.length ? (
          <Table head={['Student', 'Class', 'Parent', 'Screening consent', 'Invitation', '']}>
            {q.data!.students.map((s) => (
              <tr key={s.id}>
                <Td><span className="font-medium text-navy">{s.studentName}</span><span className="block text-xs text-slate-500">{s.studentRef}</span></Td>
                <Td>{s.classSection}</Td>
                <Td><Badge tone={TONE[s.status]}>{ENROLMENT_STATUS_LABEL[s.status]}</Badge><span className="block text-xs text-slate-500">mobile ••{s.guardianPhoneLast4}</span></Td>
                <Td>{s.status === 'LINKED' ? (s.screeningConsent ? <Badge tone="success">Yes</Badge> : <Badge tone="neutral">No</Badge>) : '—'}</Td>
                <Td>{s.inviteCode ? <span className="font-mono text-sm font-semibold">{s.inviteCode}<span className="block font-sans text-xs font-normal text-slate-500">until {fmtDate(s.inviteExpiresAt)}</span></span> : s.linkedAt ? <span className="text-xs text-slate-500">linked {fmtDate(s.linkedAt)}</span> : '—'}</Td>
                <Td className="whitespace-nowrap">
                  {canOperate && s.status !== 'LINKED' && s.status !== 'WITHDRAWN' && <Button size="sm" variant="ghost" onClick={() => reinvite.mutate(s)} loading={reinvite.isPending && reinvite.variables?.id === s.id}><RefreshCw className="h-4 w-4" /> New code</Button>}
                  {canAdmin && s.status !== 'WITHDRAWN' && <Button size="sm" variant="ghost" onClick={() => withdraw.mutate(s.id)} loading={withdraw.isPending && withdraw.variables === s.id}><UserMinus className="h-4 w-4" /> Withdraw</Button>}
                </Td>
              </tr>
            ))}
          </Table>
        ) : <CardBody><p className="text-sm text-slate-500">No students match.</p></CardBody>}
      </Card>
      {reinvite.error && <Notice tone="danger">{(reinvite.error as ApiError).message}</Notice>}
      <Modal open={adding} onClose={() => setAdding(false)} title="Add students"><AddStudents orgId={org.id} onDone={() => setAdding(false)} /></Modal>
      <Modal open={!!code} onClose={() => setCode(null)} title="New invitation code">
        {code && <div className="space-y-2 text-sm"><p>Give this code to {code.name}’s family. The old code no longer works.</p><p className="flex items-center gap-3 font-mono text-3xl font-bold tracking-widest text-navy">{code.code}<button aria-label="Copy code" onClick={() => navigator.clipboard?.writeText(code.code)} className="rounded-full p-1.5 hover:bg-navy-50"><Copy className="h-4 w-4" /></button></p></div>}
      </Modal>
    </div>
  );
}
