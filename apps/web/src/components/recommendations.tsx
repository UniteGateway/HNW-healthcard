'use client';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { HeartPulse, Info, ShieldCheck, Sparkles, UserRound, X, type LucideIcon } from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorState, LoadingBlock, Notice, buttonClass } from '@hnw/ui';
import { api } from '@/lib/api';
import type { Recommendation } from '@/lib/member';

const KIND: Record<Recommendation['kind'], { icon: LucideIcon; label: string }> = { account: { icon: UserRound, label: 'Account' }, care: { icon: HeartPulse, label: 'Care' }, membership: { icon: Sparkles, label: 'Membership' }, security: { icon: ShieldCheck, label: 'Security' } };

export function RecommendationList({ limit }: { limit?: number }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['recommendations'], queryFn: () => api<{ items: Recommendation[]; basis: string }>('/member/recommendations') });
  const dismiss = useMutation({ mutationFn: (id: string) => api(`/member/recommendations/${id}/dismiss`, { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['recommendations'] }) });
  if (q.isLoading) return <LoadingBlock rows={3} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const items = q.data!.items.slice(0, limit);
  if (!items.length) return <EmptyState icon={<Sparkles />} title="You're all set" description="Nothing needs your attention right now." />;
  return (
    <div className="space-y-3">
      {items.map((r) => {
        const K = KIND[r.kind];
        return (
          <Card key={r.id} className="p-4">
            <div className="flex items-start gap-4">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-orange-50 text-orange"><K.icon className="h-5 w-5" /></span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-navy">{r.title} <Badge tone="neutral">{K.label}</Badge></p>
                <p className="mt-0.5 text-sm text-slate-600">{r.body}</p>
                <p className="mt-2 flex items-start gap-1.5 text-xs text-slate-500"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span><strong>Why you see this:</strong> {r.why}</span></p>
                <Link href={r.href} className={buttonClass({ variant: 'accent', size: 'sm', className: 'mt-3' })}>{r.cta}</Link>
              </div>
              <Button variant="ghost" size="sm" aria-label={`Dismiss: ${r.title}`} onClick={() => dismiss.mutate(r.id)}><X className="h-4 w-4" /></Button>
            </div>
          </Card>
        );
      })}
    </div>
  );
}

