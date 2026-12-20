'use client';
import { useQuery } from '@tanstack/react-query';
import type { ImagingModality, LabBookingStatus, LabCategory, LabSlotKind, RecordKind, ResultFlag, RxStatus, SampleType } from '@hnw/validation';
import { api } from './api';

export interface LabHit {
  id: string; displayName: string; city: string; state: string; addressLine: string; pincode: string; contactPhone: string; description: string | null; ratingAvg: number; ratingCount: number; isDemo: boolean;
  testCount: number; fromPaise: number | null; categories: LabCategory[]; modalities: ImagingModality[]; homeCollection: boolean; memberBenefit: boolean; nextSlotAt: string | null;
}
export interface LabParam { key: string; name: string; unit?: string; low?: number; high?: number }
export interface LabTest {
  id: string; code: string; name: string; category: LabCategory; modality: ImagingModality | null; sampleType: SampleType; requiresPrescription: boolean; needsPrescription: boolean; homeCollection: boolean;
  fastingHours: number; preparation: string | null; turnaroundHours: number; pricePaise: number; benefitCode: string | null; parameters: LabParam[]; active: boolean; isDemo: boolean; bookings?: number;
  org?: { id: string; displayName: string; city: string; isDemo: boolean };
}
export interface LabProfile extends Omit<LabHit, 'testCount' | 'fromPaise' | 'categories' | 'modalities' | 'homeCollection' | 'nextSlotAt'> { tests: LabTest[]; memberBenefit: boolean; slug: string }
export interface LabSlot { id: string; kind: LabSlotKind; startsAt: string; endsAt: string; open: number; memberOpen: number }
export interface Entitlement { id: string; code: string; title: string; description: string; restrictions: string | null; live: boolean; reason: string | null; limit: number | null; used: number; remaining: number | null; period: string; lab: { id: string; displayName: string; city: string } | null; partner: string | null; tests: Array<{ id: string; name: string; pricePaise: number }> }
export interface Entitlements { member: boolean; tier?: string; city?: string | null; items: Entitlement[] }
export interface LabPatient { patientName: string; patientAge: number; patientSex: string; guardianName?: string; phone: string; address?: string; pincode?: string }
export interface LabBookingDetail {
  id: string; code: string; kind: LabSlotKind; status: LabBookingStatus; rxStatus: RxStatus; rxNote: string | null;
  slot: { id: string; startsAt: string; endsAt: string }; lab: { id: string; displayName: string; city: string; addressLine: string; contactPhone: string; isDemo: boolean };
  items: Array<{ id: string; testId: string; name: string; pricePaise: number }>;
  tests: Array<{ id: string; name: string; category: LabCategory; modality: ImagingModality | null; sampleType: SampleType; fastingHours: number; preparation: string | null; turnaroundHours: number; homeCollection: boolean; requiresPrescription: boolean }>;
  totalPaise: number; feePaise: number; covered: boolean; refunded: boolean; events: Array<{ label: string; note: string | null; at: string }>;
  collectedAt: string | null; reportAt: string | null; cancelledAt: string | null; cancelReason: string | null; canCancel: boolean; canNoShow: boolean; hasReport: boolean; recordId: string | null;
  patient: LabPatient | null; rx: { rxCode?: string; rxRecordId?: string; referringDoctor?: string; clinicalReason?: string; hnwRx?: { doctor: string; issuedAt: string; validUntil: string } } | null;
  rxRecord: { id: string; title: string; recordDate: string; hasFile: boolean; notes: string | null } | null;
  viewer: 'patient' | 'lab' | 'support'; restricted: boolean; isDemo: boolean; createdAt: string;
}
export interface MyLabBooking { id: string; code: string; kind: LabSlotKind; status: LabBookingStatus; rxStatus: RxStatus; startsAt: string; lab: { id: string; displayName: string; city: string }; tests: string[]; feePaise: number; covered: boolean; hasReport: boolean; isDemo: boolean }
export interface LabReportView {
  bookingId: string; code: string; lab: { displayName: string; addressLine: string; city: string; contactPhone: string }; patient: { name: string; age: number; sex: string };
  collectedAt: string | null; releasedAt: string; verifiedBy: string; impression: string | null; fileId: string | null; recordId: string | null; isDemo: boolean;
  tests: Array<{ testId: string; name: string; remarks: string | null; rows: Array<{ key: string; name: string; unit: string | null; low: number | null; high: number | null; value: string | null; flag: ResultFlag }> }>;
}
export interface ResultPoint { bookingId: string; code: string; lab: string; at: string; test: string; key: string; name: string; unit: string | null; value: string; numeric: number | null; low: number | null; high: number | null; flag: ResultFlag }
export interface VaultRecord { id: string; kind: RecordKind; source: 'UPLOAD' | 'HNW_LAB' | 'HNW_TELE' | 'HNW_HOSPITAL'; title: string; recordDate: string; provider: string | null; notes: string | null; file: { name: string; mime: string; sizeBytes: number } | null; labBookingId: string | null; isDemo: boolean; createdAt: string; activeShares?: number }
export interface VaultRecordDetail extends VaultRecord { shares: Array<{ id: string; doctor: string; specialty: string | null; expiresAt: string; revokedAt: string | null; active: boolean }>; accesses: Array<{ viewer: string; action: string; at: string }> }
export interface ConsentHistory {
  shares: Array<{ id: string; doctor: string; specialty: string | null; org: string | null; purpose: string; createdAt: string; expiresAt: string; revokedAt: string | null; active: boolean; records: Array<{ id: string; title: string }>; views: number }>;
  accesses: Array<{ id: string; record: string; viewer: string; action: string; at: string }>;
}

export const BOOKING_TONE: Record<LabBookingStatus, 'info' | 'warning' | 'success' | 'neutral' | 'danger'> = { BOOKED: 'info', COLLECTED: 'warning', PROCESSING: 'warning', REPORT_READY: 'success', CANCELLED: 'neutral', NO_SHOW: 'danger' };
export const RX_TONE: Record<RxStatus, 'neutral' | 'warning' | 'success' | 'danger'> = { NOT_REQUIRED: 'neutral', PENDING: 'warning', VERIFIED: 'success', REJECTED: 'danger' };

export const useEntitlements = (enabled = true) => useQuery({ queryKey: ['labs', 'entitlements'], queryFn: () => api<Entitlements>('/diagnostics/entitlements'), enabled });
export const useMyLabBookings = (enabled = true) => useQuery({ queryKey: ['labs', 'mine'], queryFn: () => api<MyLabBooking[]>('/diagnostics/bookings'), enabled });
export const useVault = (kind?: string) => useQuery({ queryKey: ['records', kind ?? ''], queryFn: () => api<VaultRecord[]>(`/records${kind ? `?kind=${kind}` : ''}`) });

/** Reads a File into the API's upload shape. */
export async function fileToUpload(f: File): Promise<{ name: string; mime: string; base64: string }> {
  const buf = new Uint8Array(await f.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return { name: f.name, mime: f.type, base64: btoa(bin) };
}
export const fmtBytes = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
