'use client';
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Search, ShoppingBag } from 'lucide-react';
import { Button, EmptyState, Input, Notice } from '@hnw/ui';
import { api } from '@/lib/api';
import type { ProductCard } from '@/lib/mart';
import { ProductTile } from '@/components/mart-ui';
import { AiShell } from '@/components/ai-ui';

interface Res { query: string; store: string | null; interpreted: string[]; items: ProductCard[]; note: string }

export default function ProductDiscoveryPage() {
  const [q, setQ] = useState('');
  const m = useMutation({ mutationFn: (query: string) => api<Res>('/ai/discover', { method: 'POST', body: { query } }) });
  const go = (s: string) => { setQ(s); m.mutate(s); };
  return (
    <AiShell title="Find products" description="Describe what you’re looking for in your own words. We match HNWmart products by what you type and by ratings.">
      <div className="space-y-4">
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (q.trim().length >= 2) m.mutate(q); }}>
          <Input aria-label="What are you looking for?" placeholder="e.g. something for my morning walk, high-protein snack" value={q} onChange={(e) => setQ(e.target.value)} className="flex-1" />
          <Button type="submit" variant="accent" loading={m.isPending} disabled={q.trim().length < 2}><Search className="h-4 w-4" /> Find</Button>
        </form>
        {!m.data && <div className="flex flex-wrap gap-2">{['yoga mat', 'protein snack', 'organic millets', 'resistance band', 'herbal tea'].map((s) => <button key={s} type="button" onClick={() => go(s)} className="rounded-full bg-navy-50 px-3 py-1.5 text-sm text-navy hover:bg-navy-100">{s}</button>)}</div>}
        {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
        {m.data && (
          <>
            <p className="text-sm text-slate-600">Looked for: <span className="font-medium text-navy">{m.data.interpreted.join(' ') || m.data.query}</span>{m.data.store ? ` in the ${m.data.store.toLowerCase()} store` : ''}</p>
            {!m.data.items.length ? <EmptyState icon={<ShoppingBag />} title="No matches" description="Try different words, or browse the stores." /> : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{m.data.items.map((p) => <ProductTile key={p.id} p={p} />)}</div>
            )}
            <Notice tone="info">{m.data.note}</Notice>
          </>
        )}
      </div>
    </AiShell>
  );
}
