'use client';
import { useQuery } from '@tanstack/react-query';
import type { BloodComponent, BloodGroup, BloodRequestStatus, BloodUnitStatus, BloodAppointmentStatus } from '@hnw/validation';
import { api } from './api';

export type Stock = Partial<Record<BloodComponent, Partial<Record<BloodGroup, number>>>>;
export interface BankPublic {
  id: string; name: string; city: string; state: string; address: string; isDemo: boolean; category: string; open24x7: boolean; hours: string | null; helpline: string | null;
  componentSeparation: boolean; apheresis: boolean; processingChargesPaise: Partial<Record<BloodComponent, number>>; stockUpdatedAt: string | null;
}
export interface Directory { cities: Array<{ city: string; banks: number }>; banks: Array<BankPublic & { unitsAvailable: number }> }
export interface Availability { group: BloodGroup; component: BloodComponent; compatibleGroups: BloodGroup[]; banks: Array<BankPublic & { exact: number; compatible: number; byGroup: Array<{ group: BloodGroup; units: number }> }> }
export interface Drive { id: string; title: string; venue: string; city: string; organiser: string | null; startsAt: string; endsAt: string; capacity: number; seatsLeft: number; status: string; bank: string; bankId: string; isDemo: boolean }
export interface DonorMe {
  registered: boolean;
  prefill?: { name: string; dateOfBirth: string | null; sex: string | null; city: string | null };
  donor?: {
    donorCode: string; name: string; bloodGroup: BloodGroup | null; groupConfirmed: boolean; weightKg: number; city: string; dateOfBirth: string | null; sex: string | null; availableForAlerts: boolean; isDemo: boolean;
    screening: { at: string; outcome: 'ELIGIBLE' | 'DEFER' | 'NOT_ELIGIBLE'; until: string | null } | null; permanentlyDeferred: boolean;
    nextEligible: { WHOLE_BLOOD: string | null; APHERESIS: string | null }; canBookNow: boolean;
  };
  donations?: Array<{ id: string; bagNumber: string; kind: string; volumeMl: number; donatedAt: string; bank: string; city: string; drive: string | null; result: 'PENDING' | 'CLEAR' | 'CONTACT_CENTRE'; isDemo: boolean }>;
  appointments?: Array<{ id: string; code: string; startsAt: string; kind: string; status: BloodAppointmentStatus; bank: string; bankId: string; city: string; drive: string | null; upcoming: boolean }>;
  recognition?: { donations: number; cleared: number; badges: Array<{ count: number; name: string; text: string; earned: boolean }> };
}
export interface MyRequest {
  id: string; code: string; status: BloodRequestStatus; bloodGroup: BloodGroup; component: BloodComponent; units: number; unitsReserved: number; neededBy: string; urgency: string;
  askDonors: boolean; donorsAlerted: number; donorsWilling: number; decisionNote: string | null; createdAt: string; acceptedAt: string | null; issuedAt: string | null; closedAt: string | null; isDemo: boolean;
  bank: { id: string; name: string; city: string; helpline: string | null }; patientInitials: string;
  patient: { name: string; age: number; hospitalName: string; doctorName: string; requisitionRef: string; contactPhone: string } | null;
}
export interface BankRequest extends MyRequest {
  compatibleInStock?: number; compatibleGroups?: BloodGroup[]; inStock?: Array<{ group: BloodGroup; units: number }>;
  reserved?: Array<{ id: string; unitNumber: string; bloodGroup: BloodGroup; component: BloodComponent; expiresAt: string; status: BloodUnitStatus }>;
  willingDonors?: Array<{ donorCode: string; name: string; phone: string | null; bloodGroup: BloodGroup | null; respondedAt: string }>;
}
export interface Matching { bloodGroup: BloodGroup | null; city: string; availableForAlerts: boolean; nextEligible: string | null; permanentlyDeferred: boolean; requests: Array<{ id: string; code: string; bloodGroup: BloodGroup; component: BloodComponent; units: number; urgency: string; neededBy: string; bank: string; bankId: string; city: string; isDemo: boolean; myResponse: 'WILLING' | 'DECLINED' | null; canHelpInTime: boolean }> }
export interface Overview {
  org: { id: string; name: string; city: string; verificationStatus: string; isDemo: boolean };
  licences: { ok: boolean; missing: string[]; pending: string[]; expired: string[]; expiringSoon: string[] };
  stockUpdatedAt: string | null;
  totals: { available: number; expiring3d: number; quarantine: number; openRequests: number; urgentNew: number; todayAppointments: number; pendingTests: number; upcomingDrives: number; donations30: number; issued30: number };
  byGroup: Array<{ group: BloodGroup; units: number }>; stock: Stock;
}
export interface Unit { id: string; unitNumber: string; bloodGroup: BloodGroup | null; component: BloodComponent; volumeMl: number; collectedAt: string; expiresAt: string; status: BloodUnitStatus; request: string | null; discardReason: string | null; isDemo: boolean }

export const useDonor = (enabled = true) => useQuery({ queryKey: ['blood', 'donor'], queryFn: () => api<DonorMe>('/blood/donor'), enabled });
export const useMyBloodRequests = (enabled = true) => useQuery({ queryKey: ['blood', 'requests'], queryFn: () => api<MyRequest[]>('/blood/requests'), enabled });
export const useBloodDirectory = (qs = '') => useQuery({ queryKey: ['blood', 'banks', qs], queryFn: () => api<Directory>(`/blood/banks${qs ? `?${qs}` : ''}`) });
export const useBloodDrives = (city = '') => useQuery({ queryKey: ['blood', 'drives', city], queryFn: () => api<Drive[]>(`/blood/drives${city ? `?city=${encodeURIComponent(city)}` : ''}`) });
export const useBbOverview = (orgId: string) => useQuery({ queryKey: ['bb', orgId, 'overview'], queryFn: () => api<Overview>(`/blood-bank/${orgId}/overview`) });
