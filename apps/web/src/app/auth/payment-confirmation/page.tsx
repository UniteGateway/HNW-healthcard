'use client';
import Link from 'next/link';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Printer, XCircle } from 'lucide-react';
import { Button, Card, EmptyState, ErrorState, LoadingBlock, buttonClass } from '@hnw/ui';
import { api } from '@/lib/api';
import { RequireAuth } from '@/lib/session';
import type { MembershipOrder } from '@/lib/membership';
import { Steps } from '@/components/checkout-steps';
import { Receipt } from '@/components/membership-receipt';

function Confirmation() {
  const id = useSearchParams().get('order');
  const q = useQuery({ queryKey: ['membership-order', id], queryFn: () => api<MembershipOrder>(`/membership/orders/${id}`), enabled: !!id });
  if (!id) return <EmptyState title="No order selected" description="Open a payment from your membership transactions." action={<Link href="/membership/transactions" className={buttonClass()}>Transactions</Link>} />;
  if (q.isLoading) return <LoadingBlock rows={5} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const o = q.data!;
  const ok = o.status === 'SUCCEEDED';
  return (
    <Card className="mx-auto max-w-xl p-8">
      <div className="text-center">
        {ok ? <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-500" aria-hidden /> : <XCircle className="mx-auto h-14 w-14 text-danger" aria-hidden />}
        <h2 className="mt-3 text-2xl font-bold text-navy">{ok ? 'Payment received' : 'Payment not completed'}</h2>
        <p className="mt-1 text-sm text-slate-600">{ok ? (o.kind === 'NEW' ? 'One last step: activate your digital card to start your membership.' : 'Your membership has been updated.') : o.failureReason ?? 'The payment did not go through. Nothing was charged.'}</p>
      </div>
      <div className="mt-6"><Receipt o={o} /></div>
      <p className="mt-3 text-xs text-slate-500">Test-mode payment. A GST tax invoice will be issued by the payment and invoicing provider once configured.</p>
      <div className="no-print mt-6 flex flex-wrap justify-center gap-2">
        {ok && o.kind === 'NEW' ? <Link href="/auth/digital-card-activation" className={buttonClass({ variant: 'accent' })}>Activate my card</Link> : ok ? <Link href="/membership" className={buttonClass({ variant: 'accent' })}>Go to membership</Link> : <Link href={`/auth/checkout?tier=${o.plan.tier}`} className={buttonClass({ variant: 'accent' })}>Try again</Link>}
        <Button variant="secondary" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print receipt</Button>
      </div>
    </Card>
  );
}

export default function PaymentConfirmationPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Steps step={3} />
      <RequireAuth>{() => <Suspense fallback={<LoadingBlock />}><Confirmation /></Suspense>}</RequireAuth>
    </div>
  );
}
