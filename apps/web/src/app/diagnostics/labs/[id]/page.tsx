'use client';
import Link from 'next/link';
import Image from 'next/image';
import { use, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Gift, MapPin, Phone, ShoppingBag, Star } from 'lucide-react';
import { Badge, Card, CardBody, CardHeader, ErrorState, LoadingBlock, Tabs, buttonClass } from '@hnw/ui';
import { LAB_CATEGORIES, LAB_CATEGORY_LABEL, slotKindFor, type LabCategory } from '@hnw/validation';
import { api } from '@/lib/api';
import { useMe } from '@/lib/session';
import { formatINR } from '@/lib/format';
import type { LabProfile } from '@/lib/labs';
import { ClinicalNotice, TestRow, labImage } from '@/components/lab-ui';
import { SaveButton } from '@/components/member-ui';

export default function LabProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const me = useMe().data;
  const q = useQuery({ queryKey: ['labs', 'lab', id], queryFn: () => api<LabProfile>(`/labs/${id}`) });
  const [cat, setCat] = useState<LabCategory | 'ALL'>('ALL');
  const [picked, setPicked] = useState<string[]>([]);
  const lab = q.data;
  const tests = useMemo(() => (lab?.tests ?? []).filter((t) => cat === 'ALL' || t.category === cat), [lab, cat]);
  if (q.isLoading) return <div className="mx-auto max-w-6xl p-6"><LoadingBlock rows={8} /></div>;
  if (q.error) return <div className="mx-auto max-w-6xl p-6"><ErrorState error={q.error} onRetry={() => q.refetch()} /></div>;
  const l = lab!;
  const chosen = l.tests.filter((t) => picked.includes(t.id));
  const visit = chosen.length ? slotKindFor(chosen, false) : null;
  const total = chosen.reduce((s, t) => s + t.pricePaise, 0);
  const href = `/diagnostics/book?lab=${l.id}&tests=${picked.join(',')}`;
  const toggle = (tid: string) => setPicked((p) => (p.includes(tid) ? p.filter((x) => x !== tid) : [...p, tid]));
  const cats = LAB_CATEGORIES.filter((c) => l.tests.some((t) => t.category === c));
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 pb-28 sm:px-6">
      <section className="relative isolate overflow-hidden rounded-3xl bg-navy-900 text-white shadow-card">
        <Image src={labImage(l.id)} alt="" fill sizes="(min-width:1024px) 1100px, 100vw" className="-z-10 object-cover opacity-35" priority />
        <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-navy-900 via-navy-900/85 to-navy-900/30" />
        <div className="p-6 sm:p-8">
          <Link href="/diagnostics/labs" className="inline-flex items-center gap-1 text-xs text-white/70 hover:text-white"><ArrowLeft className="h-3.5 w-3.5" /> All labs</Link>
          <div className="mt-3 flex flex-wrap items-center gap-3"><h1 className="text-3xl font-bold tracking-tight">{l.displayName}</h1><SaveButton kind="LAB" refId={l.id} /></div>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-white/80"><MapPin className="h-4 w-4" aria-hidden />{l.addressLine}, {l.city} {l.pincode}</p>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
            <Badge tone="success">Licence verified by HNW</Badge>
            {l.memberBenefit && <Badge tone="gold"><Gift className="mr-1 inline h-3 w-3" />Member health checks</Badge>}
            {l.ratingCount > 0 && <span className="flex items-center gap-1"><Star className="h-4 w-4 fill-gold text-gold" />{l.ratingAvg.toFixed(1)} · {l.ratingCount} ratings</span>}
            <a href={`tel:${l.contactPhone}`} className="flex items-center gap-1 text-white/80 hover:text-white"><Phone className="h-4 w-4" />{l.contactPhone}</a>
          </div>
          {l.description && <p className="mt-4 max-w-2xl text-sm text-white/75">{l.description}</p>}
          <p className="mt-3 text-[11px] text-white/50">Representative photo · not the listed facility</p>
        </div>
      </section>

      <Card>
        <CardHeader title="Tests & scans" description="Add tests to book them together. Scans are booked separately and need a doctor’s prescription where marked." />
        <CardBody className="space-y-4">
          <Tabs value={cat} onChange={setCat} items={[{ value: 'ALL', label: 'All', count: l.tests.length }, ...cats.map((c) => ({ value: c, label: LAB_CATEGORY_LABEL[c], count: l.tests.filter((t) => t.category === c).length }))]} />
          <div className="space-y-2">{tests.map((t) => <TestRow key={t.id} t={t} selected={picked.includes(t.id)} onToggle={() => toggle(t.id)} />)}</div>
        </CardBody>
      </Card>
      <ClinicalNotice />
      <p className="text-xs text-slate-500">Fictional sample lab. Prices are illustrative.</p>

      {chosen.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-navy-100 bg-white/95 backdrop-blur">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-3">
              <ShoppingBag className="h-5 w-5 text-orange" aria-hidden />
              <div>
                <p className="font-semibold text-navy">{chosen.length} test{chosen.length > 1 ? 's' : ''} · {formatINR(total)}</p>
                {visit && 'error' in visit ? <p className="text-xs text-rose-700">{visit.error}</p> : <p className="text-xs text-slate-500">Choose a time and visit type next</p>}
              </div>
            </div>
            {visit && 'error' in visit ? <span className={buttonClass({ variant: 'accent', className: 'pointer-events-none opacity-50' })}>Continue</span> : <Link href={me ? href : `/login?next=${encodeURIComponent(href)}`} className={buttonClass({ variant: 'accent' })}>Continue to booking</Link>}
          </div>
        </div>
      )}
    </div>
  );
}
