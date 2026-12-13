'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FlaskConical, Pencil, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Notice, PageHeader, Select, Table, Td, Textarea } from '@hnw/ui';
import { IMAGING_MODALITIES, LAB_CATEGORIES, LAB_CATEGORY_LABEL, MODALITY_LABEL, SAMPLE_TYPES, labTestSchema, type ImagingModality, type LabCategory, type SampleType } from '@hnw/validation';
import { api } from '@/lib/api';
import { formatINR, humanize } from '@/lib/format';
import type { LabParam, LabTest } from '@/lib/labs';
import { useOrg } from '../../org-context';
import { LabTabs } from '../lab-tabs';

interface Draft { id?: string; code: string; name: string; category: LabCategory; modality: ImagingModality | ''; sampleType: SampleType; requiresPrescription: boolean; homeCollection: boolean; fastingHours: string; preparation: string; turnaroundHours: string; price: string; active: boolean; parameters: Array<{ key: string; name: string; unit: string; low: string; high: string }> }
const blank: Draft = { code: '', name: '', category: 'PATHOLOGY', modality: '', sampleType: 'BLOOD', requiresPrescription: false, homeCollection: true, fastingHours: '0', preparation: '', turnaroundHours: '24', price: '', active: true, parameters: [] };
const toDraft = (t: LabTest): Draft => ({ id: t.id, code: t.code, name: t.name, category: t.category, modality: t.modality ?? '', sampleType: t.sampleType, requiresPrescription: t.requiresPrescription, homeCollection: t.homeCollection, fastingHours: String(t.fastingHours), preparation: t.preparation ?? '', turnaroundHours: String(t.turnaroundHours), price: String(t.pricePaise / 100), active: t.active, parameters: t.parameters.map((p: LabParam) => ({ key: p.key, name: p.name, unit: p.unit ?? '', low: p.low?.toString() ?? '', high: p.high?.toString() ?? '' })) });
const num = (s: string) => (s.trim() === '' ? undefined : Number(s));

