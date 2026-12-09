import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  buildChecklist,
  checkBookingEligibility,
  computeQuote,
  describePolicy,
  type CancellationPolicy,
  type RequesterType,
  type ResourceAttributesLike,
  type SearchInput,
} from '@hnw/validation';
import { PrismaService } from '../common/prisma.service';
import type { AuthUser } from '../common/auth.decorators';
import { AvailabilityService } from '../resources/availability.service';

const CENSUS_STALE_HOURS = 6;

const publicOrgSelect = {
  id: true,
  displayName: true,
  type: true,
  city: true,
  state: true,
  pincode: true,
  latitude: true,
  longitude: true,
  ratingAvg: true,
  ratingCount: true,
  verificationStatus: true,
  isDemo: true,
} satisfies Prisma.OrganizationSelect;

type ResourceWithRelations = Prisma.ResourceGetPayload<{
  include: { org: { select: typeof publicOrgSelect }; pricing: true; professional: true };
}>;

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export interface QuoteRequest {
  resourceId: string;
  pricingPlanId: string;
  startsAt: Date;
  endsAt: Date;
  quantity: number;
  procedureCount?: number;
  requesterType: RequesterType;
  requesterOrgId?: string;
  urgency?: 'ROUTINE' | 'URGENT' | 'EMERGENCY';
}

