'use client';
import Link from 'next/link';
import { Badge, Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Notice, buttonClass } from '@hnw/ui';
import { FITNESS_GOAL_LABEL, INTENSITY_LABEL, WORKOUT_LABEL, type FitnessGoal, type Intensity, type PlanDay, type WorkoutType } from '@hnw/validation';
import { Ring, WellPage, WellSafety, useData } from '@/components/wellness-ui';

interface Plan { weeklyMinutes: number; days: PlanDay[]; note: string; readiness: string; goal: string; done: number; target: number }

function Body() {
  const q = useData<Plan | null>('/wellness/plan');
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <EmptyState title="No plan yet" description="Take the fitness assessment and we’ll build a simple weekly plan." action={<Link href="/wellness/fitness-assessment" className={buttonClass({ variant: 'accent', size: 'sm' })}>Take the assessment</Link>} />;
  const p = q.data;
  return (
    <div className="space-y-6">
      {p.readiness === 'DOCTOR_FIRST' && <Notice tone="warning" title="Light activity only for now">{p.note} <Link className="font-semibold underline" href="/telemedicine/available-doctors?specialty=general-medicine">Talk to a doctor</Link></Notice>}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card><CardBody className="space-y-3"><p className="text-sm font-semibold text-navy">This week so far</p><Ring value={p.done} target={p.target} label="active minutes" /><Link href="/wellness/workout-tracker" className="text-sm font-semibold text-orange-600 hover:underline">Log a workout</Link></CardBody></Card>
        <Card className="lg:col-span-2"><CardBody className="space-y-2">
          <p className="text-sm text-slate-500">Goal</p><p className="text-xl font-semibold text-navy">{FITNESS_GOAL_LABEL[p.goal as FitnessGoal]}</p>
          <p className="text-sm text-slate-600">Planned: about {p.weeklyMinutes} minutes a week.</p>
          {p.readiness === 'CLEARED' && <p className="text-sm text-slate-600">{p.note}</p>}
        </CardBody></Card>
      </div>
      <Card>
        <CardHeader title="Your week" description="Swap days around as you like. Warm up and cool down for a few minutes each time." />
        <CardBody>
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {p.days.map((d) => (
              <li key={d.day} className={`rounded-2xl p-4 ring-1 ${d.type === 'REST' ? 'bg-soft ring-navy-50' : 'bg-white ring-emerald-100'}`}>
                <p className="flex items-center justify-between text-sm"><span className="font-semibold text-navy">{d.day}</span>{d.intensity && <Badge tone={d.intensity === 'VIGOROUS' ? 'orange' : d.intensity === 'MODERATE' ? 'success' : 'neutral'}>{d.intensity.toLowerCase()}</Badge>}</p>
                <p className="mt-2 font-medium text-slate-800">{d.type === 'REST' ? 'Rest' : `${WORKOUT_LABEL[d.type as WorkoutType]} · ${d.minutes} min`}</p>
                <p className="text-xs text-slate-500">{d.focus}</p>
                <p className="mt-2 text-sm text-slate-600">{d.how}</p>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-xs text-slate-500">Intensity guide: {(['LIGHT', 'MODERATE', 'VIGOROUS'] as Intensity[]).map((i) => INTENSITY_LABEL[i]).join(' · ')}.</p>
        </CardBody>
      </Card>
    </div>
  );
}

export default function FitnessPlan() {
  return <WellPage title="Fitness plan" description="A conservative plan from your assessment, following WHO guidance of 150–300 minutes of moderate activity a week plus strength twice a week."><Body /><WellSafety /></WellPage>;
}
