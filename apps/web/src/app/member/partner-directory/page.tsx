'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Compass, MapPin } from 'lucide-react';
import { Badge, Card, EmptyState, ErrorState, Field, Input, LoadingBlock, Notice, PageHeader, Select } from '@hnw/ui';
import { api } from '@/lib/api';
import { humanize } from '@/lib/format';

interface Dir { partners: Array<{ id: string; type: string; name: string; city: string; state: string; listings: number; isDemo: boolean; href: string }>; cities: Array<{ city: string; count: number }>; byType: Record<string, number> }
const TYPES: Record<string, string> = { HOSPITAL: 'Hospitals', DIAGNOSTIC_LAB: 'Labs', DOCTOR_PRACTICE: 'Doctor practices', EQUIPMENT_OWNER: 'Equipment owners', STAFFING_AGENCY: 'Staffing agencies', PHARMACY: 'Pharmacies', SELLER: 'HNWmart sellers' };

export default function PartnerDirectoryPage() {
  const [f, setF] = useState({ type: '', city: '', q: '' });
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  const q = useQuery({ queryKey: ['directory', qs], queryFn: () => api<Dir>(`/directory${qs ? `?${qs}` : ''}`) });
  return (
    <div>
      <PageHeader title="Partner directory" description="Verified HNW partners. Being listed doesn’t mean a partner offers every benefit — check each one." />
      <Card className="mb-4 grid gap-3 p-4 sm:grid-cols-3">
        <Field label="Search by name" htmlFor="d-q"><Input id="d-q" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="e.g. Sahyadri" /></Field>
        <Field label="Type" htmlFor="d-t"><Select id="d-t" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}><option value="">All types</option>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v} ({q.data?.byType[k] ?? 0})</option>)}</Select></Field>
        <Field label="City" htmlFor="d-c"><Select id="d-c" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })}><option value="">All cities</option>{q.data?.cities.map((c) => <option key={c.city} value={c.city}>{c.city} ({c.count})</option>)}</Select></Field>
      </Card>
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.partners.length ? <EmptyState icon={<Compass />} title="No partners match" description="Try another city or type." /> : (
        <>
          <p className="mb-3 text-sm text-slate-500" aria-live="polite">{q.data!.partners.length} partner{q.data!.partners.length === 1 ? '' : 's'}</p>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {q.data!.partners.map((p) => (
              <Link key={p.id} href={p.href}><Card className="h-full p-4 transition hover:-translate-y-0.5 hover:shadow-md">
                <p className="font-semibold text-navy">{p.name}</p>
                <p className="mt-1 flex items-center gap-1 text-xs text-slate-500"><MapPin className="h-3 w-3" />{p.city}, {p.state}</p>
                <p className="mt-2 flex flex-wrap gap-1"><Badge tone="info">{humanize(p.type)}</Badge>{p.listings > 0 && <Badge tone="neutral">{p.listings} listing{p.listings === 1 ? '' : 's'}</Badge>}{p.isDemo && <Badge tone="warning">Sample</Badge>}</p>
              </Card></Link>
            ))}
          </div>
        </>
      )}
      <Notice tone="info" className="mt-6">Partners are verified for registration and licences. HNW does not rank partners for payment.</Notice>
    </div>
  );
}
