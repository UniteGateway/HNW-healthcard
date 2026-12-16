'use client';
import { useQuery } from '@tanstack/react-query';
import { AlarmClock } from 'lucide-react';
import { Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, Stat, Table, Td } from '@hnw/ui';
import { BLOOD_COMPONENT_LABEL, BLOOD_COMPONENTS, BLOOD_GROUP_LABEL, SHELF_LIFE_DAYS, type BloodComponent, type BloodGroup } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import type { Stock } from '@/lib/blood';
import { GROUP_ORDER, GroupChip, StockGrid, useBb } from '@/components/blood-ui';

interface Expiry { stock: Stock; byGroup: Array<{ group: BloodGroup; units: number }>; expiringSoon: Array<{ id: string; unitNumber: string; bloodGroup: BloodGroup | null; component: BloodComponent; expiresAt: string; hoursLeft: number }>; expired30: Partial<Record<BloodComponent, number>> }

export default function TypeAndExpiry() {
  const { org } = useBb();
  const q = useQuery({ queryKey: ['bb', org.id, 'expiry'], queryFn: () => api<Expiry>(`/blood-bank/${org.id}/expiry`) });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} />;
  const e = q.data!;
  const total = e.byGroup.reduce((a, x) => a + x.units, 0);
  const max = Math.max(1, ...e.byGroup.map((x) => x.units));
  const wasted = Object.values(e.expired30).reduce((a, x) => a + (x ?? 0), 0);
  const low = GROUP_ORDER.filter((g) => (e.byGroup.find((x) => x.group === g)?.units ?? 0) < 3);
  return (
    <div className="space-y-6">
      <header><h1 className="text-2xl font-semibold text-navy">Blood groups & expiry</h1><p className="text-sm text-slate-600">Issue the earliest-expiring compatible unit first. HNW reserves units in that order automatically.</p></header>
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Available units" value={total} accent="navy" />
        <Stat label="Expiring in 7 days" value={e.expiringSoon.length} accent={e.expiringSoon.length ? 'orange' : 'navy'} icon={<AlarmClock className="h-5 w-5" />} />
        <Stat label="Expired, last 30 days" value={wasted} hint="Wastage to reduce" accent={wasted ? 'red' : 'green'} />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <Card><CardHeader title="Stock by group and component" /><CardBody><StockGrid stock={e.stock} components={BLOOD_COMPONENTS as unknown as BloodComponent[]} highlight={low} /></CardBody></Card>
        <Card><CardHeader title="All components, by group" description={low.length ? `Low (under 3): ${low.map((g) => BLOOD_GROUP_LABEL[g]).join(', ')}` : 'No group is low'} /><CardBody className="space-y-2">
          {GROUP_ORDER.map((g) => {
            const n = e.byGroup.find((x) => x.group === g)?.units ?? 0;
            return (
              <div key={g} className="flex items-center gap-3 text-sm" title={`${BLOOD_GROUP_LABEL[g]}: ${n} units`}>
                <span className="w-9 font-semibold text-navy">{BLOOD_GROUP_LABEL[g]}</span>
                <span className="h-3 flex-1 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-rose-500" style={{ width: `${(n / max) * 100}%` }} /></span>
                <span className="w-8 text-right tabular-nums text-slate-700">{n}</span>
              </div>
            );
          })}
        </CardBody></Card>
      </div>
      <Card><CardHeader title="Expiring within 7 days" description={`Shelf life: ${BLOOD_COMPONENTS.map((c) => `${BLOOD_COMPONENT_LABEL[c]} ${SHELF_LIFE_DAYS[c]} days`).join(' · ')}`} />
        {e.expiringSoon.length === 0 ? <CardBody><EmptyState title="Nothing expiring this week" /></CardBody> : (
          <Table head={['Unit', 'Group', 'Component', 'Expires', 'Time left']}>
            {e.expiringSoon.map((u) => <tr key={u.id}><Td className="font-mono text-xs">{u.unitNumber}</Td><Td><GroupChip group={u.bloodGroup} size="sm" /></Td><Td>{BLOOD_COMPONENT_LABEL[u.component]}</Td><Td>{fmtDateTime(u.expiresAt)}</Td><Td className={u.hoursLeft < 72 ? 'font-semibold text-orange-700' : ''}>{u.hoursLeft < 48 ? `${u.hoursLeft} h` : `${Math.round(u.hoursLeft / 24)} days`}</Td></tr>)}
          </Table>
        )}
      </Card>
    </div>
  );
}
