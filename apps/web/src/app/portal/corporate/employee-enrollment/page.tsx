'use client';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { UserPlus, Users } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Notice, PageHeader, Select, Table, Td, Tabs, Textarea } from '@hnw/ui';
import { api, ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { parseRoster, useCorpEmployees } from '@/lib/corporate';
import { useCorp, VoucherBadge } from '@/components/corporate-ui';

function AddOne({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ employeeCode: '', name: '', workEmail: '', department: '' });
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const m = useMutation({
    mutationFn: () => api<{ added: number; skipped: Array<{ reason: string }> }>(`/corporate/${orgId}/employees`, { body: f }),
    onSuccess: (r) => {
      if (r.added) { setMsg({ tone: 'success', text: `${f.name} added.` }); setF({ employeeCode: '', name: '', workEmail: '', department: f.department }); }
      else setMsg({ tone: 'danger', text: r.skipped[0]?.reason ?? 'Not added' });
      qc.invalidateQueries({ queryKey: ['corp', orgId] });
    },
    onError: (e) => setMsg({ tone: 'danger', text: e instanceof ApiError ? e.message : 'Could not add' }),
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); setMsg(null); m.mutate(); }}>
      <Field label="Employee ID" htmlFor="ecode" required><Input id="ecode" value={f.employeeCode} onChange={set('employeeCode')} required /></Field>
      <Field label="Full name" htmlFor="ename" required><Input id="ename" value={f.name} onChange={set('name')} required /></Field>
      <Field label="Work email" htmlFor="eemail" required><Input id="eemail" type="email" value={f.workEmail} onChange={set('workEmail')} required /></Field>
      <Field label="Department" htmlFor="edept"><Input id="edept" value={f.department} onChange={set('department')} /></Field>
      <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
        <Button type="submit" loading={m.isPending}><UserPlus className="h-4 w-4" /> Add employee</Button>
        {msg && <span className={msg.tone === 'success' ? 'text-sm text-emerald-700' : 'text-sm text-danger'} role="status">{msg.text}</span>}
      </div>
    </form>
  );
}

function Upload({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const parsed = parseRoster(text);
  const m = useMutation({
    mutationFn: () => api<{ added: number; skipped: Array<{ employeeCode: string; reason: string }> }>(`/corporate/${orgId}/employees/bulk`, { body: { rows: parsed.rows } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['corp', orgId] }); setText(''); },
  });
  return (
    <div className="space-y-3">
      <Field label="Paste rows from a spreadsheet" htmlFor="roster" hint="One employee per line: employee ID, full name, work email, department (optional). Comma or tab separated; a header row is ignored. Up to 500 at a time.">
        <Textarea id="roster" rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={'EMP-101, Asha Patil, asha.patil@company.com, Engineering\nEMP-102, Bala Rao, bala.rao@company.com, Finance'} className="font-mono text-xs" />
      </Field>
      {parsed.problems.length > 0 && <Notice tone="warning">{parsed.problems.slice(0, 5).join(' · ')}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => m.mutate()} disabled={!parsed.rows.length} loading={m.isPending}>Add {parsed.rows.length || ''} employees</Button>
        {m.data && <span className="text-sm" role="status">{m.data.added} added{m.data.skipped.length ? `, ${m.data.skipped.length} skipped` : ''}.</span>}
        {m.error && <span className="text-sm text-danger">{m.error instanceof ApiError ? m.error.message : 'Upload failed'}</span>}
      </div>
      {m.data && m.data.skipped.length > 0 && <ul className="list-disc pl-5 text-xs text-slate-600">{m.data.skipped.slice(0, 20).map((s, i) => <li key={i}>{s.employeeCode}: {s.reason}</li>)}</ul>}
    </div>
  );
}

export default function EmployeeEnrollment() {
  const { org, canOperate } = useCorp();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'ACTIVE' | 'LEFT' | ''>('ACTIVE');
  const [mode, setMode] = useState<'one' | 'bulk'>('one');
  const q = useCorpEmployees(org.id, search, status);
  const update = useMutation({
    mutationFn: (v: { id: string; body: Record<string, string> }) => api<{ freedVouchers: number }>(`/corporate/${org.id}/employees/${v.id}`, { method: 'PATCH', body: v.body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['corp', org.id] }),
  });
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Employees" title="Employee roster" description="Add the people you want to give an HNW membership. Only HR details are kept here: no health information." />
      {canOperate && (
        <Card>
          <CardHeader title="Add employees" action={<Tabs value={mode} onChange={setMode} items={[{ value: 'one', label: 'One person' }, { value: 'bulk', label: 'Paste a list' }]} />} />
          <CardBody>{mode === 'one' ? <AddOne orgId={org.id} /> : <Upload orgId={org.id} />}</CardBody>
        </Card>
      )}
      <Card>
        <CardHeader title="Roster" action={
          <div className="flex flex-wrap gap-2">
            <Input aria-label="Search employees" placeholder="Search name, ID or email" value={search} onChange={(e) => setSearch(e.target.value)} className="w-56" />
            <Select aria-label="Employment status" value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className="w-36"><option value="ACTIVE">Current</option><option value="LEFT">Left</option><option value="">Everyone</option></Select>
          </div>} />
        <CardBody>
          {q.isLoading ? <LoadingBlock rows={5} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.rows.length ? (
            <EmptyState icon={<Users className="h-8 w-8" />} title={search ? 'No one matches' : 'No employees yet'} description="Add employees above, one at a time or by pasting a list." />
          ) : (
            <Table head={['Employee', 'Department', 'HNW card', '']}>
              {q.data!.rows.map((e) => (
                <tr key={e.id}>
                  <Td><p className="font-medium text-navy">{e.name}</p><p className="text-xs text-slate-500">{e.employeeCode} · {e.workEmail}</p></Td>
                  <Td>{e.department ?? '—'}</Td>
                  <Td>{e.status === 'LEFT' ? <Badge tone="neutral">Left {fmtDate(e.leftAt)}</Badge> : e.voucher ? <div className="space-y-0.5"><VoucherBadge status={e.voucher.status} /><p className="text-xs text-slate-500">{e.voucher.plan.name}{e.voucher.redeemedAt ? ` · ${fmtDate(e.voucher.redeemedAt)}` : ''}</p></div> : <Badge tone="neutral">No card yet</Badge>}</Td>
                  <Td className="text-right">{canOperate && e.status === 'ACTIVE' && (
                    <Button size="sm" variant="ghost" onClick={() => { if (confirm(`Mark ${e.name} as having left? An unused code is cancelled; an activated membership stays with them until it ends.`)) update.mutate({ id: e.id, body: { status: 'LEFT' } }); }}>Mark as left</Button>
                  )}{canOperate && e.status === 'LEFT' && <Button size="sm" variant="ghost" onClick={() => update.mutate({ id: e.id, body: { status: 'ACTIVE' } })}>Rejoined</Button>}</Td>
                </tr>
              ))}
            </Table>
          )}
          {update.data && update.data.freedVouchers > 0 && <p className="mt-3 text-sm text-slate-600" role="status">{update.data.freedVouchers} unused card returned to your pool.</p>}
        </CardBody>
      </Card>
      <p className="text-xs text-slate-500">When someone leaves, their unused code stops working and the card goes back to your pool. A membership they already activated stays with them until its end date, so their care isn’t interrupted.</p>
    </div>
  );
}
