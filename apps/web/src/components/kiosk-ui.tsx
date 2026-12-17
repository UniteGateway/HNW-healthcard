'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, AlertTriangle, BadgeCheck, CreditCard, Gauge, HeartPulse, Lock, MonitorSmartphone, ScanLine, Stethoscope, Wallet, Wrench } from 'lucide-react';
import { Badge, EmptyState, ErrorState, LoadingBlock, cn } from '@hnw/ui';
import {
  MEASUREMENT_LABELS, READING_FLAG_LABELS, type KioskFees, type MeasurementType, type MeasurementValues, type ReadingFlag,
} from '@hnw/validation';
import { api } from '@/lib/api';
import type { Me } from '@/lib/session';

export type KioskOrg = Me['organizations'][number];
export interface Kiosk { id: string; code: string; name: string; addressLine: string; city: string; state: string; pincode: string; hours: string | null; status: string; reviewNote: string | null; isDemo: boolean }
export interface KioskProfile {
  org: { id: string; displayName: string; legalName: string; city: string; state: string; verificationStatus: string; reviewNote: string | null };
  licences: Array<{ type: string; ok: boolean; reason?: string }>;
  kiosks: Kiosk[];
  fees: KioskFees;
}
export interface Device {
  id: string; kioskId: string; type: string; make: string; model: string; serialNumber: string; status: string; calibratedAt: string; calibrationDueAt: string; certificateRef: string;
  calibrationDays: number; lastCheck: { result: string; note: string | null; checkedAt: string } | null; problems: string[];
}
export interface Reading { id: string; type: MeasurementType; values: MeasurementValues; display: string; flag: ReadingFlag; label: string; advice: string; takenAt: string; device?: string }
export interface Bmi { bmi: number; flag: ReadingFlag; label: string; advice: string }
export interface Session {
  id: string; code: string; status: 'OPEN' | 'COMPLETED' | 'CANCELLED'; holder: string; kiosk: { id: string; name: string; code: string }; startedAt: string; completedAt: string | null; consentAt: string;
  visible: boolean; readings: Reading[]; bmi: Bmi | null; readingCount: number;
  suggestion: { urgency: 'URGENT' | 'SOON' | 'ROUTINE'; specialty: string; reasons: MeasurementType[] } | null;
  referral: { specialty: string; specialtyLabel: string; urgency: string; reasons: string[]; status: string; createdAt: string } | null;
  devices: Array<{ id: string; type: string; make: string; model: string; serialNumber: string; problems: string[] }>;
  note: string;
}

interface Ctx { org: KioskOrg; orgs: KioskOrg[]; canAdmin: boolean; canOperate: boolean; kiosks: Kiosk[]; kiosk: Kiosk | null; setKiosk: (id: string) => void; profile: KioskProfile }
const KioskContext = createContext<Ctx | null>(null);
export const useKiosk = () => { const c = useContext(KioskContext); if (!c) throw new Error('useKiosk outside kiosk shell'); return c; };
const RANK = { VIEWER: 1, STAFF: 2, ADMIN: 3, OWNER: 4 } as const;
export const KIOSK_ORG_KEY = 'hnw-kiosk-org';
export const KIOSK_KEY = 'hnw-kiosk-id';

const NAV = [
  { href: '/portal/kiosk/operator-overview', label: 'Overview', icon: Gauge },
  { href: '/portal/kiosk/card-scan', label: 'Card scan', icon: ScanLine },
  { href: '/portal/kiosk/vital-capture', label: 'Vital capture', icon: HeartPulse },
  { href: '/portal/kiosk/measurement-result', label: 'Results', icon: Activity },
  { href: '/portal/kiosk/doctor-referral', label: 'Doctor referral', icon: Stethoscope },
  { href: '/portal/kiosk/membership-sale', label: 'Membership sale', icon: CreditCard },
  { href: '/portal/kiosk/device-check', label: 'Device check', icon: BadgeCheck },
  { href: '/portal/kiosk/maintenance', label: 'Maintenance', icon: Wrench },
  { href: '/portal/kiosk/earnings', label: 'Earnings', icon: Wallet },
];

