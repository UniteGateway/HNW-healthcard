'use client';
import { useState } from 'react';
import { BookOpen, Clock } from 'lucide-react';
import { Card, CardBody, Notice, cn } from '@hnw/ui';
import { LEARN_TOPICS } from '@hnw/validation';
import { WealthPage } from '@/components/wealth-ui';

export default function Learn() {
  const [open, setOpen] = useState<string>(LEARN_TOPICS[0].slug);
  const t = LEARN_TOPICS.find((x) => x.slug === open)!;
  return (
    <WealthPage open title="Learn" description="Short, plain-language guides. Education only — not advice about what you should buy.">
      <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
        <nav aria-label="Topics" className="space-y-2">
          {LEARN_TOPICS.map((x) => (
            <button key={x.slug} type="button" onClick={() => setOpen(x.slug)} aria-current={open === x.slug}
              className={cn('flex w-full items-start gap-3 rounded-2xl p-3 text-left text-sm transition', open === x.slug ? 'bg-navy text-white' : 'bg-white ring-1 ring-navy-50 hover:ring-navy-200')}>
              <BookOpen className="mt-0.5 h-4 w-4 shrink-0" /><span><span className="font-semibold">{x.title}</span><span className={cn('mt-0.5 flex items-center gap-1 text-xs', open === x.slug ? 'text-white/70' : 'text-slate-500')}><Clock className="h-3 w-3" /> {x.minutes} min read</span></span>
            </button>
          ))}
        </nav>
        <Card><CardBody className="space-y-4">
          <h2 className="text-2xl font-semibold text-navy">{t.title}</h2>
          {t.body.map((p, i) => <p key={i} className="leading-relaxed text-slate-700">{p}</p>)}
          <Notice tone="info">For advice about your own situation, book a session with a SEBI-registered investment adviser.</Notice>
        </CardBody></Card>
      </div>
    </WealthPage>
  );
}
