'use client';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { RequireAuth } from '@/lib/session';
import { BloodBankShell } from '@/components/blood-ui';

export default function BloodBankLayout({ children }: { children: ReactNode }) {
  const path = usePathname();
  if (path === '/portal/blood-bank') return <>{children}</>;
  return <RequireAuth>{(me) => <BloodBankShell me={me}>{children}</BloodBankShell>}</RequireAuth>;
}
