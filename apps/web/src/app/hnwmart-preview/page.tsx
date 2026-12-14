import type { Metadata } from 'next';
import { Apple, Dumbbell, Leaf, Package, ShieldCheck, Truck } from 'lucide-react';
import { Notice } from '@hnw/ui';
import { LinkButton } from '@/components/link-button';
import { IMG, PageHero } from '@/components/visuals';
import { CtaBand, FeatureGrid, ImageSplit, Section } from '@/components/site-blocks';

export const metadata: Metadata = { title: 'HNWmart preview — HNW' };

export default function HnwmartPreview() {
  return (
    <div>
      <PageHero image={IMG.hnwmart} priority eyebrow="HNWmart · preview" title="A health and lifestyle store from verified sellers" description="Organic food, nutrition, fitness gear and everyday health products, with clear seller details and easy returns." />
      <div className="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
        <Notice tone="info" title="Coming soon">HNWmart is not open yet. This page shows what is planned. Prices, offers and delivery times will depend on each seller and city.</Notice>
      </div>
      <Section eyebrow="Planned stores" title="What you’ll find">
        <FeatureGrid cols={3} items={[
          { icon: Leaf, title: 'Organic store', text: 'Certified organic staples and produce, with certification shown on each product.', status: 'soon' },
          { icon: Apple, title: 'Nutrition store', text: 'Everyday nutrition and dietitian-recommended products. No medicines; those belong in the pharmacy.', status: 'soon' },
          { icon: Dumbbell, title: 'Fitness store', text: 'Equipment and wearables for home workouts and tracking.', status: 'soon' },
        ]} />
      </Section>
      <Section tone="soft">
        <ImageSplit image={IMG.wellness} eyebrow="How it will work" title="Shopping you can trust"
          bullets={['Every seller is verified before listing, with GST and business details shown', 'Clear return and refund rules on every product', 'Prescription medicines are never sold on HNWmart', 'Rewards and cashback only under published, capped campaign rules']}>
          <p>HNWmart is planned for Phase 2 of the platform, after the core health services.</p>
        </ImageSplit>
      </Section>
      <Section>
        <FeatureGrid cols={3} items={[
          { icon: ShieldCheck, title: 'Verified sellers', text: 'Business and tax details checked before a seller can list.' },
          { icon: Truck, title: 'Tracked delivery', text: 'Shipping timelines from the seller, tracked in your account.' },
          { icon: Package, title: 'Easy returns', text: 'Return windows shown before you buy.' },
        ]} />
      </Section>
      <CtaBand title="Sell on HNWmart?" text="Tell us about your products and we’ll contact you when seller onboarding opens.">
        <LinkButton href="/contact-us?topic=PARTNERSHIP" variant="accent">Register interest</LinkButton>
      </CtaBand>
    </div>
  );
}
