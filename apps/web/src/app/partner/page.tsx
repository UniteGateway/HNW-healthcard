'use client';
import Link from 'next/link';
import { Building2, Plus } from 'lucide-react';
import { Button, Card, EmptyState, PageHeader } from '@hnw/ui';
import { RequireAuth } from '@/lib/session';
import { StatusBadge } from '@/components/status';
import { LinkButton } from '@/components/link-button';
import { humanize } from '@/lib/format';

export default function PartnerHome() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader eyebrow="Provider portal" title="Your workspaces" description="Hospitals, diagnostic labs, equipment owners, staffing agencies and doctors manage listings, requests, agreements and settlements here." actions={<LinkButton href="/partner/register"><Plus className="h-4 w-4" /> Register a provider</LinkButton>} />
      <RequireAuth>
        {(me) =>
          me.organizations.length === 0 ? (
            <EmptyState icon={<Building2 className="h-8 w-8" />} title="You are not part of a provider organisation" description="Register your hospital, lab, equipment business, staffing agency or doctor practice to start listing capacity. HNW verifies licences before anything goes live." action={<LinkButton href="/partner/register">Register a provider</LinkButton>} />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {me.organizations.map((o) => (
                <Link key={o.id} href={`/partner/${o.id}`}>
                  <Card className="p-5 transition hover:shadow-lift">
                    <p className="text-xs font-semibold uppercase tracking-wide text-orange">{humanize(o.type)}</p>
                    <h2 className="mt-1 text-lg font-semibold text-navy">{o.displayName}</h2>
                    <p className="text-sm text-slate-500">{o.city} · {humanize(o.role)}</p>
                    <div className="mt-3"><StatusBadge status={o.verificationStatus} /></div>
                  </Card>
                </Link>
              ))}
            </div>
          )
        }
      </RequireAuth>
    </div>
  );
}
