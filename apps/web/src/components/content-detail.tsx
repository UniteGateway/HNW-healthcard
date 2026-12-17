'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Briefcase, CalendarDays, MapPin, Users } from 'lucide-react';
import { Badge, ErrorState, LoadingBlock, Notice } from '@hnw/ui';
import type { ContentKind } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime, humanize } from '@/lib/format';
import { CONTENT_PATH, EnquiryForm, Prose, SampleBadge, contentImage, type ContentDetail } from './site-ui';

const BACK: Record<ContentKind, string> = { ARTICLE: 'All news', STORY: 'All stories', EVENT: 'All events', JOB: 'All jobs' };

/** Detail page for any published website item; events and jobs include their sign-up form. */
export function ContentDetailPage({ slug, kind }: { slug: string; kind: ContentKind }) {
  const q = useQuery({ queryKey: ['site', 'item', slug], queryFn: () => api<ContentDetail>(`/site/content/${encodeURIComponent(slug)}`) });
  if (q.isLoading) return <div className="mx-auto max-w-4xl px-4 py-10"><LoadingBlock rows={6} /></div>;
  if (q.error || (q.data && q.data.kind !== kind)) return <div className="mx-auto max-w-4xl px-4 py-10"><ErrorState error={q.error ?? new Error('Not found')} /></div>;
  const c = q.data!;
  const full = c.kind === 'EVENT' && c.seatsLeft === 0;
  return (
    <article>
      {c.kind !== 'JOB' && (
        <div className="relative h-56 sm:h-80">
          <Image src={contentImage(c.image)} alt="" fill priority sizes="100vw" className="object-cover" />
          <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-navy-900/70 to-transparent" />
        </div>
      )}
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <Link href={CONTENT_PATH[kind]} className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-navy"><ArrowLeft className="h-4 w-4" aria-hidden />{BACK[kind]}</Link>
        <div className="mt-4 flex flex-wrap gap-1.5">{c.category && <Badge tone="orange">{humanize(c.category)}</Badge>}{c.employment && <Badge tone="orange">{humanize(c.employment)}</Badge>}<SampleBadge item={c} /></div>
        <h1 className="mt-3 text-3xl font-bold tracking-tight text-navy sm:text-4xl">{c.title}</h1>
        <p className="mt-3 text-lg text-slate-600">{c.summary}</p>
        <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-600">
          {c.kind === 'EVENT' && c.startsAt && <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-4 w-4" aria-hidden />{fmtDateTime(c.startsAt)}{c.endsAt ? ` – ${new Date(c.endsAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })}` : ''}</span>}
          {c.location && <span className="inline-flex items-center gap-1.5"><MapPin className="h-4 w-4" aria-hidden />{c.location}</span>}
          {c.kind !== 'EVENT' && c.city && <span className="inline-flex items-center gap-1.5"><MapPin className="h-4 w-4" aria-hidden />{c.city}</span>}
          {c.department && <span className="inline-flex items-center gap-1.5"><Briefcase className="h-4 w-4" aria-hidden />{c.department}</span>}
          {c.kind === 'EVENT' && c.seatsLeft != null && <span className="inline-flex items-center gap-1.5"><Users className="h-4 w-4" aria-hidden />{full ? 'Full' : `${c.seatsLeft} of ${c.capacity} places left`}</span>}
          {c.kind !== 'EVENT' && c.publishedAt && <span>Published {fmtDate(c.publishedAt)}</span>}
        </div>
        {c.kind === 'STORY' && (c.illustrative
          ? <Notice tone="info" className="mt-6">This is an illustrative story written to show how HNW can be used. It is not a real person’s account.</Notice>
          : c.consented && <Notice tone="info" className="mt-6">Shared with the written consent of the people in it. Names and details may be changed for privacy.</Notice>)}
        <div className="mt-8"><Prose body={c.body} /></div>
        {c.kind === 'EVENT' && (
          <section className="mt-10 rounded-3xl bg-soft p-6 sm:p-8" aria-labelledby="reg">
            <h2 id="reg" className="text-xl font-bold text-navy">Register</h2>
            {c.started ? <p className="mt-2 text-sm text-slate-600">Registration has closed.</p> : full ? <p className="mt-2 text-sm text-slate-600">This event is full. Look out for the next one on our events page.</p> : (
              <div className="mt-4"><EnquiryForm kind="EVENT" contentId={c.id} submitLabel="Register" doneText='Please bring this reference with you. We’ll send a reminder the day before.' /></div>
            )}
            <p className="mt-4 text-xs text-slate-500">Screening camps don’t diagnose conditions. In an emergency call 112, or 108 for an ambulance.</p>
          </section>
        )}
        {c.kind === 'JOB' && (
          <section className="mt-10 rounded-3xl bg-soft p-6 sm:p-8" aria-labelledby="apply">
            <h2 id="apply" className="text-xl font-bold text-navy">Apply</h2>
            <p className="mt-1 text-sm text-slate-600">Tell us why you’d like this role. Share a link to your CV; please don’t paste identity documents.</p>
            <div className="mt-4"><EnquiryForm kind="CAREERS" contentId={c.id} submitLabel="Send application" messageLabel="Why this role?" doneText='Our team reviews every application and replies within two weeks.' /></div>
          </section>
        )}
      </div>
    </article>
  );
}
