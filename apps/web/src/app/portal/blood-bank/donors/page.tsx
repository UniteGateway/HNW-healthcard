'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Users } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, LoadingBlock, Notice, Select, Table, Td } from '@hnw/ui';
import { api, ApiError } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { GroupChip, useBb } from '@/components/blood-ui';
import type { BloodGroup } from '@hnw/validation';

interface Donor { donorCode: string; name: string; phone: string | null; bloodGroup: BloodGroup | null; groupConfirmed: boolean; donationsHere: number; lastDonationHere: string | null; nextEligible: string | null; deferred: 'PERMANENT' | 'TEMPORARY' | null; isDemo: boolean }

export default function Donors() {
  const { org, canOperate } = useBb();
  const qc = useQueryClient();
  const router = useRouter();
  const [search, setSearch] = useState('');
  const q = useQuery({ queryKey: ['bb', org.id, 'donors', search], queryFn: () => api<Donor[]>(`/blood-bank/${org.id}/donors${search ? `?search=${encodeURIComponent(search)}` : ''}`) });
  const [code, setCode] = useState('');
  const [kind, setKind] = useState('WHOLE_BLOOD');
  const walk = useMutation({ mutationFn: () => api<{ id: string; code: string }>(`/blood-bank/${org.id}/walk-in`, { method: 'POST', body: { donorCode: code, kind } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['bb', org.id] }); router.push('/portal/blood-bank/calendar'); } });
  return (
    <div className="space-y-6">
      <header><h1 className="text-2xl font-semibold text-navy">Donors</h1><p className="text-sm text-slate-600">Donors who booked or donated at your centre. Phone numbers are masked; full numbers show only on requests a donor has said they can help with.</p></header>
      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <Input aria-label="Search donors" placeholder="Search by name or donor code" value={search} onChange={(e) => setSearch(e.target.value)} className="max-w-sm" />
          {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} /> : !q.data!.length ? <EmptyState icon={<Users className="h-8 w-8" />} title="No donors yet" description="Donors appear here when they book at your centre or a drive you run." /> : (
            <Card><Table head={['Donor', 'Group', 'Here', 'Last here', 'Can next donate', '']}>
              {q.data!.map((d) => (
                <tr key={d.donorCode}>
                  <Td><span className="font-medium">{d.name}</span>{d.isDemo && <Badge tone="gold" className="ml-2">Sample</Badge>}<span className="block font-mono text-xs text-slate-500">{d.donorCode}{d.phone ? ` · ${d.phone}` : ''}</span></Td>
                  <Td><span className="flex items-center gap-1.5"><GroupChip group={d.bloodGroup} size="sm" />{!d.groupConfirmed && d.bloodGroup && <span className="text-[11px] text-slate-500">declared</span>}</span></Td>
                  <Td className="tabular-nums">{d.donationsHere}</Td>
                  <Td>{d.lastDonationHere ? fmtDate(d.lastDonationHere) : '—'}</Td>
                  <Td>{d.deferred === 'PERMANENT' ? <Badge tone="neutral">Deferred</Badge> : d.nextEligible && new Date(d.nextEligible) > new Date() ? fmtDate(d.nextEligible) : <Badge tone="success">Now</Badge>}</Td>
                  <Td>{canOperate && d.deferred !== 'PERMANENT' && <Button size="sm" variant="ghost" onClick={() => setCode(d.donorCode)}>Walk in</Button>}</Td>
                </tr>
              ))}
            </Table></Card>
          )}
        </div>
        {canOperate && (
          <Card className="self-start"><CardHeader title="Walk-in donor" description="For an HNW donor who arrives without a booking. Creates an appointment now; record the outcome in the calendar." /><CardBody className="space-y-3">
            <Field label="Donor code" htmlFor="dc"><Input id="dc" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="HNW-BD-000000" /></Field>
            <Field label="Donation" htmlFor="kd"><Select id="kd" value={kind} onChange={(e) => setKind(e.target.value)}><option value="WHOLE_BLOOD">Whole blood</option><option value="APHERESIS">Platelets (apheresis)</option></Select></Field>
            {walk.error && <Notice tone="danger">{walk.error instanceof ApiError ? walk.error.message : 'Could not add'}</Notice>}
            <Button variant="accent" className="w-full" disabled={code.length < 6 || walk.isPending} onClick={() => walk.mutate()}>Add walk-in</Button>
            <p className="text-xs text-slate-500">Check photo ID, haemoglobin, pulse and blood pressure before collection as usual.</p>
          </CardBody></Card>
        )}
      </div>
    </div>
  );
}
