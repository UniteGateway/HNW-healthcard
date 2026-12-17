'use client';
import Link from 'next/link';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Scale } from 'lucide-react';
import { Badge, EmptyState, ErrorState, LoadingBlock, Notice, Table, Td, buttonClass } from '@hnw/ui';
import { api } from '@/lib/api';
import { formatINR } from '@/lib/format';
import type { Medicine } from '@/lib/pharmacy';
import { PharmacyShell, ScheduleBadge, formLabel } from '@/components/pharmacy-ui';

type Row = Medicine & { fromPaise: number | null; pharmacies: number; isThis: boolean };

function Inner() {
  const id = useSearchParams().get('id') ?? '';
  const g = useQuery({ queryKey: ['pharmacy', 'generics', id], queryFn: () => api<{ medicine: Medicine; items: Row[] }>(`/pharmacy/medicines/${id}/generics`), enabled: !!id });
  if (!id) return <PharmacyShell title="Compare brands"><EmptyState icon={<Scale className="h-8 w-8" />} title="Choose a medicine first" action={<Link href="/pharmacy/medicine-search" className={buttonClass({})}>Search medicines</Link>} /></PharmacyShell>;
  if (g.isLoading) return <div className="mx-auto max-w-7xl p-8"><LoadingBlock rows={6} /></div>;
  if (g.error) return <div className="mx-auto max-w-7xl p-8"><ErrorState error={g.error} onRetry={() => g.refetch()} /></div>;
  const { medicine: m, items } = g.data!;
  const cheapest = items.find((i) => i.fromPaise !== null);
  const mine = items.find((i) => i.isThis);
  const saving = cheapest && mine?.fromPaise && cheapest.fromPaise! < mine.fromPaise ? mine.fromPaise - cheapest.fromPaise! : 0;
  return (
    <PharmacyShell eyebrow="Compare brands" title={`${m.genericName} ${m.strength}`} description={`Brands with the same salt, strength and form (${formLabel(m.form)}). Lowest price first.`}>
      {saving > 0 && <Notice tone="success" title={`Save up to ${formatINR(saving)} a pack`}>{cheapest!.name} costs less than {m.name} at verified pharmacies. Ask your doctor or pharmacist before switching brands.</Notice>}
      <Table head={['Brand', 'Maker', 'Pack', 'MRP', 'Lowest price', 'Pharmacies']}>
        {items.map((i) => (
          <tr key={i.id} className={i.isThis ? 'bg-orange-50/60' : undefined}>
            <Td><Link href={`/pharmacy/product-details?id=${i.id}`} className="font-medium text-navy hover:underline">{i.name}</Link> {i.isThis && <Badge tone="orange">Viewing</Badge>}<div className="mt-1"><ScheduleBadge schedule={i.schedule} /></div></Td>
            <Td className="text-sm">{i.manufacturer}</Td>
            <Td className="text-sm">{i.packSize}</Td>
            <Td className="whitespace-nowrap">{formatINR(i.mrpPaise)}</Td>
            <Td className="whitespace-nowrap font-semibold">{i.fromPaise !== null ? formatINR(i.fromPaise) : <span className="font-normal text-slate-400">Not stocked</span>}</Td>
            <Td>{i.pharmacies}</Td>
          </tr>
        ))}
      </Table>
      <Notice tone="info">Brands with the same salt and strength are meant to work the same way, but fillers and release mechanisms can differ. HNW shows prices only; it does not choose or recommend a brand. Your pharmacist may suggest a substitute only where the law and your prescription allow it.</Notice>
    </PharmacyShell>
  );
}
export default function GenericComparison() {
  return <Suspense fallback={<div className="p-10"><LoadingBlock rows={6} /></div>}><Inner /></Suspense>;
}
