'use client';
import { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Utensils } from 'lucide-react';
import { Card, CardBody, CardHeader, Notice } from '@hnw/ui';
import { DIET_LABEL, DIET_PREFERENCES, MEAL_PLANS, type DietPreference } from '@hnw/validation';
import { api } from '@/lib/api';
import { WellPage, WellSafety, useData } from '@/components/wellness-ui';

function Body() {
  const prof = useData<{ diet: DietPreference } | null>('/wellness/profile');
  const [diet, setDiet] = useState<DietPreference>('VEG');
  useEffect(() => { if (prof.data?.diet) setDiet(prof.data.diet); }, [prof.data]);
  const save = useMutation({ mutationFn: (d: DietPreference) => api('/wellness/diet', { method: 'PUT', body: { diet: d } }) });
  const pick = (d: DietPreference) => { setDiet(d); if (prof.data) save.mutate(d); };
  return (
    <div className="space-y-6">
      <div role="tablist" aria-label="Diet" className="flex flex-wrap gap-2">
        {DIET_PREFERENCES.map((d) => <button key={d} role="tab" aria-selected={diet === d} onClick={() => pick(d)} className={`rounded-full px-4 py-1.5 text-sm ${diet === d ? 'bg-emerald-700 text-white' : 'bg-white text-slate-700 ring-1 ring-navy-100 hover:bg-emerald-50'}`}>{DIET_LABEL[d]}</button>)}
      </div>
      <Card>
        <CardHeader title={`A sample ${DIET_LABEL[diet].toLowerCase()} day`} description="Mix and match across days. Portions depend on your age, activity and goals." />
        <CardBody>
          <ol className="relative space-y-4 border-l-2 border-emerald-100 pl-6">
            {MEAL_PLANS[diet].map((m) => (
              <li key={m.meal} className="relative">
                <span className="absolute -left-[33px] grid h-6 w-6 place-items-center rounded-full bg-emerald-600 text-white"><Utensils className="h-3.5 w-3.5" aria-hidden /></span>
                <p className="text-sm font-semibold text-navy">{m.meal}</p>
                <p className="text-sm text-slate-600">{m.items}</p>
              </li>
            ))}
          </ol>
        </CardBody>
      </Card>
      <div className="grid gap-4 sm:grid-cols-3">
        {[['Plate', 'Half vegetables and salad, a quarter protein, a quarter grains.'], ['Oil & salt', 'About 3–4 teaspoons of oil and under a teaspoon of salt a day.'], ['Water', '8 or more glasses, more when it’s hot or you’re active.']].map(([t, d]) => (
          <Card key={t}><CardBody><p className="font-semibold text-navy">{t}</p><p className="text-sm text-slate-600">{d}</p></CardBody></Card>
        ))}
      </div>
      <Notice tone="info">These are general healthy-eating ideas, not a therapeutic diet. If you have a medical condition, are pregnant or breastfeeding, follow your doctor’s or dietitian’s advice.</Notice>
    </div>
  );
}

export default function MealPlan() {
  return <WellPage title="Meal plan ideas" description="Simple Indian meals that follow ICMR-NIN guidance."><Body /><WellSafety /></WellPage>;
}
