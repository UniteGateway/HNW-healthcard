import type { ReactNode } from 'react';

/** The admin shell lives in app/admin/layout.tsx; marketplace pages use it as-is. */
export default function MarketplaceAdminLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
