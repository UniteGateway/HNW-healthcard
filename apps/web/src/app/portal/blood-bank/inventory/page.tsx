'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Notice, Select, Table, Td } from '@hnw/ui';
import { BLOOD_COMPONENT_LABEL, BLOOD_COMPONENTS, BLOOD_GROUP_LABEL, UNIT_STATUS_LABEL } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import type { Unit } from '@/lib/blood';
import { GROUP_ORDER, GroupChip, UnitBadge, useBb } from '@/components/blood-ui';

export default function Inventory() {
  const { org, canOperate } = useBb();
  const qc = useQueryClient();
  const [f, setF] = useState({ status: 'AVAILABLE', group: '', component: '', search: '' });
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as Array<[string, string]>).toString();
  const q = useQuery({ queryKey: ['bb', org.id, 'units', qs], queryFn: () => api<Unit[]>(`/blood-bank/${org.id}/units?${qs}`) });
  const [target, setTarget] = useState<Unit | null>(null);
  const [reason, setReason] = useState('');
  const discard = useMutation({ mutationFn: () => api(`/blood-bank/${org.id}/units/${target!.id}/discard`, { method: 'POST', body: { reason } }), onSuccess: () => { setTarget(null); setReason(''); qc.invalidateQueries({ queryKey: ['bb', org.id] }); } });
  const soon = (u: Unit) => new Date(u.expiresAt).getTime() - Date.now() < 3 * 86400_000;
  return (
    <div className="space-y-6">
      <header><h1 className="text-2xl font-semibold text-navy">Inventory</h1><p className="text-sm text-slate-600">Every unit, from quarantine to issue. Units are created when you record a donation, and become available when tests clear.</p></header>
      <Card className="grid gap-3 p-4 sm:grid-cols-4">
        <Field label="Status" htmlFor="st"><Select id="st" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="">All</option>{Object.entries(UNIT_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <Field label="Group" htmlFor="gr"><Select id="gr" value={f.group} onChange={(e) => setF({ ...f, group: e.target.value })}><option value="">All</option>{GROUP_ORDER.map((g) => <option key={g} value={g}>{BLOOD_GROUP_LABEL[g]}</option>)}</Select></Field>
        <Field label="Component" htmlFor="co"><Select id="co" value={f.component} onChange={(e) => setF({ ...f, component: e.target.value })}><option value="">All</option>{BLOOD_COMPONENTS.map((c) => <option key={c} value={c}>{BLOOD_COMPONENT_LABEL[c]}</option>)}</Select></Field>
        <Field label="Unit number" htmlFor="se"><Input id="se" value={f.search} onChange={(e) => setF({ ...f, search: e.target.value })} placeholder="Search" /></Field>
      </Card>
      {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} /> : !q.data!.length ? <EmptyState title="No units match" description="Change the filters, or record a donation from the donor calendar." /> : (
        <Card>
          <p className="px-5 pt-4 text-sm text-slate-500">{q.data!.length} unit{q.data!.length === 1 ? '' : 's'}{q.data!.length >= 300 ? ' (first 300)' : ''} · sorted by earliest expiry</p>
          <Table head={['Unit', 'Group', 'Component', 'Collected', 'Expires', 'Status', '']}>
            {q.data!.map((u) => (
              <tr key={u.id}>
                <Td className="font-mono text-xs">{u.unitNumber}{u.isDemo && <Badge tone="gold" className="ml-2">Sample</Badge>}</Td>
                <Td>{u.bloodGroup ? <GroupChip group={u.bloodGroup} size="sm" /> : <span className="text-xs text-slate-500">Untyped</span>}</Td>
                <Td>{BLOOD_COMPONENT_LABEL[u.component]} <span className="text-xs text-slate-500">{u.volumeMl} ml</span></Td>
                <Td>{fmtDate(u.collectedAt)}</Td>
                <Td className={soon(u) && u.status === 'AVAILABLE' ? 'font-semibold text-orange-700' : ''}>{fmtDateTime(u.expiresAt)}</Td>
                <Td><UnitBadge status={u.status} />{u.request && <span className="block font-mono text-[11px] text-slate-500">{u.request}</span>}{u.discardReason && <span className="block text-[11px] text-slate-500">{u.discardReason}</span>}</Td>
                <Td>{canOperate && (u.status === 'AVAILABLE' || u.status === 'QUARANTINE') && <Button size="sm" variant="ghost" onClick={() => setTarget(u)}>Discard</Button>}</Td>
              </tr>
            ))}
          </Table>
        </Card>
      )}
      <Modal open={!!target} onClose={() => setTarget(null)} title={`Discard unit ${target?.unitNumber ?? ''}`} footer={<><Button variant="secondary" onClick={() => setTarget(null)}>Keep</Button><Button variant="danger" disabled={reason.trim().length < 3 || discard.isPending} onClick={() => discard.mutate()}>Discard unit</Button></>}>
        <div className="space-y-3">
          <p className="text-sm text-slate-600">Discarded units leave stock immediately and are recorded with your reason for audit and bio-medical waste records.</p>
          <Field label="Reason" htmlFor="rs"><Select id="rs" value={reason} onChange={(e) => setReason(e.target.value)}><option value="">Choose</option>{['Bag leak or damage', 'Haemolysed', 'Lipaemic', 'Clots seen', 'Under-collected volume', 'Cold chain broken'].map((r) => <option key={r}>{r}</option>)}</Select></Field>
          {discard.error && <Notice tone="danger">{discard.error instanceof ApiError ? discard.error.message : 'Could not discard'}</Notice>}
        </div>
      </Modal>
    </div>
  );
}
