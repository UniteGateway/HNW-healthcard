'use client';
import { use } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MapPin, ShieldCheck, Star } from 'lucide-react';
import { Card, CardBody, CardHeader, ErrorState, LoadingBlock, PageHeader, Stat } from '@hnw/ui';
import { CREDENTIAL_LABELS, type CredentialType } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDate, humanize } from '@/lib/format';
import { ResourceCard, type PublicResource } from '@/components/resource-card';

interface Provider { id: string; displayName: string; type: string; city: string; state: string; description: string | null; ratingAvg: number; ratingCount: number; createdAt: string; verifiedCredentials: Array<{ type: CredentialType; issuingAuthority: string; expiresAt: string | null }>; listings: PublicResource[]; performance: { completedEngagements: number; providerCancellationRate: number; quality: number | null; punctuality: number | null; compliance: number | null; communication: number | null }; ratings: Array<{ overall: number; comment: string | null; createdAt: string }> }

export default function ProviderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const q = useQuery({ queryKey: ['provider', id], queryFn: () => api<Provider>(`/marketplace/providers/${id}`) });
  if (q.isLoading) return <div className="mx-auto max-w-6xl p-6"><LoadingBlock rows={5} /></div>;
  if (q.error) return <div className="mx-auto max-w-6xl p-6"><ErrorState error={q.error} /></div>;
  const p = q.data!;
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <PageHeader eyebrow={humanize(p.type)} title={p.displayName} description={<span className="inline-flex flex-wrap items-center gap-1"><ShieldCheck className="h-4 w-4 text-success" /> HNW-verified · <MapPin className="h-4 w-4" /> {p.city}, {p.state} · <Star className="h-4 w-4 fill-gold text-gold" /> {p.ratingCount ? `${p.ratingAvg.toFixed(1)} (${p.ratingCount})` : 'No reviews yet'}</span>} />
      {p.description && <p className="mb-6 max-w-3xl text-slate-700">{p.description}</p>}
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Completed" value={p.performance.completedEngagements} />
        <Stat label="Provider cancellations" value={`${p.performance.providerCancellationRate}%`} />
        <Stat label="Quality" value={p.performance.quality ?? '—'} />
        <Stat label="Punctuality" value={p.performance.punctuality ?? '—'} />
        <Stat label="Compliance" value={p.performance.compliance ?? '—'} />
        <Stat label="Communication" value={p.performance.communication ?? '—'} />
      </div>
      <Card className="mt-6">
        <CardHeader title="Verified licences" description="Reviewed by HNW. Document details are not published." />
        <CardBody><ul className="grid gap-2 text-sm sm:grid-cols-2">{p.verifiedCredentials.map((c) => <li key={c.type} className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-success" />{CREDENTIAL_LABELS[c.type]} {c.expiresAt && <span className="text-xs text-slate-500">valid to {fmtDate(c.expiresAt)}</span>}</li>)}</ul></CardBody>
      </Card>
      <h2 className="mb-3 mt-8 text-xl font-semibold text-navy">Listings</h2>
      <div className="grid gap-4 md:grid-cols-2">{p.listings.map((r) => <ResourceCard key={r.id} r={r} />)}</div>
    </div>
  );
}
