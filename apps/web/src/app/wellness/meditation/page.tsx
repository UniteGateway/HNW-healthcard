'use client';
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, Notice } from '@hnw/ui';
import { MEDITATIONS } from '@hnw/validation';
import { api } from '@/lib/api';
import { WellPage, WellSafety, useData } from '@/components/wellness-ui';

function Player({ slug }: { slug: string }) {
  const qc = useQueryClient();
  const s = MEDITATIONS.find((x) => x.slug === slug)!;
  const total = s.minutes * 60;
  const [left, setLeft] = useState(total); const [run, setRun] = useState(false);
  const t = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const log = useMutation({ mutationFn: (minutes: number) => api('/wellness/mindful', { method: 'POST', body: { slug, minutes } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['well'] }) });
  useEffect(() => { setLeft(total); setRun(false); }, [slug, total]);
  useEffect(() => {
    if (!run) return;
    t.current = setInterval(() => setLeft((l) => { if (l <= 1) { setRun(false); log.mutate(s.minutes); return 0; } return l - 1; }), 1000);
    return () => clearInterval(t.current);
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps
  const step = s.steps[Math.min(s.steps.length - 1, Math.floor(((total - left) / total) * s.steps.length))];
  const pct = 1 - left / total;
  return (
    <Card>
      <CardHeader title={s.title} description={`${s.minutes} minutes`} />
      <CardBody className="flex flex-col items-center gap-5 text-center">
        <div className="relative grid h-44 w-44 place-items-center">
          <span aria-hidden className={`absolute inset-0 rounded-full bg-emerald-100 ${run ? 'animate-pulse' : ''}`} style={{ transform: `scale(${0.75 + pct * 0.25})` }} />
          <span className="relative text-3xl font-bold tabular-nums text-emerald-800" aria-live="off">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span>
        </div>
        <p className="min-h-[3rem] max-w-md text-slate-700" aria-live="polite">{left === 0 ? 'Well done. Notice how you feel.' : step}</p>
        <div className="flex gap-2">
          <Button variant="accent" onClick={() => setRun(!run)} disabled={left === 0}>{run ? <><Pause className="h-4 w-4" /> Pause</> : <><Play className="h-4 w-4" /> {left === total ? 'Begin' : 'Resume'}</>}</Button>
          <Button variant="ghost" onClick={() => { setRun(false); setLeft(total); }}><RotateCcw className="h-4 w-4" /> Restart</Button>
          {left > 0 && left < total && !run && <Button variant="secondary" onClick={() => { log.mutate(Math.max(1, Math.round((total - left) / 60))); setLeft(0); }}>Finish & save</Button>}
        </div>
        {log.isSuccess && <p className="text-sm text-emerald-700">Session saved.</p>}
      </CardBody>
    </Card>
  );
}

export default function Meditation() {
  const [slug, setSlug] = useState<string>(MEDITATIONS[0].slug);
  const q = useData<{ weekMinutes: number; total: number }>('/wellness/mindful');
  return (
    <WellPage title="Meditation & breathing" description="Short guided practices to calm the mind. Find a quiet spot and sit comfortably.">
      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <div className="space-y-3">
          {MEDITATIONS.map((m) => (
            <button key={m.slug} onClick={() => setSlug(m.slug)} aria-pressed={slug === m.slug} className={`w-full rounded-2xl p-4 text-left ring-1 transition ${slug === m.slug ? 'bg-emerald-700 text-white ring-emerald-700' : 'bg-white ring-navy-100 hover:bg-emerald-50'}`}>
              <p className="font-semibold">{m.title}</p><p className={`text-sm ${slug === m.slug ? 'text-white/80' : 'text-slate-500'}`}>{m.minutes} min</p>
            </button>
          ))}
          {q.data && <p className="text-sm text-slate-600">This week: <span className="font-semibold text-navy">{q.data.weekMinutes} mindful minutes</span></p>}
        </div>
        <Player slug={slug} />
      </div>
      <Notice tone="info">Breathing exercises can make some people light-headed. Breathe gently and stop if you feel unwell. Meditation supports wellbeing but isn’t a treatment for anxiety or depression.</Notice>
      <WellSafety />
    </WellPage>
  );
}
