'use client';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, Field, Input, Notice, PageHeader, Select, Textarea } from '@hnw/ui';
import {
  BedType, DEFAULT_CANCELLATION_POLICIES, EquipmentClass, KIND_LABELS, ORG_ALLOWED_KINDS, PricingUnit, UNIT_LABELS,
  canEnableB2C, describePolicy, resourceRequiredCredentials, CREDENTIAL_LABELS, type ResourceKind, type StaffRole,
} from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { humanize } from '@/lib/format';
import { useOrg } from '../../org-context';

interface PriceRow { unit: keyof typeof PricingUnit; rupees: string; minUnits: string; procedureName: string; gstRateBps: string }
const OT_CLASSES = ['MAJOR', 'MINOR', 'MODULAR', 'HYBRID', 'DAYCARE'];

export default function NewListing() {
  const { org } = useOrg();
  const router = useRouter();
  const kinds = ORG_ALLOWED_KINDS[org.type];
  const [kind, setKind] = useState<ResourceKind>(kinds[0]);
  const [f, setF] = useState({ title: '', description: '', specialties: '', capacity: '1', professionalId: '', advancePct: '30', policy: 'MODERATE' as keyof typeof DEFAULT_CANCELLATION_POLICIES, b2c: false });
  const [attrs, setAttrs] = useState<Record<string, unknown>>({});
  const [prices, setPrices] = useState<PriceRow[]>([{ unit: 'HOUR', rupees: '', minUnits: '1', procedureName: '', gstRateBps: '0' }]);
  const pros = useQuery({ queryKey: ['pros', org.id], queryFn: () => api<Array<{ id: string; fullName: string; role: StaffRole; verificationStatus: string }>>(`/orgs/${org.id}/professionals`), enabled: kind === 'STAFF_PROFESSIONAL' });
  const pro = pros.data?.find((p) => p.id === f.professionalId);
  const effectiveAttrs = useMemo(() => ({ ...attrs, ...(pro ? { staffRole: pro.role } : {}) }), [attrs, pro]);
  const b2cAllowed = canEnableB2C(kind, effectiveAttrs as never);
  const requiredDocs = resourceRequiredCredentials(kind, effectiveAttrs as never);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const setA = (k: string, v: unknown) => setAttrs((a) => ({ ...a, [k]: v }));

  const m = useMutation({
    mutationFn: () =>
      api<{ id: string }>(`/orgs/${org.id}/resources`, {
        method: 'POST',
        body: {
          kind, title: f.title, description: f.description,
          specialties: f.specialties.split(',').map((s) => s.trim()).filter(Boolean),
          capacity: Number(f.capacity),
          professionalId: kind === 'STAFF_PROFESSIONAL' ? f.professionalId || undefined : undefined,
          attributes: effectiveAttrs,
          b2cEnabled: b2cAllowed && f.b2c,
          advanceBps: Math.round(Number(f.advancePct) * 100),
          cancellationTiers: DEFAULT_CANCELLATION_POLICIES[f.policy].tiers,
          pricing: prices.map((p) => ({ unit: p.unit, ratePaise: Math.round(Number(p.rupees) * 100), minUnits: Number(p.minUnits) || 1, procedureName: p.procedureName || undefined, gstRateBps: Number(p.gstRateBps) || 0 })),
        },
      }),
    onSuccess: (r) => router.push(`/partner/${org.id}/listings/${r.id}`),
  });
  const issues = m.error instanceof ApiError ? m.error.body.issues : undefined;

  return (
    <div>
      <PageHeader eyebrow="New listing" title="List capacity on HNW" description="Listings start as drafts. Add availability and documents, then submit for HNW review." />
      <form className="grid gap-6 xl:grid-cols-[1fr_320px]" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Basics" />
            <CardBody className="grid gap-4 sm:grid-cols-2">
              <Field label="What are you listing?" htmlFor="kind" required className="sm:col-span-2">
                <Select id="kind" value={kind} onChange={(e) => { setKind(e.target.value as ResourceKind); setAttrs({}); setF((x) => ({ ...x, capacity: '1', b2c: false })); }}>{kinds.map((k) => <option key={k} value={k}>{KIND_LABELS[k]}</option>)}</Select>
              </Field>
              <Field label="Title" htmlFor="title" required className="sm:col-span-2"><Input id="title" value={f.title} onChange={set('title')} required minLength={3} /></Field>
              <Field label="Description" htmlFor="desc" className="sm:col-span-2"><Textarea id="desc" rows={3} value={f.description} onChange={set('description')} /></Field>
              <Field label="Specialties" htmlFor="spec" hint="Comma separated, e.g. Orthopaedics, Cardiology"><Input id="spec" value={f.specialties} onChange={set('specialties')} /></Field>
              <Field label="Capacity (units)" htmlFor="cap" hint={kind === 'OT_SUITE' ? 'List each theatre separately' : kind === 'BED_POOL' ? 'Number of beds in this pool' : kind === 'LAB_TEST_CAPACITY' ? 'Parallel slots per window' : undefined}>
                <Input id="cap" type="number" min={1} value={f.capacity} onChange={set('capacity')} disabled={kind === 'OT_SUITE' || kind === 'STAFF_PROFESSIONAL'} />
              </Field>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Clinical & technical details" />
            <CardBody className="grid gap-4 sm:grid-cols-2">
              {kind === 'STAFF_PROFESSIONAL' && (
                <Field label="Professional" htmlFor="pro" required className="sm:col-span-2" hint="Add professionals and their registrations first">
                  <Select id="pro" value={f.professionalId} onChange={set('professionalId')} required>
                    <option value="">Select…</option>
                    {pros.data?.map((p) => <option key={p.id} value={p.id}>{p.fullName} — {humanize(p.role)} ({humanize(p.verificationStatus).toLowerCase()})</option>)}
                  </Select>
                </Field>
              )}
              {kind === 'OT_SUITE' && (
                <>
                  <Field label="Theatre class" htmlFor="otc"><Select id="otc" value={(attrs.otClass as string) ?? ''} onChange={(e) => setA('otClass', e.target.value || undefined)}><option value="">—</option>{OT_CLASSES.map((c) => <option key={c} value={c}>{humanize(c)}</option>)}</Select></Field>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!attrs.laminarFlow} onChange={(e) => setA('laminarFlow', e.target.checked)} /> Laminar air flow</label>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!attrs.hasCArm} onChange={(e) => setA('hasCArm', e.target.checked)} /> C-arm available (needs AERB licence)</label>
                </>
              )}
              {kind === 'BED_POOL' && (
                <>
                  <Field label="Bed category" htmlFor="bt" required><Select id="bt" value={(attrs.bedType as string) ?? ''} onChange={(e) => setA('bedType', e.target.value || undefined)} required><option value="">Select…</option>{Object.values(BedType).map((b) => <option key={b} value={b}>{humanize(b)}</option>)}</Select></Field>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!attrs.ventilatorSupported} onChange={(e) => setA('ventilatorSupported', e.target.checked)} /> Ventilator support</label>
                </>
              )}
              {(kind === 'EQUIPMENT_TIME' || kind === 'EQUIPMENT_RENTAL') && (
                <>
                  <Field label="Equipment class" htmlFor="ec" required><Select id="ec" value={(attrs.equipmentClass as string) ?? ''} onChange={(e) => setA('equipmentClass', e.target.value || undefined)} required><option value="">Select…</option>{Object.values(EquipmentClass).map((c) => <option key={c} value={c}>{humanize(c)}</option>)}</Select></Field>
                  <Field label="Make / model" htmlFor="em"><Input id="em" value={(attrs.equipmentModel as string) ?? ''} onChange={(e) => setA('equipmentModel', e.target.value)} /></Field>
                </>
              )}
              {kind === 'LAB_TEST_CAPACITY' && (
                <>
                  <Field label="Tests offered" htmlFor="tests" hint="Comma separated" className="sm:col-span-2"><Input id="tests" onChange={(e) => setA('tests', e.target.value.split(',').map((s) => s.trim()).filter(Boolean))} /></Field>
                  <Field label="Turnaround (hours)" htmlFor="tat"><Input id="tat" type="number" min={1} onChange={(e) => setA('turnaroundHours', Number(e.target.value) || undefined)} /></Field>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!attrs.homeCollection} onChange={(e) => setA('homeCollection', e.target.checked)} /> Home sample collection</label>
                  <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={!!attrs.requiresClinicalOrder} onChange={(e) => setA('requiresClinicalOrder', e.target.checked)} /> Requires a doctor&apos;s order (e.g. imaging)</label>
                </>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Pricing" description="Hourly, daily, monthly or per-procedure. Amounts in rupees, excluding GST." action={<Button type="button" size="sm" variant="secondary" onClick={() => setPrices((p) => [...p, { unit: 'DAY', rupees: '', minUnits: '1', procedureName: '', gstRateBps: '0' }])}><Plus className="h-4 w-4" /> Add rate</Button>} />
            <CardBody className="space-y-3">
              {prices.map((p, i) => {
                const upd = (k: keyof PriceRow, v: string) => setPrices((ps) => ps.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
                return (
                  <div key={i} className="grid items-end gap-3 sm:grid-cols-[120px_1fr_90px_1fr_90px_auto]">
                    <Field label="Unit" htmlFor={`u${i}`}><Select id={`u${i}`} value={p.unit} onChange={(e) => upd('unit', e.target.value)}>{Object.values(PricingUnit).map((u) => <option key={u} value={u}>{UNIT_LABELS[u]}</option>)}</Select></Field>
                    <Field label="Rate (₹)" htmlFor={`r${i}`}><Input id={`r${i}`} type="number" min={0} step="0.01" value={p.rupees} onChange={(e) => upd('rupees', e.target.value)} required /></Field>
                    <Field label="Min units" htmlFor={`m${i}`}><Input id={`m${i}`} type="number" min={1} value={p.minUnits} onChange={(e) => upd('minUnits', e.target.value)} /></Field>
                    <Field label="Procedure name" htmlFor={`p${i}`}><Input id={`p${i}`} value={p.procedureName} onChange={(e) => upd('procedureName', e.target.value)} disabled={p.unit !== 'PROCEDURE'} /></Field>
                    <Field label="GST %" htmlFor={`g${i}`}><Select id={`g${i}`} value={p.gstRateBps} onChange={(e) => upd('gstRateBps', e.target.value)}><option value="0">0 (exempt)</option><option value="500">5</option><option value="1200">12</option><option value="1800">18</option></Select></Field>
                    <Button type="button" variant="ghost" size="sm" aria-label="Remove rate" disabled={prices.length === 1} onClick={() => setPrices((ps) => ps.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                );
              })}
              <p className="text-xs text-slate-500">Healthcare services by clinical establishments are generally GST-exempt; equipment rental is usually taxable. Confirm rates with your tax adviser.</p>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Booking terms" />
            <CardBody className="grid gap-4 sm:grid-cols-2">
              <Field label="Advance payment (%)" htmlFor="adv" hint="Collected after both parties sign the agreement"><Input id="adv" type="number" min={0} max={100} value={f.advancePct} onChange={set('advancePct')} /></Field>
              <Field label="Cancellation policy" htmlFor="pol"><Select id="pol" value={f.policy} onChange={(e) => setF((x) => ({ ...x, policy: e.target.value as typeof f.policy }))}>{Object.entries(DEFAULT_CANCELLATION_POLICIES).map(([k, p]) => <option key={k} value={k}>{p.name}</option>)}</Select></Field>
              <ul className="list-disc pl-5 text-xs text-slate-600 sm:col-span-2">{describePolicy(DEFAULT_CANCELLATION_POLICIES[f.policy]).map((l) => <li key={l}>{l}</li>)}<li>Provider cancellations always refund 100%.</li></ul>
              <label className="flex items-start gap-2 text-sm sm:col-span-2">
                <input type="checkbox" className="mt-1" checked={b2cAllowed && f.b2c} disabled={!b2cAllowed} onChange={(e) => setF((x) => ({ ...x, b2c: e.target.checked }))} />
                <span>Accept requests from HNW members (B2C)<span className="block text-xs text-slate-500">{b2cAllowed ? 'Members can request this listing; you still approve every request.' : 'Not available for this listing type: operation theatres, clinical equipment time and hospital-only clinical staff are B2B only.'}</span></span>
              </label>
            </CardBody>
          </Card>
          {issues && <Notice tone="danger" title="Please fix the following">{issues.map((i) => <div key={i.path + i.message}>{i.path}: {i.message}</div>)}</Notice>}
          {m.error && !issues && <Notice tone="danger">{(m.error as Error).message}</Notice>}
          <Button type="submit" loading={m.isPending}>Save draft</Button>
        </div>
        <aside className="space-y-4">
          <Card className="p-5">
            <h3 className="font-semibold text-navy">Documents this listing will need</h3>
            {requiredDocs.length ? <ul className="mt-2 list-disc pl-5 text-sm text-slate-700">{requiredDocs.map((d) => <li key={d}>{CREDENTIAL_LABELS[d]}</li>)}</ul> : <p className="mt-2 text-sm text-slate-600">Covered by your organisation&apos;s licences.</p>}
          </Card>
          <Notice title="Governance">Each booking also carries a checklist of governance attestations — clinical governance, staffing, equipment readiness and infection control — completed by both parties before approval.</Notice>
        </aside>
      </form>
    </div>
  );
}
