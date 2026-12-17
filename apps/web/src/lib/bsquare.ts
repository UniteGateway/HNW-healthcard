'use client';
import { useQuery } from '@tanstack/react-query';
import type { AgeBand, ChildConsentPurpose, ChildScreeningKind, ChildScreeningOutcome, MilestoneAnswer, WellnessFeedback } from '@hnw/validation';
import { api } from './api';

export interface ChildView {
  id: string; name: string; firstName: string; dateOfBirth: string; sex: string; ageMonths: number; band: AgeBand; cardNumber: string; relationship: string; isDemo: boolean; createdAt: string;
  consents: ChildConsentPurpose[];
}
export interface Invite { enrolmentId: string; school: string; city: string; studentName: string; classSection: string; expiresAt: string }
export interface ChildrenList { children: Array<ChildView & { schools: Array<{ enrolmentId: string; orgId: string; school: string; classSection: string }> }>; invites: Invite[]; limits: { max: number } }
export interface Growth { id: string; measuredOn: string; heightCm: number | null; weightKg: number | null; headCm: number | null; source: 'PARENT' | 'PROFESSIONAL' | 'SCHOOL_CAMP'; bmi: number | null; ageMonths: number; heightPercentile: number | null; weightPercentile: number | null; bmiPercentile: number | null; percentileNote: string | null }
export interface Screening { id: string; kind: ChildScreeningKind; outcome: ChildScreeningOutcome; observations: string; advice: string | null; professionalName: string | null; provider: string; camp: { title: string; date: string; school: string } | null; releasedAt: string }
export interface Followups { answered: number; total: number; discuss: Array<{ key: string; area: string; text: string; answer: MilestoneAnswer }>; message: string }
export interface Guide { sleep: [number, number]; activeMinutes: number; screenMaxMinutes: number | null; notes: string }
export interface WellnessLog { id: string; loggedOn: string; sleepHours: number | null; activeMinutes: number | null; screenMinutes: number | null; fruitVegServings: number | null; feedback: Partial<Record<'sleep' | 'active' | 'screen', WellnessFeedback>> }
export interface ChildDetail {
  child: ChildView;
  consentInfo: Record<ChildConsentPurpose, { label: string; active: boolean }>;
  latestGrowth: (Growth & { bmi: number | null }) | null;
  screenings: Array<{ id: string; kind: ChildScreeningKind; outcome: ChildScreeningOutcome; provider: string; releasedAt: string }>;
  checklist: (Followups & { band: AgeBand; completedAt: string }) | null;
  wellness: { days: number; guide: Guide; latest: WellnessLog | null };
  schools: Array<{ enrolmentId: string; orgId: string; school: string; classSection: string; studentRef: string }>;
  upcomingCamps: Array<{ id: string; title: string; date: string; kinds: ChildScreeningKind[]; provider: string; status: string; consented: boolean }>;
}
export interface CalendarEvent { id: string; type: string; title: string; date: string; school: string; detail: string; kinds: ChildScreeningKind[]; status: string | null; children: Array<{ name: string; consented: boolean }> }
export interface Notice { id: string; title: string; body: string; kind: string; eventOn: string | null; school: string; createdAt: string; classes: string[] }

export const useChildren = (enabled = true) => useQuery({ queryKey: ['bsq', 'children'], queryFn: () => api<ChildrenList>('/bsq/children'), enabled });
export const useChild = (id?: string | null) => useQuery({ queryKey: ['bsq', 'child', id], queryFn: () => api<ChildDetail>(`/bsq/children/${id}`), enabled: !!id });
export const useChildPart = <T,>(id: string | null | undefined, part: string) => useQuery({ queryKey: ['bsq', part, id], queryFn: () => api<T>(`/bsq/children/${id}/${part}`), enabled: !!id });

/* ---------- school portal ---------- */
export interface SchoolOverview {
  org: { id: string; name: string; city: string; verificationStatus: string; isDemo: boolean };
  profile: { board: string; udiseCode: string | null; principalName: string; safeguardingLeadName: string; safeguardingLeadPhone: string; studentCount: number | null } | null;
  students: { invited: number; linked: number; declined: number; withdrawn: number; total: number };
  screeningConsented: number;
  upcomingCamps: Array<{ id: string; code: string; title: string; date: string; status: string; provider: string; kinds: ChildScreeningKind[] }>;
  openConcerns: number; notices: number;
  credentials: { ok: boolean; missing: string[]; expired: string[]; pending: string[] };
}
export interface StudentRow { id: string; studentRef: string; studentName: string; classSection: string; status: 'INVITED' | 'LINKED' | 'DECLINED' | 'WITHDRAWN'; guardianPhoneLast4: string; inviteCode: string | null; inviteExpiresAt: string; linkedAt: string | null; screeningConsent: boolean; communicationsConsent: boolean }
export interface Camp { id: string; code: string; title: string; date: string; kinds: ChildScreeningKind[]; classes: string[]; notes: string | null; status: string; decisionNote: string | null; decidedAt: string | null; completedAt: string | null; provider: { displayName: string; contactPhone: string; contactEmail: string }; marked: number; released: number; isDemo: boolean }
export interface Concern { id: string; code: string; category: string; status: string; immediateDanger: boolean; referredTo: string | null; description: string; childRef: string | null; history: Array<{ at: string; status: string; note: string; referredTo?: string }>; createdAt: string; mandatoryReport: boolean; isDemo: boolean; school?: string | null }

export const useSchool = <T,>(orgId: string | undefined, part: string) => useQuery({ queryKey: ['school', orgId, part], queryFn: () => api<T>(`/schools/${orgId}/${part}`), enabled: !!orgId });

const NOTICE_LABEL: Record<string, string> = { GENERAL: 'Notice', CAMP: 'Health camp', EVENT: 'Event', HOLIDAY: 'Holiday' };
export const noticeLabel = (k: string) => NOTICE_LABEL[k] ?? k;
