'use client';
import { useQuery } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import { EmptyState, ErrorState, LoadingBlock, Notice } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import type { ProductCard } from '@/lib/mart';
import { MartShell, ProductTile, useCompare, CompareBar } from '@/components/mart-ui';

function Inner() {
  const compare = useCompare();
  const q = useQuery({ queryKey: ['mart', 'recommendations'], queryFn: () => api<{ basedOn: string[]; items: ProductCard[]; note: string }>('/mart/recommendations') });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const r = q.data!;
  return (
    <div className="space-y-4">
      <Notice tone="info">{r.note}</Notice>
      {r.basedOn.length > 0 && <p className="text-sm text-slate-600">Because you shop: {r.basedOn.join(', ')}</p>}
      {!r.items.length ? <EmptyState icon={<Sparkles className="h-8 w-8" />} title="Nothing to suggest yet" description="Save or buy a few products and we’ll suggest more like them." /> : <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 [&>*]:min-w-0">{r.items.map((p) => <ProductTile key={p.id} p={p} compare={compare} />)}</div>}
      <CompareBar compare={compare} />
    </div>
  );
}

export default function Recommendations() {
  return <MartShell title="Picked for you" description="Suggestions from your shopping on HNWmart — never from your health records."><RequireAuth>{() => <Inner />}</RequireAuth></MartShell>;
}
