'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { Badge, Button, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Notice, PageHeader, Select, Table, Td } from '@hnw/ui';
import { MEDICINE_CATEGORIES } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDate, formatINR } from '@/lib/format';
import { pct } from '@/lib/pharmacy';
import { useOrg } from '../../org-context';
import { PharmacyTabs } from '../shared';

type Rule = { id: string; name: string; percentBps: number; appliesTo: 'ALL' | 'OTC' | 'CATEGORY'; category: string | null; minOrderPaise: number; startsAt: string | null; endsAt: string | null; active: boolean };
const SCOPE = { ALL: 'All medicines', OTC: 'Non-prescription only', CATEGORY: 'One category' };

function RuleForm({ orgId, rule, onDone }: { orgId: string; rule?: Rule; onDone: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ name: rule?.name ?? '', percent: String((rule?.percentBps ?? 1000) / 100), appliesTo: rule?.appliesTo ?? 'OTC', category: rule?.category ?? MEDICINE_CATEGORIES[0], minOrder: String((rule?.minOrderPaise ?? 0) / 100), endsAt: rule?.endsAt?.slice(0, 10) ?? '', active: rule?.active ?? true });
  const m = useMutation({
    mutationFn: () => api(rule ? `/orgs/${orgId}/pharmacy/discounts/${rule.id}` : `/orgs/${orgId}/pharmacy/discounts`, { method: rule ? 'PATCH' : 'POST', body: { name: f.name, percentBps: Math.round(Number(f.percent) * 100), appliesTo: f.appliesTo, category: f.appliesTo === 'CATEGORY' ? f.category : undefined, minOrderPaise: Math.round(Number(f.minOrder || 0) * 100), endsAt: f.endsAt || undefined, active: f.active } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['pharmacy-ws', orgId, 'discounts'] }); onDone(); },
  });
  return (
    <div className="grid gap-3">
      <Field label="Offer name" htmlFor="dn"><Input id="dn" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Monsoon wellness" /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Discount %" htmlFor="dp" hint="1% to 50%"><Input id="dp" type="number" min={1} max={50} step={0.5} value={f.percent} onChange={(e) => setF({ ...f, percent: e.target.value })} /></Field>
        <Field label="Minimum order (₹)" htmlFor="dm"><Input id="dm" type="number" min={0} value={f.minOrder} onChange={(e) => setF({ ...f, minOrder: e.target.value })} /></Field>
        <Field label="Applies to" htmlFor="da"><Select id="da" value={f.appliesTo} onChange={(e) => setF({ ...f, appliesTo: e.target.value as Rule['appliesTo'] })}>{Object.entries(SCOPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        {f.appliesTo === 'CATEGORY' ? <Field label="Category" htmlFor="dc"><Select id="dc" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{MEDICINE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select></Field> : <div />}
        <Field label="Ends on" htmlFor="de" hint="Optional"><Input id="de" type="date" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></Field>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-orange" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Active</label>
      {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
      <Button variant="accent" disabled={f.name.trim().length < 3} loading={m.isPending} onClick={() => m.mutate()}>Save offer</Button>
    </div>
  );
}

export default function Discounts() {
  const { org, canAdmin } = useOrg();
  const [edit, setEdit] = useState<Rule | 'new' | null>(null);
  const q = useQuery({ queryKey: ['pharmacy-ws', org.id, 'discounts'], queryFn: () => api<Rule[]>(`/orgs/${org.id}/pharmacy/discounts`) });
  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Pharmacy" title="Discount rules" description="Your own offers. The single best offer applies to each medicine; offers never stack and the price never goes above MRP. You fund your discounts — HNW’s commission is on the discounted amount." actions={canAdmin && <Button variant="accent" onClick={() => setEdit('new')}><Plus className="h-4 w-4" /> New offer</Button>} />
      <PharmacyTabs orgId={org.id} />
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} /> : !q.data!.length ? <EmptyState title="No offers" description="Offers you create appear on your pharmacy page and apply in members’ carts." /> : (
        <Table head={['Offer', 'Discount', 'Applies to', 'Minimum', 'Ends', 'Status', '']}>
          {q.data!.map((r) => (
            <tr key={r.id}>
              <Td className="font-medium text-navy">{r.name}</Td>
              <Td>{pct(r.percentBps)}</Td>
              <Td>{r.appliesTo === 'CATEGORY' ? r.category : SCOPE[r.appliesTo]}</Td>
              <Td>{r.minOrderPaise ? formatINR(r.minOrderPaise) : '—'}</Td>
              <Td>{r.endsAt ? fmtDate(r.endsAt) : 'No end'}</Td>
              <Td>{r.active ? <Badge tone="success">Active</Badge> : <Badge tone="neutral">Off</Badge>}</Td>
              <Td>{canAdmin && <Button size="sm" variant="ghost" onClick={() => setEdit(r)}>Edit</Button>}</Td>
            </tr>
          ))}
        </Table>
      )}
      <Notice tone="info">Prescription medicines can be discounted only under “All medicines”. Don’t advertise prescription medicines.</Notice>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit === 'new' ? 'New offer' : 'Edit offer'}>{edit && <RuleForm orgId={org.id} rule={edit === 'new' ? undefined : edit} onDone={() => setEdit(null)} />}</Modal>
    </div>
  );
}
