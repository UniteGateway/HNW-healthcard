'use client';
import { useState } from 'react';
import { Tabs } from '@hnw/ui';
import { ARTICLE_CATEGORIES } from '@hnw/validation';
import { humanize } from '@/lib/format';
import { IMG, PageHero } from '@/components/visuals';
import { ContentGrid } from '@/components/site-ui';
import { Section } from '@/components/site-blocks';

export default function NewsAndBlog() {
  const [cat, setCat] = useState<string>('');
  return (
    <div>
      <PageHero image={IMG.labs} priority eyebrow="News & blog" title="Guides and news from HNW" description="Plain-language guides on health, money and wellness, and updates about the platform. General information, never medical or financial advice." />
      <Section>
        <div className="mb-6 overflow-x-auto"><Tabs value={cat} onChange={setCat} items={[{ value: '', label: 'All' }, ...ARTICLE_CATEGORIES.map((c) => ({ value: c, label: humanize(c) }))]} /></div>
        <ContentGrid kind="ARTICLE" filters={cat ? { category: cat } : undefined} empty={{ title: 'No articles yet', description: 'New guides appear here as they are published.' }} />
      </Section>
    </div>
  );
}
