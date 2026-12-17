'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Clock, MapPin } from 'lucide-react';
import { Badge, Card, CardBody, EmptyState, ErrorState, Field, Input, LoadingBlock, Select } from '@hnw/ui';
import { BLOOD_BANK_CATEGORIES, BLOOD_BANK_CATEGORY_LABEL, BLOOD_COMPONENT_LABEL, BLOOD_COMPONENTS } from '@hnw/validation';
import { ago, formatINR } from '@/lib/format';
import { useBloodDirectory } from '@/lib/blood';
import { BloodSafety, MemberPage, callLink } from '@/components/blood-ui';

export default function Directory() {
  const [f, setF] = useState({ city: '', category: '', open24x7: false, q: '' });
  const qs = new URLSearchParams({ ...(f.city ? { city: f.city } : {}), ...(f.category ? { category: f.category } : {}), ...(f.open24x7 ? { open24x7: 'true' } : {}), ...(f.q ? { q: f.q } : {}) }).toString();
  const all = useBloodDirectory();
  const d = useBloodDirectory(qs);
  return (
    <MemberPage title="Licensed blood centres" description="Every centre listed holds a blood centre licence and a bio-medical waste authorisation verified by HNW.">
      <Card><CardBody className="grid gap-3 sm:grid-cols-4 sm:items-end">
        <Field label="Search" htmlFor="q"><Input id="q" placeholder="Centre name" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} /></Field>
        <Field label="City" htmlFor="ci"><Select id="ci" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })}><option value="">All cities</option>{(all.data?.cities ?? []).map((c) => <option key={c.city} value={c.city}>{c.city} ({c.banks})</option>)}</Select></Field>
        <Field label="Run by" htmlFor="ca"><Select id="ca" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}><option value="">Any</option>{BLOOD_BANK_CATEGORIES.map((c) => <option key={c} value={c}>{BLOOD_BANK_CATEGORY_LABEL[c]}</option>)}</Select></Field>
        <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-orange" checked={f.open24x7} onChange={(e) => setF({ ...f, open24x7: e.target.checked })} /> Issues blood 24 × 7</label>
      </CardBody></Card>
      <BloodSafety compact />
      {d.isLoading ? <LoadingBlock rows={4} /> : d.error ? <ErrorState error={d.error} /> : d.data!.banks.length === 0 ? <EmptyState icon={<MapPin className="h-8 w-8" />} title="No blood centres match" description="Try another city or clear the filters." /> : (
        <div className="grid gap-4 md:grid-cols-2">
          {d.data!.banks.map((b) => (
            <Card key={b.id}><CardBody className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold text-navy">{b.name}</h2>
                {b.isDemo && <Badge tone="gold">Sample</Badge>}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Badge>{BLOOD_BANK_CATEGORY_LABEL[b.category as keyof typeof BLOOD_BANK_CATEGORY_LABEL] ?? b.category}</Badge>
                {b.open24x7 && <Badge tone="success">Issues 24 × 7</Badge>}
                {b.componentSeparation && <Badge tone="info">Component separation</Badge>}
                {b.apheresis && <Badge tone="info">Platelet apheresis</Badge>}
              </div>
              <p className="flex gap-1.5 text-sm text-slate-600"><MapPin className="mt-0.5 h-4 w-4 shrink-0" /> {b.address}</p>
              <p className="flex gap-1.5 text-sm text-slate-600"><Clock className="mt-0.5 h-4 w-4 shrink-0" /> {b.hours ?? 'Call for hours'}</p>
              <p className="text-sm">{callLink(b.helpline)}</p>
              <details className="text-sm">
                <summary className="cursor-pointer font-medium text-navy">Processing charges</summary>
                <ul className="mt-2 grid grid-cols-2 gap-1 text-slate-600">{BLOOD_COMPONENTS.map((c) => <li key={c}>{BLOOD_COMPONENT_LABEL[c]}: {b.processingChargesPaise[c] ? formatINR(b.processingChargesPaise[c]!) : 'Free'}</li>)}</ul>
                <p className="mt-1 text-xs text-slate-500">Set by the centre under NBTC guidelines and paid at the centre. HNW charges nothing.</p>
              </details>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-navy-50 pt-3 text-sm">
                <span className="text-slate-500"><strong className="text-navy">{b.unitsAvailable}</strong> units in stock · updated {ago(b.stockUpdatedAt)}</span>
                <span className="flex gap-3"><Link href={`/blood-bank/donation-appointment?bank=${b.id}`} className="font-semibold text-orange-600 hover:underline">Donate here</Link><Link href={`/blood-bank/request-form?bank=${b.id}`} className="font-semibold text-orange-600 hover:underline">Request</Link></span>
              </div>
            </CardBody></Card>
          ))}
        </div>
      )}
    </MemberPage>
  );
}
