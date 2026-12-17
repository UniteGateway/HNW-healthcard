'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { CreditCard, QrCode, ShieldOff, Users } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, LoadingBlock, Modal, Notice, PageHeader, buttonClass } from '@hnw/ui';
import { FAMILY_RELATION_LABEL } from '@hnw/validation';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { fmtDate } from '@/lib/format';
import { MembershipCard } from '@/components/membership-card';
import type { Family } from '@/lib/member';

interface FCard { id: string; status: string; cardNumber: string; verifyToken?: string; holderName: string; relation: string; tier: Family['membership'] extends infer M ? M extends { tier: infer T } ? T : never : never; planName: string; endsAt: string | null; primaryHolder: string; isDemo: boolean }

function CardModal({ id, onClose }: { id: string | null; onClose: () => void }) {
  const q = useQuery({ queryKey: ['family-card', id], queryFn: () => api<FCard>(`/me/family-cards/${id}`), enabled: !!id });
  const [origin, setOrigin] = useState('');
  useEffect(() => setOrigin(window.location.origin), []);
  const c = q.data;
  return (
    <Modal open={!!id} onClose={onClose} title={c ? `${c.holderName}'s card` : 'Family card'}>
      {!c ? <LoadingBlock rows={3} /> : (
        <div className="space-y-4 text-center">
          <MembershipCard tier={c.tier} holder={c.holderName} number={c.cardNumber} validThru={c.endsAt ? fmtDate(c.endsAt) : undefined} className="mx-auto max-w-sm" />
          {origin && c.verifyToken && <div className="mx-auto w-fit rounded-2xl bg-white p-3 ring-1 ring-navy-100"><QRCodeSVG value={`${origin}/membership/qr-verification?t=${c.verifyToken}`} size={180} level="M" fgColor="#102A46" /></div>}
          <p className="text-xs text-slate-500">Family card of {c.primaryHolder}&apos;s {c.planName} plan. Partners see a masked name and only the benefits your plan extends to family.</p>
        </div>
      )}
    </Modal>
  );
}

function Inner() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['family'], queryFn: () => api<Family>('/me/family') });
  const [show, setShow] = useState<string | null>(null);
  const [revoke, setRevoke] = useState<{ id: string; name: string } | null>(null);
  const issue = useMutation({ mutationFn: (id: string) => api(`/me/family/${id}/card`, { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['family'] }) });
  const rev = useMutation({ mutationFn: (id: string) => api(`/me/family-cards/${id}/revoke`, { method: 'POST' }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['family'] }); setRevoke(null); } });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  const f = q.data!;
  if (!f.membership) return <EmptyState icon={<CreditCard />} title="No active membership" description="Family cards come with Gold and Platinum plans." action={<Link href="/auth/membership-selection" className={buttonClass({ variant: 'accent' })}>Choose a plan</Link>} />;
  const seats = f.membership.familySeats;
  const used = f.seatsUsed;
  return (
    <div className="space-y-6">
      <Card className="overflow-hidden">
        <div className="grid gap-6 bg-gradient-to-br from-navy to-navy-700 p-6 text-white sm:grid-cols-[1fr_auto] sm:items-center">
          <div>
            <p className="text-xs uppercase tracking-widest text-orange-200">{f.membership.planName}</p>
            <p className="mt-1 text-3xl font-semibold">{used} of {seats} family cards issued</p>
            <div className="mt-3 h-2 max-w-sm rounded-full bg-white/20" aria-hidden><div className="h-2 rounded-full bg-orange" style={{ width: `${seats ? (used / seats) * 100 : 0}%` }} /></div>
            <p className="mt-3 text-sm text-white/80">Family cards share your plan&apos;s limits. Revoking a card frees its seat.</p>
          </div>
          <Users className="hidden h-16 w-16 text-white/30 sm:block" />
        </div>
      </Card>
      {seats === 0 && <Notice tone="info">Your plan doesn&apos;t include family cards. <Link href="/membership/upgrade" className="font-semibold underline">Upgrade to Gold or Platinum</Link> to add them.</Notice>}
      {(issue.error || rev.error) && <Notice tone="danger">{((issue.error || rev.error) as Error).message}</Notice>}
      <Card>
        <CardHeader title="Family members" action={<Link href="/member/family-dashboard" className="text-sm font-semibold text-orange">Add or edit family</Link>} />
        <CardBody>
          {!f.members.length ? <EmptyState icon={<Users />} title="No family members yet" description="Add family first, then issue their cards." /> : (
            <ul className="divide-y divide-navy-50">{f.members.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1"><p className="font-medium text-navy">{m.name}</p><p className="text-xs text-slate-500">{FAMILY_RELATION_LABEL[m.relation as keyof typeof FAMILY_RELATION_LABEL]} · {m.age} yrs</p></div>
                {m.card ? <>
                  <Badge tone="success">Card •••• {m.card.cardNumber.slice(-4)}</Badge>
                  <Button size="sm" variant="secondary" onClick={() => setShow(m.card!.id)}><QrCode className="h-4 w-4" /> Show</Button>
                  <Button size="sm" variant="ghost" onClick={() => setRevoke({ id: m.card!.id, name: m.name })}><ShieldOff className="h-4 w-4" /> Revoke</Button>
                </> : <Button size="sm" variant="accent" disabled={used >= seats} loading={issue.isPending && issue.variables === m.id} onClick={() => issue.mutate(m.id)}>Issue card</Button>}
              </li>
            ))}</ul>
          )}
        </CardBody>
      </Card>
      <CardModal id={show} onClose={() => setShow(null)} />
      <Modal open={!!revoke} onClose={() => setRevoke(null)} title={`Revoke ${revoke?.name}'s card?`}>
        <p className="text-sm text-slate-600">The card stops working at partners straight away. You can issue a new one later.</p>
        <div className="mt-4 flex gap-2"><Button variant="danger" loading={rev.isPending} onClick={() => revoke && rev.mutate(revoke.id)}>Revoke card</Button><Button variant="ghost" onClick={() => setRevoke(null)}>Keep</Button></div>
      </Modal>
    </div>
  );
}

export default function FamilyCardManagementPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <PageHeader eyebrow="Membership" title="Family cards" description="Issue cards to family members covered by your plan." />
      <RequireAuth>{() => <Inner />}</RequireAuth>
    </div>
  );
}
