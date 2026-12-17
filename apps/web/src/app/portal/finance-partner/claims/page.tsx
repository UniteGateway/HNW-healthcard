'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileHeart } from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Notice, Select, Table, Td, Textarea } from '@hnw/ui';
import { CLAIM_STATUSES, CLAIM_STATUS_LABEL, canMoveClaim, type ClaimStatus } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { FinHeader, useFinOrg } from '@/components/finance-partner-ui';
import { STATUS_TONE, Timeline, inr, toPaise, type HistoryItem } from '@/components/wealth-ui';

interface Claim { id: string; code: string; type: string; status: ClaimStatus; claimedPaise: number; approvedPaise: number | null; history: HistoryItem[]; createdAt: string; clockFrom: string; hospitalName: string; admissionDate: string; dischargeDate?: string; reason: string; holder?: string; overdue: boolean; policy: { policyNumber: string; sumInsuredPaise: number } }

function Update({ c, onClose }: { c: Claim; onClose: () => void }) {
  const { org } = useFinOrg();
  const qc = useQueryClient();
  const next = CLAIM_STATUSES.filter((s) => canMoveClaim(c.status, s));
  const [f, setF] = useState<{ status: string; approved: string; reference: string; note: string }>({ status: next[0] ?? '', approved: String(c.claimedPaise / 100), reference: '', note: '' });
  const m = useMutation({ mutationFn: () => api(`/orgs/${org.id}/finance/claims/${c.id}`, { method: 'POST', body: { status: f.status, approvedPaise: ['APPROVED', 'PARTIALLY_APPROVED'].includes(f.status) ? toPaise(f.approved) : undefined, reference: f.reference, note: f.note } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['fin', org.id] }); onClose(); } });
  return (
    <Modal open onClose={onClose} title={`Claim ${c.code}`} footer={next.length ? <Button variant="accent" loading={m.isPending} onClick={() => m.mutate()}>Save decision</Button> : undefined}>
      <div className="space-y-4 text-sm">
        <dl className="grid grid-cols-2 gap-2 rounded-2xl bg-soft p-3">
          <div><dt className="text-xs text-slate-500">Policyholder</dt><dd className="font-medium">{c.holder ?? '—'}</dd></div>
          <div><dt className="text-xs text-slate-500">Policy</dt><dd className="font-medium">{c.policy.policyNumber} · cover {inr(c.policy.sumInsuredPaise)}</dd></div>
          <div><dt className="text-xs text-slate-500">Hospital</dt><dd className="font-medium">{c.hospitalName}</dd></div>
          <div><dt className="text-xs text-slate-500">Admitted</dt><dd className="font-medium">{fmtDate(c.admissionDate)}{c.dischargeDate ? ` – ${fmtDate(c.dischargeDate)}` : ''}</dd></div>
          <div className="col-span-2"><dt className="text-xs text-slate-500">Reason given</dt><dd>{c.reason}</dd></div>
        </dl>
        <Timeline items={c.history} labels={CLAIM_STATUS_LABEL} />
        {next.length > 0 ? <div className="space-y-3 border-t border-navy-50 pt-3">
          <Field label="Next step" htmlFor="cs"><Select id="cs" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{next.map((s) => <option key={s} value={s}>{CLAIM_STATUS_LABEL[s]}</option>)}</Select></Field>
          {['APPROVED', 'PARTIALLY_APPROVED'].includes(f.status) && <Field label="Approved amount (₹)" htmlFor="ca" hint={`Claimed ${inr(c.claimedPaise)}. Less than this must be “Partly approved” with reasons.`}><Input id="ca" inputMode="numeric" value={f.approved} onChange={(e) => setF({ ...f, approved: e.target.value })} /></Field>}
          {f.status === 'SETTLED' && <Field label="Payment reference (UTR)" htmlFor="cr"><Input id="cr" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></Field>}
          <Field label="Message to the policyholder" htmlFor="cn" hint="Required when asking for documents, partly approving or rejecting."><Textarea id="cn" rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
          {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
        </div> : <p className="text-slate-500">This claim is closed.</p>}
      </div>
    </Modal>
  );
}

export default function FinClaims() {
  const { org } = useFinOrg();
  const q = useQuery({ queryKey: ['fin', org.id, 'claims'], queryFn: () => api<Claim[]>(`/orgs/${org.id}/finance/claims`) });
  const [open, setOpen] = useState<Claim | null>(null);
  return (
    <div>
      <FinHeader title="Claims" description="Claims reported by policyholders on policies issued through HNW. Decide within 30 days of the last document; the member sees every step." />
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} /> : !q.data!.length ? <EmptyState icon={<FileHeart className="h-8 w-8" />} title="No claims" /> : (
        <Card><Table head={['Claim', 'Policyholder', 'Hospital', 'Claimed', 'Approved', 'Status', '']}>
          {q.data!.map((c) => (
            <tr key={c.id}>
              <Td className="font-mono text-xs">{c.code}<span className="block font-sans text-slate-500">{fmtDate(c.createdAt)} · {c.type === 'CASHLESS' ? 'cashless' : 'reimbursement'}</span></Td>
              <Td className="font-medium">{c.holder ?? '—'}</Td>
              <Td>{c.hospitalName}</Td>
              <Td className="tabular-nums">{inr(c.claimedPaise)}</Td>
              <Td className="tabular-nums">{c.approvedPaise != null ? inr(c.approvedPaise) : '—'}</Td>
              <Td><Badge tone={STATUS_TONE[c.status]}>{CLAIM_STATUS_LABEL[c.status]}</Badge>{c.overdue && <Badge tone="danger" className="ml-1">Overdue</Badge>}</Td>
              <Td><Button size="sm" variant="secondary" onClick={() => setOpen(c)}>Open</Button></Td>
            </tr>
          ))}
        </Table></Card>
      )}
      {open && <Update c={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
