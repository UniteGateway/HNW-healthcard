'use client';
import { Apple, Info } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@hnw/ui';
import { AGE_BAND_LABEL, NUTRITION_GUIDE } from '@hnw/validation';
import { BandPicker, BsqContentPage, ChildSafety, useContentBand } from '@/components/bsquare-ui';
import { LinkButton } from '@/components/link-button';

export default function NutritionPage() {
  const b = useContentBand();
  return (
    <BsqContentPage title="Nutrition" description="Everyday eating ideas by age, drawn from WHO and Indian Academy of Paediatrics guidance.">
      <BandPicker {...b} />
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Card>
          <CardHeader title={`${AGE_BAND_LABEL[b.band]}: what helps`} />
          <CardBody>
            <ul className="space-y-3">
              {NUTRITION_GUIDE[b.band].map((t) => <li key={t} className="flex gap-3 rounded-2xl bg-soft p-3 text-sm text-slate-700"><Apple className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />{t}</li>)}
            </ul>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Personal advice" />
          <CardBody className="space-y-3 text-sm text-slate-600">
            <p className="flex gap-2"><Info className="h-4 w-4 shrink-0" aria-hidden /> General guidance only. Allergies, special diets, poor appetite or weight worries need a paediatrician or dietitian.</p>
            <LinkButton href="/bsquare/expert-booking" variant="secondary" size="sm">Talk to an expert</LinkButton>
          </CardBody>
        </Card>
      </div>
      <ChildSafety />
    </BsqContentPage>
  );
}
