'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { EmptyState, ErrorState, LoadingBlock, PageHeader, Table, Tabs, Td } from '@hnw/ui';
import { CREDENTIAL_LABELS, KIND_LABELS, UNIT_LABELS, formatINR, type CredentialType, type PricingUnit, type ResourceKind } from '@hnw/validation';
import { api } from '@/lib/api';
import { StatusBadge } from '@/components/status';
import { ReviewButtons } from '../review-buttons';

interface R { id: string; title: string; kind: ResourceKind; status: string; capacity: number; b2cEnabled: boolean; reviewNote: string | null; org: { id: string; displayName: string; verificationStatus: string; type: string }; pricing: Array<{ unit: PricingUnit; ratePaise: number }>; credentials: Array<{ type: CredentialType; status: string }>; professional: { fullName: string; role: string; verificationStatus: string } | null }

export default function AdminListings() {
  const [tab, setTab] = useState<'PENDING_REVIEW' | 'ACTIVE' | 'SUSPENDED,REJECTED,PAUSED' | ''>('PENDING_REVIEW');
  const q = useQuery({ queryKey: ['admin', 'resources', tab], queryFn: () => api<R[]>(`/admin/resources${tab ? `?status=${tab}` : ''}`) });
  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Listings" title="Listing approval" description="Approval re-runs the compliance check: organisation verified, listing documents (sterility, infection control, AERB, PC-PNDT…) and professional registrations valid." />
      <Tabs value={tab} onChange={setTab} items={[{ value: 'PENDING_REVIEW', label: 'To review' }, { value: 'ACTIVE', label: 'Live' }, { value: 'SUSPENDED,REJECTED,PAUSED', label: 'Inactive' }, { value: '', label: 'All' }]} />
      {q.isLoading ? <LoadingBlock rows={5} /> : q.error ? <ErrorState error={q.error} /> : !q.data?.length ? <EmptyState title="Nothing to show" /> : (
        <Table head={['Listing', 'Provider', 'Documents', 'Pricing', 'Status', 'Decision']}>
          {q.data.map((r) => (
            <tr key={r.id}>
              <Td><Link href={`/partner/${r.org.id}/listings/${r.id}`} className="font-medium text-navy underline">{r.title}</Link><p className="text-xs text-slate-500">{KIND_LABELS[r.kind]} · cap {r.capacity} · {r.b2cEnabled ? 'B2B+B2C' : 'B2B'}</p>{r.professional && <p className="text-xs">{r.professional.fullName} <StatusBadge status={r.professional.verificationStatus} /></p>}</Td>
              <Td>{r.org.displayName}<br /><StatusBadge status={r.org.verificationStatus} /></Td>
              <Td className="text-xs">{r.credentials.length ? r.credentials.map((c) => <div key={c.type}>{CREDENTIAL_LABELS[c.type]}: {c.status.toLowerCase()}</div>) : '—'}</Td>
              <Td className="whitespace-nowrap text-xs">{r.pricing.map((p) => <div key={p.unit}>{formatINR(p.ratePaise)} {UNIT_LABELS[p.unit]}</div>)}</Td>
              <Td><StatusBadge status={r.status} />{r.reviewNote && <p className="text-xs text-slate-500">{r.reviewNote}</p>}</Td>
              <Td>{r.status === 'PENDING_REVIEW' || r.status === 'SUSPENDED' ? <ReviewButtons path={`/admin/resources/${r.id}/review`} /> : r.status === 'ACTIVE' ? <ReviewButtons path={`/admin/resources/${r.id}/review`} allow={['SUSPEND']} /> : null}</Td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}
