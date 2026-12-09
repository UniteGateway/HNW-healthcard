import Link from 'next/link';
import { BedDouble, MapPin, Star, Stethoscope, Microscope, Syringe, ShieldCheck } from 'lucide-react';
import { Badge, Card } from '@hnw/ui';
import { KIND_LABELS, UNIT_LABELS, type ResourceKind, type PricingUnit } from '@hnw/validation';
import { ago, formatINR, humanize } from '@/lib/format';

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
    <Link href={`/marketplace/resources/${r.id}`} className="group block focus:outline-none">
      <Card className="h-full p-5 transition group-hover:shadow-lift group-focus-visible:ring-2 group-focus-visible:ring-orange">
        <div className="flex items-start gap-4">
          <div className="rounded-2xl bg-navy-50 p-3 text-navy"><Icon className="h-5 w-5" aria-hidden /></div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="info">{KIND_LABELS[r.kind]}</Badge>
              {typeof r.attributes.bedType === 'string' && <Badge>{humanize(r.attributes.bedType)}</Badge>}
              {typeof r.attributes.equipmentClass === 'string' && <Badge>{humanize(r.attributes.equipmentClass)}</Badge>}
              {r.b2cEnabled ? <Badge tone="success">Members can request</Badge> : <Badge>B2B only</Badge>}
            </div>
            <h3 className="mt-2 font-semibold text-navy group-hover:underline">{r.title}</h3>
            <p className="mt-0.5 flex items-center gap-1 text-sm text-slate-600">
              <ShieldCheck className="h-3.5 w-3.5 text-success" aria-label="Verified provider" />
              {r.org.displayName}
              <span className="mx-1 text-slate-300">·</span>
              <MapPin className="h-3.5 w-3.5" aria-hidden />
              {r.org.city}
              {r.distanceKm != null && <span className="text-slate-400"> ({r.distanceKm} km)</span>}
            </p>
            {r.specialties.length > 0 && <p className="mt-1 line-clamp-1 text-xs text-slate-500">{r.specialties.join(' · ')}</p>}
            <div className="mt-3 flex flex-wrap items-end justify-between gap-2">
              <div>
                {cheapest && (
                  <p className="text-sm">
                    <span className="font-semibold text-navy">{formatINR(cheapest.ratePaise)}</span>{' '}
                    <span className="text-slate-500">{UNIT_LABELS[cheapest.unit]}</span>
                  </p>
                )}
                {r.census && (
                  <p className={`text-xs ${r.census.stale ? 'text-amber-700' : 'text-slate-500'}`}>
                    {r.census.available ?? '—'} of {r.capacity} beds reported free · updated {ago(r.census.updatedAt)} · indicative
                  </p>
                )}
                {r.availability && <p className="text-xs text-emerald-700">{r.availability.free} unit(s) open for your dates</p>}
              </div>
              <p className="flex items-center gap-1 text-sm text-slate-600">
                <Star className="h-4 w-4 fill-gold text-gold" aria-hidden />
                {r.ratingCount ? `${r.ratingAvg.toFixed(1)} (${r.ratingCount})` : 'New'}
              </p>
            </div>
          </div>
        </div>
      </Card>
    </Link>
  );
}
