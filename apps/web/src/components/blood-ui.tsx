'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle, CalendarDays, ClipboardCheck, Droplet, FlaskConical, Gauge, HeartHandshake, Inbox, Layers, Megaphone, PhoneCall, ShieldCheck, Users } from 'lucide-react';
import { Badge, EmptyState, cn } from '@hnw/ui';
import { BLOOD_COMPONENTS, BLOOD_COMPONENT_LABEL, BLOOD_GROUP_LABEL, REQUEST_STATUS_LABEL, UNIT_STATUS_LABEL, type BloodComponent, type BloodGroup, type BloodRequestStatus, type BloodUnitStatus } from '@hnw/validation';
import type { Me } from '@/lib/session';
import type { Stock } from '@/lib/blood';

export const GROUP_ORDER: BloodGroup[] = ['O_POS', 'O_NEG', 'A_POS', 'A_NEG', 'B_POS', 'B_NEG', 'AB_POS', 'AB_NEG'];

export function GroupChip({ group, size = 'md', className }: { group: BloodGroup | null | undefined; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const s = size === 'lg' ? 'h-14 w-14 text-lg' : size === 'sm' ? 'h-7 w-7 text-[11px]' : 'h-10 w-10 text-sm';
  return (
    <span className={cn('relative inline-grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-rose-500 to-rose-700 font-bold text-white shadow-sm ring-2 ring-white', s, className)} aria-label={group ? `Blood group ${BLOOD_GROUP_LABEL[group]}` : 'Blood group not known'}>
      {group ? BLOOD_GROUP_LABEL[group] : '?'}
    </span>
  );
}

const REQ_TONE: Record<BloodRequestStatus, 'info' | 'warning' | 'success' | 'neutral' | 'danger'> = { SUBMITTED: 'info', ACCEPTED: 'warning', ISSUED: 'success', DECLINED: 'danger', CANCELLED: 'neutral', EXPIRED: 'neutral' };
export const RequestBadge = ({ status }: { status: BloodRequestStatus }) => <Badge tone={REQ_TONE[status]}>{REQUEST_STATUS_LABEL[status]}</Badge>;
const UNIT_TONE: Record<BloodUnitStatus, 'info' | 'warning' | 'success' | 'neutral' | 'danger'> = { QUARANTINE: 'warning', AVAILABLE: 'success', RESERVED: 'info', ISSUED: 'neutral', DISCARDED: 'danger', EXPIRED: 'neutral' };
export const UnitBadge = ({ status }: { status: BloodUnitStatus }) => <Badge tone={UNIT_TONE[status]}>{UNIT_STATUS_LABEL[status]}</Badge>;

/** Not guaranteed; emergencies go to 112/108; blood is never sold. Shown on every availability, request and donor page. */
export function BloodSafety({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <aside className={cn('flex gap-3 rounded-2xl bg-rose-50 p-4 text-sm text-rose-950 ring-1 ring-rose-100', className)}>
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" aria-hidden />
      <div className="space-y-1">
        <p><span className="font-semibold">In an emergency call 112 or 108.</span> Stock shown here is the blood centre’s last update and is never guaranteed — call the centre to confirm before you travel.</p>
        {!compact && <p className="text-rose-900/80">Blood can’t be bought or sold. Licensed blood centres charge only the processing fee set under NBTC guidelines, paid at the centre — HNW charges nothing. No centre may insist that your family “replaces” the units.</p>}
      </div>
    </aside>
  );
}

/** Units by component (rows) and group (columns), with a single-hue intensity scale and the count printed in every cell. */
export function StockGrid({ stock, components = BLOOD_COMPONENTS as unknown as BloodComponent[], highlight }: { stock: Stock; components?: BloodComponent[]; highlight?: BloodGroup[] }) {
  const max = Math.max(1, ...components.flatMap((c) => GROUP_ORDER.map((g) => stock[c]?.[g] ?? 0)));
  const shade = (n: number) => {
    if (!n) return 'bg-slate-50 text-slate-400';
    const r = n / max;
    return r > 0.66 ? 'bg-rose-600 text-white' : r > 0.33 ? 'bg-rose-400 text-white' : r > 0.12 ? 'bg-rose-200 text-rose-950' : 'bg-rose-100 text-rose-950';
  };
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] border-separate border-spacing-1 text-sm">
        <thead>
          <tr><th scope="col" className="px-2 py-1 text-left text-xs font-semibold text-slate-500">Component</th>{GROUP_ORDER.map((g) => <th key={g} scope="col" className={cn('px-1 py-1 text-center text-xs font-semibold', highlight?.includes(g) ? 'text-rose-700' : 'text-slate-500')}>{BLOOD_GROUP_LABEL[g]}</th>)}</tr>
        </thead>
        <tbody>
          {components.map((c) => (
            <tr key={c}>
              <th scope="row" className="whitespace-nowrap px-2 py-1 text-left text-xs font-medium text-navy">{BLOOD_COMPONENT_LABEL[c]}</th>
              {GROUP_ORDER.map((g) => {
                const n = stock[c]?.[g] ?? 0;
                return <td key={g} title={`${BLOOD_COMPONENT_LABEL[c]} ${BLOOD_GROUP_LABEL[g]}: ${n} unit${n === 1 ? '' : 's'}`} className={cn('h-9 rounded-lg text-center font-semibold tabular-nums', shade(n), highlight?.includes(g) && 'ring-2 ring-rose-700/60')}>{n}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 flex items-center gap-2 text-[11px] text-slate-500">Fewer <span className="inline-flex gap-0.5">{['bg-rose-100', 'bg-rose-200', 'bg-rose-400', 'bg-rose-600'].map((c) => <span key={c} className={cn('h-2.5 w-5 rounded-sm', c)} />)}</span> More · counts are available, tested, in-date units</p>
    </div>
  );
}

const MEMBER_NAV = [
  { href: '/blood-bank', label: 'Home', exact: true },
  { href: '/blood-bank/availability-search', label: 'Find blood' },
  { href: '/blood-bank/directory', label: 'Blood centres' },
  { href: '/blood-bank/request-form', label: 'Request blood' },
  { href: '/blood-bank/request-tracking', label: 'My requests' },
  { href: '/blood-bank/donor-registration', label: 'Become a donor' },
  { href: '/blood-bank/eligibility-screening', label: 'Can I donate?' },
  { href: '/blood-bank/donation-appointment', label: 'Book a donation' },
  { href: '/blood-bank/donor-matching', label: 'Patients near you' },
  { href: '/blood-bank/blood-drives', label: 'Blood drives' },
  { href: '/blood-bank/donation-history', label: 'My donations' },
  { href: '/blood-bank/donor-recognition', label: 'Recognition' },
];
export function BloodNav() {
  const path = usePathname();
  return (
    <nav aria-label="Blood bank" className="-mx-1 flex gap-1 overflow-x-auto pb-1">
      {MEMBER_NAV.map((n) => {
        const active = n.exact ? path === n.href : path.startsWith(n.href);
        return <Link key={n.href} href={n.href} aria-current={active ? 'page' : undefined} className={cn('shrink-0 rounded-full px-3.5 py-1.5 text-sm transition', active ? 'bg-navy text-white' : 'bg-white text-slate-700 ring-1 ring-navy-100 hover:bg-navy-50')}>{n.label}</Link>;
      })}
    </nav>
  );
}

export function MemberPage({ title, eyebrow = 'Blood bank', description, children, actions }: { title: ReactNode; eyebrow?: ReactNode; description?: ReactNode; children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <BloodNav />
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-rose-600"><Droplet className="h-3.5 w-3.5" aria-hidden /> {eyebrow}</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-navy">{title}</h1>
          {description && <p className="mt-1 max-w-3xl text-slate-600">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </header>
      {children}
    </div>
  );
}

export const callLink = (phone: string | null) => phone ? <a href={`tel:${phone.replace(/[^0-9+]/g, '')}`} className="inline-flex items-center gap-1 font-semibold text-orange-600 hover:underline"><PhoneCall className="h-3.5 w-3.5" /> {phone}</a> : null;

/* ------------------------------------------------------------------ blood centre portal shell */

type BbOrg = Me['organizations'][number];
interface Ctx { org: BbOrg; orgs: BbOrg[]; canAdmin: boolean; canOperate: boolean; select: (id: string) => void }
const BbContext = createContext<Ctx | null>(null);
export const useBb = () => { const c = useContext(BbContext); if (!c) throw new Error('useBb outside blood bank shell'); return c; };
const RANK = { VIEWER: 1, STAFF: 2, ADMIN: 3, OWNER: 4 } as const;
export const BB_KEY = 'hnw-bb-org';
const NAV = [
  { href: '/portal/blood-bank/overview', label: 'Overview', icon: Gauge },
  { href: '/portal/blood-bank/requests', label: 'Requests', icon: Inbox },
  { href: '/portal/blood-bank/inventory', label: 'Inventory', icon: Layers },
  { href: '/portal/blood-bank/blood-type-and-expiry', label: 'Groups & expiry', icon: Droplet },
  { href: '/portal/blood-bank/calendar', label: 'Donor calendar', icon: CalendarDays },
  { href: '/portal/blood-bank/testing-records', label: 'Testing', icon: FlaskConical },
  { href: '/portal/blood-bank/donors', label: 'Donors', icon: Users },
  { href: '/portal/blood-bank/blood-drives', label: 'Blood drives', icon: Megaphone },
  { href: '/portal/blood-bank/licensing', label: 'Licensing & profile', icon: ShieldCheck },
];
export function BloodBankShell({ me, children }: { me: Me; children: ReactNode }) {
  const path = usePathname();
  const orgs = me.organizations.filter((o) => o.type === 'BLOOD_BANK');
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => { setSelected(localStorage.getItem(BB_KEY)); }, []);
  if (!orgs.length) {
    return (
      <div className="mx-auto max-w-3xl p-6">
        <EmptyState icon={<HeartHandshake className="h-8 w-8" />} title="No blood centre workspace yet" description="Register your licensed blood centre. HNW checks your blood centre licence and bio-medical waste authorisation first."
          action={<Link href="/partner/register?type=BLOOD_BANK" className="text-sm font-semibold text-orange-600 hover:underline">Register a blood centre</Link>} />
      </div>
    );
  }
  const org = orgs.find((o) => o.id === selected) ?? orgs[0]!;
  const rank = RANK[org.role];
  const select = (id: string) => { localStorage.setItem(BB_KEY, id); setSelected(id); };
  return (
    <BbContext.Provider value={{ org, orgs, canAdmin: rank >= RANK.ADMIN, canOperate: rank >= RANK.STAFF, select }}>
      <div className="mx-auto grid max-w-[1400px] grid-cols-[minmax(0,1fr)] gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
          <div className="overflow-hidden rounded-3xl bg-navy-900 text-white shadow-card">
            <div className="relative isolate p-5">
              <div aria-hidden className="absolute -right-10 -top-10 -z-10 h-32 w-32 rounded-full bg-rose-500/30 blur-2xl" />
              <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-300">Blood centre</p>
              <div className="mt-3 flex items-center gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-rose-500 to-orange text-white shadow"><Droplet className="h-5 w-5" /></span>
                <div className="min-w-0"><h2 className="truncate font-semibold leading-tight">{org.displayName}</h2><p className="truncate text-xs text-white/60">{org.city} · {org.role.toLowerCase()}</p></div>
              </div>
              {orgs.length > 1 && (
                <label className="mt-3 block text-xs text-white/70">Switch centre
                  <select value={org.id} onChange={(e) => select(e.target.value)} className="mt-1 block w-full rounded-lg bg-white/10 px-2 py-1.5 text-sm text-white">
                    {orgs.map((o) => <option key={o.id} value={o.id} className="text-ink">{o.displayName}</option>)}
                  </select>
                </label>
              )}
              {org.verificationStatus !== 'VERIFIED' && <Link href={`/partner/${org.id}/verification`} className="mt-3 block rounded-xl bg-orange/20 px-3 py-2 text-xs text-orange-100 underline">Verification {org.verificationStatus.toLowerCase()}: upload your licences</Link>}
            </div>
            <nav aria-label="Blood centre" className="flex gap-1 overflow-x-auto border-t border-white/10 p-2 lg:flex-col">
              {NAV.map((n) => {
                const active = path.startsWith(n.href);
                return (
                  <Link key={n.href} href={n.href} aria-current={active ? 'page' : undefined} className={cn('relative flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm transition', active ? 'bg-white/10 font-semibold text-white' : 'text-white/70 hover:bg-white/5 hover:text-white')}>
                    {active && <span aria-hidden className="absolute inset-y-2 left-0 hidden w-1 rounded-full bg-rose-400 lg:block" />}
                    <n.icon className={cn('h-4 w-4', active ? 'text-rose-300' : '')} /> {n.label}
                  </Link>
                );
              })}
            </nav>
            <p className="flex gap-2 border-t border-white/10 p-4 text-[11px] text-white/60"><ClipboardCheck className="h-4 w-4 shrink-0" /> Test results are confidential to your centre. HNW support never sees them.</p>
          </div>
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
    </BbContext.Provider>
  );
}
