'use client';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { PartyPopper, RefreshCw, ShieldCheck } from 'lucide-react';
import { Button, Card, CardBody, LoadingBlock, Notice } from '@hnw/ui';
import { ageLabel } from '@hnw/validation';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { useChildPart, type ChildView } from '@/lib/bsquare';
import { Avatar, BsqPage } from '@/components/bsquare-ui';

interface CardData { child: ChildView; qrToken: string; guardianName: string; guardianPhoneLast4: string | null; schools: string[] }

function ChildCard({ child }: { child: ChildView }) {
  const isNew = useSearchParams().get('new') === '1';
  const qc = useQueryClient();
  const q = useChildPart<CardData>(child.id, 'card');
  const rotate = useMutation({ mutationFn: () => api(`/bsq/children/${child.id}/card/rotate`, { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['bsq', 'card', child.id] }) });
  if (q.isLoading || !q.data) return <LoadingBlock rows={3} />;
  const d = q.data;
  return (
    <div className="space-y-6">
      {isNew && <Notice tone="success" title={`${child.firstName}’s BSquare profile is ready`}><PartyPopper className="inline h-4 w-4" /> Your consent is recorded. Next, add a growth entry or link your child’s school.</Notice>}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,440px)_1fr]">
        <div className="relative isolate overflow-hidden rounded-[28px] bg-gradient-to-br from-sky-500 via-indigo-600 to-navy-900 p-6 text-white shadow-lift" aria-label={`BSquare child card for ${d.child.name}`}>
          <div aria-hidden className="absolute -right-16 -top-16 -z-10 h-56 w-56 rounded-full bg-orange/40 blur-3xl" />
          <div className="flex items-start justify-between">
            <div><p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/70">BSquare · HNW</p><p className="mt-1 text-xs text-white/60">Child health card</p></div>
            <span className="rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold">{ageLabel(d.child.ageMonths)}</span>
          </div>
          <div className="mt-6 flex items-center gap-4">
            <Avatar child={d.child} size="lg" />
            <div className="min-w-0"><p className="truncate text-2xl font-semibold">{d.child.name}</p><p className="text-sm text-white/70">Born {fmtDate(d.child.dateOfBirth)}</p></div>
          </div>
          <div className="mt-6 flex items-end justify-between gap-4">
            <div className="space-y-1 text-sm">
              <p className="font-mono text-lg tracking-widest">{d.child.cardNumber}</p>
              <p className="text-white/70">Guardian: {d.guardianName}{d.guardianPhoneLast4 ? ` · ••••${d.guardianPhoneLast4}` : ''}</p>
              {d.schools.length > 0 && <p className="text-white/70">{d.schools.join(', ')}</p>}
            </div>
            <div className="rounded-2xl bg-white p-2"><QRCodeSVG value={`hnw-bsq:${d.qrToken}`} size={92} aria-label="Card QR code for school camp check-in" /></div>
          </div>
          {d.child.isDemo && <p className="mt-4 text-[10px] uppercase tracking-wider text-white/50">Sample data</p>}
        </div>
        <Card><CardBody className="space-y-4 text-sm text-slate-700">
          <p className="flex items-center gap-2 font-semibold text-navy"><ShieldCheck className="h-5 w-5 text-emerald-600" /> What the QR code does</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>School staff scan it at a health camp to mark your child present, quickly and without typos.</li>
            <li>It holds a random code only, never your child’s name, date of birth or health details.</li>
            <li>It works only at camps of a school you have linked, and only if you gave screening consent.</li>
          </ul>
          <p>If the card is lost or a photo of it was shared, make a new code. The old one stops working immediately.</p>
          <Button variant="secondary" loading={rotate.isPending} onClick={() => rotate.mutate()}><RefreshCw className="h-4 w-4" /> Make a new QR code</Button>
          {rotate.isSuccess && <p className="text-emerald-700">New code made. The old QR code no longer works.</p>}
        </CardBody></Card>
      </div>
    </div>
  );
}

export default function ChildCardPage() {
  return <BsqPage title="Child card" description="A digital card for school camps and visits, held by you.">{(c) => c && <ChildCard child={c} />}</BsqPage>;
}
