'use client';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { RequireAuth } from '@/lib/session';
import { KioskShell } from '@/components/kiosk-ui';

export default function KioskLayout({ children }: { children: ReactNode }) {
  const path = usePathname();
  if (path === '/portal/kiosk') return <>{children}</>;
  return <RequireAuth>{(me) => <KioskShell me={me}>{children}</KioskShell>}</RequireAuth>;
}
