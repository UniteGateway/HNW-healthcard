'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { HeartPulse, Info, Phone } from 'lucide-react';
import { cn } from '@hnw/ui';
import { RequireAuth } from '@/lib/session';
import { fmtDate } from '@/lib/format';

const NAV = [
  { href: '/wellness', label: 'Overview', exact: true },
  { href: '/wellness/fitness-assessment', label: 'Assessment' },
  { href: '/wellness/fitness-plan', label: 'Fitness plan' },
  { href: '/wellness/workout-tracker', label: 'Workouts' },
  { href: '/wellness/bmi-trends', label: 'BMI & weight' },
  { href: '/wellness/weight-management', label: 'Weight goal' },
  { href: '/wellness/nutrition-assessment', label: 'Nutrition' },
  { href: '/wellness/meal-plan', label: 'Meal plan' },
  { href: '/wellness/dietitian-booking', label: 'Dietitian' },
  { href: '/wellness/sleep-dashboard', label: 'Sleep' },
  { href: '/wellness/mental-wellness', label: 'Mental wellness' },
  { href: '/wellness/meditation', label: 'Meditation' },
  { href: '/wellness/wearables', label: 'Wearables' },
  { href: '/wellness/challenges', label: 'Challenges' },
  { href: '/wellness/travel-offers', label: 'Retreats' },
  { href: '/wellness/hotels', label: 'Hotels' },
];

export function WellNav() {
  const path = usePathname();
  return (
    <nav aria-label="Wellness" className="-mx-1 flex gap-1 overflow-x-auto pb-1">
      {NAV.map((n) => {
        const active = n.exact ? path === n.href : path.startsWith(n.href);
        return <Link key={n.href} href={n.href} aria-current={active ? 'page' : undefined} className={cn('shrink-0 rounded-full px-3.5 py-1.5 text-sm transition', active ? 'bg-emerald-700 text-white' : 'bg-white text-slate-700 ring-1 ring-navy-100 hover:bg-emerald-50')}>{n.label}</Link>;
      })}
    </nav>
  );
}

/** General wellness guidance only. Shown on every wellness page. */
export function WellSafety({ className }: { className?: string }) {
  return (
    <aside className={cn('flex gap-3 rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-950 ring-1 ring-emerald-100', className)}>
      <Info className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden />
      <p><span className="font-semibold">General wellness guidance, not medical advice.</span> If you have a health condition, are pregnant, or feel chest pain, faintness or severe breathlessness, stop and talk to a doctor. Emergency: <a href="tel:112" className="font-semibold underline">112</a> · Ambulance <a href="tel:108" className="font-semibold underline">108</a>.</p>
    </aside>
  );
}

export function CrisisHelp({ className, title = 'Need to talk to someone now?' }: { className?: string; title?: string }) {
  return (
    <aside role="alert" className={cn('rounded-2xl bg-rose-50 p-4 text-sm text-rose-950 ring-1 ring-rose-200', className)}>
      <p className="flex items-center gap-2 font-semibold"><Phone className="h-4 w-4 text-rose-600" aria-hidden /> {title}</p>
      <p className="mt-1">You are not alone. Call <a href="tel:14416" className="font-bold underline">Tele-MANAS 14416</a> (free, 24×7, many languages) or <a href="tel:18008914416" className="font-semibold underline">1-800-891-4416</a>. If you are in danger right now, call <a href="tel:112" className="font-bold underline">112</a>.</p>
    </aside>
  );
}

export function WellPage({ title, description, children, actions, wide }: { title: ReactNode; description?: ReactNode; children: ReactNode; actions?: ReactNode; wide?: boolean }) {
  return (
    <div className={cn('mx-auto space-y-6 px-4 py-8 sm:px-6', wide ? 'max-w-7xl' : 'max-w-6xl')}>
      <WellNav />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-700"><HeartPulse className="h-3.5 w-3.5" aria-hidden /> Fitness & lifestyle</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-navy">{title}</h1>
          {description && <p className="mt-1 max-w-3xl text-slate-600">{description}</p>}
        </div>
        {actions}
      </header>
      <RequireAuth>{() => children}</RequireAuth>
    </div>
  );
}

export interface Dashboard {
  assessed: boolean; readiness: 'CLEARED' | 'DOCTOR_FIRST' | null; goal: string | null; activeMinutes: number; weeklyTarget: number; workouts: number; steps: number;
  weightKg: number | null; bmi: number | null; bmiBand: string | null; avgSleep: number | null; sleepNights: number; lastMood: { mood: number; loggedOn: string } | null;
  mindfulMinutes: number; challenges: number; wearables: number;
}
export interface Measurement { id: string; measuredOn: string; weightKg: number; waistCm: number | null; source: string; bmi: number | null; band: string | null; waistHigh: boolean }
export interface Workout { id: string; loggedOn: string; type: string; minutes: number; intensity: string; steps: number | null; note: string | null; source: string }

