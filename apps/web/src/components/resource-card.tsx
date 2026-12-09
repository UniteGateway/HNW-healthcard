import Image from 'next/image';
import Link from 'next/link';
import { BedDouble, MapPin, Star, Stethoscope, Microscope, Syringe, ShieldCheck } from 'lucide-react';
import { Badge, Card } from '@hnw/ui';
import { KIND_LABELS, UNIT_LABELS, type ResourceKind, type PricingUnit } from '@hnw/validation';
import { ago, formatINR, humanize } from '@/lib/format';
import { resourceImage } from './visuals';

export interface PublicResource {
  id: string;
  kind: ResourceKind;
  vertical: string;
  title: string;
  description: string;
  specialties: string[];
  capacity: number;
  attributes: Record<string, unknown>;
  b2cEnabled: boolean;
  ratingAvg: number;
  ratingCount: number;
  isDemo: boolean;
  census: { available: number | null; updatedAt: string | null; stale: boolean } | null;
  professional: { fullName: string; role: string; specialty: string | null; qualifications: string | null; yearsExperience: number; languages: string[]; registrationCouncil: string | null; verified: boolean } | null;
  pricing: Array<{ id: string; unit: PricingUnit; ratePaise: number; minUnits: number; procedureName: string | null; gstRateBps: number }>;
  org: { id: string; displayName: string; type: string; city: string; state: string; ratingAvg: number; ratingCount: number };
  distanceKm?: number | null;
  fromRatePaise?: number;
  availability?: { free: number; capacity: number } | null;
  cancellationSummary: string[];
  advanceBps: number;
}

export const KIND_ICON: Record<string, typeof BedDouble> = {
  OT_SUITE: Syringe,
  STAFF_PROFESSIONAL: Stethoscope,
  BED_POOL: BedDouble,
  LAB_TEST_CAPACITY: Microscope,
  EQUIPMENT_TIME: Microscope,
  EQUIPMENT_RENTAL: Microscope,
};

export function ResourceCard({ r }: { r: PublicResource }) {
  const Icon = KIND_ICON[r.kind] ?? Stethoscope;
  const cheapest = [...r.pricing].sort((a, b) => a.ratePaise - b.ratePaise)[0];
  return (
    <Link href={`/marketplace/resources/${r.id}`} className="group block h-full rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-orange">
      <Card className="flex h-full flex-col overflow-hidden transition duration-300 group-hover:-translate-y-0.5 group-hover:shadow-lift">
        <div className="relative h-36 overflow-hidden bg-navy-50">
          <Image src={resourceImage(r.kind, r.vertical, r.org.type)} alt="" fill sizes="(min-width: 1024px) 400px, 100vw" className="object-cover transition duration-500 group-hover:scale-105" />
          <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-navy-900/80 via-navy-900/10 to-transparent" />
          <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-navy shadow-sm">
            <Icon className="h-3.5 w-3.5 text-orange" aria-hidden /> {KIND_LABELS[r.kind]}
          </span>
          <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-navy-900/70 px-2 py-1 text-[11px] font-semibold text-white backdrop-blur">
            <Star className="h-3 w-3 fill-gold text-gold" aria-hidden />
            {r.ratingCount ? `${r.ratingAvg.toFixed(1)} (${r.ratingCount})` : 'New'}
          </span>
          <p className="absolute bottom-2.5 left-3 right-3 flex items-center gap-1 truncate text-xs font-medium text-white">
            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden /> {r.org.city}
            {r.distanceKm != null && <span className="text-white/70"> · {r.distanceKm} km</span>}
          </p>
        </div>
        <div className="flex flex-1 flex-col p-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {typeof r.attributes.bedType === 'string' && <Badge tone="info">{humanize(r.attributes.bedType)}</Badge>}
            {typeof r.attributes.equipmentClass === 'string' && <Badge tone="info">{humanize(r.attributes.equipmentClass)}</Badge>}
            {r.b2cEnabled ? <Badge tone="success">Members can request</Badge> : <Badge>B2B only</Badge>}
          </div>
          <h3 className="mt-2 font-semibold leading-snug text-navy group-hover:text-orange-600">{r.title}</h3>
          <p className="mt-1 flex items-center gap-1 text-sm text-slate-600">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-success" aria-label="Verified provider" />
            <span className="truncate">{r.org.displayName}</span>
          </p>
          {r.specialties.length > 0 && <p className="mt-1 line-clamp-1 text-xs text-slate-500">{r.specialties.join(' · ')}</p>}
          <div className="mt-auto pt-3">
            {r.census && (
              <p className={`text-xs ${r.census.stale ? 'text-amber-700' : 'text-slate-500'}`}>
                {r.census.available ?? '—'} of {r.capacity} beds reported free · updated {ago(r.census.updatedAt)} · indicative
              </p>
            )}
            {r.availability && <p className="text-xs text-emerald-700">{r.availability.free} unit(s) open for your dates</p>}
            <div className="mt-2 flex items-end justify-between gap-2 border-t border-navy-50 pt-3">
              {cheapest ? (
                <p className="text-sm"><span className="text-xs text-slate-500">from </span><span className="text-base font-bold text-navy">{formatINR(cheapest.ratePaise)}</span> <span className="text-xs text-slate-500">{UNIT_LABELS[cheapest.unit]}</span></p>
              ) : <span />}
              <span className="text-xs font-semibold text-orange-600">View details →</span>
            </div>
          </div>
        </div>
      </Card>
    </Link>
  );
}
