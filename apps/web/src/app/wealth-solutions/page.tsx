import type { Metadata } from 'next';
import { Calculator, GraduationCap, HandCoins, Landmark, PiggyBank, Shield } from 'lucide-react';
import { Notice } from '@hnw/ui';
import { LinkButton } from '@/components/link-button';
import { IMG, PageHero } from '@/components/visuals';
import { CtaBand, FeatureGrid, ImageSplit, Section } from '@/components/site-blocks';

export const metadata: Metadata = { title: 'Wealth solutions — HNW' };

export default function WealthSolutions() {
  return (
    <div>
      <PageHero image={IMG.wealth} priority eyebrow="Wealth solutions" title="Plan for health costs with licensed partners" description="Compare loans and insurance from regulated banks, NBFCs and insurers, learn the basics, and keep your policies in one place." />
      <div className="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
        <Notice tone="info" title="HNW is not a bank, lender or insurer">Loans, insurance and investment products are offered and decided only by licensed partners regulated by the RBI, IRDAI or SEBI. Nothing on HNW is financial advice. These services are being built and are not live yet.</Notice>
      </div>
      <Section>
        <FeatureGrid items={[
          { icon: HandCoins, title: 'Medical and personal loans', text: 'Compare offers from partner lenders. Your details go to a lender only after you consent, and the lender decides.', status: 'partners' },
          { icon: Shield, title: 'Health insurance', text: 'Compare policies from licensed insurers and keep your policy documents in a secure vault.', status: 'partners' },
          { icon: Landmark, title: 'Bank partners', text: 'Co-branded cards and accounts are offered by partner banks under their own terms.', status: 'partners' },
          { icon: PiggyBank, title: 'Savings goals', text: 'Set goals for medical costs or education and track progress. HNW never holds your money.', href: '/wealth/savings-goals', status: 'live' },
          { icon: Calculator, title: 'Calculators', text: 'EMI, insurance cover and savings calculators to understand the numbers before you decide.', href: '/wealth/calculators', status: 'live' },
          { icon: GraduationCap, title: 'Financial education', text: 'Plain-language guides on insurance terms, loans and budgeting for health.', href: '/news-and-blog', status: 'live' },
        ]} />
      </Section>
      <Section tone="soft">
        <ImageSplit image={IMG.advisorMeeting} eyebrow="Your data" title="Consent comes first" reverse
          bullets={['No health records are ever shared with banks, lenders or insurers without your explicit permission', 'You see which partner received your application and when', 'You can withdraw consent for future sharing at any time']}>
          <p>Financial partners only receive what you choose to send for a specific application.</p>
        </ImageSplit>
      </Section>
      <CtaBand title="Want to know when wealth services launch?" text="Leave your details and we’ll write to you. No spam, and you can ask us to delete them any time.">
        <LinkButton href="/contact-us?topic=MEMBERSHIP" variant="accent">Keep me posted</LinkButton>
      </CtaBand>
    </div>
  );
}
