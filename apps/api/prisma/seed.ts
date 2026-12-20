/**
 * Demo seed — ALL DATA IS FICTIONAL SAMPLE DATA (isDemo = true, names suffixed "(Sample)").
 * No real partner agreements, licences or medical credentials are represented.
 *
 * Bookings are created through the real services so ledger entries, invoices and audit trails are consistent.
 * Run: pnpm --filter @hnw/api db:seed   (refuses to run twice; use a fresh database to re-seed)
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { Prisma, PrismaClient, type OrgType, type ResourceKind } from '@prisma/client';
import {
  DEFAULT_CANCELLATION_POLICIES,
  KIND_VERTICAL,
  ORG_REQUIRED_CREDENTIALS,
  professionalRequiredCredentials,
  resourceRequiredCredentials,
  type StaffRole,
  type CredentialType,
} from '@hnw/validation';
import { AppModule } from '../src/app.module';
import { BookingsService } from '../src/bookings/bookings.service';
import { FinanceService } from '../src/finance/finance.service';
import type { AuthUser } from '../src/common/auth.decorators';
import { seedMembership } from './seed-membership';
import { seedOpd } from './seed-opd';
import { seedTele } from './seed-tele';
import { seedLabs } from './seed-labs';
import { seedSite } from './seed-site';
import { seedPractice } from './seed-practice';
import { seedPharmacy } from './seed-pharmacy';
import { seedMart } from './seed-mart';
import { seedRewards } from './seed-rewards';
import { seedCorporate } from './seed-corporate';
import { seedBlood } from './seed-blood';
import { seedBsquare } from './seed-bsquare';
import { seedWellness } from './seed-wellness';
import { seedWealth } from './seed-wealth';
import { seedKiosk } from './seed-kiosk';
import { seedStays } from './seed-stays';
import { seedAgents } from './seed-agents';
import { seedLegal } from './seed-legal';
import { seedMember } from './seed-member';

const BED_TITLES: Record<string, string> = { GENERAL_WARD: 'General ward', SEMI_PRIVATE: 'Semi-private', PRIVATE: 'Private room', ICU: 'ICU', HDU: 'HDU', NICU: 'NICU', PICU: 'PICU', ISOLATION: 'Isolation', DAYCARE: 'Day-care' };

export const DEMO_PASSWORD = 'HnwDemo@2026';
const DOMAIN = 'hnw-demo.example';
const prisma = new PrismaClient();

const CITIES = [
  { city: 'Pune', state: 'Maharashtra', pincode: '411001', lat: 18.5204, lng: 73.8567 },
  { city: 'Mumbai', state: 'Maharashtra', pincode: '400001', lat: 19.076, lng: 72.8777 },
  { city: 'Bengaluru', state: 'Karnataka', pincode: '560001', lat: 12.9716, lng: 77.5946 },
  { city: 'Hyderabad', state: 'Telangana', pincode: '500001', lat: 17.385, lng: 78.4867 },
  { city: 'Chennai', state: 'Tamil Nadu', pincode: '600001', lat: 13.0827, lng: 80.2707 },
  { city: 'New Delhi', state: 'Delhi', pincode: '110001', lat: 28.6139, lng: 77.209 },
  { city: 'Ahmedabad', state: 'Gujarat', pincode: '380001', lat: 23.0225, lng: 72.5714 },
  { city: 'Kolkata', state: 'West Bengal', pincode: '700001', lat: 22.5726, lng: 88.3639 },
  { city: 'Jaipur', state: 'Rajasthan', pincode: '302001', lat: 26.9124, lng: 75.7873 },
  { city: 'Kochi', state: 'Kerala', pincode: '682001', lat: 9.9312, lng: 76.2673 },
];
const FIRST = ['Aarav', 'Diya', 'Vihaan', 'Ananya', 'Arjun', 'Ishita', 'Kabir', 'Meera', 'Rohan', 'Saanvi', 'Aditya', 'Kavya', 'Reyansh', 'Nisha', 'Dev', 'Pooja', 'Siddharth', 'Riya', 'Karan', 'Tara'];
const LAST = ['Sharma', 'Iyer', 'Reddy', 'Patel', 'Nair', 'Gupta', 'Banerjee', 'Menon', 'Rao', 'Kulkarni', 'Singh', 'Das', 'Joshi', 'Pillai', 'Mehta'];
const SPECIALTIES = ['General Surgery', 'Orthopaedics', 'Cardiology', 'Neurosurgery', 'Obstetrics & Gynaecology', 'Urology', 'ENT', 'Ophthalmology', 'Oncology', 'Paediatrics', 'Critical Care', 'Radiology', 'Pathology', 'Anaesthesiology'];

let seq = 0;
const pick = <T,>(arr: T[], i: number) => arr[i % arr.length];
const years = (y: number) => new Date(Date.now() + y * 365 * 86_400_000);
const days = (d: number) => new Date(Date.now() + d * 86_400_000);
const hourAligned = (h: number) => {
  const d = new Date(Date.now() + h * 3_600_000);
  d.setUTCMinutes(0, 0, 0);
  return d;
};

async function user(email: string, name: string, hash: string, platformRole: 'MEMBER' | 'SUPPORT_AGENT' | 'PLATFORM_ADMIN' | 'SUPER_ADMIN' = 'MEMBER') {
  return prisma.user.create({ data: { email, name, passwordHash: hash, platformRole, isDemo: true, phone: `98${String(10_000_000 + ++seq).slice(-8)}` } });
}

async function verifiedCreds(orgId: string, types: CredentialType[], link: { professionalId?: string; resourceId?: string } = {}) {
  if (!types.length) return;
  await prisma.credential.createMany({
    data: types.map((type) => ({
      orgId,
      type,
      number: `SAMPLE-${type.slice(0, 6)}-${++seq}`,
      issuingAuthority: 'Sample Issuing Authority (demo)',
      issuedAt: days(-400),
      expiresAt: type === 'OT_STERILITY_REPORT' || type === 'INFECTION_CONTROL_AUDIT' ? days(80) : years(2),
      status: 'VERIFIED' as const,
      isDemo: true,
      documentRef: 'demo://sample-document.pdf',
      ...link,
    })),
  });
}

async function org(type: OrgType, name: string, i: number, ownerId: string, status: 'VERIFIED' | 'PENDING' = 'VERIFIED') {
  const c = pick(CITIES, i);
  const o = await prisma.organization.create({
    data: {
      type,
      legalName: `${name} Private Limited (Sample)`,
      displayName: `${name} (Sample)`,
      slug: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${c.city.toLowerCase().replace(/\s/g, '-')}-${i}`,
      gstin: `${String(27 + (i % 9)).padStart(2, '0')}ABCDE${String(1000 + i).slice(-4)}F1Z${i % 10}`,
      contactEmail: `ops.${type.toLowerCase()}${i}@${DOMAIN}`,
      contactPhone: '9876543210',
      addressLine: `${10 + i} Sample Health Avenue`,
      city: c.city,
      state: c.state,
      pincode: c.pincode,
      latitude: c.lat + ((i * 7) % 10) / 200,
      longitude: c.lng + ((i * 3) % 10) / 200,
      description: 'Fictional provider created for demonstration. Not a real organisation.',
      verificationStatus: status,
      verifiedAt: status === 'VERIFIED' ? days(-30) : null,
      isDemo: true,
      members: { create: { userId: ownerId, role: 'OWNER' } },
    },
  });
  if (status === 'VERIFIED') await verifiedCreds(o.id, ORG_REQUIRED_CREDENTIALS[type]);
  else
    await prisma.credential.createMany({
      data: ORG_REQUIRED_CREDENTIALS[type].map((t) => ({ orgId: o.id, type: t, number: `PENDING-${++seq}`, issuingAuthority: 'Sample Authority', expiresAt: years(1), status: 'PENDING' as const, isDemo: true })),
    });
  return o;
}

async function professional(orgId: string, role: StaffRole, i: number, specialty?: string, userId?: string) {
  const name = `${role === 'NURSE' || role === 'CAREGIVER' || role === 'PHYSIOTHERAPIST' ? '' : 'Dr '}${pick(FIRST, i * 3 + 1)} ${pick(LAST, i * 5 + 2)} (Sample)`;
  const p = await prisma.professional.create({
    data: {
      orgId,
      userId,
      fullName: name,
      role,
      specialty,
      qualifications: role === 'SURGEON' ? 'MBBS, MS (sample)' : role === 'NURSE' ? 'B.Sc Nursing (sample)' : role === 'ANAESTHESIOLOGIST' ? 'MBBS, MD Anaesthesia (sample)' : 'Sample qualification',
      registrationCouncil: role === 'NURSE' ? 'Sample State Nursing Council' : 'Sample State Medical Council',
      registrationNumber: `SAMPLE-REG-${10_000 + i}`,
      yearsExperience: 4 + (i % 18),
      languages: ['English', 'Hindi', pick(['Marathi', 'Kannada', 'Tamil', 'Telugu', 'Bengali', 'Malayalam'], i)],
      bio: 'Fictional professional profile for demonstration purposes.',
      verificationStatus: 'VERIFIED',
      isDemo: true,
    },
  });
  await verifiedCreds(orgId, professionalRequiredCredentials(role), { professionalId: p.id });
  return p;
}

interface ResOpts {
  title: string;
  description: string;
  capacity?: number;
  attributes?: Record<string, unknown>;
  specialties?: string[];
  b2cEnabled?: boolean;
  advanceBps?: number;
  policy?: keyof typeof DEFAULT_CANCELLATION_POLICIES;
  pricing: Array<{ unit: 'HOUR' | 'DAY' | 'MONTH' | 'PROCEDURE'; ratePaise: number; minUnits?: number; gstRateBps?: number; procedureName?: string }>;
  professionalId?: string;
  windows: 'continuous' | { start: string; end: string };
  status?: 'ACTIVE' | 'PENDING_REVIEW';
}

const IST_OFFSET_MS = 330 * 60_000;
/** IST HH:mm on IST-day offset d (0 = today in India) → UTC Date. */
function ist(d: number, hhmm: string) {
  const base = new Date(Date.now() + IST_OFFSET_MS + d * 86_400_000);
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate(), h, m) - IST_OFFSET_MS);
}

