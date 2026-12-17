'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Notice, Stat, Table, Td } from '@hnw/ui';
import { POLICY_KIND_LABEL } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { FinHeader, useFinOrg } from '@/components/finance-partner-ui';
import { inr, inrShort, toPaise } from '@/components/wealth-ui';

interface Pol { id: string; kind: keyof typeof POLICY_KIND_LABEL; status: string; startDate: string; endDate: string; policyNumber: string; planName?: string; holder: string; sumInsuredPaise: number; premiumPaise: number; renewalInDays: number; claims: number; openClaims: number }

function Renew({ p }: { p: Pol }) {
  const { org } = useFinOrg();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const next = new Date(new Date(p.endDate).getTime() + 365 * 86400000).toISOString().slice(0, 10);
  const [f, setF] = useState({ reference: '', amount: String(p.premiumPaise / 100), endDate: next });
  const m = useMutation({ mutationFn: () => api(`/orgs/${org.id}/finance/policies/${p.id}/renew`, { method: 'POST', body: { reference: f.reference, amountPaise: toPaise(f.amount), endDate: f.endDate } }), onSuccess: () => { setOpen(false); qc.invalidateQueries({ queryKey: ['fin', org.id] }); } });
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>Record renewal</Button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Renew ${p.policyNumber}`} footer={<Button variant="accent" loading={m.isPending} onClick={() => m.mutate()}>Save renewal</Button>}>
        <div className="space-y-3">
          <p className="text-sm text-slate-600">Record only once the premium has been received.</p>
          <Field label="Premium receipt reference" htmlFor="rr"><Input id="rr" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></Field>
          <Field label="Premium received (₹)" htmlFor="ra"><Input id="ra" inputMode="numeric" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
          <Field label="New end date" htmlFor="re"><Input id="re" type="date" value={f.endDate} onChange={(e) => setF({ ...f, endDate: e.target.value })} /></Field>
          {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
        </div>
      </Modal>
    </>
  );
}

export default function FinPolicies() {
  const { org, canAdmin } = useFinOrg();
  const q = useQuery({ queryKey: ['fin', org.id, 'policies'], queryFn: () => api<Pol[]>(`/orgs/${org.id}/finance/policies`) });
  const ps = q.data ?? [];
  return (
    <div>
      <FinHeader title="Insurance administration" description="Policies issued through HNW. Members see these in their policy vault and get a reminder 30 days before renewal." />
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} /> : !ps.length ? <EmptyState icon={<ShieldCheck className="h-8 w-8" />} title="No policies issued through HNW yet" /> : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat label="Active policies" value={ps.filter((p) => p.renewalInDays >= 0).length} />
            <Stat label="Renewals due in 30 days" value={ps.filter((p) => p.renewalInDays >= 0 && p.renewalInDays <= 30).length} tone={ps.some((p) => p.renewalInDays >= 0 && p.renewalInDays <= 30) ? 'alert' : undefined} />
            <Stat label="Total cover" value={inrShort(ps.reduce((s, p) => s + p.sumInsuredPaise, 0))} />
          </div>
          <Card><Table head={['Policy', 'Holder', 'Type', 'Cover', 'Premium', 'Renews', 'Claims', '']}>
            {ps.map((p) => (
              <tr key={p.id}>
                <Td className="font-mono text-xs">{p.policyNumber}<span className="block font-sans text-slate-500">{p.planName}</span></Td>
                <Td className="font-medium">{p.holder}</Td>
                <Td>{POLICY_KIND_LABEL[p.kind]}</Td>
                <Td className="tabular-nums">{inrShort(p.sumInsuredPaise)}</Td>
                <Td className="tabular-nums">{inr(p.premiumPaise)}</Td>
                <Td>{fmtDate(p.endDate)}{p.renewalInDays < 0 ? <Badge tone="danger" className="ml-2">Lapsed</Badge> : p.renewalInDays <= 30 ? <Badge tone="warning" className="ml-2">{p.renewalInDays} days</Badge> : null}</Td>
                <Td className="tabular-nums">{p.claims}{p.openClaims ? <span className="block text-xs text-orange-700">{p.openClaims} open</span> : null}</Td>
                <Td>{canAdmin && <Renew p={p} />}</Td>
              </tr>
            ))}
          </Table></Card>
        </div>
      )}
    </div>
  );
}
