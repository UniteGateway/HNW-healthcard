'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { LoadingBlock } from '@hnw/ui';
import { api, ApiError } from './api';

export interface Me {
  id: string;
  email: string;
  name: string;
  platformRole: 'MEMBER' | 'SUPPORT_AGENT' | 'PLATFORM_ADMIN' | 'SUPER_ADMIN';
  unreadNotifications: number;
  organizations: Array<{ id: string; displayName: string; type: string; verificationStatus: string; city: string; role: 'OWNER' | 'ADMIN' | 'STAFF' | 'VIEWER' }>;
}

export function useMe() {
  return useQuery<Me | null>({
    queryKey: ['me'],
    queryFn: async () => {
      try {
        return await api<Me>('/me');
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    staleTime: 30_000,
  });
}

export const isStaff = (me?: Me | null) => !!me && ['SUPPORT_AGENT', 'PLATFORM_ADMIN', 'SUPER_ADMIN'].includes(me.platformRole);
export const isAdmin = (me?: Me | null) => !!me && ['PLATFORM_ADMIN', 'SUPER_ADMIN'].includes(me.platformRole);

export function RequireAuth({ children, staff }: { children: (me: Me) => ReactNode; staff?: boolean }) {
  const { data: me, isLoading } = useMe();
  const router = useRouter();
  const path = usePathname();
  useEffect(() => {
    if (!isLoading && !me) router.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [isLoading, me, path, router]);
  if (isLoading || !me) return <div className="mx-auto max-w-5xl p-6"><LoadingBlock /></div>;
  if (staff && !isStaff(me)) {
    return (
      <div className="mx-auto max-w-xl p-10 text-center">
        <h1 className="text-xl font-semibold text-navy">Restricted area</h1>
        <p className="mt-2 text-sm text-slate-600">This console is available to HNW administrators only.</p>
      </div>
    );
  }
  return <>{children(me)}</>;
}

export function useLogout() {
  const qc = useQueryClient();
  const router = useRouter();
  return async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
    qc.clear();
    router.push('/');
  };
}
