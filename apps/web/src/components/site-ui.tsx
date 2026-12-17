'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { CalendarDays, CheckCircle2, MapPin, Users } from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, LoadingBlock, Notice, Select, Textarea, cn } from '@hnw/ui';
import { CONTACT_TOPICS, CONTACT_TOPIC_LABEL, EMERGENCY_HINT, EMPLOYEE_BANDS, type ContentKind, type EnquiryKind } from '@hnw/validation';
import { api, qs } from '@/lib/api';
import { fmtDate, fmtDateTime, humanize } from '@/lib/format';
import { IMG } from './visuals';

export interface ContentItem {
  id: string; kind: ContentKind; slug: string; title: string; summary: string; category: string | null; city: string | null; image: string | null;
  startsAt: string | null; endsAt: string | null; location: string | null; capacity: number | null; employment: string | null; department: string | null;
  illustrative: boolean; publishedAt: string | null; isDemo: boolean; seatsLeft: number | null;
}
export interface ContentDetail extends ContentItem { body: string; consented: boolean; started: boolean }

export const contentImage = (key: string | null | undefined) => (key && key in IMG ? IMG[key as keyof typeof IMG] : IMG.familyGenerations);
export const CONTENT_PATH: Record<ContentKind, string> = { ARTICLE: '/news-and-blog', STORY: '/success-stories', EVENT: '/health-camp-and-events', JOB: '/careers' };

export function SampleBadge({ item }: { item: Pick<ContentItem, 'isDemo' | 'illustrative' | 'kind'> }) {
  return <>{item.kind === 'STORY' && item.illustrative && <Badge tone="info">Illustrative</Badge>}{item.isDemo && <Badge tone="neutral">Sample</Badge>}</>;
}

export function ContentCard({ item }: { item: ContentItem }) {
  const href = `${CONTENT_PATH[item.kind]}/${item.slug}`;
  return (
    <Link href={href} className="group block h-full rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange">
      <Card className="flex h-full flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lift">
        {item.kind !== 'JOB' && (
          <div className="relative aspect-[16/9]">
            <Image src={contentImage(item.image)} alt="" fill sizes="(min-width: 1024px) 400px, 100vw" className="object-cover transition duration-500 group-hover:scale-[1.03]" />
            {item.kind === 'EVENT' && item.startsAt && (
              <div className="absolute left-3 top-3 rounded-xl bg-white/95 px-3 py-1.5 text-center shadow-card">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-orange-600">{new Date(item.startsAt).toLocaleDateString('en-IN', { month: 'short' })}</div>
                <div className="text-lg font-bold leading-none text-navy">{new Date(item.startsAt).getDate()}</div>
              </div>
            )}
          </div>
        )}
        <div className="flex flex-1 flex-col p-5">
          <div className="flex flex-wrap gap-1.5">
            {item.category && <Badge tone="orange">{humanize(item.category)}</Badge>}
            {item.employment && <Badge tone="orange">{humanize(item.employment)}</Badge>}
            {item.department && <Badge tone="neutral">{item.department}</Badge>}
            <SampleBadge item={item} />
          </div>
          <h3 className="mt-3 font-semibold leading-snug text-navy group-hover:underline">{item.title}</h3>
          <p className="mt-1.5 flex-1 text-sm leading-relaxed text-slate-600">{item.summary}</p>
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
            {item.kind === 'EVENT' && item.startsAt && <span className="inline-flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" aria-hidden />{fmtDateTime(item.startsAt)}</span>}
            {item.city && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" aria-hidden />{item.city}</span>}
            {item.kind === 'EVENT' && item.seatsLeft != null && <span className={cn('inline-flex items-center gap-1', item.seatsLeft === 0 && 'font-semibold text-red-600')}><Users className="h-3.5 w-3.5" aria-hidden />{item.seatsLeft === 0 ? 'Full' : `${item.seatsLeft} places left`}</span>}
            {item.kind !== 'EVENT' && item.publishedAt && <span>{fmtDate(item.publishedAt)}</span>}
          </div>
        </div>
      </Card>
    </Link>
  );
}

/** Published items of one kind, with search and paging. */
export function ContentGrid({ kind, past, filters, empty }: { kind: ContentKind; past?: boolean; filters?: Record<string, string>; empty: { title: string; description: string } }) {
  const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ['site', 'content', kind, past, filters, page], queryFn: () => api<{ total: number; page: number; pages: number; rows: ContentItem[] }>(`/site/content${qs({ kind, past: past ? '1' : '', page, ...filters })}`) });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data!.rows.length) return <EmptyState title={empty.title} description={empty.description} />;
  return (
    <div className="space-y-6">
      <div className={cn('grid gap-5 sm:grid-cols-2', kind === 'JOB' ? 'lg:grid-cols-3' : 'lg:grid-cols-3')}>{q.data!.rows.map((r) => <ContentCard key={r.id} item={r} />)}</div>
      {q.data!.pages > 1 && (
        <div className="flex items-center justify-center gap-3 text-sm">
          <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
          <span className="text-slate-500">Page {q.data!.page} of {q.data!.pages}</span>
          <Button size="sm" variant="secondary" disabled={page >= q.data!.pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
        </div>
      )}
    </div>
  );
}

/** Renders plain-text body paragraphs (blank-line separated). Content is never rendered as HTML. */
export function Prose({ body }: { body: string }) {
  return <div className="space-y-4 text-[15px] leading-relaxed text-slate-700">{body.split(/\n\s*\n/).map((p, i) => <p key={i}>{p}</p>)}</div>;
}

