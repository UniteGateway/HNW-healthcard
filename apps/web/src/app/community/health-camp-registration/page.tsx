'use client';
import { Card, CardBody } from '@hnw/ui';
import { CommPage } from '@/components/community-ui';
import { EventList } from '@/components/events-ui';

export default function HealthCamps() {
  return (
    <CommPage title="Health camp registration" description="Free screening camps for blood pressure, sugar, eyes and more.">
      <Card><CardBody className="grid gap-3 text-sm text-slate-600 sm:grid-cols-3">
        <p><span className="font-semibold text-navy">Before you go: </span>carry your HNW card or ticket and any current medicines list.</p>
        <p><span className="font-semibold text-navy">Fasting tests: </span>if sugar is being checked fasting, the camp page says so — don’t skip your usual medicines without asking your doctor.</p>
        <p><span className="font-semibold text-navy">Results: </span>a camp check isn’t a diagnosis. You’ll be referred to a doctor if something needs follow-up.</p>
      </CardBody></Card>
      <EventList camps />
    </CommPage>
  );
}
