'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { Badge, Button, Card, CardBody, EmptyState, ErrorState, LoadingBlock, PageHeader, Textarea } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { Stars } from '@/components/mart-ui';
import { useOrg } from '../../org-context';
import { SellerTabs, sellerKey } from '../shared';

interface R { id: string; rating: number; title: string; body: string; sellerReply: string | null; hidden: boolean; createdAt: string; author: string; product: { id: string; name: string } }

function Reply({ r }: { r: R }) {
  const { org } = useOrg();
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const m = useMutation({ mutationFn: () => api(`/mart/seller/reviews/${r.id}/reply`, { body: { reply: text } }), onSuccess: () => qc.invalidateQueries({ queryKey: sellerKey(org.id) }) });
  return (
    <form className="mt-3 space-y-2" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
      <label className="sr-only" htmlFor={`rep-${r.id}`}>Your reply</label>
      <Textarea id={`rep-${r.id}`} rows={2} placeholder="Thank the member or explain how you’ll fix it. Replies are public." value={text} onChange={(e) => setText(e.target.value)} maxLength={800} />
      {m.error && <p role="alert" className="text-sm text-rose-700">{(m.error as Error).message}</p>}
      <Button type="submit" size="sm" variant="secondary" disabled={text.trim().length < 3 || m.isPending}>Post reply</Button>
    </form>
  );
}

export default function SellerReviews() {
  const { org, canOperate } = useOrg();
  const q = useQuery({ queryKey: sellerKey(org.id, 'reviews'), queryFn: () => api<R[]>(`/orgs/${org.id}/mart/reviews`) });
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="HNWmart seller" title="Reviews" description="Every review comes from a member who bought and received the product. You can reply once, publicly. HNW removes reviews that break the rules; you can’t edit or delete them." />
      <SellerTabs orgId={org.id} />
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.length ? <EmptyState icon={<Star className="h-8 w-8" />} title="No reviews yet" description="Reviews appear after members receive their orders." /> : q.data!.map((r) => (
        <Card key={r.id}><CardBody>
          <div className="flex flex-wrap items-center justify-between gap-2"><span className="flex items-center gap-2"><Stars value={r.rating} count={1} /><span className="text-sm text-slate-600">{r.product.name}</span></span><span className="text-xs text-slate-500">{r.author} · {fmtDate(r.createdAt)}{r.hidden && <Badge tone="neutral" className="ml-2">Hidden by HNW</Badge>}</span></div>
          <p className="mt-2 font-medium text-navy">{r.title}</p>
          <p className="text-sm text-slate-700">{r.body}</p>
          {r.sellerReply ? <p className="mt-3 rounded-xl bg-navy-50 p-3 text-sm"><span className="font-medium text-navy">Your reply:</span> {r.sellerReply}</p> : canOperate && !r.hidden && <Reply r={r} />}
        </CardBody></Card>
      ))}
    </div>
  );
}
