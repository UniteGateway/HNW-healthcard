'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PackageOpen, Plus } from 'lucide-react';
import { Badge, EmptyState, ErrorState, Input, LoadingBlock, PageHeader, Table, Td } from '@hnw/ui';
import { api } from '@/lib/api';
import { formatINR } from '@/lib/format';
import { LinkButton } from '@/components/link-button';
import { ProductImage } from '@/components/mart-ui';
import { useOrg } from '../../org-context';
import { SellerTabs, sellerKey, type SellerProduct } from '../shared';

export default function Catalogue() {
  const { org, canOperate } = useOrg();
  const [term, setTerm] = useState('');
  const q = useQuery({ queryKey: sellerKey(org.id, 'products', term), queryFn: () => api<SellerProduct[]>(`/orgs/${org.id}/mart/products${term ? `?q=${encodeURIComponent(term)}` : ''}`) });
  const base = `/partner/${org.id}/seller`;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="HNWmart seller" title="Catalogue" description="Your products, prices and listing status." actions={canOperate && <LinkButton href={`${base}/products/new`} variant="accent"><Plus className="h-4 w-4" /> Add product</LinkButton>} />
      <SellerTabs orgId={org.id} />
      <div className="max-w-sm"><label className="sr-only" htmlFor="find">Search your products</label><Input id="find" placeholder="Search name or brand" value={term} onChange={(e) => setTerm(e.target.value)} /></div>
      {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.length ? <EmptyState icon={<PackageOpen className="h-8 w-8" />} title={term ? 'No match' : 'No products yet'} description="Add your first product to start selling." /> : (
        <Table head={['Product', 'Category', 'Price', 'Stock', 'Sold', 'Status']}>
          {q.data!.map((p) => (
            <tr key={p.id}>
              <Td><div className="flex items-center gap-3"><div className="w-12 shrink-0"><ProductImage p={{ ...p, store: p.store as never }} /></div><div className="min-w-0"><Link href={`${base}/products/${p.id}`} className="font-medium text-navy underline">{p.name}</Link><p className="text-xs text-slate-500">{p.brand} · {p.unit}{p.isDemo ? ' · sample' : ''}</p></div></div></Td>
              <Td>{p.category}</Td>
              <Td>{formatINR(p.pricePaise)}{p.pricePaise < p.mrpPaise && <p className="text-xs text-slate-500 line-through">{formatINR(p.mrpPaise)}</p>}</Td>
              <Td className={p.stock === 0 ? 'font-semibold text-rose-700' : p.stock <= 5 ? 'text-amber-700' : ''}>{p.stock}</Td>
              <Td>{p.soldCount}</Td>
              <Td>{p.takenDownAt ? <Badge tone="danger">Taken down</Badge> : p.active ? <Badge tone="success">Live</Badge> : <Badge tone="neutral">Hidden</Badge>}</Td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}
