'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CreditCard } from 'lucide-react';
import { Button, Card, CardBody, EmptyState, ErrorState, Field, LoadingBlock, Modal, PageHeader, Select, Table, Td, Tabs } from '@hnw/ui';
import { api, ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { useCorpEmployees, useCorpVouchers, type IssuedCode, type Voucher } from '@/lib/corporate';
import { CodeReveal, useCorp, VoucherBadge } from '@/components/corporate-ui';

type View = 'AVAILABLE' | 'ASSIGNED' | 'REDEEMED' | 'ALL';

function AssignModal({ voucher, onClose, onIssued }: { voucher: Voucher | null; onClose: () => void; onIssued: (c: IssuedCode) => void }) {
  const { org } = useCorp();
  const qc = useQueryClient();
  const emps = useCorpEmployees(voucher ? org.id : null, '', 'ACTIVE');
  const [employeeId, setEmployeeId] = useState('');
  const m = useMutation({
    mutationFn: () => api<IssuedCode>(`/corporate/${org.id}/vouchers/${voucher!.id}/assign`, { body: { employeeId } }),
    onSuccess: (c) => { qc.invalidateQueries({ queryKey: ['corp', org.id] }); setEmployeeId(''); onIssued(c); },
  });
  if (!voucher) return null;
  const free = (emps.data?.rows ?? []).filter((e) => !e.voucher || e.voucher.status === 'AVAILABLE');
  return (
    <Modal open onClose={onClose} title={`Assign ${voucher.plan.name} card`} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={!employeeId} loading={m.isPending} onClick={() => m.mutate()}>Assign and show code</Button></>}>
      <div className="space-y-3 text-sm">
        {emps.isLoading ? <LoadingBlock rows={2} /> : free.length === 0 ? (
          <p>Everyone on your roster already has a card. <Link href="/portal/corporate/employee-enrollment" className="font-semibold text-orange-600 underline">Add employees</Link></p>
        ) : (
          <Field label="Employee" htmlFor="emp" hint="Only current employees without a card are listed."><Select id="emp" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}><option value="">Choose…</option>{free.map((e) => <option key={e.id} value={e.id}>{e.name} · {e.employeeCode}{e.department ? ` · ${e.department}` : ''}</option>)}</Select></Field>
        )}
        {m.error && <p className="text-danger" role="alert">{m.error instanceof ApiError ? m.error.message : 'Could not assign'}</p>}
        <p className="text-xs text-slate-500">You’ll see a one-time activation code to send to the employee. They activate it with their own HNW account.</p>
      </div>
    </Modal>
  );
}

export default function CardAllocation() {
  const { org, canOperate } = useCorp();
  const qc = useQueryClient();
  const [view, setView] = useState<View>('AVAILABLE');
  const all = useCorpVouchers(org.id);
  const [assigning, setAssigning] = useState<Voucher | null>(null);
  const [issued, setIssued] = useState<IssuedCode | null>(null);
  const act = useMutation({
    mutationFn: (v: { id: string; action: 'reissue' | 'recall' }) => api<IssuedCode | { ok: true }>(`/corporate/${org.id}/vouchers/${v.id}/${v.action}`, { method: 'POST' }),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ['corp', org.id] }); if ('code' in r) setIssued(r); },
  });
  const rows = (all.data ?? []).filter((v) => v.purpose === 'EMPLOYEE' || v.status === 'AVAILABLE');
  const shown = view === 'ALL' ? rows : rows.filter((v) => v.status === view);
  const count = (s: View) => rows.filter((v) => s === 'ALL' || v.status === s).length;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Assign cards" title="Card allocation" description="Give each employee one of the memberships you bought. They receive a code and activate it with their own HNW account." />
      <Tabs value={view} onChange={setView} items={[
        { value: 'AVAILABLE', label: 'Ready to assign', count: count('AVAILABLE') },
        { value: 'ASSIGNED', label: 'Waiting for activation', count: count('ASSIGNED') },
        { value: 'REDEEMED', label: 'Activated', count: count('REDEEMED') },
        { value: 'ALL', label: 'All', count: count('ALL') },
      ]} />
      <Card><CardBody>
        {all.isLoading ? <LoadingBlock rows={6} /> : all.error ? <ErrorState error={all.error} onRetry={() => all.refetch()} /> : shown.length === 0 ? (
          <EmptyState icon={<CreditCard className="h-8 w-8" />} title={view === 'AVAILABLE' ? 'No cards ready to assign' : 'Nothing here yet'} description={view === 'AVAILABLE' ? 'Buy memberships to assign them to employees.' : undefined}
            action={view === 'AVAILABLE' ? <Link href="/portal/corporate/bulk-purchase" className="text-sm font-semibold text-orange-600 hover:underline">Buy memberships</Link> : undefined} />
        ) : (
          <Table head={['Card', 'Given to', 'Status', 'Expires if unused', '']}>
            {shown.map((v) => (
              <tr key={v.id}>
                <Td><p className="font-medium text-navy">{v.plan.name}</p><p className="font-mono text-xs text-slate-500">{v.reference}</p></Td>
                <Td>{v.employee ? <><p>{v.employee.name}</p><p className="text-xs text-slate-500">{v.employee.employeeCode}{v.employee.department ? ` · ${v.employee.department}` : ''}</p></> : <span className="text-slate-400">—</span>}</Td>
                <Td><VoucherBadge status={v.status} />{v.status === 'ASSIGNED' && v.codeLast4 && <p className="mt-0.5 text-xs text-slate-500">Code ends {v.codeLast4} · sent {fmtDate(v.codeIssuedAt)}</p>}{v.status === 'REDEEMED' && <p className="mt-0.5 text-xs text-slate-500">{fmtDate(v.redeemedAt)}</p>}</Td>
                <Td>{v.status === 'AVAILABLE' || v.status === 'ASSIGNED' ? fmtDate(v.expiresAt) : '—'}</Td>
                <Td className="whitespace-nowrap text-right">{canOperate && v.status === 'AVAILABLE' && <Button size="sm" onClick={() => setAssigning(v)}>Assign</Button>}
                  {canOperate && v.status === 'ASSIGNED' && <>
                    <Button size="sm" variant="secondary" onClick={() => act.mutate({ id: v.id, action: 'reissue' })}>New code</Button>{' '}
                    <Button size="sm" variant="ghost" onClick={() => { if (confirm('Take this card back? The code stops working and the card returns to your pool.')) act.mutate({ id: v.id, action: 'recall' }); }}>Take back</Button>
                  </>}</Td>
              </tr>
            ))}
          </Table>
        )}
        {act.error && <p className="mt-3 text-sm text-danger" role="alert">{act.error instanceof ApiError ? act.error.message : 'Action failed'}</p>}
      </CardBody></Card>
      <AssignModal voucher={assigning} onClose={() => setAssigning(null)} onIssued={(c) => { setAssigning(null); setIssued(c); }} />
      <CodeReveal issued={issued} onClose={() => setIssued(null)} />
    </div>
  );
}
