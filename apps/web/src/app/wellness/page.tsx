'use client';
import Link from 'next/link';
import { ArrowRight, Brain, Dumbbell, Footprints, Moon, Salad, Scale, Trophy, Watch } from 'lucide-react';
import { Badge, Card, CardBody, LoadingBlock, Notice, buttonClass } from '@hnw/ui';
import { BMI_BAND_LABEL, FITNESS_GOAL_LABEL, MOOD_LABEL, type BmiBand, type FitnessGoal } from '@hnw/validation';
import { useMe } from '@/lib/session';
import { GlassStat, IMG, PageHero } from '@/components/visuals';
import { BAND_TONE, Ring, WellNav, WellSafety, useData, type Dashboard } from '@/components/wellness-ui';

const TOOLS = [
  { href: '/wellness/fitness-plan', icon: Dumbbell, title: 'Fitness plan', text: 'A simple weekly plan from your assessment, building towards 150 active minutes.' },
  { href: '/wellness/bmi-trends', icon: Scale, title: 'BMI & weight', text: 'Track weight and waist with the cut-offs used for Indian adults.' },
  { href: '/wellness/meal-plan', icon: Salad, title: 'Meal ideas', text: 'Everyday Indian meal ideas for veg, egg, non-veg, vegan and Jain diets.' },
  { href: '/wellness/sleep-dashboard', icon: Moon, title: 'Sleep', text: 'Log sleep and see how often you get 7–9 hours.' },
  { href: '/wellness/mental-wellness', icon: Brain, title: 'Mental wellness', text: 'Mood check-ins, a private self-check, and help when you need it.' },
  { href: '/wellness/challenges', icon: Trophy, title: 'Challenges', text: 'Friendly challenges with badges — no money, no pressure.' },
];

function Summary() {
  const d = useData<Dashboard>('/wellness/dashboard');
  if (d.isLoading || !d.data) return <LoadingBlock rows={3} />;
  const x = d.data;
  return (
    <section className="space-y-4">
      {!x.assessed && (
        <Card className="border-l-4 border-l-emerald-500"><CardBody className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm"><span className="font-semibold text-navy">Start with a 3-minute assessment.</span> It checks whether it’s safe to step up activity and builds your plan.</p>
          <Link href="/wellness/fitness-assessment" className={buttonClass({ variant: 'accent', size: 'sm' })}>Take the assessment</Link>
        </CardBody></Card>
      )}
      {x.readiness === 'DOCTOR_FIRST' && <Notice tone="warning" title="Check with a doctor before stepping up">Your answers suggest talking to a doctor first. Until then, your plan keeps to light activity. <Link className="font-semibold underline" href="/telemedicine/available-doctors">Talk to a doctor online</Link></Notice>}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-1"><CardBody className="space-y-3">
          <p className="text-sm font-semibold text-navy">This week</p>
          <Ring value={x.activeMinutes} target={x.weeklyTarget} label="active minutes" sub="Vigorous minutes count double" />
          <p className="text-sm text-slate-600">{x.workouts} workout{x.workouts === 1 ? '' : 's'} · {x.steps.toLocaleString('en-IN')} steps logged</p>
        </CardBody></Card>
        <div className="grid gap-4 sm:grid-cols-2 lg:col-span-2">
          <Tile icon={Scale} label="Weight & BMI" value={x.weightKg ? `${x.weightKg} kg` : '—'} sub={x.bmi ? <span className="flex items-center gap-2">BMI {x.bmi} <Badge tone={BAND_TONE[x.bmiBand!]}>{BMI_BAND_LABEL[x.bmiBand as BmiBand]}</Badge></span> : 'Add your weight'} href="/wellness/bmi-trends" />
          <Tile icon={Moon} label="Sleep (7 nights)" value={x.avgSleep ? `${x.avgSleep} h` : '—'} sub={`${x.sleepNights} night${x.sleepNights === 1 ? '' : 's'} logged · aim for 7–9 h`} href="/wellness/sleep-dashboard" />
          <Tile icon={Brain} label="Last mood" value={x.lastMood ? MOOD_LABEL[x.lastMood.mood] : '—'} sub={`${x.mindfulMinutes} mindful minutes this week`} href="/wellness/mental-wellness" />
          <Tile icon={Trophy} label="Challenges" value={String(x.challenges)} sub={x.goal ? `Goal: ${FITNESS_GOAL_LABEL[x.goal as FitnessGoal]}` : 'Join one to stay motivated'} href="/wellness/challenges" />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href="/wellness/workout-tracker" className={buttonClass({ variant: 'primary', size: 'sm' })}><Footprints className="h-4 w-4" /> Log a workout</Link>
        <Link href="/wellness/wearables" className={buttonClass({ variant: 'secondary', size: 'sm' })}><Watch className="h-4 w-4" /> {x.wearables ? 'Wearables' : 'Connect a wearable'}</Link>
      </div>
    </section>
  );
}

function Tile({ icon: Icon, label, value, sub, href }: { icon: typeof Scale; label: string; value: string; sub: React.ReactNode; href: string }) {
  return (
    <Link href={href} className="group"><Card className="h-full transition group-hover:-translate-y-0.5 group-hover:shadow-lift"><CardBody className="space-y-1">
      <p className="flex items-center gap-2 text-sm text-slate-500"><Icon className="h-4 w-4 text-emerald-600" aria-hidden /> {label}</p>
      <p className="text-2xl font-semibold text-navy">{value}</p>
      <div className="text-sm text-slate-500">{sub}</div>
    </CardBody></Card></Link>
  );
}

export default function WellnessHome() {
  const me = useMe().data;
  return (
    <>
      <PageHero image={IMG.yogaSunset} eyebrow="Fitness & lifestyle" title="Small steps, every day" description="Plans, trackers and gentle guidance for moving more, eating well, sleeping better and looking after your mind — built on WHO and Indian guidelines." priority>
        <div className="flex flex-wrap gap-3">
          <Link href={me ? '/wellness/fitness-assessment' : '/login?next=/wellness/fitness-assessment'} className={buttonClass({ variant: 'accent' })}>Start your assessment <ArrowRight className="h-4 w-4" /></Link>
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <GlassStat value="150 min" label="Weekly activity goal (WHO)" />
          <GlassStat value="7–9 h" label="Sleep for adults" />
          <GlassStat value="Private" label="Only you see your logs" />
        </div>
      </PageHero>
      <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6">
        <WellNav />
        {me && <Summary />}
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {TOOLS.map((t) => (
            <Link key={t.href} href={t.href} className="group"><Card className="h-full transition group-hover:-translate-y-0.5 group-hover:shadow-lift"><CardBody className="space-y-2">
              <span className="grid h-10 w-10 place-items-center rounded-2xl bg-emerald-50 text-emerald-700"><t.icon className="h-5 w-5" /></span>
              <h2 className="font-semibold text-navy">{t.title}</h2>
              <p className="text-sm text-slate-600">{t.text}</p>
            </CardBody></Card></Link>
          ))}
        </section>
        <WellSafety />
      </div>
    </>
  );
}
