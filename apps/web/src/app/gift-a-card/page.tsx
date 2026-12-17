import type { Metadata } from 'next';
import { CalendarHeart, Gift, Mail, ShieldCheck } from 'lucide-react';
import { Notice } from '@hnw/ui';
import { MembershipCard } from '@/components/membership-card';
import { IMG, PageHero } from '@/components/visuals';
import { LinkButton } from '@/components/link-button';
import { FeatureGrid, Section } from '@/components/site-blocks';

export const metadata: Metadata = { title: 'Gift a card — HNW' };

export default function GiftACard() {
  return (
    <div>
      <PageHero image={IMG.familyHome} priority eyebrow="Gifting" title="Gift an HNW membership" description="Give parents, friends or colleagues a year of easier healthcare. They activate the card in their own account, so their records stay private." />
      <Section>
        <div className="grid items-center gap-10 lg:grid-cols-[1fr_420px]">
          <FeatureGrid cols={2} items={[
            { icon: Gift, title: 'Choose a card', text: 'Pick Oxygen, Silver, Gold or Platinum and pay once.' },
            { icon: Mail, title: 'Send a gift code', text: 'You get a code to send them with your message, by any app you like.' },
            { icon: CalendarHeart, title: 'They activate it', text: 'The card starts when they redeem it, not when you buy it.' },
            { icon: ShieldCheck, title: 'Their data stays theirs', text: 'You won’t see their bookings or records. Membership is theirs alone.' },
          ]} />
          <div className="mx-auto w-full max-w-sm"><MembershipCard tier="PLATINUM" holder="Your loved one" number="HNW •••• •••• GIFT" /></div>
        </div>
      </Section>
      <Section tone="soft" title="Give or redeem a gift" description="Buy up to five gift memberships at a time. You get a code for each one to send with your own message. The person activates it on their own HNW account, within 12 months.">
        <div className="flex flex-wrap gap-3">
          <LinkButton href="/membership/gift-membership" variant="accent">Buy a gift membership</LinkButton>
          <LinkButton href="/membership/gift-redemption" variant="secondary">I have a gift code</LinkButton>
        </div>
        <Notice tone="info" className="mt-6 max-w-3xl">Payments run in test mode for now. Gifting for teams and clients is part of <a href="/portal/corporate" className="underline">HNW for companies</a>.</Notice>
      </Section>
    </div>
  );
}
