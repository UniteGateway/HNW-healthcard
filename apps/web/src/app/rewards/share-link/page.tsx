'use client';
import { useEffect, useState } from 'react';
import { Check, Copy, Mail, MessageCircle, Send, Share2 } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, ErrorState, Input, LoadingBlock, Textarea } from '@hnw/ui';
import { RequireAuth } from '@/lib/session';
import { formatINR } from '@/lib/format';
import { shareUrl, useRewardsSummary } from '@/lib/rewards';
import { RewardsShell, SampleNotice } from '@/components/rewards-ui';

function Inner() {
  const q = useRewardsSummary();
  const [copied, setCopied] = useState<string | null>(null);
  const [canShare, setCanShare] = useState(false);
  const [msg, setMsg] = useState('');
  const s = q.data;
  const link = s ? shareUrl(s.sharePath) : '';
  const bonus = s?.campaigns.find((c) => c.kind === 'REFERRAL_BONUS');
  useEffect(() => { setCanShare(typeof navigator !== 'undefined' && 'share' in navigator); }, []);
  useEffect(() => {
    if (s && !msg) setMsg(`I use HNW for health and wellness services. Join with my code ${s.code}: ${link}${bonus?.refereeBonusPaise ? ` — you get a ${formatINR(bonus.refereeBonusPaise)} welcome bonus if you buy a paid membership (campaign terms apply).` : ''}`);
  }, [s, link, bonus, msg]);
  if (q.isLoading) return <LoadingBlock rows={3} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const copy = async (text: string, what: string) => { await navigator.clipboard?.writeText(text).catch(() => undefined); setCopied(what); setTimeout(() => setCopied(null), 2000); };
  const enc = encodeURIComponent(msg);
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader title="Your invite link" description="Opens HNW sign-up with your code already filled in." />
        <CardBody className="space-y-3">
          <div className="flex gap-2"><Input readOnly value={link} aria-label="Invite link" className="font-mono text-sm" /><Button variant="secondary" onClick={() => copy(link, 'link')} aria-label="Copy link">{copied === 'link' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}</Button></div>
          <p className="text-xs text-slate-500" aria-live="polite">{copied ? `${copied === 'link' ? 'Link' : 'Message'} copied` : 'Share only with people you know. Don’t post it in groups of strangers or pay for ads with it.'}</p>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Message" description="Edit it before you send. Keep it honest: rewards depend on the campaign and its budget." />
        <CardBody className="space-y-3">
          <Textarea value={msg} onChange={(e) => setMsg(e.target.value)} rows={4} aria-label="Invite message" maxLength={500} />
          <div className="flex flex-wrap gap-2">
            <a className="inline-flex items-center gap-2 rounded-full bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700" href={`https://wa.me/?text=${enc}`} target="_blank" rel="noreferrer"><MessageCircle className="h-4 w-4" aria-hidden /> WhatsApp</a>
            <a className="inline-flex items-center gap-2 rounded-full bg-navy px-4 py-2 text-sm font-semibold text-white hover:bg-navy-700" href={`sms:?&body=${enc}`}><Send className="h-4 w-4" aria-hidden /> SMS</a>
            <a className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold text-navy ring-1 ring-navy-100 hover:ring-orange-200" href={`mailto:?subject=${encodeURIComponent('Join me on HNW')}&body=${enc}`}><Mail className="h-4 w-4" aria-hidden /> Email</a>
            <Button variant="ghost" onClick={() => copy(msg, 'message')}><Copy className="h-4 w-4" aria-hidden /> Copy message</Button>
            {canShare && <Button variant="ghost" onClick={() => navigator.share({ title: 'Join me on HNW', text: msg, url: link }).catch(() => undefined)}><Share2 className="h-4 w-4" aria-hidden /> More</Button>}
          </div>
        </CardBody>
      </Card>
      <div className="lg:col-span-2"><SampleNotice /></div>
    </div>
  );
}

export default function ShareLink() {
  return <RewardsShell title="Share your link" description="Invite friends and family by WhatsApp, SMS or email."><RequireAuth>{() => <Inner />}</RequireAuth></RewardsShell>;
}
