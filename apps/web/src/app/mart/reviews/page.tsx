'use client';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Textarea, cn } from '@hnw/ui';
import { api } from '@/lib/api';
import { useMe } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { MartShell, Stars } from '@/components/mart-ui';

interface Review { id: string; rating: number; title: string; body: string; sellerReply: string | null; repliedAt: string | null; createdAt: string; verifiedBuyer: boolean; author: string; isDemo: boolean }
interface Mine { toReview: Array<{ id: string; productId: string; name: string; unit: string; order: { id: string; code: string; deliveredAt: string } }>; reviews: Array<{ id: string; rating: number; title: string; createdAt: string; hidden: boolean; product: { id: string; name: string } }> }

function Write({ item, onDone }: { item: Mine['toReview'][number]; onDone: () => void }) {
  const [rating, setRating] = useState(0);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const m = useMutation({ mutationFn: () => api('/mart/reviews', { body: { itemId: item.id, rating, title, body } }), onSuccess: onDone });
  return (
    <form className="space-y-3 rounded-2xl bg-navy-50/60 p-4" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
      <p className="font-medium text-navy">{item.name} <span className="text-sm font-normal text-slate-500">· {item.order.code}</span></p>
      <div role="radiogroup" aria-label="Your rating" className="flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} onClick={() => setRating(n)}><Star className={cn('h-7 w-7', n <= rating ? 'fill-gold text-gold' : 'text-slate-300')} /></button>)}
      </div>
      <Field label="Headline" htmlFor={`t-${item.id}`} required><Input id={`t-${item.id}`} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} /></Field>
      <Field label="Your review" htmlFor={`b-${item.id}`} hint="What you liked or didn’t. Please don’t include personal or health details." required><Textarea id={`b-${item.id}`} rows={3} value={body} onChange={(e) => setBody(e.target.value)} maxLength={1500} /></Field>
      {m.error && <p role="alert" className="text-sm text-rose-700">{(m.error as Error).message}</p>}
      <Button type="submit" variant="accent" size="sm" disabled={!rating || title.length < 3 || body.length < 10 || m.isPending}>Post review</Button>
    </form>
  );
}

function Inner() {
  const product = useSearchParams().get('product') ?? '';
  const me = useMe().data;
  const qc = useQueryClient();
  const pub = useQuery({ queryKey: ['mart', 'reviews', product], queryFn: () => api<{ total: number; items: Review[] }>(`/mart/products/${product}/reviews`), enabled: !!product });
  const p = useQuery({ queryKey: ['mart', 'product', product], queryFn: () => api<{ name: string; ratingAvg: number; ratingCount: number }>(`/mart/products/${product}`), enabled: !!product });
  const mine = useQuery({ queryKey: ['mart', 'my-reviews'], queryFn: () => api<Mine>('/mart/my-reviews'), enabled: !!me });
  const toWrite = (mine.data?.toReview ?? []).filter((i) => !product || i.productId === product);
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div className="space-y-4">
        {product ? (
          <>
            {p.data && <div><Link href={`/mart/product-details?id=${product}`} className="text-lg font-semibold text-navy hover:underline">{p.data.name}</Link><div className="mt-1"><Stars value={p.data.ratingAvg} count={p.data.ratingCount} size="md" /></div></div>}
            {pub.isLoading ? <LoadingBlock rows={4} /> : pub.error ? <ErrorState error={pub.error} onRetry={() => pub.refetch()} /> : !pub.data!.items.length ? <EmptyState title="No reviews yet" description="Reviews come only from members who bought and received this product." /> : pub.data!.items.map((r) => (
              <Card key={r.id}><CardBody>
                <div className="flex flex-wrap items-center justify-between gap-2"><Stars value={r.rating} count={1} /><span className="text-xs text-slate-500">{r.author} · Verified buyer · {fmtDate(r.createdAt)}</span></div>
                <p className="mt-2 font-medium text-navy">{r.title}</p>
                <p className="text-sm text-slate-700">{r.body}</p>
                {r.sellerReply && <p className="mt-3 rounded-xl bg-navy-50 p-3 text-sm text-slate-700"><span className="font-medium text-navy">Seller reply:</span> {r.sellerReply}</p>}
              </CardBody></Card>
            ))}
          </>
        ) : <EmptyState title="Reviews" description="Open a product to read its reviews, or review your delivered orders on the right." />}
      </div>
      <Card className="h-fit"><CardHeader title="Review what you bought" description="Only delivered items can be reviewed, once each." /><CardBody className="space-y-4">
        {!me ? <p className="text-sm text-slate-600"><Link href="/login?next=/mart/reviews" className="text-orange-600 underline">Sign in</Link> to review your orders.</p> : mine.isLoading ? <LoadingBlock rows={3} /> : !toWrite.length ? <p className="text-sm text-slate-600">Nothing waiting for a review.</p> : toWrite.map((i) => <Write key={i.id} item={i} onDone={() => { qc.invalidateQueries({ queryKey: ['mart'] }); }} />)}
        {(mine.data?.reviews.length ?? 0) > 0 && (
          <div><p className="mb-2 text-sm font-medium text-navy">Your reviews</p><ul className="space-y-1 text-sm">{mine.data!.reviews.map((r) => <li key={r.id} className="flex justify-between gap-2"><Link href={`/mart/reviews?product=${r.product.id}`} className="truncate text-slate-700 hover:underline">{r.product.name}</Link><span className="shrink-0 text-slate-500">{r.rating}★{r.hidden ? ' · hidden by HNW' : ''}</span></li>)}</ul></div>
        )}
      </CardBody></Card>
    </div>
  );
}

export default function Reviews() {
  return <MartShell title="Ratings & reviews" description="Every review is from a member who bought the product. Sellers can reply; HNW removes reviews that break the rules."><Suspense fallback={<LoadingBlock rows={6} />}><Inner /></Suspense></MartShell>;
}
