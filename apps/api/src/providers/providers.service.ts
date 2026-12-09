import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  ORG_REQUIRED_CREDENTIALS,
  professionalRequiredCredentials,
  resourceRequiredCredentials,
  type CredentialInput,
  type ProfessionalInput,
  type ProviderRegistrationInput,
  type ResourceAttributesLike,
} from '@hnw/validation';
import { PrismaService } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/auth.decorators';
import { requireOrgRole } from '../common/access';
import { slugify } from '@hnw/validation';
import { ComplianceService } from './compliance.service';
import { NotificationsService } from '../common/notifications.service';

@Injectable()
export class ProvidersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly compliance: ComplianceService,
    private readonly notify: NotificationsService,
  ) {}

  async register(user: AuthUser, input: ProviderRegistrationInput) {
    const base = slugify(`${input.displayName}-${input.city}`).slice(0, 60);
    let slug = base;
    for (let i = 2; await this.prisma.organization.findUnique({ where: { slug } }); i++) slug = `${base}-${i}`;
    const org = await this.prisma.$transaction(async (tx) => {
      const o = await tx.organization.create({ data: { ...input, slug, verificationStatus: 'DRAFT' } });
      await tx.orgMembership.create({ data: { userId: user.id, orgId: o.id, role: 'OWNER' } });
      await this.audit.log({ actorUserId: user.id, action: 'provider.register', entityType: 'Organization', entityId: o.id, orgId: o.id, metadata: { type: o.type } }, tx);
      return o;
    });
    return org;
  }

  async getOrg(user: AuthUser, orgId: string) {
    requireOrgRole(user, orgId, 'VIEWER', { adminRead: true });
    const org = await this.prisma.organization.findUnique({ where: { id: orgId } });
    if (!org) throw new NotFoundException();
    return org;
  }

  async addCredential(user: AuthUser, orgId: string, input: CredentialInput) {
    requireOrgRole(user, orgId, 'ADMIN');
    if (input.professionalId) {
      const p = await this.prisma.professional.findFirst({ where: { id: input.professionalId, orgId } });
      if (!p) throw new BadRequestException('Professional does not belong to this organisation');
    }
    if (input.resourceId) {
      const r = await this.prisma.resource.findFirst({ where: { id: input.resourceId, orgId } });
      if (!r) throw new BadRequestException('Listing does not belong to this organisation');
    }
    if (input.expiresAt && input.expiresAt < new Date()) throw new BadRequestException('This document has already expired');
    const c = await this.prisma.credential.create({ data: { ...input, orgId, status: 'PENDING' } });
    await this.audit.log({ actorUserId: user.id, action: 'credential.submit', entityType: 'Credential', entityId: c.id, orgId, metadata: { type: c.type } });
    return c;
  }

  async complianceSummary(user: AuthUser, orgId: string) {
    requireOrgRole(user, orgId, 'VIEWER', { adminRead: true });
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
    const [credentials, professionals, resources] = await Promise.all([
      this.prisma.credential.findMany({ where: { orgId }, orderBy: { createdAt: 'desc' } }),
      this.prisma.professional.findMany({ where: { orgId } }),
      this.prisma.resource.findMany({ where: { orgId } }),
    ]);
    const orgCheck = await this.compliance.orgCheck(org);
    const pros = await Promise.all(
      professionals.map(async (p) => ({
        id: p.id,
        name: p.fullName,
        role: p.role,
        required: professionalRequiredCredentials(p.role),
        check: await this.compliance.professionalCheck(p),
      })),
    );
    const res = await Promise.all(
      resources.map(async (r) => ({
        id: r.id,
        title: r.title,
        kind: r.kind,
        required: resourceRequiredCredentials(r.kind, r.attributes as ResourceAttributesLike),
        check: await this.compliance.resourceCheck(r),
      })),
    );
    return {
      org: { id: org.id, type: org.type, verificationStatus: org.verificationStatus, reviewNote: org.reviewNote },
      required: ORG_REQUIRED_CREDENTIALS[org.type],
      orgCheck,
      credentials,
      professionals: pros,
      resources: res,
    };
  }

  async submitForVerification(user: AuthUser, orgId: string) {
    requireOrgRole(user, orgId, 'OWNER');
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
    if (org.verificationStatus === 'VERIFIED') throw new ConflictException('Already verified');
    if (org.verificationStatus === 'SUSPENDED') throw new ConflictException('Suspended organisations must contact HNW compliance');
    const held = await this.prisma.credential.findMany({ where: { orgId, professionalId: null, resourceId: null, status: { in: ['PENDING', 'VERIFIED'] } } });
    const missing = ORG_REQUIRED_CREDENTIALS[org.type].filter((t) => !held.some((h) => h.type === t));
    if (missing.length) throw new BadRequestException({ message: 'Upload all mandatory licences before submitting', missing });
    const updated = await this.prisma.organization.update({ where: { id: orgId }, data: { verificationStatus: 'PENDING', reviewNote: null } });
    await this.audit.log({ actorUserId: user.id, action: 'provider.submit_verification', entityType: 'Organization', entityId: orgId, orgId });
    const admins = await this.prisma.user.findMany({ where: { platformRole: { in: ['PLATFORM_ADMIN', 'SUPER_ADMIN'] } }, select: { id: true } });
    await this.notify.notifyUsers(admins.map((a) => a.id), 'Provider awaiting verification', `${org.displayName} submitted documents for review.`, '/admin/marketplace/verifications');
    return updated;
  }

  async listProfessionals(user: AuthUser, orgId: string) {
    requireOrgRole(user, orgId, 'VIEWER', { adminRead: true });
    return this.prisma.professional.findMany({ where: { orgId }, include: { credentials: true, resources: { select: { id: true, title: true, status: true } } }, orderBy: { createdAt: 'desc' } });
  }

  async addProfessional(user: AuthUser, orgId: string, input: ProfessionalInput) {
    requireOrgRole(user, orgId, 'ADMIN');
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
    if (!['STAFFING_AGENCY', 'DOCTOR_PRACTICE', 'HOSPITAL'].includes(org.type)) {
      throw new BadRequestException('Only hospitals, staffing agencies and doctor practices can list professionals');
    }
    let userId: string | undefined;
    if (org.type === 'DOCTOR_PRACTICE') {
      const count = await this.prisma.professional.count({ where: { orgId } });
      if (count > 0) throw new BadRequestException('A doctor practice lists one professional — the doctor');
      userId = user.id;
    }
    const p = await this.prisma.professional.create({ data: { ...input, orgId, userId, verificationStatus: 'PENDING' } });
    await this.audit.log({ actorUserId: user.id, action: 'professional.create', entityType: 'Professional', entityId: p.id, orgId });
    return p;
  }
}
