'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Repeat } from 'lucide-react';
import { Badge, Button, Card, CardBody, EmptyState, ErrorState, LoadingBlock, Notice, Select } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDate, formatINR } from '@/lib/format';
import type { Subscription } from '@/lib/mart';
import { SUBSCRIBE_EVERY_DAYS } from '@hnw/validation';
import { MartShell, ProductImage } from '@/components/mart-ui';

function Inner() {
  const router = useRouter();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['mart', 'subscriptions'], queryFn: () => api<Subscription[]>('/mart/subscriptions') });
  const act = useMutation({
    mutationFn: (v: { id: string; action: string; everyDays?: number; qty?: number }) => api<{ goTo?: string }>(`/mart/subscriptions/${v.id}`, { method: 'PATCH', body: { action: v.action, everyDays: v.everyDays, qty: v.qty } }),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ['mart'] }); if (r?.goTo) router.push(r.goTo); },
  });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  return (
    <div className="space-y-4">
      <Notice tone="info">Subscribe & save is a reminder, never an automatic charge. When an item is due, we remind you and you place the order yourself at the subscription price.</Notice>
      {!q.data!.length ? <EmptyState icon={<Repeat className="h-8 w-8" />} title="No subscriptions" description="Look for “Subscribe & save” on products you buy regularly." /> : q.data!.map((s) => {
        const p = s.product;
        const price = Math.round(p.pricePaise * (1 - p.subscribeBps / 10000));
        return (
          <Card key={s.id}><CardBody className="flex flex-wrap items-center gap-4">
            <Link href={`/mart/product-details?id=${p.id}`} className="w-20 shrink-0"><ProductImage p={p} /></Link>
            <div className="min-w-0 flex-1">
              <Link href={`/mart/product-details?id=${p.id}`} className="font-medium text-navy hover:underline">{p.name}</Link>
              <p className="text-xs text-slate-500">{s.qty} × {p.unit} · {formatINR(price)} each ({p.subscribeBps / 100}% off)</p>
              <p className="mt-1 text-sm">{s.status === 'PAUSED' ? <Badge tone="neutral">Paused</Badge> : s.due ? <Badge tone="orange">Due now</Badge> : <span className="text-slate-600">Next reminder {fmtDate(s.nextOn)}</span>}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor={`every-${s.id}`}>Repeat every</label>
              <Select id={`every-${s.id}`} value={s.everyDays} onChange={(e) => act.mutate({ id: s.id, action: s.status === 'PAUSED' ? 'pause' : 'resume', everyDays: Number(e.target.value) })} className="w-36">{SUBSCRIBE_EVERY_DAYS.map((d) => <option key={d} value={d}>Every {d} days</option>)}</Select>
              {s.status === 'ACTIVE' && <Button size="sm" variant="accent" onClick={() => act.mutate({ id: s.id, action: 'order' })} disabled={!p.inStock}>Order now</Button>}
              {s.status === 'ACTIVE' && <Button size="sm" variant="secondary" onClick={() => act.mutate({ id: s.id, action: 'skip' })}>Skip once</Button>}
              <Button size="sm" variant="ghost" onClick={() => act.mutate({ id: s.id, action: s.status === 'PAUSED' ? 'resume' : 'pause' })}>{s.status === 'PAUSED' ? 'Resume' : 'Pause'}</Button>
              <Button size="sm" variant="ghost" className="text-rose-700" onClick={() => act.mutate({ id: s.id, action: 'cancel' })}>Cancel</Button>
            </div>
          </CardBody></Card>
        );
      })}
      {act.error && <p role="alert" className="text-sm text-rose-700">{(act.error as Error).message}</p>}
    </div>
  );
}

export default function Subscriptions() {
  return <MartShell title="Subscribe & save" description="Regular items at a lower price, with reminders you control."><RequireAuth>{() => <Inner />}</RequireAuth></MartShell>;
}
