'use client';
import { PageHeader } from '@hnw/ui';
import { useOrg } from '../../../org-context';
import { SellerTabs } from '../../shared';
import { ProductForm } from '../../product-form';

export default function NewProduct() {
  const { org, canOperate } = useOrg();
  return <div className="space-y-6"><PageHeader eyebrow="Catalogue" title="Add a product" description="Your listing goes live as soon as it’s saved, if your store is verified." /><SellerTabs orgId={org.id} /><ProductForm orgId={org.id} canEdit={canOperate} /></div>;
}
