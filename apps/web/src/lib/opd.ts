'use client';
import { useQuery } from '@tanstack/react-query';
import { api, qs } from './api';

export interface HospitalOrg {
  id: string; displayName: string; slug: string; city: string; state: string; addressLine: string; pincode: string; contactPhone: string;
  latitude: number | null; longitude: number | null; description: string | null; ratingAvg: number; ratingCount: number; isDemo: boolean;
}
export interface HospitalHit extends HospitalOrg {
  departments: Array<{ specialty: string; name: string }>;
  memberBenefit: boolean; openSlots7d: number; freeSlots7d: number;
}
export interface Doctor {
  id: string; fullName: string; role: string; specialty: string | null; qualifications: string | null; yearsExperience: number; languages: string[]; bio: string | null; registrationCouncil: string | null; isDemo: boolean;
}
export interface HospitalProfile extends HospitalOrg {
  memberBenefit: boolean;
  departments: Array<{ id: string; name: string; specialty: string; description: string | null; location: string | null; doctors: Doctor[] }>;
}
export interface Slot {
  id: string; startsAt: string; endsAt: string; memberFree: boolean; available: number;
  session: { id: string; feePaise: number; orgId: string; department: { id: string; name: string; specialty: string }; professional: { id: string; fullName: string; specialty: string | null } };
}
export interface SlotDetail {
  id: string; startsAt: string; endsAt: string; memberFree: boolean; available: number; past: boolean;
  session: { id: string; feePaise: number; orgId: string; org: HospitalOrg; department: { id: string; name: string; specialty: string; location: string | null }; professional: Doctor };
}
export type ApptStatus = 'BOOKED' | 'CHECKED_IN' | 'IN_CONSULTATION' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW';
export interface Appointment {
  id: string; code: string; status: ApptStatus; feePaise: number; rescheduleCount: number; createdAt: string;
  checkedInAt: string | null; consultStartedAt: string | null; completedAt: string | null; cancelledAt: string | null; cancelledBy: string | null; cancelReason: string | null; isDemo: boolean;
  slot: { id: string; startsAt: string; endsAt: string; session: { id: string; professional: { id: string; fullName: string; specialty: string | null; qualifications: string | null; userId: string | null } } };
  org: { id: string; displayName: string; city: string; addressLine: string; contactPhone: string; isDemo: boolean };
  department: { id: string; name: string; specialty: string; location: string | null };
  patient: { name: string; reason: string } | null;
  checkInToken?: string; checkIn: 'EARLY' | 'OPEN' | 'CLOSED'; usesBenefit: boolean; canChange: boolean; canCancel: boolean; benefitRestoredOnCancel: boolean;
  hasSummary?: boolean; treatingMe?: boolean; noShowAllowed?: boolean;
}
export interface Summary {
  chiefComplaint: string; findings?: string; assessment: string; advice: string; followUpInDays?: number; followUpOn: string | null; createdAt: string;
  vitals?: { bpSystolic?: number; bpDiastolic?: number; pulse?: number; temperatureC?: number; spo2?: number; weightKg?: number };
  doctorName: string; hospitalName: string; recordedAt: string;
}
export interface AppointmentDetail extends Appointment {
  viewer: { patient: boolean; treating: boolean; orgRole: string | null; clinical: boolean };
  summary: Summary | { restricted: true } | null;
  referrals: Array<{ id: string; toSpecialty: string; label: string; urgency: 'ROUTINE' | 'SOON' | 'URGENT'; createdAt: string; reason?: string }>;
}
export const isSummary = (s: AppointmentDetail['summary']): s is Summary => !!s && !('restricted' in s);

export const useHospitalSlots = (orgId: string | undefined, specialty?: string, days = 7) =>
  useQuery({ queryKey: ['opd-slots', orgId, specialty, days], enabled: !!orgId, queryFn: () => api<Slot[]>(`/hospitals/${orgId}/slots${qs({ specialty, days })}`) });

export const useAppointment = (id: string) => useQuery({ queryKey: ['appointment', id], queryFn: () => api<AppointmentDetail>(`/opd/appointments/${id}`), refetchInterval: 20_000 });

const TZ = 'Asia/Kolkata';
export const dayKey = (d: string | Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(d));
export const dayLabel = (d: string | Date) => {
  const k = dayKey(d);
  if (k === dayKey(new Date())) return 'Today';
  if (k === dayKey(new Date(Date.now() + 86_400_000))) return 'Tomorrow';
  return new Intl.DateTimeFormat('en-IN', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(d));
};
export const timeLabel = (d: string | Date) => new Intl.DateTimeFormat('en-IN', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).format(new Date(d));

export const APPT_LABEL: Record<ApptStatus, string> = { BOOKED: 'Booked', CHECKED_IN: 'Checked in', IN_CONSULTATION: 'With doctor', COMPLETED: 'Completed', CANCELLED: 'Cancelled', NO_SHOW: 'Missed' };
export const APPT_TONE: Record<ApptStatus, 'info' | 'warning' | 'orange' | 'success' | 'neutral' | 'danger'> = { BOOKED: 'info', CHECKED_IN: 'warning', IN_CONSULTATION: 'orange', COMPLETED: 'success', CANCELLED: 'neutral', NO_SHOW: 'danger' };
