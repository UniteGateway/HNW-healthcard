'use client';
import { useState } from 'react';
import { Home } from 'lucide-react';
import { EmptyState, Input, PageHeader } from '@hnw/ui';
import { useOrg } from '../../org-context';
import { LabTabs } from '../lab-tabs';
import { QueueList } from '../queue-list';
import { istToday } from '../lab-data';

export default function LabCollection() {
  const { org } = useOrg();
  const [date, setDate] = useState(istToday());
  return (
    <div>
      <PageHeader eyebrow="Laboratory" title="Home sample collection" description="Visits for the day with the address and phone number. Addresses are shown only to your lab team." />
      <LabTabs orgId={org.id} />
      <label className="mb-4 block text-sm"><span className="mb-1 block text-slate-500">Date</span><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-10 w-44" /></label>
      <QueueList orgId={org.id} showAddress filter={{ date, kind: 'HOME_COLLECTION' }} empty={<EmptyState icon={<Home className="h-8 w-8" />} title="No home visits on this day" />} />
    </div>
  );
}
