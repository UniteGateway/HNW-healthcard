import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight, CheckCircle2, type LucideIcon } from 'lucide-react';
import { Badge, Card, cn } from '@hnw/ui';

/* Static page building blocks. No hooks, so server-rendered pages can pass icons and content to them. */

/** A titled band of page content. */
export function Section({ eyebrow, title, description, children, className, tone = 'plain', id }: { eyebrow?: ReactNode; title?: ReactNode; description?: ReactNode; children: ReactNode; className?: string; tone?: 'plain' | 'soft' | 'navy'; id?: string }) {
  return (
    <section id={id} className={cn(tone === 'soft' && 'bg-soft', tone === 'navy' && 'bg-navy-900 text-white', className)}>
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        {(eyebrow || title || description) && (
          <div className="mb-8 max-w-3xl">
            {eyebrow && <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange">{eyebrow}</p>}
            {title && <h2 className={cn('mt-1.5 text-2xl font-bold tracking-tight sm:text-3xl', tone === 'navy' ? 'text-white' : 'text-navy')}>{title}</h2>}
            {description && <p className={cn('mt-2 text-[15px] leading-relaxed', tone === 'navy' ? 'text-white/75' : 'text-slate-600')}>{description}</p>}
          </div>
        )}
        {children}
      </div>
    </section>
  );
}

export type Feature = { icon: LucideIcon; title: ReactNode; text: ReactNode; href?: string; status?: 'live' | 'soon' | 'partners' };
const STATUS: Record<NonNullable<Feature['status']>, { label: string; tone: 'success' | 'neutral' | 'info' }> = {
  live: { label: 'Live', tone: 'success' }, soon: { label: 'Coming soon', tone: 'neutral' }, partners: { label: 'Through licensed partners', tone: 'info' },
};

export function FeatureGrid({ items, cols = 3 }: { items: Feature[]; cols?: 2 | 3 | 4 }) {
  return (
    <div className={cn('grid gap-4 sm:grid-cols-2', cols === 3 && 'lg:grid-cols-3', cols === 4 && 'lg:grid-cols-4')}>
      {items.map((f, i) => {
        const inner = (
          <Card className="group flex h-full flex-col p-5 transition hover:-translate-y-0.5 hover:shadow-lift">
            <div className="flex items-start justify-between gap-3">
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-orange-50 text-orange-600 [&_svg]:h-5 [&_svg]:w-5" aria-hidden><f.icon /></span>
              {f.status && <Badge tone={STATUS[f.status].tone}>{STATUS[f.status].label}</Badge>}
            </div>
            <h3 className="mt-4 font-semibold text-navy">{f.title}</h3>
            <p className="mt-1.5 flex-1 text-sm leading-relaxed text-slate-600">{f.text}</p>
            {f.href && <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-orange-600">Learn more <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" aria-hidden /></span>}
          </Card>
        );
        return f.href ? <Link key={i} href={f.href} className="block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange">{inner}</Link> : <div key={i}>{inner}</div>;
      })}
    </div>
  );
}

/** Photo on one side, text and bullets on the other. */
export function ImageSplit({ image, eyebrow, title, children, bullets, action, reverse }: { image: string; eyebrow?: ReactNode; title: ReactNode; children?: ReactNode; bullets?: ReactNode[]; action?: ReactNode; reverse?: boolean }) {
  return (
    <div className={cn('grid items-center gap-8 lg:grid-cols-2', reverse && 'lg:[&>*:first-child]:order-2')}>
      <div className="relative aspect-[4/3] overflow-hidden rounded-3xl shadow-card">
        <Image src={image} alt="" fill sizes="(min-width: 1024px) 600px, 100vw" className="object-cover" />
      </div>
      <div>
        {eyebrow && <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange">{eyebrow}</p>}
        <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-navy sm:text-3xl">{title}</h2>
        {children && <div className="mt-3 space-y-3 text-[15px] leading-relaxed text-slate-600">{children}</div>}
        {bullets && <ul className="mt-5 space-y-2.5">{bullets.map((b, i) => <li key={i} className="flex gap-2.5 text-sm text-slate-700"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />{b}</li>)}</ul>}
        {action && <div className="mt-6 flex flex-wrap gap-3">{action}</div>}
      </div>
    </div>
  );
}

export function CtaBand({ title, text, children }: { title: ReactNode; text?: ReactNode; children: ReactNode }) {
  return (
    <section className="mx-auto max-w-7xl px-4 pb-4 sm:px-6">
      <div className="relative isolate overflow-hidden rounded-3xl bg-navy-900 px-6 py-10 text-white shadow-card sm:px-10">
        <div aria-hidden className="absolute -right-16 -top-16 -z-10 h-64 w-64 rounded-full bg-orange/30 blur-3xl" />
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl"><h2 className="text-2xl font-bold tracking-tight">{title}</h2>{text && <p className="mt-2 text-sm text-white/75">{text}</p>}</div>
          <div className="flex flex-wrap gap-3">{children}</div>
        </div>
      </div>
    </section>
  );
}