/** First whole-hour start ≥ now + minAheadH whose IST time keeps [start, start+dur] inside [open, close). */
function slot(minAheadH: number, durH: number, open = 8, close = 20) {
  const t = new Date(Date.now() + minAheadH * 3_600_000);
  t.setUTCMinutes(30, 0, 0); // IST is UTC+5:30 → :30 UTC is a whole IST hour
  if (t.getTime() < Date.now() + minAheadH * 3_600_000) t.setTime(t.getTime() + 3_600_000);
  for (let i = 0; i < 72; i++) {
    const istHour = new Date(t.getTime() + IST_OFFSET_MS).getUTCHours();
    if (istHour >= open && istHour + durH <= close) return { startsAt: new Date(t), endsAt: new Date(t.getTime() + durH * 3_600_000) };
    t.setTime(t.getTime() + 3_600_000);
  }
  throw new Error('no slot');
}

async function resource(orgId: string, kind: ResourceKind, o: ResOpts) {
  const r = await prisma.resource.create({
    data: {
      orgId,
      kind,
      vertical: KIND_VERTICAL[kind],
      title: o.title,
      description: o.description,
      capacity: o.capacity ?? 1,
      attributes: (o.attributes ?? {}) as Prisma.InputJsonValue,
      specialties: o.specialties ?? [],
      b2cEnabled: o.b2cEnabled ?? false,
      advanceBps: o.advanceBps ?? 3000,
      cancellationPolicy: DEFAULT_CANCELLATION_POLICIES[o.policy ?? 'MODERATE'] as unknown as Prisma.InputJsonValue,
      professionalId: o.professionalId,
      status: o.status ?? 'ACTIVE',
      isDemo: true,
      pricing: { create: o.pricing.map((p) => ({ minUnits: 1, gstRateBps: 0, ...p })) },
    },
  });
  await verifiedCreds(orgId, resourceRequiredCredentials(kind, (o.attributes ?? {}) as never), { resourceId: r.id });
  if (o.windows === 'continuous') {
    await prisma.availabilityWindow.create({ data: { resourceId: r.id, startsAt: days(-1), endsAt: days(75) } });
  } else {
    const w = o.windows;
    await prisma.availabilityWindow.createMany({ data: Array.from({ length: 60 }, (_, d) => ({ resourceId: r.id, startsAt: ist(d, w.start), endsAt: ist(d, w.end) })) });
  }
  return r;
}

