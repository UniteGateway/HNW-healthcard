'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useMutation } from '@tanstack/react-query';
import { Lightbulb } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, Notice } from '@hnw/ui';
import { NUTRITION_QUESTIONS } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import { WellPage, WellSafety } from '@/components/wellness-ui';

function Body() {
  const [a, setA] = useState<Record<string, string>>({});
  const m = useMutation({ mutationFn: () => api<{ tips: string[] }>('/wellness/nutrition', { method: 'POST', body: { answers: Object.fromEntries(Object.entries(a).map(([k, v]) => [k, Number(v)])) } }) });
  const done = NUTRITION_QUESTIONS.every((q) => a[q.key] !== undefined);
  return (
    <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
      <Card>
        <CardHeader title="Your usual week" description="No calorie counting — just a quick look at habits." />
        <CardBody>
          <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
            {NUTRITION_QUESTIONS.map((q) => (
              <fieldset key={q.key}>
                <legend className="text-sm font-medium text-slate-800">{q.text}</legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {q.options.map(([v, l]) => (
                    <label key={v} className={`cursor-pointer rounded-full px-3.5 py-1.5 text-sm ring-1 ${a[q.key] === v ? 'bg-emerald-700 text-white ring-emerald-700' : 'bg-white text-slate-700 ring-navy-100 hover:bg-emerald-50'}`}>
                      <input type="radio" className="sr-only" name={q.key} value={v} checked={a[q.key] === v} onChange={() => setA({ ...a, [q.key]: v })} />{l}
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
            {m.error && <Notice tone="danger">{(m.error as ApiError).message} {(m.error as ApiError).message.includes('assessment') && <Link className="font-semibold underline" href="/wellness/fitness-assessment">Take it now</Link>}</Notice>}
            <Button type="submit" variant="accent" disabled={!done} loading={m.isPending}>Get my tips</Button>
          </form>
        </CardBody>
      </Card>
      <div className="space-y-4">
        {m.data ? (
          <Card className="border-l-4 border-l-emerald-500"><CardHeader title="Tips for you" /><CardBody>
            <ul className="space-y-3">{m.data.tips.map((t) => <li key={t} className="flex gap-2 text-sm text-slate-700"><Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />{t}</li>)}</ul>
            <Link href="/wellness/meal-plan" className="mt-4 inline-block text-sm font-semibold text-orange-600 hover:underline">See meal ideas</Link>
          </CardBody></Card>
        ) : <Card><CardBody className="text-sm text-slate-600">Answer the questions to get simple, practical tips based on ICMR-NIN dietary guidelines for Indians.</CardBody></Card>}
        <Notice tone="info" title="Have diabetes, kidney disease or another condition?">Your diet should be planned with your doctor or a registered dietitian. <Link className="font-semibold underline" href="/wellness/dietitian-booking">Find one</Link></Notice>
      </div>
    </div>
  );
}

export default function NutritionAssessment() {
  return <WellPage title="Nutrition check" description="Seven quick questions about what you usually eat and drink."><Body /><WellSafety /></WellPage>;
}
