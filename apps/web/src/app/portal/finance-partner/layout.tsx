'use client';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { RequireAuth } from '@/lib/session';
import { FinShell } from '@/components/finance-partner-ui';

export default function FinanceLayout({ children }: { children: ReactNode }) {
  const path = usePathname();
  if (path === '/portal/finance-partner') return <>{children}</>;
  return <RequireAuth>{(me) => <FinShell me={me}>{children}</FinShell>}</RequireAuth>;
}
