'use client';
import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, ErrorState, LoadingBlock } from '@hnw/ui';
import { RequireAuth } from '@/lib/session';
import { useRewardsSummary } from '@/lib/rewards';
import { LinkButton } from '@/components/link-button';
import { RewardsShell } from '@/components/rewards-ui';

function Inner() {
  const q = useRewardsSummary();
  const [copied, setCopied] = useState(false);
  if (q.isLoading) return <LoadingBlock rows={3} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const code = q.data!.code;
  const copy = async () => { await navigator.clipboard?.writeText(code).catch(() => undefined); setCopied(true); setTimeout(() => setCopied(false), 2000); };
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.1fr_1fr]">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-navy-800 via-navy-900 to-navy-800 p-8 text-white shadow-card">
        <div aria-hidden className="absolute -right-10 -top-10 h-48 w-48 rounded-full bg-orange/30 blur-3xl" />
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange-300">Your HNW referral code</p>
        <p className="mt-4 font-mono text-5xl font-bold tracking-[0.18em]" data-testid="referral-code">{code}</p>
        <p className="mt-3 max-w-sm text-sm text-white/75">Friends enter this code when they create their HNW account, or open your invite link.</p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Button variant="accent" onClick={copy}>{copied ? <><Check className="h-4 w-4" aria-hidden /> Copied</> : <><Copy className="h-4 w-4" aria-hidden /> Copy code</>}</Button>
          <LinkButton href="/rewards/share-link" variant="secondary">Share link</LinkButton>
        </div>
        <p className="sr-only" aria-live="polite">{copied ? 'Code copied' : ''}</p>
      </section>
      <Card>
        <CardHeader title="Where your friend enters it" />
        <CardBody className="space-y-3 text-sm text-slate-700">
          <p>On the sign-up page there’s a box called <strong>Referral code (optional)</strong>. If they open your link, it’s filled in for them.</p>
          <p>The code works only when an account is created. It can’t be added afterwards, and each person can be referred once.</p>
          <p>Your code never changes and doesn’t show your full name. Friends see your first name and initial.</p>
        </CardBody>
      </Card>
    </div>
  );
}

export default function ReferralCode() {
  return <RewardsShell title="Your referral code" description="One code, for life. Share it with people you know."><RequireAuth>{() => <Inner />}</RequireAuth></RewardsShell>;
}
