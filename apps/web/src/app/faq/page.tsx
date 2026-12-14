'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { Input } from '@hnw/ui';
import { FAQ } from '@/lib/faq';
import { LinkButton } from '@/components/link-button';
import { IMG, PageHero } from '@/components/visuals';
import { CtaBand, Section } from '@/components/site-blocks';

export default function Faq() {
  const [q, setQ] = useState('');
  const groups = useMemo(() => {
    const t = q.trim().toLowerCase();
    return FAQ.map((g) => ({ ...g, items: g.items.filter((i) => !t || `${i.q} ${i.a}`.toLowerCase().includes(t)) })).filter((g) => g.items.length);
  }, [q]);
  return (
    <div>
      <PageHero image={IMG.familyGenerations} priority eyebrow="Help" title="Frequently asked questions" description="Quick answers about membership, appointments, records, payments and partnering with HNW.">
        <div className="relative max-w-xl">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" aria-hidden />
          <Input aria-label="Search the FAQ" placeholder="Search questions" value={q} onChange={(e) => setQ(e.target.value)} className="h-12 rounded-full pl-12 text-navy" />
        </div>
      </PageHero>
      <Section>
        {groups.length === 0 ? <p className="text-sm text-slate-600">No questions match “{q}”. Try another word, or <Link href="/contact-us" className="text-navy underline">ask us</Link>.</p> : (
          <div className="grid gap-10 lg:grid-cols-[220px_1fr]">
            <nav aria-label="FAQ topics" className="hidden lg:block"><ul className="sticky top-24 space-y-1 text-sm">{groups.map((g) => <li key={g.group}><a href={`#${g.group.toLowerCase().replace(/\W+/g, '-')}`} className="block rounded-lg px-3 py-1.5 text-slate-600 hover:bg-soft hover:text-navy">{g.group}</a></li>)}</ul></nav>
            <div className="space-y-8">
              {groups.map((g) => (
                <div key={g.group} id={g.group.toLowerCase().replace(/\W+/g, '-')} className="scroll-mt-24">
                  <h2 className="text-lg font-semibold text-navy">{g.group}</h2>
                  <div className="mt-3 divide-y divide-navy-50 rounded-2xl bg-white ring-1 ring-navy-100/60">
                    {g.items.map((i) => (
                      <details key={i.q} className="group px-5 py-4" open={!!q.trim()}>
                        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium text-navy">{i.q}<ChevronDown className="h-4 w-4 shrink-0 text-slate-400 transition group-open:rotate-180" aria-hidden /></summary>
                        <p className="mt-2 text-sm leading-relaxed text-slate-600">{i.a} {i.href && <Link href={i.href} className="text-navy underline">Learn more</Link>}</p>
                      </details>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </Section>
      <CtaBand title="Still need help?" text="Members can raise a support request from their account. Anyone can write to us.">
        <LinkButton href="/support" variant="accent">Help centre</LinkButton>
        <LinkButton href="/contact-us" variant="secondary" className="bg-white/10 text-white ring-white/25 hover:bg-white/20">Contact us</LinkButton>
      </CtaBand>
    </div>
  );
}
