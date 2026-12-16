'use client';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { VoucherStatus } from '@hnw/validation';

export interface VoucherOrder {
  id: string; code: string; quantity: number; unitPaise: number; discountBps: number; discountPaise: number; basePaise: number; gstRateBps: number; gstPaise: number; totalPaise: number;
  buyerGstin: string | null; poNumber: string | null; invoiceNumber: string | null; status: 'CREATED' | 'SUCCEEDED' | 'FAILED' | 'REFUNDED'; failureReason: string | null; paidAt: string | null; createdAt: string; isDemo: boolean;
  plan: { tier: string; name: string; durationMonths: number };
}
export interface Voucher {
  id: string; reference: string; status: VoucherStatus; purpose: 'EMPLOYEE' | 'GIFT'; plan: { tier: string; name: string }; expiresAt: string; codeLast4: string | null; codeIssuedAt: string | null;
  employee: { id: string; name: string; employeeCode: string; department: string | null } | null; recipientName: string | null; recipientMasked: string | null; message: string | null;
  redeemedAt: string | null; revokedAt: string | null; revokeReason: string | null; isDemo: boolean;
}
export interface Employee {
  id: string; employeeCode: string; name: string; workEmail: string; department: string | null; status: 'ACTIVE' | 'LEFT'; leftAt: string | null; isDemo: boolean;
  voucher: { id: string; reference: string; status: VoucherStatus; plan: { tier: string; name: string }; redeemedAt: string | null } | null;
}
export interface CorporateDashboard {
  org: { id: string; displayName: string; legalName: string; city: string; state: string; gstin: string | null; verificationStatus: string; isDemo: boolean };
  vouchers: { available: number; assigned: number; redeemed: number; expired: number; revoked: number; giftsSent: number; expiringSoon: number };
  employees: { active: number; left: number };
  activationRateBps: number | null;
  spend: { orders: number; seats: number; totalPaise: number };
  recentActivations: Array<{ reference: string; plan: { tier: string; name: string }; redeemedAt: string; purpose: string; who: string | null }>;
}
export interface Quote {
  plan: { tier: string; name: string; durationMonths: number; priceApproved: boolean };
  quantity: number; unitPaise: number; grossPaise: number; discountBps: number; discountPaise: number; basePaise: number; gstRateBps: number; gstPaise: number; totalPaise: number;
}
export interface IssuedCode { code: string; reference: string; plan: string; expiresAt: string; employee?: { name: string; workEmail: string }; recipientName?: string }

export const useCorpDashboard = (orgId: string | null) => useQuery({ queryKey: ['corp', orgId, 'dash'], queryFn: () => api<CorporateDashboard>(`/corporate/${orgId}/dashboard`), enabled: !!orgId });
export const useCorpVouchers = (orgId: string | null, status?: string) => useQuery({ queryKey: ['corp', orgId, 'vouchers', status ?? 'all'], queryFn: () => api<Voucher[]>(`/corporate/${orgId}/vouchers${status ? `?status=${status}` : ''}`), enabled: !!orgId });
export const useCorpEmployees = (orgId: string | null, search = '', status = '') =>
  useQuery({ queryKey: ['corp', orgId, 'employees', search, status], queryFn: () => api<{ rows: Employee[]; departments: string[] }>(`/corporate/${orgId}/employees?search=${encodeURIComponent(search)}&status=${status}`), enabled: !!orgId });
export const useCorpOrders = (orgId: string | null) => useQuery({ queryKey: ['corp', orgId, 'orders'], queryFn: () => api<VoucherOrder[]>(`/corporate/${orgId}/orders`), enabled: !!orgId });

/** Parses pasted CSV/TSV rows: employee ID, name, work email, department (optional). A header row is skipped. */
export function parseRoster(text: string) {
  const rows: Array<{ employeeCode: string; name: string; workEmail: string; department?: string }> = [];
  const problems: string[] = [];
  text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).forEach((line, i) => {
    const cells = line.split(/\t|,/).map((c) => c.trim().replace(/^"|"$/g, ''));
    if (i === 0 && /employee|name|email/i.test(cells.join(' ')) && !cells.some((c) => c.includes('@'))) return;
    const [employeeCode, name, workEmail, department] = cells;
    if (!employeeCode || !name || !workEmail || !workEmail.includes('@')) { problems.push(`Line ${i + 1}: needs employee ID, name and work email`); return; }
    rows.push({ employeeCode, name, workEmail, department: department || undefined });
  });
  return { rows, problems };
}

export function toCsv(rows: Array<Record<string, unknown>>): string {
  if (!rows.length) return '';
  const head = Object.keys(rows[0]);
  const esc = (v: unknown) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [head.join(','), ...rows.map((r) => head.map((h) => esc(r[h])).join(','))].join('\n');
}

export function download(filename: string, text: string, type = 'text/csv') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