export function KioskShell({ me, children }: { me: Me; children: ReactNode }) {
  const path = usePathname();
  const orgs = me.organizations.filter((o) => o.type === 'KIOSK_OPERATOR');
  const [selected, setSelected] = useState<string | null>(null);
  const [kioskId, setKioskId] = useState<string | null>(null);
  useEffect(() => { setSelected(localStorage.getItem(KIOSK_ORG_KEY)); setKioskId(localStorage.getItem(KIOSK_KEY)); }, []);
  const org = orgs.find((o) => o.id === selected) ?? orgs[0];
  const profile = useQuery({ queryKey: ['kiosk', org?.id, 'profile'], queryFn: () => api<KioskProfile>(`/orgs/${org!.id}/kiosk/profile`), enabled: !!org });
  if (!org) {
    return (
      <div className="mx-auto max-w-3xl p-6">
        <EmptyState icon={<MonitorSmartphone className="h-8 w-8" />} title="No kiosk workspace yet" description="Register your business as an HNW kiosk operator. HNW verifies your registration and approves each kiosk before it can screen members."
          action={<Link href="/partner/register?type=KIOSK_OPERATOR" className="text-sm font-semibold text-orange-600 hover:underline">Register as a kiosk operator</Link>} />
      </div>
    );
  }
  if (profile.isLoading) return <div className="mx-auto max-w-6xl p-6"><LoadingBlock rows={6} /></div>;
  if (profile.error) return <div className="mx-auto max-w-6xl p-6"><ErrorState error={profile.error} /></div>;
  const p = profile.data!;
  const kiosk = p.kiosks.find((k) => k.id === kioskId) ?? p.kiosks.find((k) => k.status === 'ACTIVE') ?? p.kiosks[0] ?? null;
  const rank = RANK[org.role];
  const choose = (id: string) => { localStorage.setItem(KIOSK_KEY, id); setKioskId(id); };
  return (
    <KioskContext.Provider value={{ org, orgs, canAdmin: rank >= RANK.ADMIN, canOperate: rank >= RANK.STAFF, kiosks: p.kiosks, kiosk, setKiosk: choose, profile: p }}>
      <div className="mx-auto grid max-w-[1400px] grid-cols-[minmax(0,1fr)] gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
          <div className="overflow-hidden rounded-3xl bg-navy-900 text-white shadow-card">
            <div className="relative isolate p-5">
              <div aria-hidden className="absolute -right-10 -top-10 -z-10 h-32 w-32 rounded-full bg-orange/30 blur-2xl" />
              <p className="text-[11px] font-semibold uppercase tracking-wider text-gold-300">Health kiosk</p>
              <div className="mt-3 flex items-center gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-orange to-gold-500 text-white shadow"><MonitorSmartphone className="h-5 w-5" /></span>
                <div className="min-w-0"><h2 className="truncate font-semibold leading-tight">{org.displayName}</h2><p className="truncate text-xs text-white/60">{org.city} · {org.role.toLowerCase()}</p></div>
              </div>
              {orgs.length > 1 && (
                <label className="mt-3 block text-xs text-white/70">Operator
                  <select value={org.id} onChange={(e) => { localStorage.setItem(KIOSK_ORG_KEY, e.target.value); setSelected(e.target.value); }} className="mt-1 block w-full rounded-lg bg-white/10 px-2 py-1.5 text-sm text-white">
                    {orgs.map((o) => <option key={o.id} value={o.id} className="text-ink">{o.displayName}</option>)}
                  </select>
                </label>
              )}
              {p.kiosks.length > 0 && (
                <label className="mt-3 block text-xs text-white/70">Working at
                  <select aria-label="Kiosk" value={kiosk?.id ?? ''} onChange={(e) => choose(e.target.value)} className="mt-1 block w-full rounded-lg bg-white/10 px-2 py-1.5 text-sm text-white">
                    {p.kiosks.map((k) => <option key={k.id} value={k.id} className="text-ink">{k.name.replace(' (Sample)', '')}{k.status !== 'ACTIVE' ? ` — ${k.status.toLowerCase()}` : ''}</option>)}
                  </select>
                </label>
              )}
              {org.verificationStatus !== 'VERIFIED' && <p className="mt-3 rounded-xl bg-orange/20 px-3 py-2 text-xs text-orange-100">Verification {org.verificationStatus.toLowerCase()}. Add your business and GST registration under <Link href={`/partner/${org.id}/verification`} className="underline">Licences</Link>.</p>}
            </div>
            <nav aria-label="Kiosk" className="flex gap-1 overflow-x-auto border-t border-white/10 p-2 lg:flex-col">
              {NAV.map((n) => {
                const active = path.startsWith(n.href);
                return (
                  <Link key={n.href} href={n.href} aria-current={active ? 'page' : undefined} className={cn('relative flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm transition', active ? 'bg-white/10 font-semibold text-white' : 'text-white/70 hover:bg-white/5 hover:text-white')}>
                    {active && <span aria-hidden className="absolute inset-y-2 left-0 hidden w-1 rounded-full bg-orange lg:block" />}
                    <n.icon className={cn('h-4 w-4', active ? 'text-orange-300' : '')} /> {n.label}
                  </Link>
                );
              })}
            </nav>
            <p className="flex gap-2 border-t border-white/10 p-4 text-[11px] text-white/60"><Lock className="h-4 w-4 shrink-0" /> Screening only — never a diagnosis. Readings go to the member’s own record; you see them only during the visit.</p>
          </div>
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
    </KioskContext.Provider>
  );
}

