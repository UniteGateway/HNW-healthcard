'use client';
import { FileCheck2 } from 'lucide-react';
import { EmptyState, PageHeader } from '@hnw/ui';
import { useOrg } from '../../org-context';
import { LabTabs } from '../lab-tabs';
import { QueueList } from '../queue-list';

export default function LabReports() {
  const { org } = useOrg();
  return (
    <div>
      <PageHeader eyebrow="Laboratory" title="Reports to release" description="Samples collected or in processing. Open one to enter results, attach the signed report and release it to the member." />
      <LabTabs orgId={org.id} />
      <QueueList orgId={org.id} filter={{ status: 'COLLECTED,PROCESSING' }} empty={<EmptyState icon={<FileCheck2 className="h-8 w-8" />} title="All reports are released" description="Nothing waiting." />} />
      <h2 className="mb-3 mt-8 text-lg font-semibold text-navy">Recently released</h2>
      <QueueList orgId={org.id} filter={{ status: 'REPORT_READY' }} empty={<EmptyState title="No released reports yet" />} />
    </div>
  );
}
