'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { LoadingBlock } from '@hnw/ui';
import { can } from '@hnw/validation';
import { useMe } from '@/lib/session';

/** Sends staff to the first page their role can use. */
export default function AdminIndex() {
  const me = useMe();
  const router = useRouter();
  useEffect(() => {
    if (me.data) router.replace(can(me.data.platformRole, 'dashboard.view') ? '/admin/executive-dashboard' : '/admin/marketplace/support');
  }, [me.data, router]);
  return <LoadingBlock rows={3} />;
}
