'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, CheckCircle2, CircleAlert } from 'lucide-react';
import { Badge, Card, CardBody, EmptyState, LoadingBlock } from '@hnw/ui';
import { CAMP_STATUS_LABEL, SCREENING_KIND_LABEL } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { noticeLabel, type CalendarEvent } from '@/lib/bsquare';
import { BsqPage } from '@/components/bsquare-ui';

function Events() {
  const q = useQuery({ queryKey: ['bsq', 'calendar'], queryFn: () => api<{ events: CalendarEvent[]; linked: number }>('/bsq/calendar') });
  if (q.isLoading || !q.data) return <LoadingBlock rows={4} />;
  if (!q.data.linked) return <EmptyState icon={<CalendarDays className="h-8 w-8" />} title="No school linked yet" description="When your child’s school invites you, link it to see health camps and school dates here." action={<Link href="/bsquare/school-communications#invites" className="text-sm font-semibold text-orange-600 hover:underline">Link a school</Link>} />;
  if (!q.data.events.length) return <EmptyState icon={<CalendarDays className="h-8 w-8" />} title="Nothing coming up" description="Health camps and dates your school shares will appear here." />;
  return (
    <ol className="relative space-y-4 border-l-2 border-sky-100 pl-6">
      {q.data.events.map((e) => {
        const d = new Date(e.date);
        return (
          <li key={`${e.type}-${e.id}`} className="relative">
            <span className="absolute -left-[33px] top-4 h-4 w-4 rounded-full border-4 border-white bg-sky-500 shadow" aria-hidden />
            <Card><CardBody className="flex flex-col gap-3 sm:flex-row sm:items-start">
              <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-navy text-white"><span className="text-center leading-tight"><span className="block text-xl font-bold">{d.getDate()}</span><span className="text-xs uppercase">{d.toLocaleString('en-IN', { month: 'short' })}</span></span></div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-navy">{e.title}</p><Badge tone={e.type === 'CAMP' ? 'info' : 'neutral'}>{e.type === 'CAMP' ? 'Health camp' : noticeLabel(e.type)}</Badge>{e.status && <Badge tone={e.status === 'CONFIRMED' ? 'success' : e.status === 'COMPLETED' ? 'neutral' : 'warning'}>{CAMP_STATUS_LABEL[e.status as keyof typeof CAMP_STATUS_LABEL] ?? e.status}</Badge>}</div>
                <p className="text-sm text-slate-500">{e.school} · {fmtDate(e.date)}</p>
                <p className="text-sm text-slate-600">{e.detail}</p>
                {e.kinds.length > 0 && <p className="text-xs text-slate-500">Checks: {e.kinds.map((k) => SCREENING_KIND_LABEL[k]).join(', ')}</p>}
                {e.children.map((c) => <p key={c.name} className={`flex items-center gap-1.5 text-sm ${c.consented ? 'text-emerald-700' : 'text-amber-700'}`}>{c.consented ? <CheckCircle2 className="h-4 w-4" aria-hidden /> : <CircleAlert className="h-4 w-4" aria-hidden />}{c.name}: {c.consented ? 'you consented to screening' : <>no screening consent. <Link className="underline" href="/bsquare/parental-consent">Review consent</Link></>}</p>)}
              </div>
            </CardBody></Card>
          </li>
        );
      })}
    </ol>
  );
}

export default function CalendarPage() {
  return <BsqPage title="School calendar" description="Health camps and dates from schools you’ve linked." needChild={false}>{() => <Events />}</BsqPage>;
}
