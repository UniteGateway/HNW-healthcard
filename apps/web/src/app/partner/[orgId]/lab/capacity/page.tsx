'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Badge, Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, PageHeader, Table, Td } from '@hnw/ui';
import { KIND_LABELS, LAB_SLOT_LABEL, MODALITY_LABEL, type ImagingModality, type LabSlotKind, type ResourceKind } from '@hnw/validation';
import { api } from '@/lib/api';
import { CountChart } from '@/components/charts';
import { useOrg } from '../../org-context';
import { LabTabs } from '../lab-tabs';

interface Window { slots: number; places: number; booked: number; utilizationPct: number; fullSlots?: number }
interface Cap {
  byKind: Array<{ kind: LabSlotKind; past: Window; next: Window }>;
  weekdays: Array<{ day: string; utilizationPct: number; places: number }>;
  modalities: Array<{ modality: ImagingModality; tests: number }>;
  equipment: Array<{ id: string; title: string; kind: ResourceKind; status: string; units: number; bookedHours28d: number }>;
}

function Meter({ pct }: { pct: number }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 w-24 overflow-hidden rounded-full bg-navy-50" aria-hidden><div className="h-full rounded-full bg-navy" style={{ width: `${Math.min(100, pct)}%` }} /></div>
      <span className="tabular-nums">{pct}%</span>
      {pct >= 90 && <Badge tone="warning">Near full</Badge>}
    </div>
  );
}

export default function LabCapacity() {
  const { org } = useOrg();
  const q = useQuery({ queryKey: ['lab', org.id, 'capacity'], queryFn: () => api<Cap>(`/orgs/${org.id}/lab/capacity`) });
  return (
    <div>
      <PageHeader eyebrow="Laboratory" title="Equipment capacity" description="How full your collection, visit and imaging slots are — the last four weeks and the next two — and the equipment you offer other providers. Counts only, no patient data." />
      <LabTabs orgId={org.id} />
      {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (
        <div className="space-y-6">
          <Card>
            <CardHeader title="Slots by type" description="Places = total capacity of open slots. Cancelled slots are left out." action={<Link className="text-sm text-orange-600 underline" href={`/partner/${org.id}/lab/slots`}>Open more slots</Link>} />
            <Table head={['Type', 'Last 28 days', 'Booked', 'Next 14 days', 'Booked ahead', 'Full slots ahead']}>
              {q.data!.byKind.map((k) => (
                <tr key={k.kind}>
                  <Td className="font-medium text-navy">{LAB_SLOT_LABEL[k.kind]}</Td>
                  <Td>{k.past.places} places · {k.past.slots} slots</Td>
                  <Td><Meter pct={k.past.utilizationPct} /></Td>
                  <Td>{k.next.places} places · {k.next.slots} slots</Td>
                  <Td><Meter pct={k.next.utilizationPct} /></Td>
                  <Td>{k.next.fullSlots}</Td>
                </tr>
              ))}
            </Table>
          </Card>
          <div className="grid gap-6 xl:grid-cols-2">
            <Card>
              <CardHeader title="Busiest days" description="Share of places booked by weekday, last 28 days" />
              <CardBody>
                <CountChart data={q.data!.weekdays} dataKey="utilizationPct" label="Booked share by weekday" />
                <details className="mt-2 text-xs"><summary className="cursor-pointer text-slate-500">Show as table</summary><p className="mt-2">{q.data!.weekdays.map((w) => `${w.day} ${w.utilizationPct}%`).join(' · ')}</p></details>
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Imaging you offer" description="Active tests by modality. Imaging is booked only with a doctor’s order where the rules require one." />
              <CardBody>
                {q.data!.modalities.length ? (
                  <ul className="grid grid-cols-2 gap-2 text-sm">{q.data!.modalities.map((m) => <li key={m.modality} className="rounded-xl bg-soft px-3 py-2"><span className="font-medium text-navy">{MODALITY_LABEL[m.modality]}</span> · {m.tests} test{m.tests === 1 ? '' : 's'}</li>)}</ul>
                ) : <p className="text-sm text-slate-500">No imaging tests in your catalogue.</p>}
              </CardBody>
            </Card>
          </div>
          <Card>
            <CardHeader title="Equipment for hire (B2B)" description="Listings other hospitals and labs can book through the marketplace." action={<Link className="text-sm text-orange-600 underline" href={`/partner/${org.id}/listings/new`}>List equipment</Link>} />
            {q.data!.equipment.length ? (
              <Table head={['Listing', 'Type', 'Units', 'Status', 'Booked hours (28 days)']}>
                {q.data!.equipment.map((e) => <tr key={e.id}><Td><Link className="font-medium text-navy underline" href={`/partner/${org.id}/listings/${e.id}`}>{e.title}</Link></Td><Td className="text-xs">{KIND_LABELS[e.kind]}</Td><Td>{e.units}</Td><Td>{e.status.toLowerCase().replace('_', ' ')}</Td><Td>{e.bookedHours28d}</Td></tr>)}
              </Table>
            ) : <CardBody><EmptyState title="No equipment listed" description="List spare analyser or scanner time so other providers can book it." /></CardBody>}
          </Card>
        </div>
      )}
    </div>
  );
}
