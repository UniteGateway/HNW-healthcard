import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export interface RewardCampaignView {
  id: string; code: string; name: string; kind: 'REFERRAL_BONUS' | 'CASHBACK' | 'REFERRAL_UNLOCK'; status: string; summary: string; headline: string; termsText: string;
  startsAt: string; endsAt: string; budgetPaise: number; budgetLeftPaise: number; budgetUsedPct: number; perMemberCapPaise: number;
  referrerBonusPaise: number | null; refereeBonusPaise: number | null; cashbackBps: number | null; requiredReferrals: number | null; windowDays: number | null; holdDays: number;
  category: string | null; isDemo: boolean; open: boolean; closedReason: string | null;
}
export interface Progress { done: number; required: number; remaining: number; percent: number; met: boolean }
export interface EnrollmentView { id: string; status: 'ACTIVE' | 'MET' | 'EXPIRED'; campaign: { code: string; name: string; headline: string; category: string | null }; joinedAt: string; deadline: string; metAt: string | null; reservedPaise: number; earnedPaise: number; progress: Progress }
export interface EntryView { id: string; code: string; kind: string; kindLabel: string; status: 'PENDING' | 'AVAILABLE' | 'REVERSED'; amountPaise: number; description: string; releaseAt: string | null; releasedAt: string | null; reversedAt: string | null; reverseReason: string | null; createdAt: string; campaignId: string | null }
export interface Balances { pendingPaise: number; earnedPaise: number; inProcessPaise: number; withdrawnPaise: number; availablePaise: number; reversedPaise: number }
export interface RewardsSummary {
  code: string; sharePath: string; balances: Balances;
  referrals: { joined: number; qualified: number; held: number; rejected: number; total: number };
  campaigns: RewardCampaignView[]; enrollments: EnrollmentView[]; recent: EntryView[]; phoneVerified: boolean;
  limits: { minWithdrawPaise: number; maxWithdrawPaise: number; referralsPerDayBeforeHold: number };
}
export interface ReferralRow { id: string; name: string; status: 'JOINED' | 'QUALIFIED' | 'HELD' | 'REJECTED'; reason: string | null; joinedAt: string; qualifiedAt: string | null; reward: { code: string; status: string; amountPaise: number; releaseAt: string | null } | null }
export interface PayoutRow { id: string; code: string; amountPaise: number; method: 'UPI' | 'BANK'; maskedTo: string; status: 'REQUESTED' | 'PAID' | 'REJECTED'; decisionNote: string | null; gatewayRef: string | null; createdAt: string; decidedAt: string | null }
export interface DisputeRow { id: string; code: string; topic: string; reference: string | null; details: string; status: 'OPEN' | 'RESOLVED' | 'REJECTED'; resolutionNote: string | null; createdAt: string; decidedAt: string | null }

export const useRewardsSummary = () => useQuery({ queryKey: ['rewards', 'summary'], queryFn: () => api<RewardsSummary>('/rewards/summary') });
export const shareUrl = (path: string) => (typeof window === 'undefined' ? `https://www.hnw.one${path}` : `${window.location.origin}${path}`);
export const pctLabel = (bps?: number | null) => `${((bps ?? 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}%`;
export const useReferrals = () => useQuery({ queryKey: ['rewards', 'referrals'], queryFn: () => api<ReferralRow[]>('/rewards/referrals') });
export const usePayouts = () => useQuery({ queryKey: ['rewards', 'payouts'], queryFn: () => api<{ balances: Balances; payouts: PayoutRow[] }>('/rewards/payouts') });
