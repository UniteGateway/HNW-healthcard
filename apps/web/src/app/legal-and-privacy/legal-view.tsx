'use client';
import Link from 'next/link';
import { Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ErrorState, LoadingBlock, Notice, Select } from '@hnw/ui';
import { parseLegalBody } from '@hnw/validation';
import { api, qs } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { useMe } from '@/lib/session';
import type { MyLegal } from '@/components/legal-banner';

interface Doc { id: string; slug: string; version: number; title: string; body: string; summary: string | null; effectiveAt: string | null; current?: boolean; versions?: Array<{ id: string; version: number; status: string; effectiveAt: string | null; summary: string | null }> }

function Body({ text }: { text: string }) {
  return (
    <div className="mt-4 space-y-4 text-[15px] leading-relaxed text-slate-700">
      {parseLegalBody(text).map((b, i) => b.type === 'ul' ? <ul key={i} className="list-disc space-y-2 pl-5">{b.items.map((x) => <li key={x}>{x}</li>)}</ul> : b.type === 'h' ? <h3 key={i} className="pt-2 text-lg font-semibold text-navy">{b.text}</h3> : <p key={i}>{b.text}</p>)}
    </div>
  );
}

function Inner() {
  const sp = useSearchParams();
  const router = useRouter();
  const doc = sp.get('doc');
  const version = sp.get('version');
  const me = useMe();
  const list = useQuery({ queryKey: ['legal'], queryFn: () => api<Doc[]>('/legal') });
  const one = useQuery({ queryKey: ['legal', doc, version], enabled: !!doc, queryFn: () => api<Doc>(`/legal/${doc}${qs({ version })}`) });
  const mine = useQuery({ queryKey: ['me', 'legal'], enabled: !!me.data, queryFn: () => api<MyLegal>('/me/legal') });
  if (list.isLoading) return <LoadingBlock rows={8} />;
  if (list.error) return <ErrorState error={list.error} onRetry={() => list.refetch()} />;
  const docs = list.data!;
  const shown = doc && one.data ? [one.data] : docs;
  return (
    <div className="mx-auto grid max-w-7xl gap-10 px-4 py-10 sm:px-6 lg:grid-cols-[220px_1fr]">
      <nav aria-label="Legal documents" className="lg:sticky lg:top-24 lg:self-start">
        <ul className="flex flex-wrap gap-2 text-sm lg:flex-col lg:gap-1">
          <li><Link href="/legal-and-privacy" className={`block rounded-lg px-3 py-1.5 ring-1 ring-navy-100 lg:ring-0 ${!doc ? 'bg-soft font-medium text-navy' : 'text-slate-600 hover:bg-soft'}`}>All documents</Link></li>
          {docs.map((d) => <li key={d.slug}><Link href={`/legal-and-privacy?doc=${d.slug}`} className={`block rounded-lg px-3 py-1.5 ring-1 ring-navy-100 lg:ring-0 ${doc === d.slug ? 'bg-soft font-medium text-navy' : 'text-slate-600 hover:bg-soft hover:text-navy'}`}>{d.title}</Link></li>)}
        </ul>
      </nav>
      <div className="max-w-3xl space-y-12">
        <Notice tone="warning" title="Draft for legal review">These documents are drafts written for the demo. They must be reviewed by a lawyer before launch and are not a binding agreement.</Notice>
        {doc && one.isLoading && <LoadingBlock rows={6} />}
        {doc && one.error && <ErrorState error={one.error} />}
        {shown.map((d) => (
          <section key={d.id} id={d.slug} className="scroll-mt-24">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-2xl font-bold tracking-tight text-navy">{d.title}</h2>
              <p className="text-xs text-slate-500">Version {d.version}{d.effectiveAt ? ` · in effect from ${fmtDate(d.effectiveAt)}` : ''}{d.current === false ? ' · past version' : ''}</p>
            </div>
            {d.current === false && <Notice tone="info" className="mt-3">You’re reading a past version. <Link className="underline" href={`/legal-and-privacy?doc=${d.slug}`}>Read the current one</Link>.</Notice>}
            <Body text={d.body} />
            {d.slug === 'privacy' && <p className="mt-4 text-sm"><Link href="/support/privacy-dashboard" className="font-medium text-navy underline">Open your privacy dashboard</Link></p>}
            {d.slug === 'grievance' && <p className="mt-4 text-sm"><Link href="/support/grievance-tracker" className="font-medium text-navy underline">Raise or track a grievance</Link></p>}
            {d.versions && d.versions.length > 1 && (
              <div className="mt-6 flex flex-wrap items-center gap-2 text-sm">
                <label htmlFor="ver" className="text-slate-600">Other versions</label>
                <Select id="ver" className="w-64" value={String(d.version)} onChange={(e) => router.push(`/legal-and-privacy?doc=${d.slug}&version=${e.target.value}`)}>
                  {d.versions.map((v) => <option key={v.id} value={v.version}>Version {v.version}{v.effectiveAt ? ` · ${fmtDate(v.effectiveAt)}` : ''}{v.status === 'PUBLISHED' ? ' (current)' : ''}</option>)}
                </Select>
              </div>
            )}
          </section>
        ))}
        {mine.data && mine.data.history.length > 0 && (
          <section className="rounded-2xl bg-soft p-5">
            <h2 className="text-lg font-semibold text-navy">What you’ve accepted</h2>
            <ul className="mt-2 space-y-1 text-sm text-slate-700">{mine.data.history.map((h) => <li key={`${h.slug}-${h.version}`}>{h.title}, version {h.version} — {fmtDateTime(h.acceptedAt)}</li>)}</ul>
          </section>
        )}
      </div>
    </div>
  );
}

export function LegalView() {
  return <Suspense fallback={<LoadingBlock rows={8} />}><Inner /></Suspense>;
}
