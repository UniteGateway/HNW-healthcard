import type { Metadata } from 'next';
import { Apple, Dumbbell, Leaf, Package, ShieldCheck, Truck } from 'lucide-react';
import { Notice } from '@hnw/ui';
import { LinkButton } from '@/components/link-button';
import { IMG, PageHero } from '@/components/visuals';
import { CtaBand, FeatureGrid, ImageSplit, Section } from '@/components/site-blocks';

export const metadata: Metadata = { title: 'HNWmart — HNW' };

export default function HnwmartPreview() {
  return (
    <div>
      <PageHero image={IMG.hnwmart} priority eyebrow="HNWmart" title="A health and lifestyle store from verified sellers" description="Organic food, nutrition, fitness gear and everyday health products, with clear seller details and easy returns." />
      <div className="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
        <Notice tone="success" title="Now open">HNWmart is open with sample sellers and products for the pilot. Prices, offers and delivery times depend on each seller and city. <a href="/mart" className="font-semibold underline">Start shopping</a></Notice>
      </div>
      <Section eyebrow="Stores" title="What you’ll find">
        <FeatureGrid cols={3} items={[
          { icon: Leaf, title: 'Organic store', text: 'Certified organic staples and produce, with certification shown on each product.' },
          { icon: Apple, title: 'Nutrition store', text: 'Everyday nutrition and dietitian-recommended products. No medicines; those belong in the pharmacy.' },
          { icon: Dumbbell, title: 'Fitness store', text: 'Equipment and wearables for home workouts and tracking.' },
        ]} />
      </Section>
      <Section tone="soft">
        <ImageSplit image={IMG.wellness} eyebrow="How it works" title="Shopping you can trust"
          bullets={['Every seller is verified before listing, with GST and business details shown', 'Clear return and refund rules on every product', 'Prescription medicines are never sold on HNWmart', 'Rewards and cashback only under published, capped campaign rules']}>
          <p>Pay once for items from several sellers. HNW holds the payment until your order is delivered and the return window closes.</p>
        </ImageSplit>
      </Section>
      <Section>
        <FeatureGrid cols={3} items={[
          { icon: ShieldCheck, title: 'Verified sellers', text: 'Business and tax details checked before a seller can list.' },
          { icon: Truck, title: 'Tracked delivery', text: 'Shipping timelines from the seller, tracked in your account.' },
          { icon: Package, title: 'Easy returns', text: 'Return windows shown before you buy.' },
        ]} />
      </Section>
      <CtaBand title="Sell on HNWmart?" text="Register your business, upload your GST and business documents, and start listing once HNW verifies you.">
        <LinkButton href="/mart" variant="accent">Shop HNWmart</LinkButton>
        <LinkButton href="/partner/register?type=SELLER" variant="secondary">Become a seller</LinkButton>
      </CtaBand>
    </div>
  );
}
