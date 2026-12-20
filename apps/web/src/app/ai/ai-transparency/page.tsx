'use client';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, ShieldCheck, Trash2 } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Notice } from '@hnw/ui';
import { AI_FEATURE_LABELS, type AiFeature } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { AiShell, ProviderBadge, type AiSettings } from '@/components/ai-ui';

interface Item { id: string; feature: AiFeature; mode: string; provider: string; model: string | null; dataUsed: string[]; safetyFlags: string[]; blocked: boolean; createdAt: string; content: { question: string; answer: string } | null }
interface View { settings: AiSettings; provider: { name: string; model: string | null; live: boolean }; counts: Record<string, number>; items: Item[] }

const TOGGLES: Array<{ key: keyof Pick<AiSettings, 'useHealthData' | 'useFinanceProfile' | 'keepHistory'>; title: string; text: string }> = [
  { key: 'useHealthData', title: 'Use my health records', text: 'Lets the health summary, wellness ideas and report explainer read your lab results, device readings, kiosk checks and wellness logs. The general assistant never reads them.' },
  { key: 'useFinanceProfile', title: 'Use my financial profile in money basics', text: 'Adds your income range, EMIs, dependants and goals to make examples relevant. Never shared with lenders or insurers.' },
  { key: 'keepHistory', title: 'Keep a copy of my questions and answers', text: 'Stored encrypted so you can look back. Turning this off deletes the stored text now; the log keeps only what feature was used and when.' },
];

function Inner() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['ai', 'transparency'], queryFn: () => api<View>('/ai/transparency') });
  const [s, setS] = useState<Pick<AiSettings, 'useHealthData' | 'useFinanceProfile' | 'keepHistory'> | null>(null);
  useEffect(() => { if (q.data && !s) setS({ useHealthData: q.data.settings.useHealthData, useFinanceProfile: q.data.settings.useFinanceProfile, keepHistory: q.data.settings.keepHistory }); }, [q.data, s]);
  const save = useMutation({ mutationFn: () => api('/ai/settings', { method: 'PUT', body: s }), onSuccess: () => qc.invalidateQueries({ queryKey: ['ai'] }) });
  const clear = useMutation({ mutationFn: () => api('/ai/history', { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['ai'] }) });
  if (q.isLoading || !s) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} />;
  const d = q.data!;
  const dirty = s.useHealthData !== d.settings.useHealthData || s.useFinanceProfile !== d.settings.useFinanceProfile || s.keepHistory !== d.settings.keepHistory;
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <Card>
        <CardHeader title="Your AI log" description="Every time an AI feature ran for you, what it used, and what our safety checks did." action={d.items.length ? <Button size="sm" variant="ghost" loading={clear.isPending} onClick={() => { if (confirm('Delete your whole AI log? This cannot be undone.')) clear.mutate(); }}><Trash2 className="h-4 w-4" /> Delete log</Button> : undefined} />
        <CardBody>
          {!d.items.length ? <EmptyState icon={<Eye />} title="Nothing yet" description="When you use an AI feature, it is listed here." /> : (
            <ul className="divide-y divide-navy-50">{d.items.map((i) => (
              <li key={i.id} className="space-y-1 py-3 text-sm">
                <p className="flex flex-wrap items-center gap-2"><span className="font-semibold text-navy">{AI_FEATURE_LABELS[i.feature] ?? i.feature}</span><ProviderBadge provider={i.provider} />{i.blocked && <Badge tone="danger">Sent to emergency help</Badge>}<span className="ml-auto text-xs text-slate-500">{fmtDateTime(i.createdAt)}</span></p>
                <p className="text-xs text-slate-500">{i.dataUsed.length ? `Used: ${i.dataUsed.join(', ')}` : 'No personal records used'}{i.safetyFlags.length ? ` · Safety: ${i.safetyFlags.join(', ').replace(/removed:/g, 'removed ')}` : ''}{i.model ? ` · ${i.model}` : ''}</p>
                {i.content && (
                  <details className="rounded-xl bg-slate-50 p-2 text-xs"><summary className="cursor-pointer text-slate-600">Show question and answer</summary>
                    <p className="mt-1"><span className="font-semibold">You:</span> {i.content.question || '—'}</p>
                    {i.content.answer && <p className="mt-1 whitespace-pre-line"><span className="font-semibold">Answer:</span> {i.content.answer}</p>}
                  </details>
                )}
              </li>))}</ul>
          )}
        </CardBody>
      </Card>
      <div className="space-y-4">
        <Card>
          <CardHeader title="What AI may use" />
          <CardBody className="space-y-4">
            {TOGGLES.map((t) => (
              <label key={t.key} className="flex items-start gap-3 text-sm">
                <input type="checkbox" className="mt-1 h-4 w-4 accent-orange" checked={s[t.key]} onChange={(e) => setS({ ...s, [t.key]: e.target.checked })} />
                <span><span className="font-semibold text-navy">{t.title}</span><br /><span className="text-slate-600">{t.text}</span></span>
              </label>
            ))}
            {save.error && <Notice tone="danger">{(save.error as Error).message}</Notice>}
            {save.isSuccess && !dirty && <Notice tone="success">Saved.</Notice>}
            <Button variant="accent" disabled={!dirty} loading={save.isPending} onClick={() => save.mutate()}>Save choices</Button>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="How HNW AI works" />
          <CardBody className="space-y-2 text-sm text-slate-700">
            <p className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-600" /> Engine: {d.provider.live ? <>a live language model{d.provider.model ? ` (${d.provider.model})` : ''}</> : 'test mode — fixed help texts, no live model'}. Summaries, symptom guidance, report explanations and doctor matching use fixed, reviewable rules.</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>Emergency words go straight to 112/108 and are never sent to a model.</li>
              <li>Answers are checked, and anything that sounds like a diagnosis, a medicine dose or an investment instruction is removed.</li>
              <li>AI supports you and your doctor. It does not diagnose, prescribe or give personal financial advice.</li>
              <li>Your records are never used for advertising or shared with sellers, lenders or insurers.</li>
              <li>Deleting your account deletes your AI log and device readings.</li>
            </ul>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

export default function AiTransparencyPage() {
  return <AiShell title="AI privacy & transparency" description="Choose what AI may use, see every time it ran for you, and delete the log whenever you like."><Inner /></AiShell>;
}
