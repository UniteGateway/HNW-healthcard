'use client';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { RequireAuth } from '@/lib/session';
import { CorporateShell } from '@/components/corporate-ui';

export default function CorporateLayout({ children }: { children: ReactNode }) {
  const path = usePathname();
  // The entry page handles signed-out visitors itself.
  if (path === '/portal/corporate') return <>{children}</>;
  return <RequireAuth>{(me) => <CorporateShell me={me}>{children}</CorporateShell>}</RequireAuth>;
}
