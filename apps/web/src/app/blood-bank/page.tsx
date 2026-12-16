'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ArrowRight, CalendarHeart, ClipboardCheck, Droplet, HandHeart, HeartPulse, Inbox, MapPin, Megaphone, Search, ShieldCheck, Syringe } from 'lucide-react';
import { Card, CardBody, LoadingBlock, Select, buttonClass } from '@hnw/ui';
import { BLOOD_COMPONENT_LABEL, BLOOD_COMPONENTS, BLOOD_GROUP_LABEL } from '@hnw/validation';
import { useMe } from '@/lib/session';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { useBloodDirectory, useBloodDrives, useDonor, useMyBloodRequests } from '@/lib/blood';
import { BloodNav, BloodSafety, GROUP_ORDER, GroupChip, RequestBadge } from '@/components/blood-ui';
import { GlassStat, IMG, PageHero } from '@/components/visuals';

const STEPS = [
  { icon: ClipboardCheck, title: 'Check you can donate', text: 'Answer a few quick questions. A doctor at the centre makes the final check on the day.' },
  { icon: CalendarHeart, title: 'Book a time', text: 'Choose a licensed blood centre or a blood drive near you.' },
  { icon: Syringe, title: 'Donate in about 10 minutes', text: '350 or 450 ml, then rest with a drink and a snack. The whole visit takes under an hour.' },
  { icon: HeartPulse, title: 'Help up to 3 patients', text: 'Your blood is tested and separated into red cells, plasma and platelets.' },
];

