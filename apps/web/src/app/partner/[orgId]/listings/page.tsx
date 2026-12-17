'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { LayoutGrid, Plus } from 'lucide-react';
import { Button, EmptyState, ErrorState, LoadingBlock, PageHeader, Table, Td } from '@hnw/ui';
import { KIND_LABELS, UNIT_LABELS, formatINR, type ResourceKind, type PricingUnit } from '@hnw/validation';
import { api } from '@/lib/api';
import { StatusBadge } from '@/components/status';
import { LinkButton } from '@/components/link-button';
import { useOrg } from '../org-context';

interface Listing { id: string; title: string; kind: ResourceKind; status: string; capacity: number; b2cEnabled: boolean; censusAvailable: number | null; pricing: Array<{ unit: PricingUnit; ratePaise: number; procedureName: string | null }>; professional: { fullName: string } | null; _count: { bookings: number } }

export default function Listings() {
  const { org, canAdmin } = useOrg();
  const q = useQuery({ queryKey: ['listings', org.id], queryFn: () => api<Listing[]>(`/orgs/${org.id}/resources`) });
  return (
    <div>
      <PageHeader eyebrow="Inventory" title="Listings" description="Each listing has its own pricing, availability calendar, cancellation rules and documents. New and edited listings are reviewed by HNW." actions={canAdmin && <LinkButton href={`/partner/${org.id}/listings/new`}><Plus className="h-4 w-4" /> New listing</LinkButton>} />
      {q.isLoading ? <LoadingBlock rows={5} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data?.length ? (
        <EmptyState icon={<LayoutGrid className="h-8 w-8" />} title="No listings yet" description="Create your first listing: an operation theatre, bed pool, professional, test capacity or equipment." action={canAdmin && <LinkButton href={`/partner/${org.id}/listings/new`}>New listing</LinkButton>} />
      ) : (
        <Table head={['Listing', 'Type', 'Capacity', 'Pricing', 'Channels', 'Bookings', 'Status']}>
          {q.data.map((r) => (
            <tr key={r.id} className="hover:bg-soft">
              <Td><Link href={`/partner/${org.id}/listings/${r.id}`} className="font-medium text-navy underline">{r.title}</Link>{r.professional && <p className="text-xs text-slate-500">{r.professional.fullName}</p>}</Td>
              <Td className="text-xs">{KIND_LABELS[r.kind]}</Td>
              <Td>{r.capacity}{r.censusAvailable !== null && <span className="block text-xs text-slate-500">{r.censusAvailable} vacant (reported)</span>}</Td>
              <Td className="whitespace-nowrap text-xs">{r.pricing.map((p) => <div key={p.unit + (p.procedureName ?? '')}>{formatINR(p.ratePaise)} {UNIT_LABELS[p.unit]}{p.procedureName ? ` (${p.procedureName})` : ''}</div>)}</Td>
              <Td className="text-xs">B2B{r.b2cEnabled && ' + members'}</Td>
              <Td>{r._count.bookings}</Td>
              <Td><StatusBadge status={r.status} /></Td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}
