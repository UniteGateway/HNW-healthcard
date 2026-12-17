import { BadRequestException, ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { BookingStatus, Prisma, ResourceStatus, Vertical } from '@prisma/client';
import { evaluateCredentials, professionalRequiredCredentials, ORG_REQUIRED_CREDENTIALS } from '@hnw/validation';
import { PrismaService } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/auth.decorators';
import { NotificationsService } from '../common/notifications.service';
import { ComplianceService } from '../providers/compliance.service';
import { FinanceService } from '../finance/finance.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

type Decision = 'APPROVE' | 'REJECT' | 'SUSPEND';

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
    private readonly compliance: ComplianceService,
    private readonly finance: FinanceService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async overview() {
    const [orgs, pendingCreds, pendingListings, openDisputes, bookings, gmv, trial, emergencyOpen] = await Promise.all([
      this.prisma.organization.groupBy({ by: ['verificationStatus'], where: { type: { not: 'HNW' } }, _count: { _all: true } }),
      this.prisma.credential.count({ where: { status: 'PENDING' } }),
      this.prisma.resource.count({ where: { status: 'PENDING_REVIEW' } }),
      this.prisma.dispute.count({ where: { status: { not: 'RESOLVED' } } }),
      this.prisma.booking.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.booking.aggregate({ where: { status: { in: ['COMPLETED', 'SETTLED'] } }, _sum: { totalPaise: true } }),
      this.finance.trialBalance(),
      this.prisma.booking.count({ where: { urgency: 'EMERGENCY', status: 'REQUESTED' } }),
    ]);
    const awaitingSettlement = await this.prisma.booking.count({ where: { status: 'COMPLETED', settlement: null } });
    return {
      organizations: Object.fromEntries(orgs.map((o) => [o.verificationStatus, o._count._all])),
      pendingCredentials: pendingCreds,
      pendingListings,
      openDisputes,
      emergencyOpen,
      awaitingSettlement,
      bookingsByStatus: Object.fromEntries(bookings.map((b) => [b.status, b._count._all])),
      gmvPaise: gmv._sum.totalPaise ?? 0,
      ledgerBalanced: trial.balanced,
    };
  }

  async verifications() {
    const [orgs, credentials, professionals] = await Promise.all([
      this.prisma.organization.findMany({ where: { verificationStatus: 'PENDING' }, include: { credentials: { where: { professionalId: null, resourceId: null } } }, orderBy: { updatedAt: 'asc' } }),
      this.prisma.credential.findMany({
        where: { status: 'PENDING' },
        include: { org: { select: { id: true, displayName: true, type: true } }, professional: { select: { id: true, fullName: true, role: true } }, resource: { select: { id: true, title: true } } },
        orderBy: { createdAt: 'asc' },
        take: 300,
      }),
      this.prisma.professional.findMany({ where: { verificationStatus: 'PENDING' }, include: { org: { select: { displayName: true } }, credentials: true }, take: 200 }),
    ]);
    return {
      organizations: orgs.map((o) => ({ ...o, required: ORG_REQUIRED_CREDENTIALS[o.type], evaluation: evaluateCredentials(ORG_REQUIRED_CREDENTIALS[o.type], o.credentials) })),
      credentials,
      professionals: professionals.map((p) => ({ ...p, required: professionalRequiredCredentials(p.role), evaluation: evaluateCredentials(professionalRequiredCredentials(p.role), p.credentials) })),
    };
  }

  async reviewOrg(admin: AuthUser, id: string, decision: Decision, note?: string) {
    const org = await this.prisma.organization.findUnique({ where: { id } });
    if (!org) throw new NotFoundException();
    if (decision === 'APPROVE') {
      const held = await this.prisma.credential.findMany({ where: { orgId: id, professionalId: null, resourceId: null } });
      const ev = evaluateCredentials(ORG_REQUIRED_CREDENTIALS[org.type], held);
      if (!ev.ok) throw new UnprocessableEntityException({ message: 'Verify all mandatory licences before approving the organisation', evaluation: ev });
    }
    if (decision !== 'APPROVE' && !note) throw new BadRequestException('A note is required to reject or suspend');
    const status = decision === 'APPROVE' ? 'VERIFIED' : decision === 'REJECT' ? 'REJECTED' : 'SUSPENDED';
    const updated = await this.prisma.organization.update({ where: { id }, data: { verificationStatus: status, verifiedAt: decision === 'APPROVE' ? new Date() : org.verifiedAt, reviewNote: note ?? null } });
    await this.audit.log({ actorUserId: admin.id, action: `admin.org.${decision.toLowerCase()}`, entityType: 'Organization', entityId: id, orgId: id, metadata: { note } });
    await this.notify.notifyOrg(id, `Verification ${status.toLowerCase()}`, note ?? 'Your organisation is now verified on HNW.', `/partner/${id}/verification`);
    return updated;
  }

  async reviewCredential(admin: AuthUser, id: string, decision: Decision, note?: string) {
    const c = await this.prisma.credential.findUnique({ where: { id }, include: { professional: true } });
    if (!c) throw new NotFoundException();
    if (decision !== 'APPROVE' && !note) throw new BadRequestException('A note is required to reject or suspend');
    if (decision === 'APPROVE' && c.expiresAt && c.expiresAt < new Date()) throw new ConflictException('Credential has expired');
    const status = decision === 'APPROVE' ? 'VERIFIED' : decision === 'REJECT' ? 'REJECTED' : 'SUSPENDED';
    const updated = await this.prisma.credential.update({ where: { id }, data: { status, reviewedById: admin.id, reviewedAt: new Date(), reviewNote: note ?? null } });
    // A professional is verified automatically once all role-required credentials are verified.
    if (c.professional) {
      const held = await this.prisma.credential.findMany({ where: { professionalId: c.professional.id } });
      const ev = evaluateCredentials(professionalRequiredCredentials(c.professional.role), held);
      const target = ev.ok ? 'VERIFIED' : c.professional.verificationStatus === 'VERIFIED' ? 'PENDING' : c.professional.verificationStatus;
      if (target !== c.professional.verificationStatus) await this.prisma.professional.update({ where: { id: c.professional.id }, data: { verificationStatus: target } });
    }
    await this.audit.log({ actorUserId: admin.id, action: `admin.credential.${decision.toLowerCase()}`, entityType: 'Credential', entityId: id, orgId: c.orgId, metadata: { type: c.type, note } });
    return updated;
  }

  async resources(status?: string) {
    return this.prisma.resource.findMany({
      where: status ? { status: { in: status.split(',') as ResourceStatus[] } } : {},
      include: { org: { select: { id: true, displayName: true, verificationStatus: true, type: true } }, pricing: { where: { active: true } }, credentials: true, professional: { select: { fullName: true, role: true, verificationStatus: true } } },
      orderBy: { updatedAt: 'desc' },
      take: 300,
    });
  }

  async reviewResource(admin: AuthUser, id: string, decision: Decision, note?: string) {
    const r = await this.prisma.resource.findUnique({ where: { id } });
    if (!r) throw new NotFoundException();
    if (decision === 'APPROVE') {
      if (!['PENDING_REVIEW', 'SUSPENDED'].includes(r.status)) throw new ConflictException(`Listing is ${r.status}`);
      const readiness = await this.compliance.listingReadiness(id);
      if (!readiness.ok) throw new UnprocessableEntityException({ message: 'Listing is not compliance-ready', problems: readiness.problems });
    } else if (!note) {
      throw new BadRequestException('A note is required to reject or suspend');
    }
    const status: ResourceStatus = decision === 'APPROVE' ? 'ACTIVE' : decision === 'REJECT' ? 'REJECTED' : 'SUSPENDED';
    const updated = await this.prisma.resource.update({ where: { id }, data: { status, reviewNote: note ?? null } });
    await this.audit.log({ actorUserId: admin.id, action: `admin.resource.${decision.toLowerCase()}`, entityType: 'Resource', entityId: id, orgId: r.orgId, metadata: { note } });
    await this.notify.notifyOrg(r.orgId, `Listing ${status.toLowerCase()}`, `${r.title}${note ? `: ${note}` : ''}`, `/partner/${r.orgId}/listings/${id}`);
    this.realtime.emit([`resource:${id}`], 'availability.changed', { resourceId: id });
    return updated;
  }

  bookings(q: { status?: string; vertical?: string; urgency?: string }) {
    const where: Prisma.BookingWhereInput = {};
    if (q.status) where.status = { in: q.status.split(',') as BookingStatus[] };
    if (q.vertical) where.resource = { vertical: q.vertical as Vertical };
    if (q.urgency) where.urgency = q.urgency as Prisma.EnumUrgencyFilter['equals'];
    return this.prisma.booking.findMany({
      where,
      select: {
        id: true, code: true, status: true, urgency: true, requesterType: true, startsAt: true, endsAt: true, totalPaise: true, paidPaise: true, refundedPaise: true, createdAt: true,
        resource: { select: { title: true, vertical: true, kind: true } },
        providerOrg: { select: { id: true, displayName: true } },
        requesterOrg: { select: { displayName: true } },
        settlement: { select: { status: true, netPaise: true } },
        _count: { select: { disputes: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
  }

  disputes(status?: string) {
    return this.prisma.dispute.findMany({
      where: status ? { status: status as 'OPEN' | 'UNDER_REVIEW' | 'RESOLVED' } : {},
      include: { booking: { select: { id: true, code: true, status: true, paidPaise: true, refundedPaise: true, totalPaise: true, providerOrg: { select: { displayName: true } }, requesterOrg: { select: { displayName: true } }, resource: { select: { title: true } } } } },
      orderBy: { createdAt: 'desc' },
      take: 300,
    });
  }

  async assignDispute(admin: AuthUser, id: string) {
    const d = await this.prisma.dispute.findUnique({ where: { id } });
    if (!d) throw new NotFoundException();
    if (d.status === 'RESOLVED') throw new ConflictException('Already resolved');
    await this.audit.log({ actorUserId: admin.id, action: 'admin.dispute.assign', entityType: 'Dispute', entityId: id });
    return this.prisma.dispute.update({ where: { id }, data: { status: 'UNDER_REVIEW', assignedToId: admin.id } });
  }

  async resolveDispute(admin: AuthUser, id: string, input: { outcome: string; refundPaise: number; resolutionNote: string }) {
    const result = await this.prisma.$transaction(async (tx) => {
      const d = await tx.dispute.findUnique({ where: { id } });
      if (!d) throw new NotFoundException();
      if (d.status === 'RESOLVED') throw new ConflictException('Already resolved');
      const b = await this.finance.lockBooking(tx, d.bookingId);
      const refundable = b.paidPaise - b.refundedPaise;
      let refund = 0;
      if (input.outcome === 'REFUND_FULL') refund = refundable;
      else if (input.outcome === 'REFUND_PARTIAL') {
        if (input.refundPaise <= 0) throw new BadRequestException('Enter the partial refund amount');
        refund = input.refundPaise;
      }
      if (refund > 0) {
        const settled = await tx.settlement.findUnique({ where: { bookingId: b.id } });
        if (settled?.status === 'PAID') {
          throw new ConflictException('Booking already settled to the provider; record a no-refund outcome and recover via provider adjustment');
        }
        await this.finance.refund(tx, b.id, refund, `Dispute resolution: ${input.resolutionNote}`, 'DISPUTE');
      }
      const resolved = await tx.dispute.update({
        where: { id },
        data: { status: 'RESOLVED', outcome: input.outcome, refundPaise: refund, resolutionNote: input.resolutionNote, resolvedById: admin.id, resolvedAt: new Date() },
      });
      await tx.settlement.updateMany({ where: { bookingId: b.id, status: 'ON_HOLD' }, data: { status: 'PENDING' } });
      await tx.bookingEvent.create({ data: { bookingId: b.id, action: 'DISPUTE_RESOLVED', actorUserId: admin.id, note: `${input.outcome}${refund ? ` — refund ${refund} paise` : ''}` } });
      await this.audit.log({ actorUserId: admin.id, action: 'admin.dispute.resolve', entityType: 'Dispute', entityId: id, orgId: b.providerOrgId, metadata: { outcome: input.outcome, refund } }, tx);
      await this.notify.notifyOrg(b.providerOrgId, 'Dispute resolved', `${b.code}: ${input.outcome}`, `/partner/${b.providerOrgId}/bookings/${b.id}`, tx);
      if (b.requesterOrgId) await this.notify.notifyOrg(b.requesterOrgId, 'Dispute resolved', `${b.code}: ${input.outcome}`, `/partner/${b.requesterOrgId}/bookings/${b.id}`, tx);
      else await this.notify.notifyUsers([b.requesterUserId], 'Dispute resolved', `${b.code}: ${input.outcome}`, `/marketplace/bookings/${b.id}`, tx);
      return resolved;
    });
    return result;
  }

  async settlements() {
    const [settled, eligible] = await Promise.all([
      this.prisma.settlement.findMany({ include: { booking: { select: { code: true } }, providerOrg: { select: { displayName: true } } }, orderBy: { createdAt: 'desc' }, take: 300 }),
      this.prisma.booking.findMany({
        where: { settlement: null, OR: [{ status: 'COMPLETED' }, { status: 'CANCELLED', paidPaise: { gt: 0 } }] },
        select: { id: true, code: true, status: true, totalPaise: true, paidPaise: true, refundedPaise: true, providerOrg: { select: { displayName: true, platformFeeBps: true } }, disputes: { where: { status: { not: 'RESOLVED' } }, select: { id: true } } },
        take: 300,
      }),
    ]);
    return {
      settled,
      eligible: eligible
        .filter((b) => b.paidPaise - b.refundedPaise > 0)
        .map((b) => ({ ...b, blockedReason: b.disputes.length ? 'Open dispute' : b.status === 'COMPLETED' && b.paidPaise < b.totalPaise ? 'Balance unpaid' : null })),
      trialBalance: await this.finance.trialBalance(),
    };
  }

  audit_(q: { entityType?: string; entityId?: string; action?: string; cursor?: string }) {
    return this.prisma.auditEvent.findMany({
      where: {
        entityType: q.entityType || undefined,
        entityId: q.entityId || undefined,
        action: q.action ? { startsWith: q.action } : undefined,
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
    });
  }
}
