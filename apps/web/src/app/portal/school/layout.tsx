'use client';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { RequireAuth } from '@/lib/session';
import { SchoolShell } from '@/components/bsquare-ui';

export default function SchoolLayout({ children }: { children: ReactNode }) {
  const path = usePathname();
  if (path === '/portal/school') return <>{children}</>;
  return <RequireAuth>{(me) => <SchoolShell me={me}>{children}</SchoolShell>}</RequireAuth>;
}
