'use client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { LangProvider } from '@/lib/i18n';

export function Providers({ children }: { children: ReactNode }) {
  const [qc] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: (n, e) => n < 2 && !(e as { status?: number }).status, refetchOnWindowFocus: true, staleTime: 10_000 },
        },
      }),
  );
  return <QueryClientProvider client={qc}><LangProvider>{children}</LangProvider></QueryClientProvider>;
}