export default function LabCatalogue() {
  const { org, canAdmin } = useOrg();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['lab', org.id, 'tests'], queryFn: () => api<LabTest[]>(`/orgs/${org.id}/lab/tests`) });
  const [d, setD] = useState<Draft | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (draft: Draft) => {
      const body = { code: draft.code, name: draft.name, category: draft.category, modality: draft.modality || null, sampleType: draft.sampleType, requiresPrescription: draft.requiresPrescription, homeCollection: draft.homeCollection, fastingHours: draft.fastingHours, preparation: draft.preparation || undefined, turnaroundHours: draft.turnaroundHours, pricePaise: Math.round(Number(draft.price) * 100), active: draft.active, parameters: draft.parameters.map((p) => ({ key: p.key, name: p.name, unit: p.unit || undefined, low: num(p.low), high: num(p.high) })) };
      const v = labTestSchema.safeParse(body);
      if (!v.success) throw new Error(v.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
      return api(draft.id ? `/orgs/${org.id}/lab/tests/${draft.id}` : `/orgs/${org.id}/lab/tests`, { method: draft.id ? 'PATCH' : 'POST', body });
    },
    onSuccess: () => { setD(null); qc.invalidateQueries({ queryKey: ['lab', org.id] }); },
    onError: (e: Error) => setErr(e.message),
  });
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((s) => (s ? { ...s, [k]: v } : s));
  const scan = !!d && (d.category === 'IMAGING' || !!d.modality);
  return (
    <div>
      <PageHeader eyebrow="Laboratory" title="Test catalogue" description="Prices members see, preparation instructions and reference ranges used to flag results." actions={canAdmin && <Button onClick={() => { setErr(null); setD(blank); }}><Plus className="h-4 w-4" /> Add test</Button>} />
      <LabTabs orgId={org.id} />
      {!canAdmin && <Notice tone="info" title="View only" className="mb-4">Only lab administrators can change the catalogue.</Notice>}
      {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.length ? <EmptyState icon={<FlaskConical className="h-8 w-8" />} title="No tests yet" description="Add your first test so members can book it." /> : (
        <Table head={['Test', 'Type', 'Price', 'Report in', 'Booked', '']}>
          {q.data!.map((t) => (
            <tr key={t.id} className={t.active ? '' : 'opacity-60'}>
              <Td><p className="font-medium text-navy">{t.name}</p><p className="font-mono text-xs text-slate-500">{t.code}</p></Td>
              <Td><div className="flex flex-wrap gap-1"><Badge tone="neutral">{t.modality ? MODALITY_LABEL[t.modality] : LAB_CATEGORY_LABEL[t.category]}</Badge>{t.needsPrescription && <Badge tone="warning">Prescription</Badge>}{t.homeCollection && <Badge tone="info">Home</Badge>}{t.benefitCode && <Badge tone="gold">Benefit</Badge>}{!t.active && <Badge tone="neutral">Hidden</Badge>}</div></Td>
              <Td>{formatINR(t.pricePaise)}</Td>
              <Td>{t.turnaroundHours} h</Td>
              <Td>{t.bookings ?? 0}</Td>
              <Td>{canAdmin && <Button size="sm" variant="ghost" aria-label={`Edit ${t.name}`} onClick={() => { setErr(null); setD(toDraft(t)); }}><Pencil className="h-4 w-4" /></Button>}</Td>
            </tr>
          ))}
        </Table>
      )}
      <Modal open={!!d} onClose={() => setD(null)} title={d?.id ? 'Edit test' : 'Add test'} footer={<><Button variant="ghost" onClick={() => setD(null)}>Cancel</Button><Button disabled={save.isPending} onClick={() => d && save.mutate(d)}>Save</Button></>}>
        {d && (
          <div className="grid max-h-[65vh] gap-3 overflow-y-auto pr-1 sm:grid-cols-2">
            {err && <Notice tone="danger" title="Check the form" className="sm:col-span-2">{err}</Notice>}
            <Field label="Name" htmlFor="tn" required><Input id="tn" value={d.name} onChange={(e) => set('name', e.target.value)} /></Field>
            <Field label="Code" htmlFor="tc" required hint="Capitals, e.g. CBC"><Input id="tc" value={d.code} disabled={!!d.id} onChange={(e) => set('code', e.target.value.toUpperCase())} /></Field>
            <Field label="Category" htmlFor="tcat"><Select id="tcat" value={d.category} onChange={(e) => set('category', e.target.value as LabCategory)}>{LAB_CATEGORIES.map((c) => <option key={c} value={c}>{LAB_CATEGORY_LABEL[c]}</option>)}</Select></Field>
            <Field label="Scan type" htmlFor="tmod"><Select id="tmod" value={d.modality} onChange={(e) => { const m = e.target.value as ImagingModality | ''; setD((s) => s && ({ ...s, modality: m, ...(m ? { sampleType: 'NONE', homeCollection: false, category: 'IMAGING' as LabCategory } : {}) })); }}><option value="">Not a scan</option>{IMAGING_MODALITIES.map((m) => <option key={m} value={m}>{MODALITY_LABEL[m]}</option>)}</Select></Field>
            <Field label="Sample" htmlFor="ts"><Select id="ts" value={d.sampleType} disabled={!!d.modality} onChange={(e) => set('sampleType', e.target.value as SampleType)}>{SAMPLE_TYPES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}</Select></Field>
            <Field label="Price (₹)" htmlFor="tp" required><Input id="tp" inputMode="decimal" value={d.price} onChange={(e) => set('price', e.target.value)} /></Field>
            <Field label="Report within (hours)" htmlFor="tt"><Input id="tt" inputMode="numeric" value={d.turnaroundHours} onChange={(e) => set('turnaroundHours', e.target.value)} /></Field>
            <Field label="Fasting (hours)" htmlFor="tf"><Input id="tf" inputMode="numeric" value={d.fastingHours} onChange={(e) => set('fastingHours', e.target.value)} /></Field>
            <Field label="Preparation for the member" htmlFor="tprep" className="sm:col-span-2"><Textarea id="tprep" rows={2} value={d.preparation} onChange={(e) => set('preparation', e.target.value)} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={d.requiresPrescription || scan} disabled={scan} onChange={(e) => set('requiresPrescription', e.target.checked)} /> Needs a prescription{scan && ' (always for scans)'}</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={d.homeCollection && !scan} disabled={scan} onChange={(e) => set('homeCollection', e.target.checked)} /> Home collection available</label>
            <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={d.active} onChange={(e) => set('active', e.target.checked)} /> Visible to members</label>
            <div className="sm:col-span-2">
              <p className="mb-2 text-sm font-semibold text-navy">Result values and reference ranges</p>
              {d.parameters.map((p, i) => (
                <div key={i} className="mb-2 grid grid-cols-[1fr_1.5fr_0.8fr_0.7fr_0.7fr_auto] gap-1.5">
                  {(['key', 'name', 'unit', 'low', 'high'] as const).map((k) => <Input key={k} aria-label={`${k} ${i + 1}`} placeholder={k === 'key' ? 'key' : k === 'name' ? 'Name' : k === 'unit' ? 'Unit' : k === 'low' ? 'Low' : 'High'} value={p[k]} onChange={(e) => setD((s) => s && ({ ...s, parameters: s.parameters.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)) }))} className="h-9" />)}
                  <Button size="sm" variant="ghost" aria-label="Remove value" onClick={() => setD((s) => s && ({ ...s, parameters: s.parameters.filter((_, j) => j !== i) }))}><Trash2 className="h-4 w-4" /></Button>
                </div>
              ))}
              <Button size="sm" variant="secondary" onClick={() => setD((s) => s && ({ ...s, parameters: [...s.parameters, { key: '', name: '', unit: '', low: '', high: '' }] }))}><Plus className="h-4 w-4" /> Add value</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