async function authUser(userId: string): Promise<AuthUser> {
  const u = await prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { memberships: { include: { org: true } } } });
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    platformRole: u.platformRole,
    sessionId: 'seed',
    memberships: u.memberships.map((m) => ({ orgId: m.orgId, role: m.role, orgType: m.org.type, orgName: m.org.displayName })),
  };
}

async function main() {
  const log = new Logger('Seed');
  if (await prisma.user.findUnique({ where: { email: `admin@${DOMAIN}` } })) {
    log.warn('Marketplace demo data already present — skipping it. Seeding membership data if missing.');
    console.log('Membership seed:', JSON.stringify(await seedMembership(prisma)));
    console.log('OPD seed:', JSON.stringify(await seedOpd(prisma)));
    console.log('Telemedicine seed:', JSON.stringify(await seedTele(prisma)));
    console.log('Diagnostics seed:', JSON.stringify(await seedLabs(prisma)));
    console.log('Member account seed:', JSON.stringify(await seedMember(prisma)));
    console.log('Website seed:', JSON.stringify(await seedSite(prisma)));
    console.log('Practice seed:', JSON.stringify(await seedPractice(prisma)));
    console.log('Pharmacy seed:', JSON.stringify(await seedPharmacy(prisma)));
    console.log('HNWmart seed:', JSON.stringify(await seedMart(prisma)));
    console.log('Rewards seed:', JSON.stringify(await seedRewards(prisma)));
    console.log('Corporate seed:', JSON.stringify(await seedCorporate(prisma)));
    console.log('Blood bank seed:', JSON.stringify(await seedBlood(prisma)));
    console.log('BSquare seed:', JSON.stringify(await seedBsquare(prisma)));
    console.log('Wellness & community seed:', JSON.stringify(await seedWellness(prisma)));
    console.log('Wealth seed:', JSON.stringify(await seedWealth(prisma)));
    console.log('Kiosk seed:', JSON.stringify(await seedKiosk(prisma)));
    console.log('Hospital stays seed:', JSON.stringify(await seedStays(prisma)));
    console.log('Legal seed:', JSON.stringify(await seedLegal(prisma)));
    console.log('Sales partner seed:', JSON.stringify(await seedAgents(prisma)));
    return;
  }
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);

  // ---- platform users
  const superAdmin = await user(`superadmin@${DOMAIN}`, 'Super Admin (Sample)', hash, 'SUPER_ADMIN');
  const admin = await user(`admin@${DOMAIN}`, 'Platform Admin (Sample)', hash, 'PLATFORM_ADMIN');
  await user(`support@${DOMAIN}`, 'Support Agent (Sample)', hash, 'SUPPORT_AGENT');
  void superAdmin;
  const members = [];
  for (let i = 0; i < 100; i++) {
    members.push(await user(i === 0 ? `member@${DOMAIN}` : `member${i}@${DOMAIN}`, `${pick(FIRST, i)} ${pick(LAST, i * 7)} (Sample)`, hash));
  }

  // ---- providers
  type Party = { org: Awaited<ReturnType<typeof org>>; owner: Awaited<ReturnType<typeof user>> };
  const hospitals: Party[] = [];
  const HOSP = ['Sahyadri Sample Hospital', 'Lakeview Sample Medical Centre', 'Garden City Sample Hospital', 'Deccan Sample Multispeciality', 'Marina Sample Health', 'Capital Sample Institute', 'Sabarmati Sample Hospital', 'Hooghly Sample Care', 'Pink City Sample Hospital', 'Backwaters Sample Medical'];
  for (let i = 0; i < 10; i++) {
    const owner = await user(i === 0 ? `hospital@${DOMAIN}` : `hospital${i}@${DOMAIN}`, `Hospital Admin ${i + 1} (Sample)`, hash);
    const h = await org('HOSPITAL', HOSP[i], i, owner.id);
    hospitals.push({ org: h, owner });
    const spec = [pick(SPECIALTIES, i), pick(SPECIALTIES, i + 3)];
    await resource(h.id, 'OT_SUITE', {
      title: `Modular OT ${i % 3 + 1} — ${spec[0]}`,
      description: 'Laminar-flow modular theatre with HEPA filtration, anaesthesia workstation and C-arm on request. Visiting surgical teams must be credentialed by the hospital.',
      attributes: { otClass: i % 2 ? 'MODULAR' : 'MAJOR', laminarFlow: true, hasCArm: i % 3 === 0 },
      specialties: spec,
      policy: 'STRICT',
      pricing: [
        { unit: 'HOUR', ratePaise: (12_000 + i * 900) * 100, minUnits: 2 },
        { unit: 'PROCEDURE', ratePaise: (55_000 + i * 2_500) * 100, procedureName: 'Package: up to 4h incl. standard consumables' },
      ],
      windows: { start: '08:00', end: '20:00' },
    });
    if (i < 4) {
      await resource(h.id, 'OT_SUITE', {
        title: 'Day-care Minor OT',
        description: 'Minor procedures theatre for day-care surgery.',
        attributes: { otClass: 'DAYCARE' },
        specialties: ['General Surgery', 'ENT', 'Ophthalmology'],
        pricing: [{ unit: 'HOUR', ratePaise: 5_000 * 100, minUnits: 1 }],
        windows: { start: '07:00', end: '19:00' },
      });
    }
    const beds = [
      { bedType: 'ICU', cap: 8 + (i % 4) * 2, rate: 18_000, b2c: true, ventilatorSupported: true },
      { bedType: 'PRIVATE', cap: 20 + i * 2, rate: 6_500, b2c: true },
      { bedType: 'GENERAL_WARD', cap: 40 + i * 3, rate: 2_200, b2c: true },
    ];
    if (i % 3 === 0) beds.push({ bedType: 'NICU', cap: 6, rate: 15_000, b2c: false });
    for (const b of beds) {
      const r = await resource(h.id, 'BED_POOL', {
        title: `${BED_TITLES[b.bedType] ?? b.bedType} beds`,
        description: 'Bed capacity open to hospital-to-hospital transfers and eligible member admission requests. Availability is indicative until verified by the hospital.',
        capacity: b.cap,
        attributes: { bedType: b.bedType, ventilatorSupported: !!b.ventilatorSupported },
        specialties: b.bedType === 'ICU' ? ['Critical Care'] : [],
        b2cEnabled: b.b2c,
        advanceBps: 2500,
        policy: 'FLEXIBLE',
        pricing: [{ unit: 'DAY', ratePaise: b.rate * 100 }],
        windows: 'continuous',
      });
      const avail = Math.max(0, Math.round(b.cap * (0.15 + ((i * 13) % 50) / 100)));
      await prisma.resource.update({ where: { id: r.id }, data: { censusAvailable: avail, censusUpdatedAt: new Date(Date.now() - ((i * 37) % 300) * 60_000) } });
      await prisma.censusUpdate.create({ data: { resourceId: r.id, availableUnits: avail, updatedById: owner.id, note: 'Sample census' } });
    }
    if (i % 2 === 0) {
      await resource(h.id, 'EQUIPMENT_TIME', {
        title: i % 4 === 0 ? '3T MRI scanner time' : '128-slice CT scanner time',
        description: 'Block booking of scanner time for partner hospitals. Requester supplies reporting radiologist; studies against valid clinical orders only.',
        attributes: { equipmentClass: i % 4 === 0 ? 'IMAGING_NON_RADIATION' : 'IMAGING_RADIATION', equipmentModel: 'Sample model' },
        specialties: ['Radiology'],
        pricing: [{ unit: 'HOUR', ratePaise: (i % 4 === 0 ? 14_000 : 9_000) * 100, minUnits: 2 }],
        windows: { start: '06:00', end: '22:00' },
      });
    }
    // two staff doctors on hospital roster
    for (let k = 0; k < 1; k++) {
      const p = await professional(h.id, i % 2 ? 'ANAESTHESIOLOGIST' : 'INTENSIVIST', i * 10 + k, i % 2 ? 'Anaesthesiology' : 'Critical Care');
      await resource(h.id, 'STAFF_PROFESSIONAL', {
        title: `${p.fullName} — ${p.specialty} (locum)`,
        description: 'Locum cover available for partner hospitals.',
        professionalId: p.id,
        attributes: { staffRole: p.role },
        specialties: [p.specialty!],
        pricing: [{ unit: 'HOUR', ratePaise: 3_500 * 100, minUnits: 4 }, { unit: 'DAY', ratePaise: 22_000 * 100 }],
        windows: { start: '08:00', end: '23:00' },
      });
    }
  }

  const labs: Party[] = [];
  for (let i = 0; i < 10; i++) {
    const owner = await user(i === 0 ? `lab@${DOMAIN}` : `lab${i}@${DOMAIN}`, `Lab Manager ${i + 1} (Sample)`, hash);
    const l = await org('DIAGNOSTIC_LAB', `${pick(['Precision', 'Clarity', 'Accurate', 'Insight', 'Vital'], i)} Diagnostics ${i + 1}`, i + 3, owner.id);
    labs.push({ org: l, owner });
    await resource(l.id, 'LAB_TEST_CAPACITY', {
      title: 'Clinical pathology & biochemistry panel capacity',
      description: 'Outsourced testing capacity for hospitals and member bookings. Home sample collection available within city limits.',
      capacity: 40,
      attributes: { tests: ['CBC', 'LFT', 'KFT', 'Lipid profile', 'HbA1c', 'Thyroid profile'], turnaroundHours: 24, homeCollection: true, equipmentClass: 'LAB_ANALYSER' },
      specialties: ['Pathology'],
      b2cEnabled: true,
      advanceBps: 10_000,
      policy: 'FLEXIBLE',
      pricing: [{ unit: 'PROCEDURE', ratePaise: (450 + i * 25) * 100, procedureName: 'Per test (average)' }],
      windows: { start: '07:00', end: '19:00' },
    });
    if (i % 2 === 1) {
      await resource(l.id, 'EQUIPMENT_TIME', {
        title: i % 4 === 1 ? 'Ultrasound / Doppler slot block' : 'Digital X-ray time',
        description: 'Imaging capacity for partner facilities under the lab\'s registrations.',
        attributes: { equipmentClass: i % 4 === 1 ? 'ULTRASOUND' : 'IMAGING_RADIATION' },
        specialties: ['Radiology'],
        pricing: [{ unit: 'HOUR', ratePaise: 2_500 * 100, minUnits: 1 }],
        windows: { start: '08:00', end: '20:00' },
      });
    }
  }

  const equipmentOwners: Party[] = [];
  for (let i = 0; i < 4; i++) {
    const owner = await user(i === 0 ? `equipment@${DOMAIN}` : `equipment${i}@${DOMAIN}`, `Equipment Partner ${i + 1} (Sample)`, hash);
    const e = await org('EQUIPMENT_OWNER', `${pick(['MedRent', 'CareKit', 'BioEquip', 'HealthHire'], i)} Equipment`, i + 1, owner.id);
    equipmentOwners.push({ org: e, owner });
    await resource(e.id, 'EQUIPMENT_RENTAL', {
      title: 'Oxygen concentrator (5 L/min) — home use',
      description: 'Home-care oxygen concentrator, delivered sanitised with installation and usage demo. Prescription required.',
      capacity: 25,
      attributes: { equipmentClass: 'HOME_CARE', equipmentModel: 'Sample 5L' },
      b2cEnabled: true,
      advanceBps: 5000,
      policy: 'FLEXIBLE',
      pricing: [{ unit: 'DAY', ratePaise: 450 * 100, gstRateBps: 1200 }, { unit: 'MONTH', ratePaise: 9_000 * 100, gstRateBps: 1200 }],
      windows: 'continuous',
    });
    await resource(e.id, 'EQUIPMENT_RENTAL', {
      title: 'ICU ventilator rental (B2B)',
      description: 'Invasive / non-invasive ventilator for surge capacity at partner hospitals. Biomedical engineer support included.',
      capacity: 6,
      attributes: { equipmentClass: 'CRITICAL_CARE' },
      specialties: ['Critical Care'],
      pricing: [{ unit: 'DAY', ratePaise: 3_200 * 100, gstRateBps: 1200 }, { unit: 'MONTH', ratePaise: 72_000 * 100, gstRateBps: 1200 }],
      windows: 'continuous',
    });
  }

  const agencies: Party[] = [];
  const AG_ROLES: StaffRole[] = ['SURGEON', 'ANAESTHESIOLOGIST', 'NURSE', 'NURSE', 'PHYSIOTHERAPIST', 'PHYSICIAN', 'OT_TECHNICIAN', 'CAREGIVER'];
  let doctorCount = 10; // hospital roster doctors
  for (let i = 0; i < 3; i++) {
    const owner = await user(i === 0 ? `agency@${DOMAIN}` : `agency${i}@${DOMAIN}`, `Staffing Coordinator ${i + 1} (Sample)`, hash);
    const a = await org('STAFFING_AGENCY', `${pick(['CareForce', 'MediStaff', 'ShiftCare'], i)} Healthcare Staffing`, i + 2, owner.id);
    agencies.push({ org: a, owner });
    for (let k = 0; k < AG_ROLES.length; k++) {
      const role = AG_ROLES[k];
      const spec = role === 'SURGEON' ? pick(SPECIALTIES, i + k) : role === 'ANAESTHESIOLOGIST' ? 'Anaesthesiology' : role === 'PHYSICIAN' ? 'Internal Medicine' : undefined;
      const p = await professional(a.id, role, 100 + i * 10 + k, spec);
      if (['SURGEON', 'ANAESTHESIOLOGIST', 'PHYSICIAN'].includes(role)) doctorCount++;
      const homeCare = ['NURSE', 'PHYSIOTHERAPIST', 'CAREGIVER'].includes(role);
      await resource(a.id, 'STAFF_PROFESSIONAL', {
        title: `${p.fullName} — ${role.replace('_', ' ').toLowerCase()}${spec ? `, ${spec}` : ''}`,
        description: homeCare ? 'Available for hospital shifts and home-care visits.' : 'Available for locum, visiting and short-term engagements at partner hospitals.',
        professionalId: p.id,
        attributes: { staffRole: role },
        specialties: spec ? [spec] : [],
        b2cEnabled: homeCare && k !== 3,
        policy: 'MODERATE',
        pricing: homeCare
          ? [{ unit: 'DAY', ratePaise: (role === 'CAREGIVER' ? 1_200 : 2_000) * 100 }, { unit: 'MONTH', ratePaise: (role === 'CAREGIVER' ? 28_000 : 48_000) * 100 }]
          : [{ unit: 'HOUR', ratePaise: (role === 'SURGEON' ? 6_000 : 3_000) * 100, minUnits: 2 }, { unit: 'DAY', ratePaise: (role === 'SURGEON' ? 40_000 : 20_000) * 100 }],
        windows: { start: '07:00', end: '22:00' },
      });
    }
  }

  // Independent doctors (doctor practices) — bring total doctors to 25
  const doctors = [];
  for (let i = 0; doctorCount < 25; i++, doctorCount++) {
    const u = await user(i === 0 ? `doctor@${DOMAIN}` : `doctor${i}@${DOMAIN}`, `Dr ${pick(FIRST, i + 4)} ${pick(LAST, i + 9)} (Sample)`, hash);
    const practice = await org('DOCTOR_PRACTICE', `Dr ${pick(FIRST, i + 4)} ${pick(LAST, i + 9)} Practice`, i + 5, u.id);
    const role: StaffRole = pick(['SURGEON', 'SURGEON', 'ANAESTHESIOLOGIST', 'RADIOLOGIST', 'INTENSIVIST'] as StaffRole[], i);
    const spec = role === 'SURGEON' ? pick(SPECIALTIES, i + 1) : role === 'RADIOLOGIST' ? 'Radiology' : role === 'INTENSIVIST' ? 'Critical Care' : 'Anaesthesiology';
    const p = await professional(practice.id, role, 200 + i, spec, u.id);
    doctors.push({ org: practice, owner: u, professional: p });
    await resource(practice.id, 'STAFF_PROFESSIONAL', {
      title: `${p.fullName} — visiting ${spec}`,
      description: 'Independent consultant available for visiting sessions, locum and elective lists at credentialed hospitals.',
      professionalId: p.id,
      attributes: { staffRole: role },
      specialties: [spec],
      pricing: [{ unit: 'HOUR', ratePaise: (5_000 + (i % 5) * 1_000) * 100, minUnits: 2 }, { unit: 'PROCEDURE', ratePaise: 35_000 * 100, procedureName: 'Per elective procedure' }],
      windows: { start: '09:00', end: '21:00' },
    });
  }

  // ---- items waiting in admin queues
  const pendingOwner = await user(`pending.hospital@${DOMAIN}`, 'Pending Hospital Admin (Sample)', hash);
  const pendingHosp = await org('HOSPITAL', 'Riverside Sample Hospital', 4, pendingOwner.id, 'PENDING');
  void pendingHosp;
  await resource(labs[0].org.id, 'LAB_TEST_CAPACITY', {
    title: 'Molecular diagnostics (RT-PCR) capacity',
    description: 'Awaiting HNW listing review.',
    capacity: 20,
    attributes: { tests: ['RT-PCR panel'], turnaroundHours: 12 },
    specialties: ['Pathology'],
    pricing: [{ unit: 'PROCEDURE', ratePaise: 1_800 * 100 }],
    windows: { start: '08:00', end: '18:00' },
    status: 'PENDING_REVIEW',
  });

  // ---- sample bookings through the real services
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const bookings = app.get(BookingsService);
  const finance = app.get(FinanceService);
  const adminU = await authUser(admin.id);

  const firstRes = (orgId: string, kind: ResourceKind, extra: Prisma.ResourceWhereInput = {}) =>
    prisma.resource.findFirstOrThrow({ where: { orgId, kind, status: 'ACTIVE', ...extra }, include: { pricing: true } });

  async function attest(u: AuthUser, bookingId: string, party: 'REQUESTER' | 'PROVIDER') {
    const items = await prisma.bookingChecklistItem.findMany({ where: { bookingId, party } });
    if (items.length) await bookings.attest(u, bookingId, items.map((i) => ({ code: i.code, satisfied: true, reference: `SAMPLE-REF-${i.code.slice(0, 10)}` })));
  }

  async function b2bOt(provIdx: number, reqIdx: number, startH: number, stage: 'REQUESTED' | 'CONTRACT_PENDING' | 'CONFIRMED' | 'COMPLETED' | 'SETTLED' | 'CANCELLED') {
    const prov = hospitals[provIdx];
    const req = hospitals[reqIdx];
    const ot = await firstRes(prov.org.id, 'OT_SUITE');
    const reqU = await authUser(req.owner.id);
    const provU = await authUser(prov.owner.id);
    const b = await bookings.create(reqU, {
      resourceId: ot.id,
      pricingPlanId: ot.pricing.find((p) => p.unit === 'HOUR')!.id,
      requesterType: 'ORGANIZATION',
      requesterOrgId: req.org.id,
      ...slot(startH, 3),
      quantity: 1,
      urgency: 'ROUTINE',
      purpose: 'Elective procedure list for visiting surgical team (sample)',
      acknowledgedNotices: true,
    });
    if (stage === 'REQUESTED') return b;
    await attest(reqU, b.id, 'REQUESTER');
    await attest(provU, b.id, 'PROVIDER');
    await bookings.approve(provU, b.id);
    if (stage === 'CONTRACT_PENDING') return b;
    await bookings.acceptContract(provU, b.id);
    await bookings.acceptContract(reqU, b.id);
    await bookings.pay(reqU, b.id, 'ADVANCE', `seed-adv-${b.id}`);
    if (stage === 'CANCELLED') return bookings.cancel(reqU, b.id, 'Patient postponed surgery (sample)');
    if (stage === 'CONFIRMED') return b;
    await bookings.start(provU, b.id);
    await bookings.complete(provU, b.id, 'Completed (sample)');
    await bookings.pay(reqU, b.id, 'BALANCE', `seed-bal-${b.id}`);
    await bookings.rate(reqU, b.id, { overall: 4 + (provIdx % 2), quality: 5, punctuality: 4, compliance: 5, communication: 4, comment: 'Well-prepared theatre and responsive OT team (sample review).' });
    if (stage === 'SETTLED') await finance.settle(adminU, b.id);
    return b;
  }

  await b2bOt(0, 1, 30, 'REQUESTED');
  await b2bOt(0, 2, 54, 'CONTRACT_PENDING');
  await b2bOt(0, 3, 78, 'CONFIRMED');
  await b2bOt(0, 4, 0.5, 'SETTLED');
  await b2bOt(1, 0, 0.5, 'SETTLED');
  await b2bOt(2, 0, 0.5, 'COMPLETED');
  await b2bOt(3, 5, 120, 'CANCELLED');
  await b2bOt(4, 6, 0.5, 'SETTLED');

  // Emergency ICU bed request (B2B) awaiting hospital verification
  {
    const prov = hospitals[0];
    const req = hospitals[1];
    const icu = await firstRes(prov.org.id, 'BED_POOL', { attributes: { path: ['bedType'], equals: 'ICU' } });
    await bookings.create(await authUser(req.owner.id), {
      resourceId: icu.id,
      pricingPlanId: icu.pricing[0].id,
      requesterType: 'ORGANIZATION',
      requesterOrgId: req.org.id,
      startsAt: hourAligned(2),
      endsAt: hourAligned(2 + 72),
      quantity: 1,
      urgency: 'EMERGENCY',
      purpose: 'Step-up to ICU with ventilator support; referring hospital at capacity (sample)',
      patient: { patientName: 'Sample Patient A', ageYears: 63, sex: 'MALE', clinicalSummary: 'Fictional summary for demonstration only.', treatingDoctor: 'Dr Sample Referrer', contactPhone: '9876543210' },
      acknowledgedNotices: true,
    });
  }

  // Member (B2C) bookings
  {
    const memberU = await authUser(members[0].id);
    const prov = hospitals[0];
    const provU = await authUser(prov.owner.id);
    const priv = await firstRes(prov.org.id, 'BED_POOL', { attributes: { path: ['bedType'], equals: 'PRIVATE' } });
    const bed = await bookings.create(memberU, {
      resourceId: priv.id,
      pricingPlanId: priv.pricing[0].id,
      requesterType: 'MEMBER',
      startsAt: hourAligned(26),
      endsAt: hourAligned(26 + 72),
      quantity: 1,
      urgency: 'ROUTINE',
      purpose: 'Planned admission advised by treating physician (sample)',
      patient: { patientName: 'Sample Member Parent', ageYears: 71, sex: 'FEMALE', clinicalSummary: 'Fictional — elective admission for observation.', treatingDoctor: 'Dr Sample GP', contactPhone: '9876543210' },
      acknowledgedNotices: true,
    });
    await attest(memberU, bed.id, 'REQUESTER');
    await bookings.verifyBed(provU, bed.id);
    await attest(provU, bed.id, 'PROVIDER');
    await bookings.approve(provU, bed.id);

    const lab = labs[0];
    const labU = await authUser(lab.owner.id);
    const panel = await firstRes(lab.org.id, 'LAB_TEST_CAPACITY');
    const lb = await bookings.create(memberU, {
      resourceId: panel.id,
      pricingPlanId: panel.pricing[0].id,
      requesterType: 'MEMBER',
      ...slot(0.5, 1, 8, 18),
      quantity: 1,
      procedureCount: 4,
      urgency: 'ROUTINE',
      purpose: 'Annual health check panel (sample)',
      patient: { patientName: 'Sample Member', ageYears: 38, sex: 'MALE', clinicalSummary: 'Routine screening ordered by family physician (sample).', treatingDoctor: 'Dr Sample GP', contactPhone: '9876543210' },
      acknowledgedNotices: true,
    });
    await attest(memberU, lb.id, 'REQUESTER');
    await attest(labU, lb.id, 'PROVIDER');
    await bookings.approve(labU, lb.id);
    await bookings.acceptContract(memberU, lb.id);
    await bookings.acceptContract(labU, lb.id);
    await bookings.pay(memberU, lb.id, 'ADVANCE', `seed-lab-${lb.id}`);
    await bookings.start(labU, lb.id);
    await bookings.complete(labU, lb.id);
    await bookings.rate(memberU, lb.id, { overall: 5, quality: 5, punctuality: 5, compliance: 5, communication: 5, comment: 'Smooth home collection (sample review).' });
    await bookings.openDispute(memberU, lb.id, { reason: 'BILLING', description: 'Charged for four tests but one report is missing (sample dispute).', claimedPaise: 50_000 });

    const eq = equipmentOwners[0];
    const conc = await firstRes(eq.org.id, 'EQUIPMENT_RENTAL', { b2cEnabled: true });
    await bookings.create(await authUser(members[1].id), {
      resourceId: conc.id,
      pricingPlanId: conc.pricing.find((p) => p.unit === 'DAY')!.id,
      requesterType: 'MEMBER',
      startsAt: hourAligned(20),
      endsAt: hourAligned(20 + 24 * 14),
      quantity: 1,
      urgency: 'URGENT',
      purpose: 'Home oxygen therapy after discharge as prescribed (sample)',
      patient: { patientName: 'Sample Member Two', ageYears: 66, sex: 'MALE', clinicalSummary: 'Fictional — oxygen 2 L/min as prescribed.', treatingDoctor: 'Dr Sample Pulmonologist', contactPhone: '9876543210' },
      acknowledgedNotices: true,
    });
  }

  // Staffing: hospital hires agency surgeon
  {
    const ag = agencies[0];
    const surgeonRes = await firstRes(ag.org.id, 'STAFF_PROFESSIONAL', { attributes: { path: ['staffRole'], equals: 'SURGEON' } });
    const reqU = await authUser(hospitals[2].owner.id);
    await bookings.create(reqU, {
      resourceId: surgeonRes.id,
      pricingPlanId: surgeonRes.pricing.find((p) => p.unit === 'DAY')!.id,
      requesterType: 'ORGANIZATION',
      requesterOrgId: hospitals[2].org.id,
      ...slot(30, 12, 8, 21),
      quantity: 1,
      urgency: 'ROUTINE',
      purpose: 'Locum consultant cover for weekend elective list (sample)',
      acknowledgedNotices: true,
    });
  }

  await app.close();
  await seedMembership(prisma);
  await seedOpd(prisma);
  await seedTele(prisma);
  await seedLabs(prisma);
  await seedMember(prisma);
  await seedSite(prisma);
  await seedPractice(prisma);
  await seedPharmacy(prisma);
  await seedMart(prisma);
  await seedRewards(prisma);
  await seedCorporate(prisma);
  await seedBlood(prisma);
  await seedBsquare(prisma);
  await seedWellness(prisma);
  await seedWealth(prisma);
  await seedKiosk(prisma);
  await seedStays(prisma);
  await seedLegal(prisma);
  await seedAgents(prisma);
  const counts = {
    users: await prisma.user.count(),
    organizations: await prisma.organization.count(),
    professionals: await prisma.professional.count(),
    resources: await prisma.resource.count(),
    bookings: await prisma.booking.count(),
  };
  console.log(`Seed complete: ${JSON.stringify(counts)}. Demo password for all accounts: ${DEMO_PASSWORD}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
