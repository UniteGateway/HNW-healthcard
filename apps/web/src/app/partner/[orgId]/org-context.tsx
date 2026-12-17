'use client';
import { createContext, useContext } from 'react';

export interface Org { id: string; type: 'HOSPITAL' | 'DIAGNOSTIC_LAB' | 'EQUIPMENT_OWNER' | 'STAFFING_AGENCY' | 'DOCTOR_PRACTICE' | 'PHARMACY' | 'SELLER' | 'CORPORATE' | 'BLOOD_BANK' | 'SCHOOL' | 'FINANCIAL_PARTNER' | 'KIOSK_OPERATOR'; displayName: string; legalName: string; city: string; state: string; verificationStatus: string; reviewNote: string | null; platformFeeBps: number; gstin: string | null }
export interface OrgCtx { org: Org; role: 'OWNER' | 'ADMIN' | 'STAFF' | 'VIEWER' | null; canAdmin: boolean; canOperate: boolean }

export const OrgContext = createContext<OrgCtx | null>(null);
export function useOrg() {
  const c = useContext(OrgContext);
  if (!c) throw new Error('useOrg outside partner workspace');
  return c;
}
