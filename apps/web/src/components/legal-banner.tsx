'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { Button } from '@hnw/ui';
import { api } from '@/lib/api';
import { useMe } from '@/lib/session';
import { useT } from '@/lib/i18n';

export interface MyLegal {
  pending: Array<{ slug: string; version: number; previouslyAccepted: number | null; title: string; summary: string | null; effectiveAt: string }>;
  history: Array<{ slug: string; title: string; version: number; acceptedAt: string }>;
}

/** Shown to signed-in members when a required legal document has a new version they haven't accepted. */
export function LegalAcceptBanner() {
  const me = useMe();
  const path = usePathname();
  const qc = useQueryClient();
  const tr = useT();
  const signedIn = !!me.data && me.data.platformRole === 'MEMBER';
  const q = useQuery({ queryKey: ['me', 'legal'], enabled: signedIn, queryFn: () => api<MyLegal>('/me/legal'), staleTime: 5 * 60_000 });
  const accept = useMutation({
    mutationFn: async () => { for (const p of q.data!.pending) await api('/me/legal/accept', { body: { slug: p.slug, version: p.version } }); },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['me', 'legal'] }),
  });
  if (!signedIn || !q.data?.pending.length || path.startsWith('/auth')) return null;
  const p = q.data.pending;
  return (
    <div role="region" aria-label="Updated terms" className="border-b border-gold/40 bg-amber-50">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3 text-sm text-navy sm:px-6">
        <FileText className="h-5 w-5 shrink-0 text-orange" aria-hidden />
        <p className="min-w-0 flex-1">
          {tr(p.some((x) => x.previouslyAccepted) ? 'We’ve updated ' : 'Please review and accept ')}
          {p.map((x, i) => <span key={x.slug}>{i > 0 ? ` ${tr('and')} ` : ''}<Link className="font-semibold underline" href={`/legal-and-privacy?doc=${x.slug}`}>{x.title.toLowerCase()}</Link> ({tr('version')} {x.version})</span>)}.
          {p.find((x) => x.summary) ? <span className="text-slate-600"> {tr('What changed:')} {p.filter((x) => x.summary).map((x) => x.summary).join(' ')}</span> : null}
        </p>
        <Button size="sm" loading={accept.isPending} onClick={() => accept.mutate()}>{tr('I accept')}</Button>
      </div>
    </div>
  );
}