/* ------------------------------------ enquiry form ------------------------------------ */
type FormState = { name: string; email: string; phone: string; city: string; topic: string; organisation: string; employees: string; message: string; link: string; consent: boolean; website: string };
const EMPTY: FormState = { name: '', email: '', phone: '', city: '', topic: '', organisation: '', employees: '', message: '', link: '', consent: false, website: '' };

/** One form for every website enquiry. Fields shown depend on the kind; the server validates again. */
export function EnquiryForm({ kind, contentId, submitLabel = 'Send', messageLabel, doneText, initialTopic }: { kind: EnquiryKind; contentId?: string; submitLabel?: string; messageLabel?: string; doneText?: string; initialTopic?: string | null }) {
  const [f, setF] = useState<FormState>({ ...EMPTY, topic: initialTopic && (CONTACT_TOPICS as readonly string[]).includes(initialTopic) ? initialTopic : '' });
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((o) => ({ ...o, [k]: v }));
  const m = useMutation({
    mutationFn: () => api<{ code: string }>('/site/enquiries', { body: {
      kind, contentId, name: f.name, email: f.email, phone: f.phone, city: f.city || null, topic: kind === 'CONTACT' ? f.topic || null : null,
      organisation: kind === 'CORPORATE' ? f.organisation || null : null, employees: kind === 'CORPORATE' ? f.employees || null : null,
      message: f.message, link: kind === 'CAREERS' ? f.link : '', consent: f.consent, website: f.website,
    } }),
  });
  const id = (k: string) => `enq-${kind.toLowerCase()}-${k}`;
  if (m.isSuccess) {
    return (
      <div className="rounded-2xl bg-emerald-50 p-6 ring-1 ring-emerald-200" role="status">
        <p className="flex items-center gap-2 font-semibold text-emerald-900"><CheckCircle2 className="h-5 w-5" aria-hidden />Thank you, we have received it.</p>
        <p className="mt-1 text-sm text-emerald-900">Your reference is <span className="font-mono font-semibold">{m.data.code}</span>. {doneText ?? 'We reply by email, usually within two working days.'}</p>
      </div>
    );
  }
  const needsPhone = kind === 'EVENT' || kind === 'CORPORATE';
  const showMessage = kind !== 'EVENT';
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); m.mutate(); }} noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" htmlFor={id('name')} required><Input id={id('name')} autoComplete="name" value={f.name} onChange={(e) => set('name', e.target.value)} maxLength={80} /></Field>
        <Field label="Email" htmlFor={id('email')} required><Input id={id('email')} type="email" autoComplete="email" value={f.email} onChange={(e) => set('email', e.target.value)} maxLength={120} /></Field>
        <Field label="Mobile number" htmlFor={id('phone')} required={needsPhone} hint={needsPhone ? undefined : 'Optional'}><Input id={id('phone')} type="tel" autoComplete="tel" inputMode="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} maxLength={16} /></Field>
        <Field label="City" htmlFor={id('city')} hint="Optional"><Input id={id('city')} autoComplete="address-level2" value={f.city} onChange={(e) => set('city', e.target.value)} maxLength={60} /></Field>
        {kind === 'CONTACT' && (
          <Field label="Topic" htmlFor={id('topic')} required className="sm:col-span-2"><Select id={id('topic')} value={f.topic} onChange={(e) => set('topic', e.target.value)}><option value="">Choose a topic</option>{CONTACT_TOPICS.map((t) => <option key={t} value={t}>{CONTACT_TOPIC_LABEL[t]}</option>)}</Select></Field>
        )}
        {kind === 'CORPORATE' && (<>
          <Field label="Organisation" htmlFor={id('org')} required><Input id={id('org')} autoComplete="organization" value={f.organisation} onChange={(e) => set('organisation', e.target.value)} maxLength={120} /></Field>
          <Field label="Number of employees" htmlFor={id('emp')} required><Select id={id('emp')} value={f.employees} onChange={(e) => set('employees', e.target.value)}><option value="">Choose a size</option>{EMPLOYEE_BANDS.map((b) => <option key={b} value={b}>{b}</option>)}</Select></Field>
        </>)}
        {kind === 'CAREERS' && <Field label="Link to your CV or profile" htmlFor={id('link')} hint="Optional, e.g. a LinkedIn or shared document link" className="sm:col-span-2"><Input id={id('link')} type="url" value={f.link} onChange={(e) => set('link', e.target.value)} maxLength={300} placeholder="https://" /></Field>}
      </div>
      {showMessage && (
        <Field label={messageLabel ?? 'Message'} htmlFor={id('msg')} required={kind === 'CONTACT'} hint={kind === 'CONTACT' ? 'Please don’t include medical details here.' : 'Optional'}>
          <Textarea id={id('msg')} rows={4} maxLength={2000} value={f.message} onChange={(e) => set('message', e.target.value)} />
        </Field>
      )}
      {EMERGENCY_HINT.test(f.message) && <Notice tone="danger" title="Is this an emergency?">This form is not monitored around the clock. For a medical emergency call 112, or 108 for an ambulance.</Notice>}
      {/* Honeypot for bots: hidden from people and from assistive technology. */}
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden"><label htmlFor={id('website')}>Website</label><input id={id('website')} tabIndex={-1} autoComplete="off" value={f.website} onChange={(e) => set('website', e.target.value)} /></div>
      <label className="flex items-start gap-2.5 text-sm text-slate-700">
        <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-navy-200 text-orange focus:ring-orange" checked={f.consent} onChange={(e) => set('consent', e.target.checked)} />
        <span>I agree that HNW may use these details to reply to me. They are kept for up to a year and then deleted. See the <Link href="/legal-and-privacy#privacy" className="text-navy underline">privacy notice</Link>.</span>
      </label>
      {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
      <Button type="submit" variant="accent" loading={m.isPending} disabled={!f.consent}>{submitLabel}</Button>
    </form>
  );
}
