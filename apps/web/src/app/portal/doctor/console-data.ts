'use client';
import { useQuery } from '@tanstack/react-query';
import type { TeleStatus } from '@hnw/validation';
import { api, ApiError } from '@/lib/api';
import type { TeleDoctor } from '@/lib/tele';

export interface ConsoleData {
  provider: TeleDoctor & { setStatus: TeleStatus; lastSeenAt: string | null; trainingDeclaredAt: string | null; registration: string | null };
  problems: string[];
  today: { completed: number; waiting: number; inCall: number; missed: number };
}
export const useConsole = () => useQuery({ queryKey: ['tele', 'console'], queryFn: () => api<ConsoleData>('/tele/doctor/console'), refetchInterval: 10_000, retry: (n, e) => !(e instanceof ApiError && e.status === 403) && n < 2 });

