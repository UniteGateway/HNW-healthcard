'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ScanLine, Search } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, Input, Notice, PageHeader } from '@hnw/ui';
import { LAB_SLOT_LABEL, type LabBookingStatus, type LabSlotKind, type RxStatus } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { LabBookingBadge, RxBadge } from '@/components/lab-ui';
import { useOrg } from '../../org-context';
import { LabTabs } from '../lab-tabs';

interface Found { id: string; code: string; status: LabBookingStatus; rxStatus: RxStatus; kind: LabSlotKind; startsAt: string; tests: string[]; maskedName: string; age: number }

export default function LabCheckIn() {
  const { org } = useOrg();
  const [code, setCode] = useState('');
  const m = useMutation({ mutationFn: () => api<Found>(`/orgs/${org.id}/lab/check-in`, { method: 'POST', body: { code } }) });
  const f = m.data;
  return (
    <div>
      <PageHeader eyebrow="Laboratory" title="Front-desk check-in" description="Enter the booking code the member shows. You'll see a masked name and age to confirm who they are." />
      <LabTabs orgId={org.id} />
      <Card className="max-w-2xl">
        <CardBody>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
            <Input aria-label="Booking code" placeholder="e.g. LB-2026-000123" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} className="font-mono" />
            <Button type="submit" disabled={code.trim().length < 6 || m.isPending}><Search className="h-4 w-4" /> Find</Button>
          </form>
          {m.error && <Notice tone="danger" title="Not found" className="mt-4">{(m.error as Error).message}</Notice>}
        </CardBody>
      </Card>
      {f && (
        <Card className="mt-5 max-w-2xl">
          <CardHeader title={`${f.maskedName}, ${f.age} yrs`} description={`${f.code} · ${LAB_SLOT_LABEL[f.kind]} · ${fmtDateTime(f.startsAt)}`} />
          <CardBody className="space-y-3 text-sm">
            <div className="flex flex-wrap gap-1.5"><LabBookingBadge status={f.status} /><RxBadge status={f.rxStatus} /></div>
            <p>{f.tests.join(', ')}</p>
            {f.rxStatus === 'PENDING' && <Notice tone="warning" title="Check the prescription first">Ask to see the original before the test.</Notice>}
            <Link href={`/partner/${org.id}/lab/bookings/${f.id}`} className="inline-flex items-center gap-1 font-semibold text-orange-600 underline"><ScanLine className="h-4 w-4" /> Open booking</Link>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
