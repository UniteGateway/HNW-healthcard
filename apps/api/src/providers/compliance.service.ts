import { Injectable } from '@nestjs/common';
import {
  ORG_REQUIRED_CREDENTIALS,
  evaluateCredentials,
  professionalRequiredCredentials,
  resourceRequiredCredentials,
  type CredentialEvaluation,
  type ResourceAttributesLike,
} from '@hnw/validation';
import type { Organization, Professional, Resource } from '@prisma/client';
import { PrismaService, Tx } from '../common/prisma.service';

export interface OperationalCheck {
  ok: boolean;
  problems: string[];
  evaluation: CredentialEvaluation;
}

/** Evaluates licences / credentials against the shared policy in @hnw/validation. */
@Injectable()
export class ComplianceService {
  constructor(private readonly prisma: PrismaService) {}

  async orgCheck(org: Organization, at = new Date(), tx?: Tx): Promise<OperationalCheck> {
    const db = tx ?? this.prisma;
    const held = await db.credential.findMany({ where: { orgId: org.id, professionalId: null, resourceId: null } });
    const evaluation = evaluateCredentials(ORG_REQUIRED_CREDENTIALS[org.type], held, at);
    const problems: string[] = [];
    if (org.verificationStatus !== 'VERIFIED') problems.push(`Organisation verification is ${org.verificationStatus}`);
    problems.push(...describeEval(evaluation));
    return { ok: problems.length === 0, problems, evaluation };
  }

  async professionalCheck(p: Professional, at = new Date(), tx?: Tx): Promise<OperationalCheck> {
    const db = tx ?? this.prisma;
    const held = await db.credential.findMany({ where: { professionalId: p.id } });
    const evaluation = evaluateCredentials(professionalRequiredCredentials(p.role), held, at);
    const problems: string[] = [];
    if (p.verificationStatus !== 'VERIFIED') problems.push(`Professional verification is ${p.verificationStatus}`);
    problems.push(...describeEval(evaluation));
    return { ok: problems.length === 0, problems, evaluation };
  }

  async resourceCheck(r: Resource, at = new Date(), tx?: Tx): Promise<OperationalCheck> {
    const db = tx ?? this.prisma;
    const held = await db.credential.findMany({ where: { resourceId: r.id } });
    const evaluation = evaluateCredentials(
      resourceRequiredCredentials(r.kind, (r.attributes ?? {}) as ResourceAttributesLike),
      held,
      at,
    );
    return { ok: evaluation.ok, problems: describeEval(evaluation), evaluation };
  }

  /** Full go-live readiness for a listing: org + resource docs + professional (for staffing). */
  async listingReadiness(resourceId: string, at = new Date(), tx?: Tx) {
    const db = tx ?? this.prisma;
    const r = await db.resource.findUniqueOrThrow({ where: { id: resourceId }, include: { org: true, professional: true } });
    const org = await this.orgCheck(r.org, at, tx);
    const res = await this.resourceCheck(r, at, tx);
    const pro = r.professional ? await this.professionalCheck(r.professional, at, tx) : null;
    const problems = [...org.problems, ...res.problems, ...(pro?.problems ?? [])];
    if (r.kind === 'STAFF_PROFESSIONAL' && !r.professional) problems.push('No professional linked to this listing');
    return { ok: problems.length === 0, problems, org, resource: res, professional: pro };
  }
}

function describeEval(e: CredentialEvaluation): string[] {
  return [
    ...e.missing.map((t) => `Missing ${t}`),
    ...e.pending.map((t) => `${t} awaiting HNW verification`),
    ...e.expired.map((t) => `${t} has expired`),
  ];
}
