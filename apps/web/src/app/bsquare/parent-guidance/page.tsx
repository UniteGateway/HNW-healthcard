'use client';
import { BookOpen, PhoneCall } from 'lucide-react';
import { Card, CardBody, Notice } from '@hnw/ui';
import { PARENT_GUIDANCE } from '@hnw/validation';
import { BsqContentPage } from '@/components/bsquare-ui';

export default function GuidancePage() {
  return (
    <BsqContentPage title="Parent guidance" description="Plain-language guidance on everyday parenting and health questions.">
      <Notice tone="warning" title="Emergency?"><span className="inline-flex items-center gap-1"><PhoneCall className="h-4 w-4" aria-hidden /> Call 112 or 108 straight away.</span> These articles are general information, not medical advice.</Notice>
      <div className="grid gap-4 md:grid-cols-2">
        {PARENT_GUIDANCE.map((g) => (
          <Card key={g.slug} id={g.slug}>
            <CardBody className="space-y-2">
              <h2 className="flex items-center gap-2 text-lg font-semibold text-navy"><BookOpen className="h-4 w-4 text-sky-600" aria-hidden />{g.title}</h2>
              <p className="text-sm leading-relaxed text-slate-600">{g.text}</p>
            </CardBody>
          </Card>
        ))}
      </div>
    </BsqContentPage>
  );
}
