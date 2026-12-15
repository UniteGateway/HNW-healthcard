'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { LoadingBlock } from '@hnw/ui';
import { MART_STORE_LABEL, type MartStore } from '@hnw/validation';
import { MartShell } from '@/components/mart-ui';
import { ProductBrowser } from '@/components/mart-browser';

function Title() {
  const sp = useSearchParams();
  const cat = sp.get('category');
  const store = sp.get('store') as MartStore | null;
  return <>{cat ?? (store ? MART_STORE_LABEL[store] : 'All products')}</>;
}

export default function Listings() {
  return (
    <MartShell title={<Suspense fallback="Products"><Title /></Suspense>} description="Filter by price, sort by rating or discount, and compare up to four products.">
      <Suspense fallback={<LoadingBlock rows={6} />}><ProductBrowser showSearch={false} /></Suspense>
    </MartShell>
  );
}
