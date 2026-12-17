'use client';
import { RequireAuth } from '@/lib/session';
import { VoucherRedeem } from '@/components/voucher-redeem';

export default function CorporateActivationPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange">Membership</p>
      <h1 className="text-3xl font-bold tracking-tight text-navy">Activate your workplace membership</h1>
      <p className="mb-6 mt-1 text-sm text-slate-600">Your employer has given you an HNW membership. Enter the activation code from HR to start it on your own account.</p>
      <RequireAuth>{(me) => <VoucherRedeem me={me} kind="corporate" />}</RequireAuth>
    </div>
  );
}
