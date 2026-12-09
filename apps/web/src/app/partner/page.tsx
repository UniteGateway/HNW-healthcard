'use client';
import Image from 'next/image';
import Link from 'next/link';
import { Building2, Plus } from 'lucide-react';
import { Card, EmptyState } from '@hnw/ui';
import { IMG, ORG_IMAGE, PageHero } from '@/components/visuals';
import { RequireAuth } from '@/lib/session';
import { StatusBadge } from '@/components/status';
import { LinkButton } from '@/components/link-button';
import { humanize } from '@/lib/format';

export default function PartnerHome() {
  return (
    <div>
      <PageHero image={IMG.doctorClinic} eyebrow="Provider portal" title="Your workspaces" description="Hospitals, diagnostic labs, equipment owners, staffing agencies and doctors manage listings, requests, agreements and settlements here.">
        <LinkButton href="/partner/register" variant="accent"><Plus className="h-4 w-4" /> Register a provider</LinkButton>
      </PageHero>
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <RequireAuth>
        {(me) =>
          me.organizations.length === 0 ? (
            <EmptyState icon={<Building2 className="h-8 w-8" />} title="You are not part of a provider organisation" description="Register your hospital, lab, equipment business, staffing agency or doctor practice to start listing capacity. HNW verifies licences before anything goes live." action={<LinkButton href="/partner/register">Register a provider</LinkButton>} />
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {me.organizations.map((o) => (
                <Link key={o.id} href={`/partner/${o.id}`} className="group block rounded-3xl focus:outline-none focus-visible:ring-2 focus-visible:ring-orange">
                  <Card className="h-full overflow-hidden rounded-3xl transition duration-300 group-hover:-translate-y-1 group-hover:shadow-lift">
                    <div className="relative h-36">
                      <Image src={ORG_IMAGE[o.type] ?? IMG.hospital} alt="" fill sizes="400px" className="object-cover transition duration-500 group-hover:scale-105" />
                      <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-navy-900/80 to-transparent" />
                      <p className="absolute bottom-3 left-4 text-xs font-semibold uppercase tracking-wider text-orange-300">{humanize(o.type)}</p>
                    </div>
                    <div className="p-5">
                      <h2 className="text-lg font-semibold text-navy">{o.displayName}</h2>
                      <p className="text-sm text-slate-500">{o.city} · {humanize(o.role)}</p>
                      <div className="mt-3 flex items-center justify-between"><StatusBadge status={o.verificationStatus} /><span className="text-sm font-semibold text-orange-600">Open workspace →</span></div>
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
          )
        }
      </RequireAuth>
      </div>
    </div>
  );
}
