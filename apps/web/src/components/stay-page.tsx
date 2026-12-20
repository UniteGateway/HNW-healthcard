'use client';
import { Suspense, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ErrorState, LoadingBlock } from '@hnw/ui';
import { RequireAuth } from '@/lib/session';
import type { Stay } from '@/lib/stays';
import { MyStays, StayHeader, StayTabs, useStay } from './stay-ui';

function Inner({ page, render, list }: { page: string; render: (s: Stay) => ReactNode; list?: ReactNode }) {
  const id = useSearchParams().get('id');
  const q = useStay(id);
  if (!id) return <>{list ?? <MyStays page={page} />}</>;
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const s = q.data!;
  return (
    <div>
      <Link href={page} className="mb-3 inline-block text-sm text-orange-600 underline">← All my hospital stays</Link>
      <StayTabs id={s.id} current={page} />
      <StayHeader s={s} />
      {render(s)}
    </div>
  );
}

export function StayPage({ eyebrow = 'Hospital stay', title, description, page, render, list }: { eyebrow?: string; title: string; description: string; page: string; render: (s: Stay) => ReactNode; list?: ReactNode }) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange">{eyebrow}</p>
      <h1 className="text-3xl font-bold tracking-tight text-navy">{title}</h1>
      <p className="mb-6 mt-1 text-sm text-slate-600">{description}</p>
      <RequireAuth>{() => <Suspense fallback={<LoadingBlock rows={6} />}><Inner page={page} render={render} list={list} /></Suspense>}</RequireAuth>
    </div>
  );
}
