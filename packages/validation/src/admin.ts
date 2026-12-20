import { z } from 'zod';

/* ============================== Staff roles and permissions (Module 26) ============================== */
export const STAFF_ROLES = ['SUPPORT_AGENT', 'PLATFORM_ADMIN', 'SUPER_ADMIN'] as const;
export const PLATFORM_ROLES = ['MEMBER', ...STAFF_ROLES] as const;
export type PlatformRoleCode = (typeof PLATFORM_ROLES)[number];
export const ROLE_LABEL: Record<PlatformRoleCode, string> = { MEMBER: 'Member', SUPPORT_AGENT: 'Support agent', PLATFORM_ADMIN: 'Platform administrator', SUPER_ADMIN: 'Super administrator' };

/**
 * What each staff role may do. The API enforces this table (every admin route names one permission),
 * and the Permissions screen shows it, so the two can't drift apart.
 */
export const ADMIN_PERMISSIONS = {
  'dashboard.view': { label: 'See the executive dashboard and analytics', roles: ['PLATFORM_ADMIN', 'SUPER_ADMIN'] },
  'members.view': { label: 'Look up member accounts (no health records)', roles: ['SUPPORT_AGENT', 'PLATFORM_ADMIN', 'SUPER_ADMIN'] },
  'members.manage': { label: 'Disable or re-enable accounts and sign them out', roles: ['PLATFORM_ADMIN', 'SUPER_ADMIN'] },
  'providers.view': { label: 'See hospitals, doctors and labs', roles: ['SUPPORT_AGENT', 'PLATFORM_ADMIN', 'SUPER_ADMIN'] },
  'providers.manage': { label: 'Approve, suspend or reinstate providers and professionals', roles: ['PLATFORM_ADMIN', 'SUPER_ADMIN'] },
  'activity.view': { label: 'See appointments, consultations and lab bookings (no clinical details)', roles: ['SUPPORT_AGENT', 'PLATFORM_ADMIN', 'SUPER_ADMIN'] },
  'payments.view': { label: 'See orders, payments and refunds', roles: ['PLATFORM_ADMIN', 'SUPER_ADMIN'] },
  'fraud.review': { label: 'See fraud signals and record reviews', roles: ['PLATFORM_ADMIN', 'SUPER_ADMIN'] },
  'compliance.view': { label: 'See licence expiry, grievance and privacy deadlines', roles: ['PLATFORM_ADMIN', 'SUPER_ADMIN'] },
  'support.desk': { label: 'Answer support requests and grievances', roles: ['SUPPORT_AGENT', 'PLATFORM_ADMIN', 'SUPER_ADMIN'] },
  'plans.manage': { label: 'Edit plans, benefits and partner agreements', roles: ['PLATFORM_ADMIN', 'SUPER_ADMIN'] },
  'content.manage': { label: 'Write and publish website news, stories, events and jobs', roles: ['PLATFORM_ADMIN', 'SUPER_ADMIN'] },
  'enquiries.handle': { label: 'Read and answer website enquiries', roles: ['SUPPORT_AGENT', 'PLATFORM_ADMIN', 'SUPER_ADMIN'] },
  'mart.manage': { label: 'Set HNWmart commission, shipping and tax settings, take down products and settle sellers', roles: ['PLATFORM_ADMIN', 'SUPER_ADMIN'] },
  'pharmacy.manage': { label: 'Set pharmacy commission and delivery fees, and edit the medicine catalogue', roles: ['PLATFORM_ADMIN', 'SUPER_ADMIN'] },
  'rewards.manage': { label: 'Run referral and cashback campaigns, approve reward withdrawals and settle reward disputes', roles: ['PLATFORM_ADMIN', 'SUPER_ADMIN'] },
  'corporates.manage': { label: 'Review corporate accounts and their membership purchases, and withdraw vouchers', roles: ['PLATFORM_ADMIN', 'SUPER_ADMIN'] },
  'community.moderate': { label: 'Moderate community posts and handle safety reports', roles: ['SUPPORT_AGENT', 'PLATFORM_ADMIN', 'SUPER_ADMIN'] },
  'wellness.manage': { label: 'Run wellness challenges and lifestyle offers', roles: ['PLATFORM_ADMIN', 'SUPER_ADMIN'] },
  'finance.manage': { label: 'Review financial partners and approve their products', roles: ['PLATFORM_ADMIN', 'SUPER_ADMIN'] },
  'kiosks.manage': { label: 'Approve kiosks, set kiosk fees and record operator payouts', roles: ['PLATFORM_ADMIN', 'SUPER_ADMIN'] },
  'agents.manage': { label: 'Approve sales partners, set card commission and record partner payouts', roles: ['PLATFORM_ADMIN', 'SUPER_ADMIN'] },
  'roles.manage': { label: 'Give or remove staff roles', roles: ['SUPER_ADMIN'] },
} as const satisfies Record<string, { label: string; roles: readonly (typeof STAFF_ROLES)[number][] }>;
export type AdminPermission = keyof typeof ADMIN_PERMISSIONS;

