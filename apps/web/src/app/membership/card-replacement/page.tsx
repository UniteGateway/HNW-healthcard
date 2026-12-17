'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RotateCcw } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, LoadingBlock, Notice, PageHeader, cn } from '@hnw/ui';
import { REPLACEMENT_REASONS, replacementBlocksOldCard } from '@hnw/validation';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import { AddressBook } from '@/components/address-book';
import type { Deliveries } from '@/lib/member';

const REASON = { LOST: ['Lost', 'I can’t find my card.'], STOLEN: ['Stolen', 'Someone took my card.'], DAMAGED: ['Damaged', 'The card is broken or unreadable.'], NAME_CHANGE: ['Name change', 'My name has changed.'] } as const;

function Inner() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['deliveries'], queryFn: () => api<Deliveries>('/me/card-deliveries') });
  const [reason, setReason] = useState<(typeof REPLACEMENT_REASONS)[number]>('DAMAGED');
  const [addressId, setAddressId] = useState<string>();
  const m = useMutation({ mutationFn: () => api('/me/card-replacement', { method: 'POST', body: { addressId, reason } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['deliveries'] }) });
  if (q.isLoading) return <LoadingBlock rows={4} />;
  const d = q.data!;
  if (m.isSuccess) return <Notice tone="success">Replacement requested.{replacementBlocksOldCard(reason) ? ' Your old card and QR code no longer work — open your digital card to get the new QR.' : ''} <Link href="/membership/physical-card-tracking" className="font-semibold underline">Track it</Link>.</Notice>;
  if (!d.canReplace) return <Notice tone="info">{d.membership ? (d.replacementsLeft === 0 ? 'You have used all 3 replacements for this year. Contact support if you need help.' : 'You can replace a card once your first printed card has been delivered, or while no other request is open.') : 'You need an active membership.'} <Link href="/membership/physical-card-tracking" className="font-semibold underline">See your card requests</Link>.</Notice>;
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Why do you need a new card?" />
        <CardBody>
          <div role="radiogroup" aria-label="Reason" className="grid gap-3 sm:grid-cols-2">
            {REPLACEMENT_REASONS.map((r) => (
              <button key={r} type="button" role="radio" aria-checked={reason === r} onClick={() => setReason(r)} className={cn('rounded-2xl border p-4 text-left', reason === r ? 'border-orange bg-orange-50' : 'border-navy-100 hover:border-navy-200')}>
                <span className="block font-semibold text-navy">{REASON[r][0]}</span><span className="text-sm text-slate-600">{REASON[r][1]}</span>
              </button>
            ))}
          </div>
          {replacementBlocksOldCard(reason) && <Notice tone="warning" className="mt-4">For your safety, your current card and its QR code stop working as soon as you submit. Your digital card gets a new QR code straight away.</Notice>}
          {reason === 'NAME_CHANGE' && <Notice tone="info" className="mt-4">Update your name in <Link href="/auth/profile-details" className="font-semibold underline">Your details</Link> first, so the new card shows it.</Notice>}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Deliver to" />
        <CardBody className="space-y-4">
          <AddressBook selected={addressId} onSelect={setAddressId} />
          <p className="text-sm text-slate-600">{d.replacementsLeft} replacement{d.replacementsLeft === 1 ? '' : 's'} left this year. Replacements are free during the test phase.</p>
          {m.error && <Notice tone="danger">{(m.error as Error).message}</Notice>}
          <Button variant="accent" disabled={!addressId} loading={m.isPending} onClick={() => m.mutate()}><RotateCcw className="h-4 w-4" /> Request replacement</Button>
        </CardBody>
      </Card>
    </div>
  );
}

export default function CardReplacementPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <PageHeader eyebrow="Membership" title="Replace your card" description="Order a new printed card. Lost or stolen cards are blocked straight away." />
      <RequireAuth>{() => <Inner />}</RequireAuth>
    </div>
  );
}
