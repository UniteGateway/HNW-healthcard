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


export interface DoctorMe {
  professional: { id: string; fullName: string; role: string; specialty: string | null; qualifications: string | null; registrationCouncil: string | null; registrationNumber: string | null; yearsExperience: number; languages: string[]; bio: string | null; verificationStatus: string; isDemo: boolean };
  org: { id: string; displayName: string; type: string; city: string; verificationStatus: string };
  check: { ok: boolean; problems: string[]; expiringSoon: string[] };
  credentials: Array<{ id: string; type: string; number: string; issuingAuthority: string; issuedAt: string | null; expiresAt: string | null; status: string; reviewNote: string | null; expiringSoon: boolean; expired: boolean }>;
  tele: { id: string; status: string; active: boolean; trainingDeclaredAt: string | null; feePaise: number; specialty: string; ratingAvg: number; ratingCount: number } | null;
  departments: Array<{ id: string; name: string }>;
}
export const useDoctorMe = () => useQuery({ queryKey: ['doctor', 'me'], queryFn: () => api<DoctorMe>('/doctor/me'), retry: (n, e) => !(e instanceof ApiError && e.status === 404) && n < 2 });

export interface TestOrder {
  id: string; code: string; status: 'ISSUED' | 'CANCELLED' | 'EXPIRED'; issuedAt: string; validUntil: string; urgency: 'ROUTINE' | 'SOON'; imaging: boolean;
  items: Array<{ name: string; category: string; modality: string | null }>; clinicalReason: string | null; instructions: string | null; patientName: string; cancelReason: string | null;
  doctor: { name: string; specialty: string | null; registrationNumber: string | null } | null; org: { displayName: string; city: string } | null; source: 'TELE' | 'OPD'; visitId: string | null; isDemo: boolean;
}
