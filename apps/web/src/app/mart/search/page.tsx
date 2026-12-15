'use client';
import { Suspense } from 'react';
import { LoadingBlock } from '@hnw/ui';
import { MartShell } from '@/components/mart-ui';
import { ProductBrowser } from '@/components/mart-browser';

export default function MartSearch() {
  return (
    <MartShell title="Search HNWmart" description="Search across all verified sellers. Tick Compare on up to four products to see them side by side.">
      <Suspense fallback={<LoadingBlock rows={6} />}><ProductBrowser /></Suspense>
    </MartShell>
  );
}
