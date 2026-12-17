'use client';
import Link from 'next/link';
import { ArrowRight, CalendarDays, HandHeart, MessagesSquare, ShieldCheck, Ticket, Users } from 'lucide-react';
import { Card, CardBody, LoadingBlock, buttonClass } from '@hnw/ui';
import { useMe } from '@/lib/session';
import { GlassStat, IMG, PageHero } from '@/components/visuals';
import { CommNav, PostCard, type PostView } from '@/components/community-ui';
import { CrisisHelp, useData } from '@/components/wellness-ui';

interface Home { groups: number; joined: number; upcomingEvents: number; tickets: number; recent: PostView[] }
const LINKS = [
  { href: '/community/groups', icon: Users, title: 'Peer groups', text: 'Walkers, home cooks, new parents, caregivers and more.' },
  { href: '/community/events', icon: CalendarDays, title: 'Events & camps', text: 'Free health camps, walks and webinars near you.' },
  { href: '/community/volunteering', icon: HandHeart, title: 'Volunteer', text: 'Help at camps, blood drives and school talks.' },
  { href: '/community/safety-reporting', icon: ShieldCheck, title: 'Report a concern', text: 'Tell us about unsafe practice, fake providers or harassment.' },
];

function Mine() {
  const q = useData<Home>('/community/home', 'comm');
  if (q.isLoading || !q.data) return <LoadingBlock rows={3} />;
  const h = q.data;
  return (
    <section className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
      <div className="space-y-3">
        <div className="flex items-center justify-between"><h2 className="text-lg font-semibold text-navy">Latest discussions</h2><Link href="/community/discussion-feed" className="text-sm font-semibold text-orange-600 hover:underline">See all</Link></div>
        {h.recent.map((p) => <PostCard key={p.id} p={p} />)}
      </div>
      <div className="space-y-4">
        <Card><CardBody className="grid grid-cols-2 gap-4">
          <div><p className="text-2xl font-bold text-navy">{h.joined}<span className="text-sm text-slate-400"> / {h.groups}</span></p><p className="text-sm text-slate-500">groups joined</p></div>
          <div><p className="text-2xl font-bold text-navy">{h.tickets}</p><p className="text-sm text-slate-500">event tickets</p></div>
          <Link href="/community/create-post" className={buttonClass({ variant: 'accent', size: 'sm', className: 'col-span-2' })}><MessagesSquare className="h-4 w-4" /> Start a discussion</Link>
          <Link href="/community/event-ticket" className={buttonClass({ variant: 'secondary', size: 'sm', className: 'col-span-2' })}><Ticket className="h-4 w-4" /> My tickets</Link>
        </CardBody></Card>
        <CrisisHelp />
      </div>
    </section>
  );
}

export default function CommunityHome() {
  const me = useMe().data;
  return (
    <>
      <PageHero image={IMG.community} eyebrow="HNW Community" title="Better health, together" description="Share what works, find support from people who understand, and join free health camps and events — in a moderated, respectful space." priority>
        <Link href={me ? '/community/groups' : '/login?next=/community/groups'} className={buttonClass({ variant: 'accent' })}>Find a group <ArrowRight className="h-4 w-4" /></Link>
        <div className="mt-6 flex flex-wrap gap-3"><GlassStat value="Moderated" label="By trained HNW staff" /><GlassStat value="Anonymous" label="Posting when you need it" /><GlassStat value="No selling" label="No ads or medicine sales" /></div>
      </PageHero>
      <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6">
        <CommNav />
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {LINKS.map((l) => <Link key={l.href} href={l.href} className="group"><Card className="h-full transition group-hover:-translate-y-0.5 group-hover:shadow-lift"><CardBody className="space-y-2"><span className="grid h-10 w-10 place-items-center rounded-2xl bg-violet-50 text-violet-700"><l.icon className="h-5 w-5" /></span><h2 className="font-semibold text-navy">{l.title}</h2><p className="text-sm text-slate-600">{l.text}</p></CardBody></Card></Link>)}
        </section>
        {me && <Mine />}
      </div>
    </>
  );
}
