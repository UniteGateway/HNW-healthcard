'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, MapPin, Search, Video } from 'lucide-react';
import { Badge, Card, EmptyState, ErrorState, Input, LoadingBlock, Select, Stat } from '@hnw/ui';
import { api, qs } from '@/lib/api';
import { humanize } from '@/lib/format';

export interface Network { hospitals: number; labs: number; doctors: number; teleDoctors: number; cities: string[]; plans: number; sample: boolean }
export const useNetwork = () => useQuery({ queryKey: ['site', 'network'], queryFn: () => api<Network>('/site/network') });

/** Live counts from verified records (no targets or projections). */
export function NetworkStats() {
  const n = useNetwork();
  if (!n.data) return null;
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Stat label="Verified hospitals" value={n.data.hospitals} accent="navy" />
      <Stat label="Verified labs" value={n.data.labs} accent="green" />
      <Stat label="Verified doctors" value={n.data.doctors} hint={`${n.data.teleDoctors} also consult online`} accent="orange" />
      <Stat label="Cities" value={n.data.cities.length} hint="With at least one partner" accent="gold" />
    </div>
  );
}

interface Dir { partners: Array<{ id: string; type: string; name: string; city: string; state: string; listings: number; isDemo: boolean; href: string }>; cities: Array<{ city: string; count: number }> }

/** Searchable list of verified partners of one type. */
export function PartnerDirectory({ type, noun }: { type: 'HOSPITAL' | 'DIAGNOSTIC_LAB'; noun: string }) {
  const [text, setText] = useState('');
  const [f, setF] = useState({ q: '', city: '' });
  const q = useQuery({ queryKey: ['directory', type, f], queryFn: () => api<Dir>(`/directory${qs({ type, ...f })}`) });
  return (
    <div className="space-y-5">
      <form className="flex flex-wrap gap-3" onSubmit={(e) => { e.preventDefault(); setF((o) => ({ ...o, q: text.trim() })); }}>
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <Input aria-label={`Search ${noun} by name`} placeholder={`Search ${noun} by name`} value={text} onChange={(e) => setText(e.target.value)} className="pl-9" />
        </div>
        <Select aria-label="City" value={f.city} onChange={(e) => setF((o) => ({ ...o, city: e.target.value }))} className="w-48">
          <option value="">All cities</option>{(q.data?.cities ?? []).map((c) => <option key={c.city} value={c.city}>{c.city}</option>)}
        </Select>
      </form>
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.partners.length ? <EmptyState title={`No ${noun} found`} description="Try another city or a shorter name." /> : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {q.data!.partners.map((p) => (
            <Link key={p.id} href={p.href} className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange">
              <Card className="h-full p-5 transition hover:-translate-y-0.5 hover:shadow-lift">
                <div className="flex items-start justify-between gap-2"><h3 className="font-semibold text-navy group-hover:underline">{p.name}</h3><BadgeCheck className="h-5 w-5 shrink-0 text-emerald-600" aria-label="Verified" /></div>
                <p className="mt-1 inline-flex items-center gap-1 text-sm text-slate-600"><MapPin className="h-3.5 w-3.5" aria-hidden />{p.city}, {p.state}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">{p.listings > 0 && <Badge tone="info">{p.listings} marketplace listing{p.listings === 1 ? '' : 's'}</Badge>}{p.isDemo && <Badge tone="neutral">Sample</Badge>}</div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

interface Doc { id: string; name: string; role: string; specialty: string | null; qualifications: string | null; yearsExperience: number; languages: string[]; isDemo: boolean; org: { id: string; name: string; city: string; href: string }; tele: { id: string; status: string } | null }

export function DoctorDirectory() {
  const [text, setText] = useState('');
  const [f, setF] = useState({ q: '', specialty: '', city: '' });
  const q = useQuery({ queryKey: ['site', 'doctors', f], queryFn: () => api<Doc[]>(`/site/doctors${qs(f)}`) });
  const n = useNetwork();
  const all = useQuery({ queryKey: ['site', 'doctors', 'all'], queryFn: () => api<Doc[]>('/site/doctors') });
  const specialties = [...new Set((all.data ?? []).map((d) => d.specialty ?? humanize(d.role)))].sort();
  return (
    <div className="space-y-5">
      <form className="flex flex-wrap gap-3" onSubmit={(e) => { e.preventDefault(); setF((o) => ({ ...o, q: text.trim() })); }}>
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <Input aria-label="Search doctors by name" placeholder="Search doctors by name" value={text} onChange={(e) => setText(e.target.value)} className="pl-9" />
        </div>
        <Select aria-label="Specialty" value={f.specialty} onChange={(e) => setF((o) => ({ ...o, specialty: e.target.value }))} className="w-52"><option value="">All specialties</option>{specialties.map((s) => <option key={s} value={s}>{s}</option>)}</Select>
        <Select aria-label="City" value={f.city} onChange={(e) => setF((o) => ({ ...o, city: e.target.value }))} className="w-44"><option value="">All cities</option>{(n.data?.cities ?? []).map((c) => <option key={c} value={c}>{c}</option>)}</Select>
      </form>
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.length ? <EmptyState title="No doctors found" description="Try another specialty or city." /> : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {q.data!.map((d) => (
            <Card key={d.id} className="flex h-full flex-col p-5">
              <div className="flex items-start gap-3">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-gradient-to-br from-navy-500 to-navy text-sm font-bold text-white" aria-hidden>{d.name.replace(/^Dr\.?\s*/, '').replace(/\(.*\)/, '').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('')}</span>
                <div className="min-w-0">
                  <h3 className="font-semibold text-navy">{d.name}</h3>
                  <p className="text-sm text-slate-600">{d.specialty ?? humanize(d.role)}{d.yearsExperience ? ` · ${d.yearsExperience} yrs` : ''}</p>
                  {d.qualifications && <p className="text-xs text-slate-500">{d.qualifications}</p>}
                </div>
              </div>
              <p className="mt-3 flex-1 text-sm"><Link href={d.org.href} className="text-navy hover:underline">{d.org.name}</Link><span className="text-slate-500"> · {d.org.city}</span></p>
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <Badge tone="success">Registration verified</Badge>
                {d.tele && <Link href={`/telemedicine/doctors/${d.tele.id}`}><Badge tone={d.tele.status === 'ONLINE' ? 'success' : 'info'}><Video className="mr-1 inline h-3 w-3" aria-hidden />{d.tele.status === 'ONLINE' ? 'Online now' : 'Consults online'}</Badge></Link>}
                {d.languages.length > 0 && <span className="text-xs text-slate-500">{d.languages.join(', ')}</span>}
                {d.isDemo && <Badge tone="neutral">Sample</Badge>}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
