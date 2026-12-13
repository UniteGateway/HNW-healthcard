'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Accessibility, Bell, ChevronRight, CreditCard, Fingerprint, Globe, KeyRound, Laptop, MailCheck, MapPin, ShieldCheck, UserRound, UserX, Users, Download, IdCard, type LucideIcon } from 'lucide-react';
import { Badge, Card } from '@hnw/ui';
import { LANGUAGES } from '@hnw/validation';
import { api } from '@/lib/api';
import { MemberPage } from '@/components/member-ui';
import type { Details } from '@/lib/member';

type Row = { href: string; icon: LucideIcon; title: string; hint: string; badge?: React.ReactNode };

function Group({ title, rows }: { title: string; rows: Row[] }) {
  return (
    <section aria-labelledby={`g-${title}`}>
      <h2 id={`g-${title}`} className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h2>
      <Card className="divide-y divide-navy-50 overflow-hidden">
        {rows.map((r) => (
          <Link key={r.href} href={r.href} className="flex items-center gap-3 p-4 hover:bg-soft">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-navy-50 text-navy"><r.icon className="h-4 w-4" /></span>
            <span className="min-w-0 flex-1"><span className="block text-sm font-medium text-navy">{r.title} {r.badge}</span><span className="block text-xs text-slate-500">{r.hint}</span></span>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </Link>
        ))}
      </Card>
    </section>
  );
}

function Inner() {
  const d = useQuery({ queryKey: ['details'], queryFn: () => api<Details>('/me/details') }).data;
  const lang = LANGUAGES.find((l) => l.code === d?.language);
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Group title="Profile" rows={[
        { href: '/auth/profile-details', icon: UserRound, title: 'Your details', hint: 'Name, date of birth, city' },
        { href: '/member/member-profile', icon: CreditCard, title: 'Profile & contact', hint: 'Mobile number and email' },
        { href: '/auth/email-verification', icon: MailCheck, title: 'Email verification', hint: d?.email ?? '', badge: d && (d.emailVerified ? <Badge tone="success">Verified</Badge> : <Badge tone="warning">Not verified</Badge>) },
        { href: '/auth/address-and-location', icon: MapPin, title: 'Addresses', hint: 'For sample collection and card delivery' },
        { href: '/member/family-dashboard', icon: Users, title: 'Family', hint: 'Members and family cards' },
        { href: '/auth/identity-verification', icon: IdCard, title: 'Identity verification', hint: 'Optional, for partners that need it' },
      ]} />
      <Group title="Preferences" rows={[
        { href: '/auth/notification-preferences', icon: Bell, title: 'Notifications', hint: 'What we tell you about, and how' },
        { href: '/auth/language-selection', icon: Globe, title: 'Language', hint: lang ? lang.native : 'English' },
        { href: '/member/accessibility', icon: Accessibility, title: 'Accessibility', hint: 'Text size, contrast, motion' },
        { href: '/member/quick-actions', icon: ChevronRight, title: 'Quick actions', hint: 'Shortcuts on your home screen' },
      ]} />
      <Group title="Security" rows={[
        { href: '/auth/biometric-login', icon: Fingerprint, title: 'Passkeys & biometric sign-in', hint: 'Face ID, fingerprint or screen lock' },
        { href: '/support/two-factor-authentication', icon: ShieldCheck, title: 'Two-factor sign-in', hint: 'Authenticator app codes' },
        { href: '/support/device-sessions', icon: Laptop, title: 'Devices', hint: 'Where you are signed in' },
        { href: '/auth/account-recovery', icon: KeyRound, title: 'Reset password', hint: 'By email link or mobile code' },
        { href: '/auth/consent-management', icon: ShieldCheck, title: 'Consents', hint: 'What you have agreed to' },
      ]} />
      <Group title="Your data" rows={[
        { href: '/support/data-export', icon: Download, title: 'Download my data', hint: 'A copy of everything we hold' },
        { href: '/member/account-deactivation', icon: UserX, title: 'Deactivate account', hint: 'Pause your account; sign in to come back' },
        { href: '/support/data-deletion', icon: UserX, title: 'Delete account', hint: 'Permanent, after 14 days' },
      ]} />
    </div>
  );
}

export default function SettingsPage() {
  return <MemberPage title="Settings" description="Your account, preferences, security and data.">{() => <Inner />}</MemberPage>;
}
