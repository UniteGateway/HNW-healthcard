'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Tags } from 'lucide-react';
import { Badge, Button, Card, CardBody, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, Notice, Select, Textarea } from '@hnw/ui';
import { KIND_CATEGORIES, PRODUCT_SUBTYPES, RISK_LEVELS, RISK_LABEL, SUBTYPE_LABEL, WORK_LABEL, WORK_TYPES, productProblems, subtypeCategory, type PartnerKind, type ProductInput, type ProductSubtype } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { FinHeader, useFinOrg } from '@/components/finance-partner-ui';
import { STATUS_TONE, keyFacts, type Product } from '@/components/wealth-ui';

const rupees = (p?: number) => (p == null ? '' : String(p / 100));
const percent = (b?: number) => (b == null ? '' : String(b / 100));
const toP = (s: string) => (s.trim() === '' ? undefined : Math.round(Number(s) * 100));
const toI = (s: string) => (s.trim() === '' ? undefined : Math.round(Number(s)));
const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);

function ProductForm({ kind, product, onClose }: { kind: PartnerKind; product?: Product; onClose: () => void }) {
  const { org } = useFinOrg();
  const qc = useQueryClient();
  const subs = KIND_CATEGORIES[kind].flatMap((c) => PRODUCT_SUBTYPES[c]) as ProductSubtype[];
  const d = product?.details;
  const [f, setF] = useState({
    subtype: (product?.subtype ?? subs[0]) as ProductSubtype, name: product?.name ?? '', summary: product?.summary ?? '', features: d?.features.join('\n') ?? '', exclusions: d?.exclusions.join('\n') ?? '',
    minAmount: rupees(d?.minAmountPaise), maxAmount: rupees(d?.maxAmountPaise), minRate: percent(d?.minRateBps), maxRate: percent(d?.maxRateBps), minTenure: d?.minTenureMonths?.toString() ?? '', maxTenure: d?.maxTenureMonths?.toString() ?? '', fee: percent(d?.processingFeeBps),
    minAge: String(d?.minAge ?? 21), maxAge: String(d?.maxAge ?? 65), minIncome: rupees(d?.minMonthlyIncomePaise), work: d?.employmentTypes ?? [],
    premium: rupees(d?.premiumFromPaise), sums: d?.sumInsuredOptionsPaise.map((x) => x / 100).join(', ') ?? '', waiting: d?.waitingPeriodMonths?.toString() ?? '',
    risk: d?.riskLevel ?? '', lockIn: d?.lockInMonths?.toString() ?? '', sessionFee: rupees(d?.sessionFeePaise), sessionMinutes: d?.sessionMinutes?.toString() ?? '',
  });
  const cat = subtypeCategory(f.subtype);
  const body: ProductInput = {
    subtype: f.subtype, name: f.name, summary: f.summary, features: lines(f.features), exclusions: lines(f.exclusions),
    minAmountPaise: toP(f.minAmount), maxAmountPaise: toP(f.maxAmount), minRateBps: toP(f.minRate), maxRateBps: toP(f.maxRate), minTenureMonths: toI(f.minTenure), maxTenureMonths: toI(f.maxTenure), processingFeeBps: toP(f.fee),
    minAge: Number(f.minAge) || 18, maxAge: Number(f.maxAge) || 65, minMonthlyIncomePaise: toP(f.minIncome), employmentTypes: f.work as ProductInput['employmentTypes'],
    premiumFromPaise: toP(f.premium), sumInsuredOptionsPaise: f.sums.split(',').map((x) => Number(x.trim())).filter((x) => x > 0).map((x) => Math.round(x * 100)), waitingPeriodMonths: toI(f.waiting),
    riskLevel: (f.risk || undefined) as ProductInput['riskLevel'], lockInMonths: toI(f.lockIn), sessionFeePaise: toP(f.sessionFee), sessionMinutes: toI(f.sessionMinutes),
  };
  const problems = productProblems(body, kind);
  const m = useMutation({ mutationFn: () => api(product ? `/orgs/${org.id}/finance/products/${product.id}` : `/orgs/${org.id}/finance/products`, { method: product ? 'PUT' : 'POST', body }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['fin', org.id] }); onClose(); } });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const n = (k: keyof typeof f, label: string) => <Field key={k} label={label} htmlFor={`p-${k}`}><Input id={`p-${k}`} inputMode="decimal" value={f[k] as string} onChange={set(k)} /></Field>;
  return (
    <Modal open onClose={onClose} title={product ? 'Edit product' : 'New product'} footer={<Button variant="accent" loading={m.isPending} onClick={() => m.mutate()}>Save as draft</Button>}>
      <div className="max-h-[70vh] space-y-4 overflow-y-auto pr-1">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Type" htmlFor="p-sub"><Select id="p-sub" value={f.subtype} onChange={set('subtype')}>{subs.map((s) => <option key={s} value={s}>{SUBTYPE_LABEL[s]}</option>)}</Select></Field>
          <Field label="Name" htmlFor="p-name"><Input id="p-name" value={f.name} onChange={set('name')} /></Field>
        </div>
        <Field label="Summary" htmlFor="p-sum"><Textarea id="p-sum" rows={2} value={f.summary} onChange={set('summary')} /></Field>
        {(cat === 'LOAN' || cat === 'CARD') && <div className="grid gap-3 sm:grid-cols-4">{n('minRate', 'Min APR %')}{n('maxRate', 'Max APR %')}{cat === 'LOAN' && <>{n('fee', 'Processing fee %')}{n('minAmount', 'Min amount ₹')}{n('maxAmount', 'Max amount ₹')}{n('minTenure', 'Min months')}{n('maxTenure', 'Max months')}</>}{n('minIncome', 'Min income ₹/month')}</div>}
        {cat === 'INSURANCE' && <div className="grid gap-3 sm:grid-cols-3">{n('premium', 'Premium from ₹/year')}<Field label="Sum insured options ₹ (comma separated)" htmlFor="p-sums" className="sm:col-span-2"><Input id="p-sums" value={f.sums} onChange={set('sums')} placeholder="500000, 1000000" /></Field>{n('waiting', 'Pre-existing waiting (months)')}</div>}
        {cat === 'INVESTMENT' && <div className="grid gap-3 sm:grid-cols-4"><Field label="Riskometer" htmlFor="p-risk"><Select id="p-risk" value={f.risk} onChange={set('risk')}><option value="">Choose</option>{RISK_LEVELS.map((r) => <option key={r} value={r}>{RISK_LABEL[r]}</option>)}</Select></Field>{n('minRate', 'Min rate % (deposits)')}{n('maxRate', 'Max rate %')}{n('lockIn', 'Lock-in months')}{n('minAmount', 'Minimum ₹')}</div>}
        {cat === 'ADVISORY' && <div className="grid gap-3 sm:grid-cols-2">{n('sessionFee', 'Session fee ₹')}{n('sessionMinutes', 'Length (minutes)')}</div>}
        <div className="grid gap-3 sm:grid-cols-2">{n('minAge', 'Minimum age')}{n('maxAge', 'Maximum age')}</div>
        {cat !== 'ADVISORY' && <fieldset><legend className="mb-1 text-sm font-medium text-navy">Who can apply (none = anyone)</legend><div className="flex flex-wrap gap-2">{WORK_TYPES.map((w) => <label key={w} className="flex items-center gap-1.5 rounded-full px-3 py-1 text-sm ring-1 ring-navy-100"><input type="checkbox" checked={f.work.includes(w)} onChange={(e) => setF({ ...f, work: e.target.checked ? [...f.work, w] : f.work.filter((x) => x !== w) })} /> {WORK_LABEL[w]}</label>)}</div></fieldset>}
        <Field label="Features (one per line)" htmlFor="p-feat"><Textarea id="p-feat" rows={3} value={f.features} onChange={set('features')} /></Field>
        {cat === 'INSURANCE' && <Field label="Main exclusions (one per line)" htmlFor="p-exc"><Textarea id="p-exc" rows={3} value={f.exclusions} onChange={set('exclusions')} /></Field>}
        {problems.length > 0 && <Notice tone="warning" title="Fix before submitting for review"><ul className="list-disc pl-4">{problems.map((p) => <li key={p}>{p}</li>)}</ul></Notice>}
        {m.error && <Notice tone="danger">{(m.error as ApiError).message}</Notice>}
      </div>
    </Modal>
  );
}

