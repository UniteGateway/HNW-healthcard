'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Copy, Ticket } from 'lucide-react';
import { Badge, EmptyState, ErrorState, LoadingBlock } from '@hnw/ui';
import { api } from '@/lib/api';
import { fmtDate, formatINR } from '@/lib/format';
import { couponLabel, type Coupon } from '@/lib/mart';
import { MartShell } from '@/components/mart-ui';

export default function Coupons() {
  const q = useQuery({ queryKey: ['mart', 'coupons'], queryFn: () => api<Coupon[]>('/mart/coupons') });
  const [copied, setCopied] = useState('');
  const copy = async (code: string) => { try { await navigator.clipboard.writeText(code); } catch { /* clipboard blocked */ } setCopied(code); };
  return (
    <MartShell title="Coupons & offers" description="Every coupon shows who pays for it, the minimum order and the end date. No hidden conditions.">
      {q.isLoading ? <LoadingBlock rows={4} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data!.length ? <EmptyState icon={<Ticket className="h-8 w-8" />} title="No coupons right now" description="Check back soon." /> : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {q.data!.map((c) => (
            <div key={c.id} className="relative overflow-hidden rounded-3xl bg-white p-5 shadow-card ring-1 ring-navy-100/60">
              <div className="absolute -right-6 -top-6 h-20 w-20 rounded-full bg-orange/10" aria-hidden />
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-lg border-2 border-dashed border-orange/60 px-3 py-1 font-mono text-sm font-bold tracking-wider text-orange-700">{c.code}</span>
                <Badge tone={c.fundedBy === 'HNW' ? 'gold' : 'info'}>{c.fundedBy === 'HNW' ? 'HNW offer' : c.seller}</Badge>
              </div>
              <p className="mt-3 text-lg font-semibold text-navy">{couponLabel(c)}</p>
              <p className="text-sm text-slate-600">{c.title}</p>
              <ul className="mt-3 space-y-1 text-xs text-slate-500">
                {c.minOrderPaise > 0 && <li>Minimum order {formatINR(c.minOrderPaise)}{c.orgId ? ' from this seller' : ''}</li>}
                {c.orgId && <li>Applies only to {c.seller} products</li>}
                <li>{c.endsAt ? `Valid until ${fmtDate(c.endsAt)}` : 'No end date set'}</li>
                {c.isDemo && <li>Sample offer</li>}
              </ul>
              <div className="mt-4 flex items-center gap-3">
                <button type="button" onClick={() => copy(c.code)} className="inline-flex items-center gap-1 rounded-full bg-navy px-4 py-1.5 text-xs font-semibold text-white"><Copy className="h-3.5 w-3.5" /> {copied === c.code ? 'Copied' : 'Copy code'}</button>
                {c.orgId && <Link href={`/mart/vendor-storefront?id=${c.orgId}`} className="text-xs text-orange-600 hover:underline">Shop seller</Link>}
              </div>
            </div>
          ))}
        </div>
      )}
      <p className="text-xs text-slate-500">One coupon per order. Cashback campaigns are separate and have their own published rules.</p>
    </MartShell>
  );
}