export function KioskHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  const { kiosk } = useKiosk();
  return (
    <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-orange-700"><MonitorSmartphone className="h-3.5 w-3.5" aria-hidden /> {kiosk ? kiosk.name.replace(' (Sample)', '') : 'Kiosk portal'}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-navy sm:text-3xl">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-slate-600">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

/** Blocks screening screens when the selected kiosk isn't live. */
export function LiveKioskGate({ children }: { children: ReactNode }) {
  const { kiosk, org } = useKiosk();
  if (!kiosk) return <EmptyState icon={<MonitorSmartphone className="h-8 w-8" />} title="No kiosk yet" description="Add your first kiosk and its devices on the overview page. HNW approves it before screening starts." action={<Link href="/portal/kiosk/operator-overview" className="text-sm font-semibold text-orange-600 hover:underline">Go to overview</Link>} />;
  if (org.verificationStatus !== 'VERIFIED') return <EmptyState icon={<Lock className="h-8 w-8" />} title="Waiting for verification" description="HNW must verify your business registration before kiosks can be used." />;
  if (kiosk.status !== 'ACTIVE') return <EmptyState icon={<Lock className="h-8 w-8" />} title={kiosk.status === 'PENDING' ? 'This kiosk is waiting for HNW approval' : 'This kiosk is not live'} description={kiosk.reviewNote ?? 'Choose a live kiosk in the menu.'} />;
  return <>{children}</>;
}

export const FLAG_TONE: Record<ReadingFlag, 'success' | 'warning' | 'danger'> = { NORMAL: 'success', ATTENTION: 'warning', URGENT: 'danger' };
export function FlagBadge({ flag }: { flag: ReadingFlag }) {
  return <Badge tone={FLAG_TONE[flag]}>{flag === 'URGENT' && <AlertTriangle className="h-3 w-3" aria-hidden />}{READING_FLAG_LABELS[flag]}</Badge>;
}

export function ReadingList({ readings, bmi, onRemove }: { readings: Reading[]; bmi: Bmi | null; onRemove?: (id: string) => void }) {
  if (!readings.length) return <p className="text-sm text-slate-500">No readings yet.</p>;
  return (
    <ul className="divide-y divide-navy-50">
      {readings.map((r) => (
        <li key={r.id} className={cn('flex flex-wrap items-start justify-between gap-3 py-3', r.flag === 'URGENT' && 'rounded-xl bg-red-50 px-3')}>
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{MEASUREMENT_LABELS[r.type]}</p>
            <p className="text-lg font-semibold tabular-nums text-navy">{r.display}</p>
            <p className="text-sm text-slate-700">{r.label}</p>
            <p className="text-xs text-slate-500">{r.advice}</p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <FlagBadge flag={r.flag} />
            {onRemove && <button type="button" onClick={() => onRemove(r.id)} className="text-xs text-slate-500 underline">Remove (mis-measured)</button>}
          </div>
        </li>
      ))}
      {bmi && (
        <li className="flex flex-wrap items-start justify-between gap-3 py-3">
          <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Body mass index</p><p className="text-lg font-semibold tabular-nums text-navy">{bmi.bmi}</p><p className="text-sm text-slate-700">{bmi.label}</p><p className="text-xs text-slate-500">{bmi.advice}</p></div>
          <FlagBadge flag={bmi.flag} />
        </li>
      )}
    </ul>
  );
}

export function UrgentBanner() {
  return (
    <div role="alert" className="flex gap-3 rounded-3xl bg-red-600 p-5 text-white shadow-card">
      <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0" />
      <div><p className="text-lg font-semibold">A reading needs urgent attention</p><p className="text-sm text-white/90">Ask how the member feels. If there is chest pain, breathlessness, confusion or fainting, call <a href="tel:108" className="font-semibold underline">108</a> now. Don’t let them travel alone. Record the emergency advice under Doctor referral before closing the visit.</p></div>
    </div>
  );
}

/** Current visit id from ?session=, falling back to the most recent open visit. */
export function useCurrentSession(sp: { get(k: string): string | null }) {
  const { org } = useKiosk();
  const fromUrl = sp.get('session');
  const open = useQuery({ queryKey: ['kiosk', org.id, 'sessions', 'OPEN'], queryFn: () => api<Array<{ id: string; code: string; holder: string; kiosk: string; startedAt: string }>>(`/orgs/${org.id}/kiosk/sessions?status=OPEN`), enabled: !fromUrl });
  const id = fromUrl ?? open.data?.[0]?.id ?? null;
  const session = useQuery({ queryKey: ['kiosk', 'session', id], queryFn: () => api<Session>(`/kiosk/sessions/${id}`), enabled: !!id });
  return { id, session, loading: (!fromUrl && open.isLoading) || session.isLoading, open: open.data ?? [] };
}

export const NoSession = ({ text = 'Scan a member’s card to start a visit.' }: { text?: string }) => (
  <EmptyState icon={<ScanLine className="h-8 w-8" />} title="No visit open" description={text} action={<Link href="/portal/kiosk/card-scan" className="text-sm font-semibold text-orange-600 hover:underline">Scan a card</Link>} />
);
