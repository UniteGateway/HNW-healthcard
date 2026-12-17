import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import * as bcrypt from 'bcryptjs';
import { PrismaClient, type OrgType, type PlatformRole, type ResourceKind, Prisma } from '@prisma/client';
import { ORG_REQUIRED_CREDENTIALS, resourceRequiredCredentials, professionalRequiredCredentials, KIND_VERTICAL, DEFAULT_CANCELLATION_POLICIES, type StaffRole } from '@hnw/validation';
import { JwtService } from '@nestjs/jwt';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';

// Safety: these tests delete data. Refuse to run against anything but a *_test database.
if (!/\/[^/?]*_test(\?|$)/.test(process.env.DATABASE_URL ?? '')) {
  throw new Error(`Refusing to run tests: DATABASE_URL is not a *_test database`);
}
export const prisma = new PrismaClient();
export const PASSWORD = 'Passw0rd-Test-123';
let hash: string | null = null;

export async function createApp(): Promise<INestApplication> {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = configureApp(mod.createNestApplication());
  await app.init();
  return app;
}

export async function resetDb() {
  const tables = await prisma.$queryRaw<Array<{ tablename: string }>>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} CASCADE`);
}

let n = 0;
export async function makeUser(app: INestApplication, opts: { role?: PlatformRole; name?: string } = {}) {
  hash ??= await bcrypt.hash(PASSWORD, 4);
  const email = `user${++n}-${Date.now()}@example.test`;
  const user = await prisma.user.create({ data: { email, name: opts.name ?? `Test User ${n}`, passwordHash: hash, platformRole: opts.role ?? 'MEMBER' } });
  // Mint a session directly (the login endpoint is rate-limited; it has its own tests).
  const session = await prisma.session.create({ data: { userId: user.id, expiresAt: new Date(Date.now() + 86_400_000) } });
  const token = await app.get(JwtService).signAsync({ sub: user.id, sid: session.id });
  return { user, token, auth: { Authorization: `Bearer ${token}` } };
}

const inYears = (y: number) => new Date(Date.now() + y * 365 * 86_400_000);

export async function makeVerifiedOrg(ownerId: string, type: OrgType, opts: { state?: string; city?: string; name?: string; verify?: boolean } = {}) {
  const name = opts.name ?? `${type} ${++n}`;
  const org = await prisma.organization.create({
    data: {
      type,
      legalName: `${name} Pvt Ltd`,
      displayName: name,
      slug: `${type.toLowerCase()}-${n}-${Date.now()}`,
      contactEmail: `org${n}@example.test`,
      contactPhone: '9876543210',
      addressLine: '1 Test Road',
      city: opts.city ?? 'Pune',
      state: opts.state ?? 'Maharashtra',
      pincode: '411001',
      latitude: 18.52,
      longitude: 73.85,
      verificationStatus: opts.verify === false ? 'DRAFT' : 'VERIFIED',
      members: { create: { userId: ownerId, role: 'OWNER' } },
    },
  });
  if (opts.verify !== false) {
    await prisma.credential.createMany({
      data: ORG_REQUIRED_CREDENTIALS[type].map((t) => ({ orgId: org.id, type: t, number: `T-${n}`, issuingAuthority: 'Test Authority', expiresAt: inYears(2), status: 'VERIFIED' as const })),
    });
  }
  return org;
}

export async function addMember(orgId: string, userId: string, role: 'OWNER' | 'ADMIN' | 'STAFF' | 'VIEWER') {
  return prisma.orgMembership.create({ data: { orgId, userId, role } });
}

export async function makeProfessional(orgId: string, role: StaffRole) {
  const p = await prisma.professional.create({ data: { orgId, fullName: `Dr Test ${++n}`, role, verificationStatus: 'VERIFIED', registrationNumber: `REG-${n}`, registrationCouncil: 'Test Council' } });
  await prisma.credential.createMany({
    data: professionalRequiredCredentials(role).map((t) => ({ orgId, professionalId: p.id, type: t, number: `P-${n}`, issuingAuthority: 'Council', expiresAt: inYears(2), status: 'VERIFIED' as const })),
  });
  return p;
}

export async function makeActiveResource(
  orgId: string,
  kind: ResourceKind,
  opts: {
    capacity?: number;
    attributes?: Record<string, unknown>;
    b2cEnabled?: boolean;
    ratePaise?: number;
    unit?: 'HOUR' | 'DAY' | 'MONTH' | 'PROCEDURE';
    advanceBps?: number;
    professionalId?: string;
    windowDays?: number;
  } = {},
) {
  const attributes = opts.attributes ?? {};
  const r = await prisma.resource.create({
    data: {
      orgId,
      kind,
      vertical: KIND_VERTICAL[kind],
      title: `${kind} listing ${++n}`,
      capacity: opts.capacity ?? 1,
      attributes: attributes as Prisma.InputJsonValue,
      b2cEnabled: opts.b2cEnabled ?? false,
      advanceBps: opts.advanceBps ?? 3000,
      professionalId: opts.professionalId,
      status: 'ACTIVE',
      specialties: ['General Surgery'],
      cancellationPolicy: DEFAULT_CANCELLATION_POLICIES.MODERATE as unknown as Prisma.InputJsonValue,
      pricing: { create: [{ unit: opts.unit ?? 'HOUR', ratePaise: opts.ratePaise ?? 1_000_000, minUnits: 1 }] },
      windows: { create: [{ startsAt: new Date(Date.now() - 86_400_000), endsAt: new Date(Date.now() + (opts.windowDays ?? 30) * 86_400_000) }] },
    },
    include: { pricing: true },
  });
  const docs = resourceRequiredCredentials(kind, attributes);
  if (docs.length) {
    await prisma.credential.createMany({ data: docs.map((t) => ({ orgId, resourceId: r.id, type: t, number: `R-${n}`, issuingAuthority: 'Test', expiresAt: inYears(1), status: 'VERIFIED' as const })) });
  }
  return r;
}

/** Hours from now as a Date, aligned to the hour. */
export function at(hoursFromNow: number) {
  const d = new Date(Date.now() + hoursFromNow * 3_600_000);
  d.setUTCMinutes(0, 0, 0);
  return d;
}

export const patient = {
  patientName: 'Asha Sample',
  ageYears: 54,
  sex: 'FEMALE' as const,
  clinicalSummary: 'Post-operative monitoring required (sample data).',
  treatingDoctor: 'Dr Sample',
  contactPhone: '9876543210',
};

/** Attests every checklist item belonging to `party` with a reference. */
export async function attestAll(app: INestApplication, auth: Record<string, string>, bookingId: string, party: 'REQUESTER' | 'PROVIDER') {
  const b = await request(app.getHttpServer()).get(`/api/bookings/${bookingId}`).set(auth).expect(200);
  const items = (b.body.checklist as Array<{ code: string; party: string }>)
    .filter((i) => i.party === party)
    .map((i) => ({ code: i.code, satisfied: true, reference: `REF-${i.code}` }));
  if (!items.length) return b;
  return request(app.getHttpServer()).post(`/api/bookings/${bookingId}/checklist`).set(auth).send({ items }).expect(200);
}