export default function FinOffers() {
  const { org, canAdmin } = useFinOrg();
  const qc = useQueryClient();
  const prof = useQuery({ queryKey: ['fin', org.id, 'profile'], queryFn: () => api<{ profile: { kind: PartnerKind } | null }>(`/orgs/${org.id}/finance/profile`) });
  const q = useQuery({ queryKey: ['fin', org.id, 'products'], queryFn: () => api<Product[]>(`/orgs/${org.id}/finance/products`) });
  const act = useMutation({ mutationFn: ({ id, action }: { id: string; action: 'SUBMIT' | 'PAUSE' | 'RESUME' }) => api(`/orgs/${org.id}/finance/products/${id}/action`, { method: 'POST', body: { action } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['fin', org.id] }) });
  const [edit, setEdit] = useState<Product | 'new' | null>(null);
  const kind = prof.data?.profile?.kind;
  return (
    <div>
      <FinHeader title="Products & offers" description="Draft a product, submit it, and HNW checks the disclosures before members can see it. Editing a live product sends it back for review."
        actions={canAdmin && kind && <Button variant="accent" onClick={() => setEdit('new')}><Plus className="h-4 w-4" /> New product</Button>} />
      {act.error && <Notice tone="danger" className="mb-4">{(act.error as ApiError).message}</Notice>}
      {!kind && !prof.isLoading && <Notice tone="warning" className="mb-4">Complete your regulatory profile under Verification first.</Notice>}
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} /> : !q.data!.length ? <EmptyState icon={<Tags className="h-8 w-8" />} title="No products yet" /> : (
        <div className="grid gap-4 md:grid-cols-2">
          {q.data!.map((p) => (
            <Card key={p.id}><CardBody className="space-y-3">
              <div className="flex flex-wrap items-center gap-2"><Badge tone={STATUS_TONE[p.status]}>{p.status === 'PENDING_REVIEW' ? 'With HNW for review' : p.status.toLowerCase()}</Badge><Badge tone="gold">{SUBTYPE_LABEL[p.subtype]}</Badge>{p.isDemo && <Badge tone="neutral">Sample</Badge>}</div>
              <div><p className="text-lg font-semibold text-navy">{p.name}</p><p className="text-sm text-slate-600">{p.summary}</p></div>
              <dl className="grid grid-cols-2 gap-2 rounded-2xl bg-soft p-3 text-sm">{keyFacts(p).map(([k, v]) => <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd className="font-semibold text-navy">{v}</dd></div>)}</dl>
              {p.reviewNote && <p className="rounded-xl bg-orange-50 p-2 text-sm"><span className="font-medium">HNW: </span>{p.reviewNote}</p>}
              {canAdmin && <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" onClick={() => setEdit(p)}><Pencil className="h-4 w-4" /> Edit</Button>
                {['DRAFT', 'REJECTED'].includes(p.status) && <Button size="sm" variant="accent" loading={act.isPending && act.variables?.id === p.id} onClick={() => act.mutate({ id: p.id, action: 'SUBMIT' })}>Submit for review</Button>}
                {p.status === 'LIVE' && <Button size="sm" variant="ghost" onClick={() => act.mutate({ id: p.id, action: 'PAUSE' })}>Pause</Button>}
                {p.status === 'PAUSED' && <Button size="sm" variant="ghost" onClick={() => act.mutate({ id: p.id, action: 'RESUME' })}>Resume</Button>}
              </div>}
            </CardBody></Card>
          ))}
        </div>
      )}
      {edit && kind && <ProductForm kind={kind} product={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </div>
  );
}