export const BAND_TONE: Record<string, 'info' | 'success' | 'warning' | 'danger'> = { UNDER: 'info', NORMAL: 'success', OVER: 'warning', OBESE: 'warning' };

/** A ring showing progress towards a target. */
export function Ring({ value, target, label, sub }: { value: number; target: number; label: string; sub?: string }) {
  const pct = Math.min(1, target ? value / target : 0), r = 42, c = 2 * Math.PI * r;
  return (
    <div className="flex items-center gap-4">
      <svg viewBox="0 0 100 100" className="h-24 w-24 shrink-0 -rotate-90" role="img" aria-label={`${label}: ${value} of ${target}`}>
        <circle cx="50" cy="50" r={r} fill="none" stroke="#e2e8f0" strokeWidth="10" />
        <circle cx="50" cy="50" r={r} fill="none" stroke="#059669" strokeWidth="10" strokeLinecap="round" strokeDasharray={`${c * pct} ${c}`} />
      </svg>
      <div><p className="text-2xl font-bold text-navy">{value}<span className="text-sm font-medium text-slate-400"> / {target}</span></p><p className="text-sm text-slate-600">{label}</p>{sub && <p className="text-xs text-slate-400">{sub}</p>}</div>
    </div>
  );
}

const tip = (body: ReactNode) => <div className="rounded-xl bg-white px-3 py-2 text-xs shadow-lift ring-1 ring-navy-100">{body}</div>;

export function WeeklyBars({ data, target }: { data: Array<{ week: string; minutes: number }>; target: number }) {
  return (
    <div className="h-56" role="img" aria-label={`Active minutes per week for ${data.length} weeks. This week ${data.at(-1)?.minutes ?? 0} of ${target}.`}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 10, right: 8, left: 0, bottom: 4 }}>
          <CartesianGrid vertical={false} stroke="#eef2f7" />
          <XAxis dataKey="week" tickFormatter={(v: string) => fmtDate(v).replace(/ \d{4}$/, '')} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
          <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={36} />
          <ReferenceLine y={target} stroke="#94a3b8" strokeDasharray="4 4" label={{ value: `${target} min goal`, position: 'insideTopRight', fontSize: 11, fill: '#64748b' }} />
          <Tooltip cursor={{ fill: '#f1f5f9' }} content={({ active, payload }) => { const p = active && payload?.[0]?.payload as { week: string; minutes: number } | undefined; return p ? tip(<><p className="font-semibold text-navy">{p.minutes} active min</p><p className="text-slate-500">Week of {fmtDate(p.week)}</p></>) : null; }} />
          <Bar dataKey="minutes" fill="#059669" radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function TrendLine({ data, unit, name, target, color = '#2563eb' }: { data: Array<{ date: string; value: number }>; unit: string; name: string; target?: number | null; color?: string }) {
  if (!data.length) return <p className="grid h-48 place-items-center rounded-2xl bg-soft text-sm text-slate-500">No {name.toLowerCase()} entries yet.</p>;
  const vals = [...data.map((d) => d.value), ...(target ? [target] : [])];
  const min = Math.min(...vals), max = Math.max(...vals), pad = Math.max(0.5, (max - min) * 0.2);
  return (
    <div className="h-56" role="img" aria-label={`${name} over time, ${data.length} entries; latest ${data.at(-1)!.value} ${unit}.`}>
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 10, right: 16, left: 0, bottom: 4 }}>
          <CartesianGrid vertical={false} stroke="#eef2f7" />
          <XAxis dataKey="date" tickFormatter={(v: string) => fmtDate(v).replace(/ \d{4}$/, '')} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} minTickGap={24} />
          <YAxis domain={[Math.floor(min - pad), Math.ceil(max + pad)]} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={36} />
          {target ? <ReferenceLine y={target} stroke="#94a3b8" strokeDasharray="4 4" label={{ value: `Goal ${target}`, position: 'insideBottomRight', fontSize: 11, fill: '#64748b' }} /> : null}
          <Tooltip cursor={{ stroke: '#94a3b8', strokeDasharray: '3 3' }} content={({ active, payload }) => { const p = active && payload?.[0]?.payload as { date: string; value: number } | undefined; return p ? tip(<><p className="font-semibold text-navy">{p.value} {unit}</p><p className="text-slate-500">{fmtDate(p.date)}</p></>) : null; }} />
          <Line isAnimationActive={false} type="monotone" dataKey="value" stroke={color} strokeWidth={2} dot={{ r: 4, fill: color, stroke: '#fff', strokeWidth: 2 }} activeDot={{ r: 6 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Reads a wellness or community endpoint. Invalidate with the first key segment ('well' or 'comm'). */
export function useData<T>(path: string, scope: 'well' | 'comm' = 'well', enabled = true) {
  return useQuery({ queryKey: [scope, path], queryFn: () => api<T>(path), enabled });
}
