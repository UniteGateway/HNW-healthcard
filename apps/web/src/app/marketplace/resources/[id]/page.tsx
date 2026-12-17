'use client';
import Image from 'next/image';
import Link from 'next/link';
import { resourceImage } from '@/components/visuals';
import { use } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MapPin, ShieldCheck, Star, CheckCircle2, XCircle } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorState, LoadingBlock, Notice } from '@hnw/ui';
import { KIND_LABELS, UNIT_LABELS, type ChecklistItemTemplate } from '@hnw/validation';
import { api } from '@/lib/api';
import { ago, fmtDate, formatINR, humanize } from '@/lib/format';
import { useRealtime } from '@/lib/realtime';
import { AvailabilityCalendar } from '@/components/availability-calendar';
import { EmergencyNotice, DemoNotice } from '@/components/notices';
import { LinkButton } from '@/components/link-button';
import type { PublicResource } from '@/components/resource-card';
import { SaveButton } from '@/components/member-ui';

type Detail = PublicResource & {
  status: string;
  ratings: Array<{ overall: number; comment: string | null; providerResponse: string | null; createdAt: string; reviewer: string }>;
  checklistPreview: { ORGANIZATION: ChecklistItemTemplate[]; MEMBER: ChecklistItemTemplate[] };
  eligibility: Record<'ORGANIZATION' | 'MEMBER', { eligible: boolean; reasons: string[]; notices: string[] }>;
};

