'use client';
import { Clock, Sparkles } from 'lucide-react';
import { Card, CardBody } from '@hnw/ui';
import { COGNITIVE_ACTIVITIES } from '@hnw/validation';
import { BandPicker, BsqContentPage, useContentBand } from '@/components/bsquare-ui';

export default function CognitivePage() {
  const b = useContentBand();
  return (
    <BsqContentPage title="Play & learning activities" description="Short, screen-free activities to do together. They're for fun and connection, not tests: no scores are kept.">
      <BandPicker {...b} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {COGNITIVE_ACTIVITIES[b.band].map((a, i) => (
          <Card key={a.title} className="overflow-hidden">
            <div className={['bg-gradient-to-br from-sky-400 to-indigo-500', 'bg-gradient-to-br from-orange to-pink-500', 'bg-gradient-to-br from-emerald-400 to-teal-600'][i % 3] + ' h-2'} />
            <CardBody className="space-y-2">
              <p className="flex items-center gap-2 font-semibold text-navy"><Sparkles className="h-4 w-4 text-orange" aria-hidden />{a.title}</p>
              <p className="text-sm text-slate-600">{a.text}</p>
              <p className="flex items-center gap-1 text-xs text-slate-500"><Clock className="h-3.5 w-3.5" aria-hidden /> About {a.minutes} minutes</p>
            </CardBody>
          </Card>
        ))}
      </div>
    </BsqContentPage>
  );
}
