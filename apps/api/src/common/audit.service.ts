import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService, Tx } from './prisma.service';

export interface AuditInput {
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  orgId?: string | null;
  metadata?: Record<string, unknown>;
  ipHash?: string | null;
}

/** Append-only audit trail. Never put clinical details in metadata. */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  log(input: AuditInput, tx?: Tx) {
    return (tx ?? this.prisma).auditEvent.create({
      data: { ...input, metadata: (input.metadata ?? undefined) as Prisma.InputJsonValue | undefined },
    });
  }
}
