'use client';
import type { LabBookingStatus, LabSlotKind, RxStatus } from '@hnw/validation';

export interface LabQueueItem {
  id: string; code: string; kind: LabSlotKind; status: LabBookingStatus; rxStatus: RxStatus; startsAt: string; tests: string[]; feePaise: number; covered: boolean;
  patient: { name: string; age: number; sex: string; pincode: string | null; address: string | null; phone: string } | null; canNoShow: boolean; isDemo: boolean;
}
export interface LabOverview { org: { id: string; displayName: string; city: string; verificationStatus: string; isDemo: boolean }; today: number; rxPending: number; toCollect: number; inLab: number; ready30: number; tests: number; week: { capacity: number; booked: number } }
export const istToday = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
