'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ChevronDown, Gavel, LifeBuoy, MessagesSquare, PhoneCall, Search } from 'lucide-react';
import { Card, Input, Notice } from '@hnw/ui';
import { PageHero, IMG } from '@/components/visuals';
import { HELP_ARTICLES } from '@/lib/support';

export default function HelpCentre() {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const list = useMemo(() => HELP_ARTICLES.filter((a) => !q || `${a.q} ${a.a} ${a.topic}`.toLowerCase().includes(q.toLowerCase())), [q]);
  const topics = Array.from(new Set(list.map((a) => a.topic)));
  return (
    <div className="space-y-6">
      <PageHero image={IMG.familyHome} eyebrow="Help centre" title="How can we help?" description="Answers to common questions, and ways to reach the HNW team." size="sm">
        <div className="relative mt-5 max-w-xl"><Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><Input aria-label="Search help" placeholder="Search, e.g. refund, report, card" value={q} onChange={(e) => setQ(e.target.value)} className="h-12 pl-10" /></div>
      </PageHero>
      <Notice tone="danger" title="In an emergency, don't wait for support">Call <a className="font-semibold underline" href="tel:112">112</a>, or <a className="font-semibold underline" href="tel:108">108</a> for an ambulance. <Link href="/support/emergency-directory" className="underline">All emergency numbers</Link></Notice>
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { href: '/support/live-chat', icon: MessagesSquare, title: 'Live chat', text: 'Usually a reply within an hour' },
          { href: '/support/support-ticket', icon: LifeBuoy, title: 'Support request', text: 'Reply within 24 hours' },
          { href: '/support/grievance-tracker', icon: Gavel, title: 'File a grievance', text: 'Acknowledged in 48 hours, resolved in 30 days' },
        ].map((c) => (
          <Link key={c.href} href={c.href} className="rounded-2xl bg-white p-5 shadow-card ring-1 ring-navy-100/60 transition hover:-translate-y-0.5 hover:shadow-lift">
            <c.icon className="h-6 w-6 text-orange" /><p className="mt-3 font-semibold text-navy">{c.title}</p><p className="text-sm text-slate-600">{c.text}</p>
          </Link>
        ))}
      </div>
      {topics.length === 0 ? <Card className="p-6 text-center text-sm text-slate-600">No answers match “{q}”. <Link href="/support/support-ticket" className="font-semibold text-orange-600 underline">Ask the team</Link></Card> : topics.map((topic) => (
        <section key={topic}>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">{topic}</h2>
          <div className="divide-y divide-navy-50 overflow-hidden rounded-2xl bg-white ring-1 ring-navy-100/60">
            {list.filter((a) => a.topic === topic).map((a) => (
              <div key={a.id}>
                <button type="button" aria-expanded={open === a.id} onClick={() => setOpen(open === a.id ? null : a.id)} className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left font-medium text-navy hover:bg-soft">
                  {a.q}<ChevronDown className={`h-4 w-4 shrink-0 transition ${open === a.id ? 'rotate-180' : ''}`} />
                </button>
                {open === a.id && <div className="px-5 pb-4 text-sm text-slate-600"><p>{a.a}</p>{a.link && <Link href={a.link[0]} className="mt-2 inline-block font-semibold text-orange-600 underline">{a.link[1]}</Link>}</div>}
              </div>
            ))}
          </div>
        </section>
      ))}
      <p className="flex items-center gap-2 text-sm text-slate-500"><PhoneCall className="h-4 w-4" /> HNW support does not give medical advice. For health questions, consult a doctor.</p>
    </div>
  );
}
