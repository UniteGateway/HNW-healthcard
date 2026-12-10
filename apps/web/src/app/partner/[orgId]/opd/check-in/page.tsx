'use client';
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, ScanLine } from 'lucide-react';
import { Badge, Button, Card, Field, Input, Notice, PageHeader } from '@hnw/ui';
import { api } from '@/lib/api';
import { formatINR } from '@/lib/format';
import { dayLabel, timeLabel } from '@/lib/opd';
import { useOrg } from '../../org-context';
import { OpdTabs } from '../opd-tabs';

interface Result { id: string; code: string; patient: string; doctor: string; department: string; startsAt: string; usesBenefit: boolean; feePaise: number }

export default function CheckIn() {
  const { org, canOperate } = useOrg();
  const [token, setToken] = useState('');
  const go = useMutation({ mutationFn: () => api<Result>(`/orgs/${org.id}/opd/check-in`, { body: { token } }), onSuccess: () => setToken('') });
  const r = go.data;
  return (
    <div>
      <PageHeader eyebrow="Hospital OPD" title="Front-desk check-in" description="Scan the patient’s appointment QR with your desk scanner (it types into the box) or paste the code." />
      <OpdTabs orgId={org.id} />
      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <Card className="p-6">
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); go.reset(); go.mutate(); }}>
            <Field label="Appointment QR code" htmlFor="tok" hint="Check-in opens 60 minutes before and closes 30 minutes after the appointment time."><Input id="tok" autoFocus value={token} onChange={(e) => setToken(e.target.value)} placeholder="Scan or paste" autoComplete="off" /></Field>
            <Button type="submit" variant="accent" className="w-full" loading={go.isPending} disabled={!canOperate || token.trim().length < 10}><ScanLine className="h-4 w-4" /> Check in</Button>
            {!canOperate && <p className="text-xs text-slate-500">Requires staff access.</p>}
            <p className="text-xs text-slate-500">Confirm the patient’s identity against a government ID before check-in. Every check-in is audit-logged.</p>
          </form>
        </Card>
        <div>
          {go.error && <Notice tone="danger">{(go.error as Error).message}</Notice>}
          {r && (
            <Card className="overflow-hidden">
              <div className="flex items-center gap-3 bg-emerald-50 p-5">
                <CheckCircle2 className="h-8 w-8 text-emerald-600" aria-hidden />
                <div><p className="text-lg font-semibold text-emerald-900">Checked in · {r.code}</p><p className="text-sm text-emerald-800">Patient {r.patient} · {dayLabel(r.startsAt)} {timeLabel(r.startsAt)}</p></div>
              </div>
              <div className="grid gap-3 p-5 text-sm sm:grid-cols-3">
                <div><p className="text-xs text-slate-500">Doctor</p><p className="font-medium text-navy">{r.doctor}</p></div>
                <div><p className="text-xs text-slate-500">Department</p><p className="font-medium text-navy">{r.department}</p></div>
                <div><p className="text-xs text-slate-500">Fee to collect</p><p className="font-medium text-navy">{r.usesBenefit ? <Badge tone="gold">Membership benefit — no fee</Badge> : formatINR(r.feePaise)}</p></div>
              </div>
            </Card>
          )}
          {!r && !go.error && <div className="grid h-full min-h-48 place-items-center rounded-3xl border border-dashed border-navy-100 bg-white/60 p-8 text-center text-sm text-slate-500"><div><ScanLine className="mx-auto mb-2 h-10 w-10 text-navy-200" />Waiting for a scan</div></div>}
        </div>
      </div>
    </div>
  );
}
