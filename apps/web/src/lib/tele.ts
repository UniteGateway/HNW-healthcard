'use client';
import { useQuery } from '@tanstack/react-query';
import type { TeleStatus } from '@hnw/validation';
import { api, qs } from './api';

export interface TeleDoctor {
  id: string; name: string; qualifications: string | null; yearsExperience: number; languages: string[]; bio: string | null; council: string | null;
  specialty: string; specialtyLabel: string; feePaise: number; modes: Array<'VIDEO' | 'AUDIO' | 'CHAT'>; acceptsSecondOpinion: boolean;
  status: TeleStatus; nextOnlineAt: string | null; queue: number; waitMinutes: number | null; ratingAvg: number; ratingCount: number;
  org: { id: string; displayName: string; city: string; isDemo: boolean }; isDemo: boolean;
}
export interface TeleDoctorProfile extends TeleDoctor { reviews: Array<{ rating: number; comment: string | null; createdAt: string }>; completed: number }
export type ConsultStatus = 'WAITING' | 'IN_CALL' | 'NOTES_PENDING' | 'COMPLETED' | 'CANCELLED' | 'EXPIRED' | 'DECLINED';
export type ConsultKind = 'INSTANT' | 'SCHEDULED' | 'FOLLOW_UP' | 'SECOND_OPINION';
export type ConsultMode = 'VIDEO' | 'AUDIO' | 'CHAT';
export interface TelePatient { patientName: string; patientAge: number; patientSex: string; guardianName?: string; complaint: string }
export interface TeleNotes { history: string; examination?: string; provisionalDiagnosis: string; advice: string; investigations?: string; followUpInDays?: number; referInPerson: boolean; doctorName: string; recordedAt: string }
export interface RxItem { name: string; strength?: string; dose: string; frequency: string; durationDays: number; instructions?: string; list: 'O' | 'A' | 'B' }
export interface RxBody {
  code: string; diagnosis: string; items: RxItem[]; advice?: string; inPersonSeen: boolean; mode: string; consultCode: string; issuedAt: string; validUntil: string;
  doctor: { name: string; qualifications: string | null; council: string | null; registration: string | null; org: string; address: string | null; phone: string | null };
  patient: { name: string; age: number; sex: string; guardian?: string };
}
export interface Consult {
  id: string; code: string; kind: ConsultKind; mode: ConsultMode; status: ConsultStatus;
  queuedAt: string; scheduledFor: string | null; startedAt: string | null; endedAt: string | null; completedAt: string | null; closedAt: string | null; closedReason: string | null; expiresAt: string | null;
  feePaise: number; covered: boolean; refunded: boolean; followUpOf: { id: string; code: string } | null;
  followUp: { by: string; open: boolean; booked: boolean } | null;
  queue: { position: number; waitMinutes: number } | null;
  doctor: TeleDoctor; patient: TelePatient | null; notes: TeleNotes | null; hasNotes: boolean;
  prescription: { id: string; code: string; issuedAt: string; validUntil: string; body: RxBody } | { restricted: true; code: string } | null;
  shares: Array<{ id: string; title: string; createdAt: string; revokedAt: string | null; content: string | null; recordId?: string | null; hasFile?: boolean }>;
  feedback: { rating: number; comment: string | null } | null;
  viewer: 'patient' | 'doctor' | 'support'; restricted: boolean; isDemo: boolean;
}
export interface ChatMessage { id: string; fromDoctor: boolean; mine: boolean; body: string; createdAt: string }
export interface TeleBenefit { eligible: boolean; orgIds: string[]; title?: string; remaining?: number | null; limit?: number | null; tier?: string; partner?: string }
export interface QueueItem {
  id: string; code: string; kind: ConsultKind; mode: ConsultMode; status: ConsultStatus; queuedAt: string; scheduledFor: string | null; due: boolean; expiresAt: string | null; startedAt: string | null;
  patient: { name: string; age: number; sex: string; guardian?: string }; complaint: string; covered: boolean;
}

export const hasRx = (p: Consult['prescription']): p is { id: string; code: string; issuedAt: string; validUntil: string; body: RxBody } => !!p && !('restricted' in p);

export const useTeleDoctors = (f: { specialty?: string; status?: string; language?: string; q?: string } = {}) =>
  useQuery({ queryKey: ['tele', 'doctors', f], queryFn: () => api<TeleDoctor[]>(`/tele/doctors${qs(f)}`), refetchInterval: 30_000 });
export const useConsult = (id: string) => useQuery({ queryKey: ['tele', 'consult', id], queryFn: () => api<Consult>(`/tele/consults/${id}`), refetchInterval: 8_000 });
export const useMyConsults = (enabled = true) => useQuery({ queryKey: ['tele', 'mine'], enabled, queryFn: () => api<Consult[]>('/tele/consults'), refetchInterval: 20_000 });
export const useTeleBenefit = (enabled = true) => useQuery({ queryKey: ['tele', 'benefit'], enabled, queryFn: () => api<TeleBenefit>('/tele/benefit') });

export const CONSULT_LABEL: Record<ConsultStatus, string> = { WAITING: 'Waiting', IN_CALL: 'In consultation', NOTES_PENDING: 'Notes pending', COMPLETED: 'Completed', CANCELLED: 'Cancelled', EXPIRED: 'Expired — refunded', DECLINED: 'Not taken — refunded' };
export const CONSULT_TONE: Record<ConsultStatus, 'info' | 'warning' | 'success' | 'neutral' | 'danger' | 'orange'> = { WAITING: 'info', IN_CALL: 'orange', NOTES_PENDING: 'warning', COMPLETED: 'success', CANCELLED: 'neutral', EXPIRED: 'neutral', DECLINED: 'neutral' };
export const KIND_LABEL: Record<ConsultKind, string> = { INSTANT: 'Consult now', SCHEDULED: 'Scheduled', FOLLOW_UP: 'Follow-up', SECOND_OPINION: 'Second opinion' };
export const MODE_LABEL: Record<ConsultMode, string> = { VIDEO: 'Video', AUDIO: 'Audio', CHAT: 'Chat' };
export const SEX_LABEL: Record<string, string> = { FEMALE: 'Female', MALE: 'Male', OTHER: 'Other' };
export const isActive = (s: ConsultStatus) => s === 'WAITING' || s === 'IN_CALL' || s === 'NOTES_PENDING';