export function can(role: string | null | undefined, permission: AdminPermission): boolean {
  return !!role && (ADMIN_PERMISSIONS[permission].roles as readonly string[]).includes(role);
}
export const rolesFor = (permission: AdminPermission) => [...ADMIN_PERMISSIONS[permission].roles];

/** Why a role change is not allowed, or null. Granting an admin role needs two-factor sign-in on the target account. */
export function roleChangeProblem(input: { actorId: string; actorRole: string; targetId: string; targetRole: string; newRole: string; targetHas2fa: boolean; targetDeleted: boolean; activeSuperAdmins: number }): string | null {
  if (input.actorRole !== 'SUPER_ADMIN') return 'Only a super administrator can change roles';
  if (input.actorId === input.targetId) return 'You can’t change your own role. Ask another super administrator.';
  if (input.targetDeleted) return 'This account has been deleted';
  if (input.targetRole === input.newRole) return 'The account already has this role';
  if (input.targetRole === 'SUPER_ADMIN' && input.activeSuperAdmins <= 1) return 'There must always be at least one super administrator';
  if ((input.newRole === 'PLATFORM_ADMIN' || input.newRole === 'SUPER_ADMIN') && !input.targetHas2fa) return 'Administrators must turn on two-factor sign-in first';
  return null;
}

/** Why an account can't be disabled by this person, or null. */
export function disableProblem(input: { actorId: string; actorRole: string; targetId: string; targetRole: string }): string | null {
  if (!can(input.actorRole, 'members.manage')) return 'Administrators only';
  if (input.actorId === input.targetId) return 'You can’t disable your own account';
  if (input.targetRole !== 'MEMBER' && input.actorRole !== 'SUPER_ADMIN') return 'Only a super administrator can disable a staff account';
  return null;
}

export const roleChangeSchema = z.object({ role: z.enum(PLATFORM_ROLES), reason: z.string().trim().min(5, 'Give a reason (at least 5 characters)').max(300) });
export const accountActionSchema = z.object({ reason: z.string().trim().min(5, 'Give a reason (at least 5 characters)').max(300) });
export const providerActionSchema = z.object({ action: z.enum(['SUSPEND', 'REINSTATE']), reason: z.string().trim().min(5, 'Give a reason (at least 5 characters)').max(300) });

/** Account state shown to staff. */
export function accountState(u: { disabledAt?: Date | string | null; deactivatedAt?: Date | string | null; deletedAt?: Date | string | null }): 'ACTIVE' | 'DEACTIVATED' | 'DISABLED' | 'DELETED' {
  if (u.deletedAt) return 'DELETED';
  if (u.disabledAt) return 'DISABLED';
  if (u.deactivatedAt) return 'DEACTIVATED';
  return 'ACTIVE';
}

/* ============================== Fraud signals ============================== */
/** Thresholds for rule-based signals. Signals are prompts for a person to review — never automatic penalties. */
export const FRAUD_RULES = {
  FAILED_LOGINS: { key: 'failed-logins', title: 'Repeated failed sign-ins', threshold: 5, windowHours: 24, severity: 'medium' },
  OTP_FLOOD: { key: 'otp-flood', title: 'Many sign-in codes requested for one number', threshold: 5, windowHours: 24, severity: 'medium' },
  UNKNOWN_CARDS: { key: 'unknown-cards', title: 'A partner scanned many unknown card codes', threshold: 5, windowHours: 24, severity: 'high' },
  BENEFIT_VELOCITY: { key: 'benefit-velocity', title: 'Many benefits used on one membership in a day', threshold: 4, windowHours: 24, severity: 'high' },
  REFUND_PATTERN: { key: 'refund-pattern', title: 'Frequent refunds on one account', threshold: 3, windowHours: 24 * 30, severity: 'medium' },
  REFERRAL_BURST: { key: 'referral-burst', title: 'Many sign-ups on one referral code', threshold: 10, windowHours: 24, severity: 'high' },
  SHARED_PAYOUT: { key: 'shared-payout', title: 'One bank account or UPI ID used by several members for reward withdrawals', threshold: 2, windowHours: 24 * 90, severity: 'high' },
  SHARED_DEVICE: { key: 'shared-device', title: 'Several accounts signed in from one network', threshold: 4, windowHours: 24 * 7, severity: 'low' },
} as const;
export type FraudRuleCode = keyof typeof FRAUD_RULES;
export const FRAUD_REVIEW_OUTCOMES = ['NO_ISSUE', 'ACTION_TAKEN', 'WATCHING'] as const;
export const fraudReviewSchema = z.object({ fingerprint: z.string().min(3).max(200), outcome: z.enum(FRAUD_REVIEW_OUTCOMES), note: z.string().trim().min(5, 'Add a short note').max(500) });

/** Days until a date; negative when past. */
export const daysUntil = (d: Date | string, now = new Date()) => Math.floor((new Date(d).getTime() - now.getTime()) / 86_400_000);
