'use client';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ErrorState, LoadingBlock, PageHeader } from '@hnw/ui';
import { api } from '@/lib/api';
import { useOrg } from '../../../org-context';
import { SellerTabs, sellerKey, type SellerProduct } from '../../shared';
import { ProductForm } from '../../product-form';

export default function EditProduct() {
  const { id } = useParams<{ id: string }>();
  const { org, canOperate } = useOrg();
  const q = useQuery({ queryKey: sellerKey(org.id, 'product', id), queryFn: () => api<SellerProduct>(`/mart/seller/products/${id}`) });
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Catalogue" title={q.data?.name ?? 'Edit product'} description={q.data ? `${q.data.soldCount} sold · ${q.data.ratingCount ? `${q.data.ratingAvg.toFixed(1)}★` : 'no reviews yet'}` : undefined} />
      <SellerTabs orgId={org.id} />
      {q.isLoading ? <LoadingBlock rows={8} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : <ProductForm key={q.data!.id} orgId={org.id} product={q.data!} canEdit={canOperate} />}
    </div>
  );
}
