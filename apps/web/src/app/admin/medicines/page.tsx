'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { Badge, Button, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Notice, PageHeader, Select, Table, Td, Textarea } from '@hnw/ui';
import { DRUG_SCHEDULES, DRUG_SCHEDULE_LABEL, MEDICINE_CATEGORIES, MEDICINE_FORMS, MEDICINE_FORM_LABEL, type DrugSchedule, type MedicineForm } from '@hnw/validation';
import { api } from '@/lib/api';
import { formatINR } from '@/lib/format';
import { useCan } from '@/components/admin-ui';
import { ScheduleBadge } from '@/components/pharmacy-ui';

type Med = { id: string; name: string; genericName: string; strength: string; form: MedicineForm; packSize: string; manufacturer: string; schedule: DrugSchedule; category: string; mrpPaise: number; description: string | null; active: boolean; isDemo: boolean; pharmacies: number };

function MedForm({ med, onDone }: { med?: Med; onDone: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ name: med?.name ?? '', genericName: med?.genericName ?? '', strength: med?.strength ?? '', form: med?.form ?? 'TABLET', packSize: med?.packSize ?? '', manufacturer: med?.manufacturer ?? '', schedule: med?.schedule ?? 'OTC', category: med?.category ?? MEDICINE_CATEGORIES[0], mrp: med ? String(med.mrpPaise / 100) : '', description: med?.description ?? '', active: med?.active ?? true });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const m = useMutation({
    mutationFn: () => api(med ? `/admin/medicines/${med.id}` : '/admin/medicines', { method: med ? 'PATCH' : 'POST', body: { ...f, mrp: undefined, mrpPaise: Math.round(Number(f.mrp) * 100), description: f.description || undefined } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'medicines'] }); onDone(); },
  });
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Brand name" htmlFor="mn"><Input id="mn" value={f.name} onChange={set('name')} /></Field>
      <Field label="Salt (generic name)" htmlFor="mg"><Input id="mg" value={f.genericName} onChange={set('genericName')} /></Field>
      <Field label="Strength" htmlFor="ms"><Input id="ms" value={f.strength} onChange={set('strength')} placeholder="e.g. 500 mg" /></Field>
      <Field label="Form" htmlFor="mf"><Select id="mf" value={f.form} onChange={set('form')}>{MEDICINE_FORMS.map((x) => <option key={x} value={x}>{MEDICINE_FORM_LABEL[x]}</option>)}</Select></Field>
      <Field label="Pack size" htmlFor="mp"><Input id="mp" value={f.packSize} onChange={set('packSize')} placeholder="e.g. 10 tablets" /></Field>
      <Field label="Manufacturer" htmlFor="mm"><Input id="mm" value={f.manufacturer} onChange={set('manufacturer')} /></Field>
      <Field label="Schedule" htmlFor="msc" hint="X is never sold online"><Select id="msc" value={f.schedule} onChange={set('schedule')}>{DRUG_SCHEDULES.map((x) => <option key={x} value={x}>{DRUG_SCHEDULE_LABEL[x]}</option>)}</Select></Field>
      <Field label="Category" htmlFor="mc"><Select id="mc" value={f.category} onChange={set('category')}>{MEDICINE_CATEGORIES.map((x) => <option key={x}>{x}</option>)}</Select></Field>
      <Field label="MRP (₹)" htmlFor="mr"><Input id="mr" type="number" min={0} step={0.01} value={f.mrp} onChange={set('mrp')} /></Field>
      <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-orange" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Active</label>
      <Field label="Plain-language description" htmlFor="md" className="sm:col-span-2"><Textarea id="md" rows={2} value={f.description} onChange={set('description')} /></Field>
      {m.error && <Notice tone="danger" className="sm:col-span-2">{(m.error as Error).message}</Notice>}
      <div className="sm:col-span-2"><Button variant="accent" loading={m.isPending} onClick={() => m.mutate()}>Save medicine</Button></div>
    </div>
  );
}

export default function AdminMedicines() {
  const edit = useCan('pharmacy.manage');
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const [open, setOpen] = useState<Med | 'new' | null>(null);
  const r = useQuery({ queryKey: ['admin', 'medicines', term], queryFn: () => api<{ total: number; items: Med[] }>(`/admin/medicines?q=${encodeURIComponent(term)}`) });
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Pharmacy" title="Medicine catalogue" description="The master list pharmacies pick from. Each pharmacy sets its own price and stock. Changing a medicine to Schedule X removes it from online sale everywhere." actions={edit && <Button variant="accent" onClick={() => setOpen('new')}><Plus className="h-4 w-4" /> Add medicine</Button>} />
      <form onSubmit={(e) => { e.preventDefault(); setTerm(q); }} className="flex max-w-xl gap-2"><Input aria-label="Search" placeholder="Brand or salt" value={q} onChange={(e) => setQ(e.target.value)} /><Button type="submit" variant="secondary"><Search className="h-4 w-4" /> Search</Button></form>
      {r.isLoading ? <LoadingBlock rows={6} /> : r.error ? <ErrorState error={r.error} /> : !r.data!.items.length ? <EmptyState title="No medicines" /> : (
        <>
          <p className="text-sm text-slate-600">{r.data!.total} medicines</p>
          <Table head={['Medicine', 'Salt', 'Schedule', 'Category', 'MRP', 'Pharmacies', '']}>
            {r.data!.items.map((m) => (
              <tr key={m.id}>
                <Td><span className="font-medium text-navy">{m.name} {m.strength}</span><p className="text-xs text-slate-500">{MEDICINE_FORM_LABEL[m.form]} · {m.packSize} · {m.manufacturer}</p>{!m.active && <Badge tone="neutral">Inactive</Badge>}</Td>
                <Td className="text-sm">{m.genericName}</Td>
                <Td><ScheduleBadge schedule={m.schedule} /></Td>
                <Td className="text-sm">{m.category}</Td>
                <Td className="whitespace-nowrap">{formatINR(m.mrpPaise)}</Td>
                <Td>{m.pharmacies}</Td>
                <Td>{edit && <Button size="sm" variant="ghost" onClick={() => setOpen(m)}>Edit</Button>}</Td>
              </tr>
            ))}
          </Table>
        </>
      )}
      <Notice tone="info">Sample catalogue: every brand and manufacturer here is fictional. A real catalogue should come from a licensed drug database.</Notice>
      <Modal open={!!open} onClose={() => setOpen(null)} title={open === 'new' ? 'Add medicine' : 'Edit medicine'}>{open && <MedForm med={open === 'new' ? undefined : open} onDone={() => setOpen(null)} />}</Modal>
    </div>
  );
}
