'use client';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, ShieldCheck } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, EmptyState, Field, Input, LoadingBlock, Notice, PageHeader, Select, cn } from '@hnw/ui';
import { RECORD_KIND_LABEL } from '@hnw/validation';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { useVault } from '@/lib/labs';

interface Doc { id: string; fullName: string; specialty: string | null; qualifications: string | null; org: { displayName: string; city: string }; isDemo: boolean }

function Form() {
  const sp = useSearchParams();
  const router = useRouter();
  const qc = useQueryClient();
  const vault = useVault();
  const [search, setSearch] = useState('');
  const docs = useQuery({ queryKey: ['records', 'doctors', search], queryFn: () => api<Doc[]>(`/records/doctors${search ? `?q=${encodeURIComponent(search)}` : ''}`) });
  const [doc, setDoc] = useState('');
  const [ids, setIds] = useState<string[]>(sp.get('record') ? [sp.get('record')!] : []);
  const [days, setDays] = useState('14');
  const [purpose, setPurpose] = useState('');
  const [consent, setConsent] = useState(false);
  const share = useMutation({ mutationFn: () => api('/records/shares', { body: { professionalId: doc, recordIds: ids, days: Number(days), purpose, consent } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['records'] }); router.push('/diagnostics/records/consent-history?shared=1'); } });
  const chosen = docs.data?.find((d) => d.id === doc);
  const ready = doc && ids.length && purpose.trim().length >= 3 && consent;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader title="1. Choose a doctor" description="Verified doctors on HNW" />
        <CardBody className="space-y-3">
          <div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" /><Input aria-label="Search doctors" className="pl-9" placeholder="Doctor’s name" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
          <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
            {docs.isLoading ? <LoadingBlock rows={3} /> : (docs.data ?? []).map((d) => (
              <button key={d.id} type="button" onClick={() => setDoc(d.id)} aria-pressed={doc === d.id} className={cn('w-full rounded-2xl p-3 text-left ring-1 transition', doc === d.id ? 'bg-orange-50 ring-orange-300' : 'bg-white ring-navy-100 hover:bg-soft')}>
                <span className="block font-semibold text-navy">{d.fullName}</span>
                <span className="text-xs text-slate-500">{d.specialty ?? d.qualifications} · {d.org.displayName}, {d.org.city}</span>
              </button>
            ))}
          </div>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="2. Choose records" />
        <CardBody className="max-h-96 space-y-2 overflow-y-auto">
          {vault.isLoading ? <LoadingBlock rows={3} /> : !(vault.data ?? []).length ? <EmptyState title="No records yet" /> : vault.data!.map((r) => (
            <label key={r.id} className="flex cursor-pointer items-start gap-3 rounded-2xl p-3 ring-1 ring-navy-100 hover:bg-soft">
              <input type="checkbox" className="mt-1 h-4 w-4 accent-orange" checked={ids.includes(r.id)} onChange={(e) => setIds((x) => (e.target.checked ? [...x, r.id] : x.filter((i) => i !== r.id)))} />
              <span><span className="block font-medium text-navy">{r.title}</span><span className="text-xs text-slate-500">{RECORD_KIND_LABEL[r.kind]} · {fmtDate(r.recordDate)}</span></span>
            </label>
          ))}
        </CardBody>
      </Card>
      <Card className="lg:col-span-2">
        <CardHeader title="3. How long and why" />
        <CardBody className="grid gap-4 sm:grid-cols-[180px_1fr]">
          <Field label="Access for" htmlFor="days"><Select id="days" value={days} onChange={(e) => setDays(e.target.value)}>{[1, 3, 7, 14, 30, 90].map((d) => <option key={d} value={d}>{d} day{d > 1 ? 's' : ''}</option>)}</Select></Field>
          <Field label="Purpose" htmlFor="pur" required><Input id="pur" placeholder="e.g. Review of my sugar results" value={purpose} onChange={(e) => setPurpose(e.target.value)} /></Field>
          <label className="flex items-start gap-2 text-sm text-navy sm:col-span-2"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-orange" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> I allow {chosen?.fullName ?? 'this doctor'} to view the {ids.length} selected record{ids.length === 1 ? '' : 's'} for {days} days for this purpose. I can remove access at any time.</label>
          {share.error && <Notice tone="danger" className="sm:col-span-2">{(share.error as Error).message}</Notice>}
          <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2">
            <p className="flex items-center gap-1.5 text-xs text-slate-500"><ShieldCheck className="h-4 w-4" /> Every view is logged and shown to you. Records are never shared with advertisers, sellers or financial companies.</p>
            <Button variant="accent" disabled={!ready || share.isPending} onClick={() => share.mutate()}>Share records</Button>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
export default function ShareRecords() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <PageHeader eyebrow="Medical records" title="Share with a doctor" description="Give one doctor time-limited access to the records you choose." />
      <Suspense fallback={<LoadingBlock rows={6} />}><RequireAuth>{() => <Form />}</RequireAuth></Suspense>
    </div>
  );
}
