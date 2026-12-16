'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Clock, Droplet, Search } from 'lucide-react';
import { Badge, Button, Card, CardBody, EmptyState, ErrorState, Field, LoadingBlock, Select, buttonClass } from '@hnw/ui';
import { BLOOD_BANK_CATEGORY_LABEL, BLOOD_COMPONENT_LABEL, BLOOD_COMPONENTS, BLOOD_GROUP_LABEL, type BloodComponent, type BloodGroup } from '@hnw/validation';
import { api } from '@/lib/api';
import { ago, formatINR } from '@/lib/format';
import { useBloodDirectory, type Availability } from '@/lib/blood';
import { BloodSafety, GROUP_ORDER, GroupChip, MemberPage, callLink } from '@/components/blood-ui';

function Inner() {
  const sp = useSearchParams();
  const router = useRouter();
  const [f, setF] = useState({ group: sp.get('group') ?? '', component: sp.get('component') ?? 'PRBC', city: sp.get('city') ?? '' });
  useEffect(() => { setF({ group: sp.get('group') ?? '', component: sp.get('component') ?? 'PRBC', city: sp.get('city') ?? '' }); }, [sp]);
  const dir = useBloodDirectory();
  const qs = `group=${sp.get('group') ?? ''}&component=${sp.get('component') ?? 'PRBC'}${sp.get('city') ? `&city=${encodeURIComponent(sp.get('city')!)}` : ''}`;
  const q = useQuery({ queryKey: ['blood', 'availability', qs], queryFn: () => api<Availability>(`/blood/availability?${qs}`), enabled: !!sp.get('group') });
  return (
    <MemberPage title="Find blood" description="Live stock of tested, in-date units at licensed blood centres. Matching groups follow standard transfusion rules — the blood centre always cross-matches before issuing.">
      <Card><CardBody>
        <form className="grid gap-3 sm:grid-cols-4 sm:items-end" onSubmit={(e) => { e.preventDefault(); router.push(`/blood-bank/availability-search?group=${f.group}&component=${f.component}${f.city ? `&city=${encodeURIComponent(f.city)}` : ''}`); }}>
          <Field label="Patient’s blood group" htmlFor="g"><Select id="g" value={f.group} onChange={(e) => setF({ ...f, group: e.target.value })} required><option value="">Choose</option>{GROUP_ORDER.map((g) => <option key={g} value={g}>{BLOOD_GROUP_LABEL[g]}</option>)}</Select></Field>
          <Field label="What’s needed" htmlFor="c"><Select id="c" value={f.component} onChange={(e) => setF({ ...f, component: e.target.value })}>{BLOOD_COMPONENTS.map((c) => <option key={c} value={c}>{BLOOD_COMPONENT_LABEL[c]}</option>)}</Select></Field>
          <Field label="City" htmlFor="ci"><Select id="ci" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })}><option value="">All cities</option>{(dir.data?.cities ?? []).map((c) => <option key={c.city}>{c.city}</option>)}</Select></Field>
          <Button type="submit" variant="accent" disabled={!f.group}><Search className="h-4 w-4" /> Search</Button>
        </form>
      </CardBody></Card>
      <BloodSafety compact />
      {!sp.get('group') ? <EmptyState icon={<Droplet className="h-8 w-8" />} title="Choose the patient’s blood group" description="We’ll show every licensed centre with matching units, same group first." /> : q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} /> : (
        <>
          <p className="text-sm text-slate-600">For a <strong>{BLOOD_GROUP_LABEL[q.data!.group]}</strong> patient needing <strong>{BLOOD_COMPONENT_LABEL[q.data!.component].toLowerCase()}</strong>, these groups can be used: {q.data!.compatibleGroups.map((g) => BLOOD_GROUP_LABEL[g]).join(', ')}.</p>
          {q.data!.banks.length === 0 ? <EmptyState title="No blood centres here yet" description="Try all cities, or call 104 / your state blood transfusion council helpline." /> : (
            <div className="grid gap-4">
              {q.data!.banks.map((b) => (
                <Card key={b.id}><CardBody className="grid gap-4 md:grid-cols-[1fr_auto] md:items-center">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-semibold text-navy">{b.name}</h2>
                      {b.open24x7 && <Badge tone="success">Issues 24 × 7</Badge>}
                      <Badge>{BLOOD_BANK_CATEGORY_LABEL[b.category as keyof typeof BLOOD_BANK_CATEGORY_LABEL] ?? b.category}</Badge>
                      {b.isDemo && <Badge tone="gold">Sample</Badge>}
                    </div>
                    <p className="text-sm text-slate-600">{b.address} · {callLink(b.helpline)}</p>
                    <div className="flex flex-wrap gap-2">
                      {b.byGroup.map((x) => (
                        <span key={x.group} className="inline-flex items-center gap-1.5 rounded-full bg-slate-50 py-0.5 pl-0.5 pr-3 text-sm ring-1 ring-slate-200"><GroupChip group={x.group as BloodGroup} size="sm" /> <span className="font-semibold tabular-nums">{x.units}</span> unit{x.units === 1 ? '' : 's'}</span>
                      ))}
                    </div>
                    <p className="flex flex-wrap items-center gap-3 text-xs text-slate-500"><span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> Stock updated {ago(b.stockUpdatedAt)}</span><span>Processing charge {b.processingChargesPaise[q.data!.component as BloodComponent] ? `${formatINR(b.processingChargesPaise[q.data!.component as BloodComponent]!)} per unit` : 'free'} · paid at the centre</span></p>
                  </div>
                  <div className="flex flex-col items-start gap-2 md:items-end">
                    <p className="text-3xl font-semibold tabular-nums text-navy">{b.compatible}<span className="ml-1 text-sm font-normal text-slate-500">matching</span></p>
                    <p className="text-xs text-slate-500">{b.exact} same group</p>
                    <Link href={`/blood-bank/request-form?bank=${b.id}&group=${q.data!.group}&component=${q.data!.component}`} className={buttonClass({ variant: b.compatible ? 'accent' : 'secondary', size: 'sm' })}>Request from this centre</Link>
                  </div>
                </CardBody></Card>
              ))}
            </div>
          )}
        </>
      )}
    </MemberPage>
  );
}
export default function AvailabilitySearch() { return <Suspense fallback={<LoadingBlock rows={4} />}><Inner /></Suspense>; }