@Injectable()
export class MarketplaceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly availability: AvailabilityService,
  ) {}

  private liveWhere(): Prisma.ResourceWhereInput {
    return { status: 'ACTIVE', org: { verificationStatus: 'VERIFIED' } };
  }

  toPublic(r: ResourceWithRelations, extra: Record<string, unknown> = {}) {
    const attrs = r.attributes as ResourceAttributesLike & Record<string, unknown>;
    const censusAgeH = r.censusUpdatedAt ? (Date.now() - r.censusUpdatedAt.getTime()) / 3_600_000 : null;
    return {
      id: r.id,
      kind: r.kind,
      vertical: r.vertical,
      title: r.title,
      description: r.description,
      specialties: r.specialties,
      capacity: r.capacity,
      attributes: attrs,
      b2cEnabled: r.b2cEnabled,
      advanceBps: r.advanceBps,
      ratingAvg: r.ratingAvg,
      ratingCount: r.ratingCount,
      isDemo: r.isDemo,
      cancellationPolicy: r.cancellationPolicy,
      cancellationSummary: describePolicy(r.cancellationPolicy as unknown as CancellationPolicy),
      census:
        r.kind === 'BED_POOL'
          ? {
              available: r.censusAvailable,
              updatedAt: r.censusUpdatedAt,
              stale: censusAgeH === null || censusAgeH > CENSUS_STALE_HOURS,
              indicativeOnly: true,
            }
          : null,
      professional: r.professional
        ? {
            fullName: r.professional.fullName,
            role: r.professional.role,
            specialty: r.professional.specialty,
            qualifications: r.professional.qualifications,
            yearsExperience: r.professional.yearsExperience,
            languages: r.professional.languages,
            registrationCouncil: r.professional.registrationCouncil,
            verified: r.professional.verificationStatus === 'VERIFIED',
          }
        : null,
      pricing: r.pricing
        .filter((p) => p.active)
        .map((p) => ({ id: p.id, unit: p.unit, ratePaise: p.ratePaise, minUnits: p.minUnits, procedureName: p.procedureName, gstRateBps: p.gstRateBps })),
      org: r.org,
      ...extra,
    };
  }

  async search(q: SearchInput) {
    const where: Prisma.ResourceWhereInput = { ...this.liveWhere() };
    const and: Prisma.ResourceWhereInput[] = [];
    if (q.vertical) where.vertical = q.vertical;
    if (q.kind) where.kind = q.kind;
    if (q.b2cOnly) where.b2cEnabled = true;
    if (q.specialty) and.push({ specialties: { has: q.specialty } });
    if (q.city) and.push({ org: { city: { equals: q.city, mode: 'insensitive' } } });
    if (q.pincode) and.push({ org: { pincode: { startsWith: q.pincode.slice(0, 3) } } });
    if (q.staffRole) and.push({ attributes: { path: ['staffRole'], equals: q.staffRole } });
    if (q.bedType) and.push({ attributes: { path: ['bedType'], equals: q.bedType } });
    if (q.equipmentClass) and.push({ attributes: { path: ['equipmentClass'], equals: q.equipmentClass } });
    if (q.q) {
      and.push({
        OR: [
          { title: { contains: q.q, mode: 'insensitive' } },
          { description: { contains: q.q, mode: 'insensitive' } },
          { specialties: { has: q.q } },
          { org: { displayName: { contains: q.q, mode: 'insensitive' } } },
          { professional: { specialty: { contains: q.q, mode: 'insensitive' } } },
        ],
      });
    }
    if (and.length) where.AND = and;

    const rows = await this.prisma.resource.findMany({
      where,
      include: { org: { select: publicOrgSelect }, pricing: { where: { active: true } }, professional: true },
      take: 300,
    });

    const origin = q.lat !== undefined && q.lng !== undefined ? { lat: q.lat, lng: q.lng } : null;
    let results = await Promise.all(
      rows.map(async (r) => {
        const distanceKm =
          origin && r.org.latitude != null && r.org.longitude != null
            ? Math.round(haversineKm(origin, { lat: r.org.latitude, lng: r.org.longitude }) * 10) / 10
            : null;
        const minRate = Math.min(...r.pricing.map((p) => p.ratePaise));
        let availability: Awaited<ReturnType<AvailabilityService['capacityFor']>> | null = null;
        if (q.from && q.to && q.to > q.from) availability = await this.availability.capacityFor(r, q.from, q.to);
        return { r, distanceKm, minRate, availability };
      }),
    );
    if (origin && q.radiusKm) results = results.filter((x) => x.distanceKm !== null && x.distanceKm <= q.radiusKm!);
    if (q.maxRatePaise) results = results.filter((x) => x.minRate <= q.maxRatePaise!);
    if (q.from && q.to) results = results.filter((x) => x.availability && x.availability.free > 0);

    const sorters: Record<string, (a: (typeof results)[0], b: (typeof results)[0]) => number> = {
      distance: (a, b) => (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9),
      price: (a, b) => a.minRate - b.minRate,
      rating: (a, b) => b.r.ratingAvg - a.r.ratingAvg || b.r.ratingCount - a.r.ratingCount,
      relevance: (a, b) => b.r.ratingAvg * Math.log2(2 + b.r.ratingCount) - a.r.ratingAvg * Math.log2(2 + a.r.ratingCount),
    };
    results.sort(sorters[q.sort] ?? sorters.relevance);
    const total = results.length;
    const page = results.slice((q.page - 1) * q.pageSize, q.page * q.pageSize);
    return {
      total,
      page: q.page,
      pageSize: q.pageSize,
      results: page.map((x) =>
        this.toPublic(x.r, {
          distanceKm: x.distanceKm,
          fromRatePaise: x.minRate,
          availability: x.availability ? { free: x.availability.free, capacity: x.availability.capacity } : null,
        }),
      ),
    };
  }

  async resource(id: string, viewer?: AuthUser | null) {
    const r = await this.prisma.resource.findUnique({
      where: { id },
      include: { org: { select: publicOrgSelect }, pricing: { where: { active: true } }, professional: true },
    });
    const ownerView = viewer && r && viewer.memberships.some((m) => m.orgId === r.orgId);
    if (!r || ((r.status !== 'ACTIVE' || r.org.verificationStatus !== 'VERIFIED') && !ownerView)) {
      throw new NotFoundException('Listing not found or not currently available');
    }
    const ratings = await this.prisma.rating.findMany({
      where: { resourceId: id },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { overall: true, comment: true, providerResponse: true, createdAt: true, booking: { select: { requesterType: true } } },
    });
    const attrs = r.attributes as ResourceAttributesLike & { requiresClinicalOrder?: boolean };
    const checklistPreview = {
      ORGANIZATION: buildChecklist({ kind: r.kind, requesterType: 'ORGANIZATION', attributes: attrs }),
      MEMBER: buildChecklist({ kind: r.kind, requesterType: 'MEMBER', attributes: attrs }),
    };
    const eligibility = {
      ORGANIZATION: checkBookingEligibility({ kind: r.kind, b2cEnabled: r.b2cEnabled, attributes: attrs, requesterType: 'ORGANIZATION' }),
      MEMBER: checkBookingEligibility({ kind: r.kind, b2cEnabled: r.b2cEnabled, attributes: attrs, requesterType: 'MEMBER' }),
    };
    return this.toPublic(r, {
      status: r.status,
      ratings: ratings.map((x) => ({
        overall: x.overall,
        comment: x.comment,
        providerResponse: x.providerResponse,
        createdAt: x.createdAt,
        reviewer: x.booking.requesterType === 'ORGANIZATION' ? 'Verified healthcare organisation' : 'HNW member',
      })),
      checklistPreview,
      eligibility,
    });
  }

  async calendar(id: string, from: Date, to: Date) {
    const r = await this.prisma.resource.findFirst({ where: { id, ...this.liveWhere() } });
    if (!r) throw new NotFoundException('Listing not found');
    if (to.getTime() - from.getTime() > 92 * 86_400_000) throw new BadRequestException('Range too large (max 92 days)');
    return this.availability.calendar(r, from, to);
  }

  async provider(id: string) {
    const org = await this.prisma.organization.findFirst({ where: { id, verificationStatus: 'VERIFIED' }, select: { ...publicOrgSelect, description: true, createdAt: true } });
    if (!org) throw new NotFoundException('Provider not found');
    const [resources, ratings, completed, providerCancelled, decided] = await Promise.all([
      this.prisma.resource.findMany({
        where: { orgId: id, status: 'ACTIVE' },
        include: { org: { select: publicOrgSelect }, pricing: { where: { active: true } }, professional: true },
      }),
      this.prisma.rating.findMany({ where: { providerOrgId: id }, orderBy: { createdAt: 'desc' }, take: 20, select: { overall: true, quality: true, punctuality: true, compliance: true, communication: true, comment: true, providerResponse: true, createdAt: true } }),
      this.prisma.booking.count({ where: { providerOrgId: id, status: { in: ['COMPLETED', 'SETTLED'] } } }),
      this.prisma.booking.count({ where: { providerOrgId: id, status: 'CANCELLED', cancelledBy: 'PROVIDER' } }),
      this.prisma.booking.count({ where: { providerOrgId: id, status: { notIn: ['REQUESTED', 'EXPIRED'] } } }),
    ]);
    const credentials = await this.prisma.credential.findMany({
      where: { orgId: id, status: 'VERIFIED', professionalId: null, resourceId: null },
      select: { type: true, issuingAuthority: true, expiresAt: true },
    });
    const avg = (k: 'quality' | 'punctuality' | 'compliance' | 'communication') =>
      ratings.length ? Math.round((ratings.reduce((s, r) => s + r[k], 0) / ratings.length) * 10) / 10 : null;
    return {
      ...org,
      verifiedCredentials: credentials,
      listings: resources.map((r) => this.toPublic(r)),
      performance: {
        completedEngagements: completed,
        providerCancellationRate: decided ? Math.round((providerCancelled / decided) * 1000) / 10 : 0,
        quality: avg('quality'),
        punctuality: avg('punctuality'),
        compliance: avg('compliance'),
        communication: avg('communication'),
      },
      ratings,
    };
  }

  /** Price, eligibility and capacity for a prospective booking. Shared by the booking request flow. */
  async quote(req: QuoteRequest, opts: { tx?: Prisma.TransactionClient } = {}) {
    const db = opts.tx ?? this.prisma;
    const r = await db.resource.findUnique({ where: { id: req.resourceId }, include: { org: true } });
    if (!r || r.status !== 'ACTIVE' || r.org.verificationStatus !== 'VERIFIED') throw new NotFoundException('Listing not available');
    const plan = await db.pricingPlan.findFirst({ where: { id: req.pricingPlanId, resourceId: r.id, active: true } });
    if (!plan) throw new BadRequestException('Pricing option not available');
    if (req.quantity > r.capacity) throw new BadRequestException(`Maximum ${r.capacity} unit(s) for this listing`);
    if (plan.unit === 'PROCEDURE' && !req.procedureCount) req.procedureCount = 1;
    let intraState = true;
    if (req.requesterType === 'ORGANIZATION' && req.requesterOrgId) {
      const ro = await db.organization.findUnique({ where: { id: req.requesterOrgId } });
      if (ro) intraState = ro.state.trim().toLowerCase() === r.org.state.trim().toLowerCase();
    }
    let quote;
    try {
      quote = computeQuote({
        plan,
        startsAt: req.startsAt,
        endsAt: req.endsAt,
        quantity: req.quantity,
        procedureCount: req.procedureCount,
        platformFeeBps: r.org.platformFeeBps,
        advanceBps: r.advanceBps,
        intraState,
      });
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
    const attrs = r.attributes as ResourceAttributesLike;
    const eligibility = checkBookingEligibility({ kind: r.kind, b2cEnabled: r.b2cEnabled, attributes: attrs, requesterType: req.requesterType, urgency: req.urgency });
    const capacity = await this.availability.capacityFor(r, req.startsAt, req.endsAt, { tx: opts.tx });
    return { resource: r, plan, quote, intraState, eligibility, capacity, checklist: buildChecklist({ kind: r.kind, requesterType: req.requesterType, attributes: attrs }) };
  }

  async stats() {
    const live = this.liveWhere();
    const [byVertical, providers, cities] = await Promise.all([
      this.prisma.resource.groupBy({ by: ['vertical'], where: live, _count: { _all: true } }),
      this.prisma.organization.count({ where: { verificationStatus: 'VERIFIED', type: { not: 'HNW' } } }),
      this.prisma.organization.findMany({ where: { verificationStatus: 'VERIFIED', type: { not: 'HNW' } }, distinct: ['city'], select: { city: true } }),
    ]);
    return {
      listingsByVertical: Object.fromEntries(byVertical.map((v) => [v.vertical, v._count._all])),
      verifiedProviders: providers,
      cities: cities.map((c) => c.city).sort(),
    };
  }
}
