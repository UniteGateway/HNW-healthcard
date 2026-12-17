import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  CAPACITY_HOLDING_STATUSES,
  DEFAULT_CANCELLATION_POLICIES,
  KIND_VERTICAL,
  ORG_ALLOWED_KINDS,
  canEnableB2C,
  validatePolicy,
  type ResourceInput,
  type ResourceAttributesLike,
} from '@hnw/validation';
import type { z } from 'zod';
import type { availabilityWindowSchema, recurringAvailabilitySchema } from '@hnw/validation';
import type { BookingStatus } from '@prisma/client';
import { PrismaService } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/auth.decorators';
import { requireOrgRole } from '../common/access';
import { ComplianceService } from '../providers/compliance.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { AvailabilityService, zonedTime } from './availability.service';

type WindowInput = z.infer<typeof availabilityWindowSchema>;
type RecurringInput = z.infer<typeof recurringAvailabilitySchema>;

const MAX_WINDOWS_PER_CALL = 400;

@Injectable()
export class ResourcesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly compliance: ComplianceService,
    private readonly availability: AvailabilityService,
    private readonly realtime: RealtimeGateway,
  ) {}

  private async validateInput(orgId: string, input: Partial<ResourceInput> & { kind: ResourceInput['kind'] }) {
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
    if (!ORG_ALLOWED_KINDS[org.type].includes(input.kind)) {
      throw new BadRequestException(`A ${org.type} cannot list ${input.kind}`);
    }
    const attrs: ResourceAttributesLike = { ...(input.attributes ?? {}) };
    if (input.kind === 'STAFF_PROFESSIONAL') {
      const p = await this.prisma.professional.findFirst({ where: { id: input.professionalId, orgId } });
      if (!p) throw new BadRequestException('Professional not found in this organisation');
      attrs.staffRole = p.role;
    }
    if (input.b2cEnabled && !canEnableB2C(input.kind, attrs)) {
      throw new BadRequestException('This type of listing cannot accept direct member (B2C) requests');
    }
    return { org, attrs };
  }

  async create(user: AuthUser, orgId: string, input: ResourceInput) {
    requireOrgRole(user, orgId, 'ADMIN');
    const { attrs } = await this.validateInput(orgId, input);
    const policy = input.cancellationTiers
      ? { name: 'Custom', tiers: input.cancellationTiers }
      : DEFAULT_CANCELLATION_POLICIES.MODERATE;
    validatePolicy(policy);
    const r = await this.prisma.resource.create({
      data: {
        orgId,
        kind: input.kind,
        vertical: KIND_VERTICAL[input.kind],
        title: input.title,
        description: input.description,
        professionalId: input.kind === 'STAFF_PROFESSIONAL' ? input.professionalId : null,
        specialties: input.specialties,
        capacity: input.capacity,
        attributes: attrs as Prisma.InputJsonValue,
        b2cEnabled: input.b2cEnabled,
        advanceBps: input.advanceBps,
        cancellationPolicy: policy as unknown as Prisma.InputJsonValue,
        status: 'DRAFT',
        pricing: { create: input.pricing.map((p) => ({ ...p })) },
      },
      include: { pricing: true },
    });
    await this.audit.log({ actorUserId: user.id, action: 'resource.create', entityType: 'Resource', entityId: r.id, orgId });
    return r;
  }

  async update(user: AuthUser, orgId: string, id: string, input: Partial<ResourceInput>) {
    requireOrgRole(user, orgId, 'ADMIN');
    const existing = await this.find(orgId, id);
    const { attrs } = await this.validateInput(orgId, {
      ...input,
      kind: existing.kind,
      professionalId: existing.professionalId ?? undefined,
      attributes: { ...(existing.attributes as object), ...(input.attributes ?? {}) },
      b2cEnabled: input.b2cEnabled ?? existing.b2cEnabled,
    });
    if (input.capacity !== undefined && (existing.kind === 'OT_SUITE' || existing.kind === 'STAFF_PROFESSIONAL') && input.capacity !== 1) {
      throw new BadRequestException('Capacity must be 1 for this listing type');
    }
    const r = await this.prisma.$transaction(async (tx) => {
      if (input.pricing) {
        await tx.pricingPlan.updateMany({ where: { resourceId: id }, data: { active: false } });
        await tx.pricingPlan.createMany({ data: input.pricing.map((p) => ({ ...p, resourceId: id })) });
      }
      const policy = input.cancellationTiers ? { name: 'Custom', tiers: input.cancellationTiers } : undefined;
      if (policy) validatePolicy(policy);
      return tx.resource.update({
        where: { id },
        data: {
          title: input.title,
          description: input.description,
          specialties: input.specialties,
          capacity: input.capacity,
          attributes: attrs as Prisma.InputJsonValue,
          b2cEnabled: input.b2cEnabled,
          advanceBps: input.advanceBps,
          cancellationPolicy: policy as unknown as Prisma.InputJsonValue | undefined,
        },
        include: { pricing: { where: { active: true } } },
      });
    });
    await this.audit.log({ actorUserId: user.id, action: 'resource.update', entityType: 'Resource', entityId: id, orgId });
    this.realtime.emit([`resource:${id}`], 'availability.changed', { resourceId: id });
    return r;
  }

  private async find(orgId: string, id: string) {
    const r = await this.prisma.resource.findFirst({ where: { id, orgId } });
    if (!r) throw new NotFoundException('Listing not found');
    return r;
  }

  async list(user: AuthUser, orgId: string) {
    requireOrgRole(user, orgId, 'VIEWER', { adminRead: true });
    return this.prisma.resource.findMany({
      where: { orgId },
      include: { pricing: { where: { active: true } }, professional: { select: { fullName: true, role: true } }, _count: { select: { bookings: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async detail(user: AuthUser, orgId: string, id: string) {
    requireOrgRole(user, orgId, 'VIEWER', { adminRead: true });
    const r = await this.prisma.resource.findFirst({
      where: { id, orgId },
      include: {
        pricing: { where: { active: true } },
        professional: true,
        credentials: true,
        census: { orderBy: { createdAt: 'desc' }, take: 10 },
      },
    });
    if (!r) throw new NotFoundException('Listing not found');
    const now = new Date();
    const [calendar, readiness] = await Promise.all([
      this.availability.calendar(r, new Date(now.getTime() - 86_400_000), new Date(now.getTime() + 60 * 86_400_000)),
      this.compliance.listingReadiness(id),
    ]);
    return { ...r, calendar, readiness };
  }

  async submit(user: AuthUser, orgId: string, id: string) {
    requireOrgRole(user, orgId, 'ADMIN');
    const r = await this.find(orgId, id);
    if (!['DRAFT', 'REJECTED'].includes(r.status)) throw new ConflictException(`Listing is ${r.status}`);
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
    if (!['PENDING', 'VERIFIED'].includes(org.verificationStatus)) {
      throw new BadRequestException('Submit your organisation for verification before submitting listings');
    }
    const updated = await this.prisma.resource.update({ where: { id }, data: { status: 'PENDING_REVIEW', reviewNote: null } });
    await this.audit.log({ actorUserId: user.id, action: 'resource.submit', entityType: 'Resource', entityId: id, orgId });
    return updated;
  }

  async setPaused(user: AuthUser, orgId: string, id: string, paused: boolean) {
    requireOrgRole(user, orgId, 'ADMIN');
    const r = await this.find(orgId, id);
    if (paused && r.status !== 'ACTIVE') throw new ConflictException('Only active listings can be paused');
    if (!paused && r.status !== 'PAUSED') throw new ConflictException('Listing is not paused');
    const updated = await this.prisma.resource.update({ where: { id }, data: { status: paused ? 'PAUSED' : 'ACTIVE' } });
    await this.audit.log({ actorUserId: user.id, action: paused ? 'resource.pause' : 'resource.resume', entityType: 'Resource', entityId: id, orgId });
    this.realtime.emit([`resource:${id}`], 'availability.changed', { resourceId: id });
    return updated;
  }

  private async assertNoOpenOverlap(resourceId: string, startsAt: Date, endsAt: Date) {
    const clash = await this.prisma.availabilityWindow.findFirst({
      where: { resourceId, kind: 'OPEN', startsAt: { lt: endsAt }, endsAt: { gt: startsAt } },
    });
    return !clash;
  }

  async addWindow(user: AuthUser, orgId: string, id: string, input: WindowInput) {
    requireOrgRole(user, orgId, 'STAFF');
    const r = await this.find(orgId, id);
    if (input.capacity !== undefined && input.capacity > r.capacity) throw new BadRequestException(`Capacity cannot exceed the listing capacity (${r.capacity})`);
    if (input.kind === 'OPEN' && !(await this.assertNoOpenOverlap(id, input.startsAt, input.endsAt))) {
      throw new ConflictException('This window overlaps an existing open window');
    }
    const w = await this.prisma.availabilityWindow.create({ data: { ...input, resourceId: id } });
    await this.audit.log({ actorUserId: user.id, action: `availability.${input.kind.toLowerCase()}`, entityType: 'Resource', entityId: id, orgId });
    this.realtime.emit([`resource:${id}`, `org:${orgId}`], 'availability.changed', { resourceId: id });
    return w;
  }

  async addRecurring(user: AuthUser, orgId: string, id: string, input: RecurringInput) {
    requireOrgRole(user, orgId, 'STAFF');
    await this.find(orgId, id);
    if (input.endTime === input.startTime) throw new BadRequestException('Start and end time must differ');
    const created: Array<{ startsAt: Date; endsAt: Date }> = [];
    let skipped = 0;
    const day = new Date(Date.UTC(input.fromDate.getUTCFullYear(), input.fromDate.getUTCMonth(), input.fromDate.getUTCDate()));
    const last = new Date(Date.UTC(input.toDate.getUTCFullYear(), input.toDate.getUTCMonth(), input.toDate.getUTCDate()));
    if ((last.getTime() - day.getTime()) / 86_400_000 > 180) throw new BadRequestException('Generate at most 180 days at a time');
    for (; day <= last; day.setUTCDate(day.getUTCDate() + 1)) {
      if (!input.weekdays.includes(day.getUTCDay())) continue;
      const startsAt = zonedTime(day, input.startTime, input.timezone);
      let endsAt = zonedTime(day, input.endTime, input.timezone);
      if (endsAt <= startsAt) endsAt = new Date(endsAt.getTime() + 86_400_000); // overnight shift
      if (startsAt < new Date()) continue;
      if (!(await this.assertNoOpenOverlap(id, startsAt, endsAt))) {
        skipped++;
        continue;
      }
      created.push({ startsAt, endsAt });
      if (created.length >= MAX_WINDOWS_PER_CALL) break;
    }
    await this.prisma.availabilityWindow.createMany({ data: created.map((c) => ({ ...c, resourceId: id, kind: 'OPEN' as const })) });
    await this.audit.log({ actorUserId: user.id, action: 'availability.recurring', entityType: 'Resource', entityId: id, orgId, metadata: { created: created.length, skipped } });
    this.realtime.emit([`resource:${id}`, `org:${orgId}`], 'availability.changed', { resourceId: id });
    return { created: created.length, skipped };
  }

  async deleteWindow(user: AuthUser, orgId: string, id: string, windowId: string) {
    requireOrgRole(user, orgId, 'STAFF');
    await this.find(orgId, id);
    const w = await this.prisma.availabilityWindow.findFirst({ where: { id: windowId, resourceId: id } });
    if (!w) throw new NotFoundException('Window not found');
    if (w.kind === 'OPEN') {
      const holding = await this.prisma.booking.count({
        where: {
          resourceId: id,
          status: { in: CAPACITY_HOLDING_STATUSES as BookingStatus[] },
          startsAt: { lt: w.endsAt },
          endsAt: { gt: w.startsAt },
        },
      });
      if (holding) throw new ConflictException('Active bookings depend on this window. Cancel or complete them first.');
    }
    await this.prisma.availabilityWindow.delete({ where: { id: windowId } });
    await this.audit.log({ actorUserId: user.id, action: 'availability.delete', entityType: 'Resource', entityId: id, orgId });
    this.realtime.emit([`resource:${id}`, `org:${orgId}`], 'availability.changed', { resourceId: id });
    return { ok: true };
  }

  /** Real-time bed census. Indicative only: admission still requires per-booking hospital verification. */
  async updateCensus(user: AuthUser, orgId: string, id: string, availableUnits: number, note?: string) {
    requireOrgRole(user, orgId, 'STAFF');
    const r = await this.find(orgId, id);
    if (r.kind !== 'BED_POOL') throw new BadRequestException('Census applies to bed listings only');
    if (availableUnits > r.capacity) throw new BadRequestException(`Cannot exceed total beds (${r.capacity})`);
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.resource.update({ where: { id }, data: { censusAvailable: availableUnits, censusUpdatedAt: now } }),
      this.prisma.censusUpdate.create({ data: { resourceId: id, availableUnits, note, updatedById: user.id } }),
    ]);
    await this.audit.log({ actorUserId: user.id, action: 'census.update', entityType: 'Resource', entityId: id, orgId, metadata: { availableUnits } });
    this.realtime.emit([`resource:${id}`, `org:${orgId}`], 'census.updated', { resourceId: id, availableUnits, at: now.toISOString() });
    return { availableUnits, updatedAt: now };
  }
}
