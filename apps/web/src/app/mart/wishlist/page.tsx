'use client';
import Link from 'next/link';
import { Heart } from 'lucide-react';
import { EmptyState, ErrorState, LoadingBlock } from '@hnw/ui';
import { RequireAuth } from '@/lib/session';
import { useWishlist } from '@/lib/mart';
import { AddToCartButton, MartShell, ProductTile } from '@/components/mart-ui';

function Inner() {
  const w = useWishlist();
  if (w.isLoading) return <LoadingBlock rows={6} />;
  if (w.error) return <ErrorState error={w.error} onRetry={() => w.refetch()} />;
  if (!w.data!.length) return <EmptyState icon={<Heart className="h-8 w-8" />} title="Your wishlist is empty" description="Tap the heart on any product to save it here." action={<Link href="/mart" className="rounded-full bg-orange px-5 py-2 text-sm font-semibold text-white">Start shopping</Link>} />;
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 [&>*]:min-w-0">
      {w.data!.map((x) => (
        <div key={x.id} className="space-y-2">
          <ProductTile p={x.product} />
          {x.available ? <AddToCartButton productId={x.product.id} size="sm" disabled={!x.product.inStock} label={x.product.inStock ? 'Move to cart' : 'Out of stock'} /> : <p className="text-center text-xs text-slate-500">No longer sold</p>}
        </div>
      ))}
    </div>
  );
}

export default function Wishlist() {
  return <MartShell title="Wishlist" description="Products you saved for later."><RequireAuth>{() => <Inner />}</RequireAuth></MartShell>;
}
