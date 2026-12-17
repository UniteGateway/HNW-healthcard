'use client';
import { useQuery } from '@tanstack/react-query';
import type { MembershipTier } from '@hnw/validation';
import { api } from './api';

export interface Price { basePaise: number; creditPaise: number; netPaise: number; gstPaise: number; totalPaise: number }
export interface PublicBenefit { id: string; code: string; title: string; description: string; category: string; limitCount: number | null; period: string; familyEligible: boolean; restrictions: string | null; partner: string | null; cities: string[] }
export interface Plan { id: string; tier: MembershipTier; name: string; tagline: string; status: 'ACTIVE' | 'PROPOSED' | 'RETIRED'; purchasable: boolean; priceApproved: boolean; price: Price; durationMonths: number; familySeats: number; isDemo: boolean; benefits: PublicBenefit[]; pendingBenefits: number }
export interface MyBenefit extends PublicBenefit { used: number; remaining: number | null; windowStart: string }
export interface MyMembership {
  id: string; cardNumber: string; verifyToken?: string; status: 'PENDING_PAYMENT' | 'PAID' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED'; holderName: string; city: string;
  activatedAt: string | null; startsAt: string | null; endsAt: string | null; sponsorName?: string | null; isDemo: boolean; canRenew: boolean;
  plan: { id: string; tier: MembershipTier; name: string; pricePaise: number; gstRateBps: number; durationMonths: number; familySeats: number; priceApproved: boolean };
  benefits: MyBenefit[]; pendingBenefits: number;
}
export interface MembershipOrder { id: string; code: string; kind: 'NEW' | 'RENEWAL' | 'UPGRADE'; basePaise: number; creditPaise: number; gstRateBps: number; gstPaise: number; totalPaise: number; status: 'CREATED' | 'SUCCEEDED' | 'FAILED'; gateway: string | null; gatewayRef: string | null; failureReason: string | null; paidAt: string | null; createdAt: string; plan: { tier: MembershipTier; name: string; durationMonths?: number }; membership: { cardNumber: string; holderName?: string; city?: string; status?: string; endsAt?: string | null } }

export const usePlans = (city?: string | null) => useQuery({ queryKey: ['plans', city ?? ''], queryFn: () => api<Plan[]>(`/membership/plans${city ? `?city=${encodeURIComponent(city)}` : ''}`) });
export const useMyMembership = (enabled = true) => useQuery({ queryKey: ['membership', 'me'], queryFn: () => api<MyMembership | null>('/membership/me'), enabled });
export const newKey = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
export const tierSlug = (t: MembershipTier) => (t === 'ELITE' ? 'elite-preview' : t.toLowerCase());
export const fmtValid = (d: string | null) => (d ? new Date(d).toLocaleDateString('en-IN', { month: '2-digit', year: '2-digit' }) : undefined);