export default function BloodHome() {
  const router = useRouter();
  const me = useMe().data;
  const dir = useBloodDirectory();
  const drives = useBloodDrives();
  const donor = useDonor(!!me);
  const reqs = useMyBloodRequests(!!me);
  const [f, setF] = useState({ group: 'O_POS', component: 'PRBC', city: '' });
  const total = (dir.data?.banks ?? []).reduce((a, b) => a + b.unitsAvailable, 0);
  const open = (reqs.data ?? []).filter((r) => r.status === 'SUBMITTED' || r.status === 'ACCEPTED');
  const go = (href: string) => (me ? href : `/login?next=${encodeURIComponent(href)}`);
  const d = donor.data?.donor;
  return (
    <>
      <PageHero image={IMG.bloodDonation} eyebrow="HNW Blood Bank" title="Find blood. Give blood." description="See what licensed blood centres near you have in stock, send a request for a patient, and become a voluntary donor. Blood is never sold — and HNW charges nothing." priority>
        <form onSubmit={(e) => { e.preventDefault(); router.push(`/blood-bank/availability-search?group=${f.group}&component=${f.component}${f.city ? `&city=${encodeURIComponent(f.city)}` : ''}`); }} className="grid gap-2 rounded-3xl bg-white/95 p-2 shadow-lift sm:grid-cols-[1fr_1.3fr_1fr_auto]">
          <Select aria-label="Patient's blood group" value={f.group} onChange={(e) => setF({ ...f, group: e.target.value })} className="border-0 bg-transparent">{GROUP_ORDER.map((g) => <option key={g} value={g}>{BLOOD_GROUP_LABEL[g]}</option>)}</Select>
          <Select aria-label="Component" value={f.component} onChange={(e) => setF({ ...f, component: e.target.value })} className="border-0 bg-transparent">{BLOOD_COMPONENTS.map((c) => <option key={c} value={c}>{BLOOD_COMPONENT_LABEL[c]}</option>)}</Select>
          <Select aria-label="City" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} className="border-0 bg-transparent"><option value="">All cities</option>{(dir.data?.cities ?? []).map((c) => <option key={c.city}>{c.city}</option>)}</Select>
          <button className={buttonClass({ variant: 'accent' })}><Search className="h-4 w-4" /> Find blood</button>
        </form>
        <div className="mt-6 flex flex-wrap gap-3">
          <GlassStat value={dir.data?.banks.length ?? '—'} label="Licensed blood centres" />
          <GlassStat value={dir.data ? total : '—'} label="Units in stock now" />
          <GlassStat value="₹0" label="HNW fee, always" />
        </div>
      </PageHero>

      <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6">
        <BloodNav />
        <BloodSafety />

        {open.map((r) => (
          <Link key={r.id} href={`/blood-bank/request-tracking?code=${r.code}`} className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-navy p-5 text-white shadow-card transition hover:bg-navy-600">
            <span className="flex items-center gap-3"><GroupChip group={r.bloodGroup} /><span><span className="block font-semibold">{r.units} × {BLOOD_COMPONENT_LABEL[r.component]} for {r.patientInitials}</span><span className="text-sm text-white/70">{r.code} · {r.bank.name} · needed by {fmtDateTime(r.neededBy)}</span></span></span>
            <span className="flex items-center gap-2"><RequestBadge status={r.status} /><ArrowRight className="h-4 w-4" /></span>
          </Link>
        ))}

        <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
          <nav aria-label="Blood bank shortcuts" className="grid grid-cols-2 gap-3">
            {[
              { href: '/blood-bank/request-form', label: 'Request blood', hint: 'For a patient in hospital', icon: Inbox, auth: true },
              { href: '/blood-bank/directory', label: 'Blood centres', hint: 'Hours, helplines, charges', icon: MapPin },
              { href: '/blood-bank/donor-registration', label: 'Become a donor', hint: 'Free, voluntary, unpaid', icon: HandHeart, auth: true },
              { href: '/blood-bank/donation-appointment', label: 'Book a donation', hint: 'At a centre or a drive', icon: CalendarHeart, auth: true },
              { href: '/blood-bank/donor-matching', label: 'Patients near you', hint: 'Requests your group can help', icon: Droplet, auth: true },
              { href: '/blood-bank/blood-drives', label: 'Blood drives', hint: 'Camps near you', icon: Megaphone },
            ].map((a) => (
              <Link key={a.href} href={a.auth ? go(a.href) : a.href} className="group flex items-center gap-3 rounded-2xl bg-white p-4 shadow-card ring-1 ring-navy-100/60 transition hover:-translate-y-0.5 hover:shadow-lift">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-rose-50 text-rose-600 transition group-hover:bg-rose-600 group-hover:text-white"><a.icon className="h-5 w-5" aria-hidden /></span>
                <span className="min-w-0"><span className="block font-semibold text-navy">{a.label}</span><span className="block truncate text-xs text-slate-500">{a.hint}</span></span>
              </Link>
            ))}
          </nav>

          <Card className="overflow-hidden">
            <div className="bg-gradient-to-br from-rose-600 to-rose-800 p-5 text-white">
              <p className="text-xs font-semibold uppercase tracking-wider text-rose-100">Your donor card</p>
              {!me ? <p className="mt-2 text-lg font-semibold">Sign in to register as a donor</p> : donor.isLoading ? <LoadingBlock rows={2} /> : d ? (
                <div className="mt-3 flex items-center gap-4">
                  <GroupChip group={d.bloodGroup} size="lg" />
                  <div><p className="text-lg font-semibold">{d.name}</p><p className="font-mono text-sm text-rose-100">{d.donorCode}</p><p className="text-sm text-rose-100">{donor.data?.recognition?.donations ?? 0} donations · {d.groupConfirmed ? 'group confirmed' : 'group not yet confirmed'}</p></div>
                </div>
              ) : <p className="mt-2 text-lg font-semibold">You’re not registered as a donor yet</p>}
            </div>
            <CardBody className="space-y-3 text-sm">
              {d ? (
                <>
                  <p>{d.permanentlyDeferred ? 'The blood centre has advised you not to donate. Thank you for wanting to help.' : d.canBookNow ? 'You can donate now.' : `You can next donate from ${fmtDate(d.nextEligible.WHOLE_BLOOD)}.`}</p>
                  <div className="flex flex-wrap gap-2">
                    {!d.permanentlyDeferred && <Link href="/blood-bank/donation-appointment" className={buttonClass({ variant: 'accent', size: 'sm' })}>Book a donation</Link>}
                    <Link href="/blood-bank/donation-history" className={buttonClass({ variant: 'secondary', size: 'sm' })}>My donations</Link>
                  </div>
                </>
              ) : (
                <>
                  <p>Most healthy adults aged 18–65 who weigh at least 45 kg can donate every 3 months (4 months for women).</p>
                  <Link href={go('/blood-bank/donor-registration')} className={buttonClass({ variant: 'accent', size: 'sm' })}>Register as a donor</Link>
                </>
              )}
            </CardBody>
          </Card>
        </div>

        <section>
          <h2 className="text-xl font-semibold text-navy">How donating works</h2>
          <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <Card key={s.title}><CardBody className="space-y-2">
                <span className="grid h-10 w-10 place-items-center rounded-2xl bg-rose-50 text-rose-600"><s.icon className="h-5 w-5" /></span>
                <p className="text-xs font-semibold text-slate-500">Step {i + 1}</p>
                <h3 className="font-semibold text-navy">{s.title}</h3>
                <p className="text-sm text-slate-600">{s.text}</p>
              </CardBody></Card>
            ))}
          </div>
        </section>

        <section className="space-y-3">
          <div className="flex items-end justify-between"><h2 className="text-xl font-semibold text-navy">Upcoming blood drives</h2><Link href="/blood-bank/blood-drives" className="text-sm font-semibold text-orange-600 hover:underline">See all</Link></div>
          {drives.isLoading ? <LoadingBlock rows={2} /> : (drives.data ?? []).length === 0 ? <p className="text-sm text-slate-500">No drives are scheduled right now.</p> : (
            <div className="grid gap-4 md:grid-cols-3">
              {(drives.data ?? []).slice(0, 3).map((dr) => (
                <Card key={dr.id}><CardBody className="space-y-1">
                  <p className="text-xs font-semibold uppercase tracking-wider text-rose-600">{fmtDate(dr.startsAt)}</p>
                  <p className="font-semibold text-navy">{dr.title}</p>
                  <p className="text-sm text-slate-600">{dr.venue}, {dr.city}</p>
                  <p className="text-xs text-slate-500">By {dr.bank} · {dr.seatsLeft} places left</p>
                  <Link href={go(`/blood-bank/donation-appointment?drive=${dr.id}`)} className="inline-block pt-1 text-sm font-semibold text-orange-600 hover:underline">Book a place</Link>
                </CardBody></Card>
              ))}
            </div>
          )}
        </section>

        <section className="flex gap-3 rounded-3xl bg-navy-50 p-5 text-sm text-slate-700">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-navy" />
          <p><span className="font-semibold text-navy">Only licensed blood centres.</span> Every centre on HNW holds a blood centre licence under the Drugs and Cosmetics Rules and a bio-medical waste authorisation, checked by HNW. Test results stay confidential with the centre that tested you.</p>
        </section>
      </div>
    </>
  );
}