export default function ResourcePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  useRealtime({ resourceId: id });
  const q = useQuery({ queryKey: ['resource', id], queryFn: () => api<Detail>(`/marketplace/resources/${id}`) });
  if (q.isLoading) return <div className="mx-auto max-w-6xl p-6"><LoadingBlock rows={6} /></div>;
  if (q.error) return <div className="mx-auto max-w-6xl p-6"><ErrorState error={q.error} onRetry={() => q.refetch()} /></div>;
  const r = q.data!;
  const notices = Array.from(new Set([...r.eligibility.MEMBER.notices, ...r.eligibility.ORGANIZATION.notices]));
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <nav className="mb-4 text-sm text-slate-500" aria-label="Breadcrumb"><Link href="/marketplace" className="hover:underline">Marketplace</Link> / <Link href={`/marketplace/search?vertical=${r.vertical}`} className="hover:underline">{humanize(r.vertical)}</Link></nav>
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <div>
            <div className="relative mb-5 h-56 overflow-hidden rounded-3xl bg-navy-50 shadow-card sm:h-72">
              <Image src={resourceImage(r.kind, r.vertical, r.org.type)} alt="" fill priority sizes="(min-width: 1024px) 760px, 100vw" className="object-cover" />
              <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-navy-900/70 via-transparent to-transparent" />
              <p className="absolute bottom-3 left-4 text-xs text-white/80">Representative photo · not the listed facility</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Badge tone="info">{KIND_LABELS[r.kind]}</Badge>
              {Object.entries(r.attributes).filter(([, v]) => typeof v === 'string').map(([k, v]) => <Badge key={k}>{humanize(String(v))}</Badge>)}
              {r.isDemo && <Badge tone="warning">Sample</Badge>}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-3"><h1 className="text-3xl font-bold tracking-tight text-navy">{r.title}</h1><SaveButton kind="RESOURCE" refId={r.id} /></div>
            <p className="mt-1 flex flex-wrap items-center gap-1 text-sm text-slate-600">
              <ShieldCheck className="h-4 w-4 text-success" aria-hidden /> <Link href={`/marketplace/providers/${r.org.id}`} className="font-medium text-navy underline">{r.org.displayName}</Link>
              <span className="mx-1">·</span><MapPin className="h-4 w-4" aria-hidden /> {r.org.city}, {r.org.state}
              <span className="mx-1">·</span><Star className="h-4 w-4 fill-gold text-gold" aria-hidden /> {r.ratingCount ? `${r.ratingAvg.toFixed(1)} from ${r.ratingCount} review(s)` : 'No reviews yet'}
            </p>
            <p className="mt-4 whitespace-pre-line text-slate-700">{r.description}</p>
            {r.specialties.length > 0 && <p className="mt-3 text-sm text-slate-600"><span className="font-medium text-navy">Specialties:</span> {r.specialties.join(', ')}</p>}
          </div>

          {r.professional && (
            <Card>
              <CardHeader title="Professional" description={r.professional.verified ? 'Credentials verified by HNW' : 'Verification pending'} />
              <CardBody className="grid gap-2 text-sm sm:grid-cols-2">
                <p><span className="text-slate-500">Name</span><br />{r.professional.fullName}</p>
                <p><span className="text-slate-500">Role</span><br />{humanize(r.professional.role)}{r.professional.specialty ? ` · ${r.professional.specialty}` : ''}</p>
                <p><span className="text-slate-500">Qualifications</span><br />{r.professional.qualifications ?? '—'}</p>
                <p><span className="text-slate-500">Experience</span><br />{r.professional.yearsExperience} years · {r.professional.languages.join(', ')}</p>
                <p><span className="text-slate-500">Registered with</span><br />{r.professional.registrationCouncil ?? '—'}</p>
              </CardBody>
            </Card>
          )}

          {r.census && (
            <Notice tone={r.census.stale ? 'warning' : 'info'} title="Live bed census (indicative)">
              {r.census.available ?? '—'} of {r.capacity} beds reported free, updated {ago(r.census.updatedAt)}.
              {r.census.stale && ' This figure may be out of date.'} The hospital must verify the bed before any admission is confirmed.
            </Notice>
          )}

          <Card>
            <CardHeader title="Availability" description="Open windows published by the provider" />
            <CardBody><AvailabilityCalendar resourceId={r.id} /></CardBody>
          </Card>

          <Card>
            <CardHeader title="What the booking requires" description="Compliance checklist that must be complete before the provider can approve" />
            <CardBody className="grid gap-6 md:grid-cols-2">
              {(['ORGANIZATION', 'MEMBER'] as const).map((t) => (
                <div key={t}>
                  <p className="flex items-center gap-2 text-sm font-semibold text-navy">
                    {r.eligibility[t].eligible ? <CheckCircle2 className="h-4 w-4 text-success" /> : <XCircle className="h-4 w-4 text-slate-400" />}
                    {t === 'ORGANIZATION' ? 'Healthcare organisations (B2B)' : 'HNW members (B2C)'}
                  </p>
                  {r.eligibility[t].eligible ? (
                    <ul className="mt-2 space-y-1.5 text-sm text-slate-600">
                      {r.checklistPreview[t].map((c) => (
                        <li key={c.code}><span className="font-medium text-navy">{c.label}</span> <span className="text-xs text-slate-400">· {c.party === 'SYSTEM' ? 'verified by HNW' : c.party === 'PROVIDER' ? 'provider confirms' : 'you confirm'}</span></li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-sm text-slate-500">{r.eligibility[t].reasons.join(' ')}</p>
                  )}
                </div>
              ))}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Reviews" />
            <CardBody>
              {r.ratings.length === 0 ? <p className="text-sm text-slate-500">No reviews yet.</p> : (
                <ul className="space-y-4">
                  {r.ratings.map((x, i) => (
                    <li key={i} className="text-sm">
                      <p className="flex items-center gap-1 font-medium text-navy">{'★'.repeat(x.overall)}<span className="text-slate-300">{'★'.repeat(5 - x.overall)}</span> <span className="ml-2 text-xs font-normal text-slate-500">{x.reviewer} · {fmtDate(x.createdAt)}</span></p>
                      {x.comment && <p className="mt-1 text-slate-700">{x.comment}</p>}
                      {x.providerResponse && <p className="mt-1 border-l-2 border-gold pl-3 text-slate-600">Provider: {x.providerResponse}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-20 lg:h-fit">
          <Card>
            <CardHeader title="Pricing" description={`Advance ${r.advanceBps / 100}% on agreement`} />
            <CardBody className="space-y-3">
              {r.pricing.map((p) => (
                <div key={p.id} className="flex items-baseline justify-between gap-2">
                  <div>
                    <p className="font-semibold text-navy">{formatINR(p.ratePaise)} <span className="text-sm font-normal text-slate-500">{UNIT_LABELS[p.unit]}</span></p>
                    {(p.procedureName || p.minUnits > 1) && <p className="text-xs text-slate-500">{p.procedureName ?? ''}{p.minUnits > 1 ? ` Minimum ${p.minUnits} ${p.unit.toLowerCase()}s.` : ''}</p>}
                  </div>
                  {p.gstRateBps > 0 && <Badge>+{p.gstRateBps / 100}% GST</Badge>}
                </div>
              ))}
              <LinkButton href={`/marketplace/resources/${r.id}/book`} size="lg" className="flex w-full">Request booking</LinkButton>
              <p className="text-xs text-slate-500">No charge until the provider approves and you both sign the service agreement.</p>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Cancellation policy" />
            <CardBody><ul className="list-disc space-y-1 pl-4 text-sm text-slate-600">{r.cancellationSummary.map((s) => <li key={s}>{s}</li>)}<li>Cancellation by the provider is always refunded in full.</li></ul></CardBody>
          </Card>
          {notices.filter((n) => !n.startsWith('Availability shown')).map((n) => <Notice key={n} tone="warning">{n}</Notice>)}
          {notices.length > 0 && <EmergencyNotice compact />}
          <DemoNotice />
        </aside>
      </div>
    </div>
  );
}
