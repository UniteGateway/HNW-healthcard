'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { LifeBuoy, MessageCircle, Phone, Siren } from 'lucide-react';
import { Badge, Card, CardBody, CardHeader, Notice, buttonClass } from '@hnw/ui';
import { api } from '@/lib/api';
import { HELP_ARTICLES, STATUS_TONE, type TicketSummary } from '@/lib/support';
import { fmtDate, humanize } from '@/lib/format';
import { MemberPage } from '@/components/member-ui';

function Inner() {
  const q = useQuery({ queryKey: ['tickets'], queryFn: () => api<TicketSummary[]>('/support/tickets') });
  const open = (q.data ?? []).filter((t) => !['RESOLVED', 'CLOSED'].includes(t.status));
  return (
    <div className="space-y-6">
      <Notice tone="danger"><span className="flex items-center gap-2"><Siren className="h-4 w-4" /> In an emergency call <a href="tel:112" className="font-bold underline">112</a>, or <a href="tel:108" className="font-bold underline">108</a> for an ambulance. Don&apos;t wait for a support reply.</span></Notice>
      <div className="grid gap-4 sm:grid-cols-3">
        <Link href="/support/live-chat" className={buttonClass({ variant: 'accent', className: 'justify-center' })}><MessageCircle className="h-4 w-4" /> Chat with us</Link>
        <Link href="/support/support-ticket" className={buttonClass({ variant: 'secondary', className: 'justify-center' })}><LifeBuoy className="h-4 w-4" /> Raise a request</Link>
        <Link href="/support/emergency-directory" className={buttonClass({ variant: 'secondary', className: 'justify-center' })}><Phone className="h-4 w-4" /> Emergency numbers</Link>
      </div>
      <Card>
        <CardHeader title="Your open requests" />
        <CardBody>
          {!open.length ? <p className="text-sm text-slate-500">No open requests.</p> : (
            <ul className="divide-y divide-navy-50">{open.map((t) => (
              <li key={t.id}><Link href={`/support/tickets/${t.id}`} className="flex items-center justify-between gap-3 py-3 text-sm hover:text-orange"><span><span className="font-medium text-navy">{t.subject}</span><span className="block text-xs text-slate-500">{t.code} · resolve by {fmtDate(t.resolveBy)}</span></span><Badge tone={STATUS_TONE[t.status]}>{humanize(t.status)}</Badge></Link></li>
            ))}</ul>
          )}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Common questions" />
        <CardBody>
          <div className="divide-y divide-navy-50">{HELP_ARTICLES.slice(0, 8).map((a) => (
            <details key={a.id} className="group py-3">
              <summary className="cursor-pointer list-none text-sm font-medium text-navy marker:hidden">{a.q}</summary>
              <p className="mt-2 text-sm text-slate-600">{a.a}</p>
              {a.link && <Link href={a.link[0]} className="mt-1 inline-block text-sm font-semibold text-orange">{a.link[1]} →</Link>}
            </details>
          ))}</div>
          <Link href="/support" className="mt-3 inline-block text-sm font-semibold text-orange">All help articles →</Link>
        </CardBody>
      </Card>
    </div>
  );
}

export default function MemberHelpPage() {
  return <MemberPage title="Help" description="Answers, your open requests and ways to reach us.">{() => <Inner />}</MemberPage>;
}
