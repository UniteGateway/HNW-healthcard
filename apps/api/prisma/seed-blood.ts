/**
 * Blood bank sample data (Modules 09 and 20). Every centre, donor, unit and request is fictional and marked isDemo.
 */
import type { BloodComponent, BloodGroup, PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { unitExpiry } from '@hnw/validation';
import { encryptJson } from '../src/common/crypto';

const DOMAIN = 'hnw-demo.example';
const DAY = 86_400_000;
const GROUPS: BloodGroup[] = ['O_POS', 'B_POS', 'A_POS', 'AB_POS', 'O_NEG', 'B_NEG', 'A_NEG', 'AB_NEG'];
/** Rough Indian distribution, used to size sample stock. */
const SHARE: Record<BloodGroup, number> = { O_POS: 0.36, B_POS: 0.31, A_POS: 0.21, AB_POS: 0.07, O_NEG: 0.02, B_NEG: 0.015, A_NEG: 0.01, AB_NEG: 0.005 };
const ABBR: Record<BloodComponent, string> = { WHOLE_BLOOD: 'WB', PRBC: 'RC', FFP: 'FP', PLATELETS: 'PL', CRYO: 'CR' };
const ML: Record<BloodComponent, number> = { WHOLE_BLOOD: 350, PRBC: 280, FFP: 220, PLATELETS: 60, CRYO: 20 };

const BANKS = [
  { name: 'Pune Lifeline Blood Centre (Sample)', city: 'Pune', state: 'Maharashtra', pincode: '411004', area: 'Deccan Gymkhana', category: 'CHARITABLE', open24x7: true, apheresis: true, size: 60, status: 'VERIFIED' },
  { name: 'Shivajinagar District Blood Centre (Sample)', city: 'Pune', state: 'Maharashtra', pincode: '411005', area: 'Shivajinagar', category: 'GOVERNMENT', open24x7: false, apheresis: false, size: 35, status: 'VERIFIED' },
  { name: 'Konkan Coast Blood Centre (Sample)', city: 'Mumbai', state: 'Maharashtra', pincode: '400012', area: 'Parel', category: 'PRIVATE', open24x7: true, apheresis: true, size: 50, status: 'VERIFIED' },
  { name: 'Charminar Voluntary Blood Centre (Sample)', city: 'Hyderabad', state: 'Telangana', pincode: '500002', area: 'Afzal Gunj', category: 'CHARITABLE', open24x7: false, apheresis: false, size: 30, status: 'VERIFIED' },
  { name: 'Deccan Plateau Blood Centre (Sample)', city: 'Bengaluru', state: 'Karnataka', pincode: '560027', area: 'Wilson Garden', category: 'PRIVATE', open24x7: false, apheresis: false, size: 0, status: 'PENDING' },
] as const;

export async function seedBlood(prisma: PrismaClient) {
  if (await prisma.organization.count({ where: { type: 'BLOOD_BANK' } })) return { skipped: true };
  const now = new Date();
  const hash = await bcrypt.hash('HnwDemo@2026', 10);
  const orgs: Array<{ id: string; city: string; name: string }> = [];

  for (const [i, b] of BANKS.entries()) {
    const email = i === 0 ? `bloodbank@${DOMAIN}` : `bloodbank${i + 1}@${DOMAIN}`;
    const owner = await prisma.user.upsert({ where: { email }, create: { email, name: i === 0 ? 'Dr Smita Kale (Sample)' : `Blood Centre Officer ${i + 1} (Sample)`, passwordHash: hash, phone: `98201${String(20000 + i).slice(-5)}`, city: b.city, isDemo: true }, update: {} });
    const verified = b.status === 'VERIFIED';
    const org = await prisma.organization.create({
      data: {
        type: 'BLOOD_BANK', legalName: `${b.name.replace(' (Sample)', '')} Trust (fictional)`, displayName: b.name, slug: b.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, ''),
        contactEmail: email, contactPhone: `020${String(42000000 + i * 1111)}`.slice(0, 10), addressLine: `${3 + i}, ${b.area}`, city: b.city, state: b.state, pincode: b.pincode,
        verificationStatus: b.status, verifiedAt: verified ? new Date(now.getTime() - 120 * DAY) : null, platformFeeBps: 0, isDemo: true,
        description: `Licensed blood centre in ${b.area}, ${b.city}. Voluntary, unpaid donation only. Sample listing.`,
        members: { create: { userId: owner.id, role: 'OWNER' } },
        bloodBankProfile: {
          create: {
            category: b.category, open24x7: b.open24x7, hours: b.open24x7 ? 'Issue 24 hours · donation 8 am – 8 pm' : 'Mon–Sat 9 am – 5 pm', helpline: `020-4${String(2000000 + i * 1111)}`.slice(0, 12),
            componentSeparation: true, apheresis: b.apheresis, slotMinutes: 30, donorsPerSlot: 4, openHour: b.open24x7 ? 8 : 9, closeHour: b.open24x7 ? 20 : 17,
            processingChargesPaise: b.category === 'GOVERNMENT' ? { WHOLE_BLOOD: 0, PRBC: 0, FFP: 0, PLATELETS: 0, CRYO: 0 } : { WHOLE_BLOOD: 145000, PRBC: 145000, FFP: 40000, PLATELETS: 40000, CRYO: 25000 },
            stockUpdatedAt: verified ? new Date(now.getTime() - (i + 1) * 47 * 60_000) : null,
          },
        },
        credentials: {
          create: [
            { type: 'BLOOD_CENTRE_LICENCE', number: `SAMPLE-28C-${4100 + i}`, issuingAuthority: `${b.state} FDA and CDSCO (sample)`, issuedAt: new Date(now.getTime() - 700 * DAY), expiresAt: new Date(now.getTime() + (i === 2 ? 20 : 800) * DAY), status: verified ? 'VERIFIED' : 'PENDING', isDemo: true },
            { type: 'BIOMEDICAL_WASTE_AUTHORIZATION', number: `SAMPLE-BMW-${5100 + i}`, issuingAuthority: `${b.state} Pollution Control Board (sample)`, issuedAt: new Date(now.getTime() - 300 * DAY), expiresAt: new Date(now.getTime() + 500 * DAY), status: verified ? 'VERIFIED' : 'PENDING', isDemo: true },
          ],
        },
      },
    });
    orgs.push({ id: org.id, city: b.city, name: b.name });

    // Stock carried into HNW (no donation link) — available, a few near expiry, some already issued.
    let n = 0;
    const units: import('@prisma/client').Prisma.BloodUnitCreateManyInput[] = [];
    for (const g of GROUPS) {
      const count = Math.max(g.endsWith('NEG') && b.size ? 1 : 0, Math.round(b.size * SHARE[g]));
      for (let k = 0; k < count; k++) {
        const comp: BloodComponent = k % 5 === 4 ? 'FFP' : k % 7 === 6 ? 'PLATELETS' : k % 9 === 8 ? 'WHOLE_BLOOD' : 'PRBC';
        const ageDays = comp === 'PLATELETS' ? (k % 3) + 1 : comp === 'FFP' ? 30 + k * 3 : 3 + ((k * 5) % 36);
        const collectedAt = new Date(now.getTime() - ageDays * DAY - i * 3_600_000);
        const expiresAt = unitExpiry(comp, collectedAt);
        if (expiresAt <= now) continue;
        n++;
        units.push({ orgId: org.id, unitNumber: `S${i + 1}-${String(n).padStart(4, '0')}-${ABBR[comp]}`, bloodGroup: g, component: comp, volumeMl: ML[comp], collectedAt, expiresAt, status: 'AVAILABLE', isDemo: true });
      }
    }
    if (units.length) await prisma.bloodUnit.createMany({ data: units });
  }

  // Donors: the demo member plus sample members across Pune, Mumbai and Hyderabad.
  const member = await prisma.user.findUniqueOrThrow({ where: { email: `member@${DOMAIN}` } });
  const donorRows: Array<{ id: string; userId: string; group: BloodGroup; city: string }> = [];
  let code = 0;
  const mkDonor = async (userId: string, group: BloodGroup, city: string, weightKg: number, alerts: boolean, confirmed: boolean) => {
    code++;
    const d = await prisma.bloodDonor.create({ data: { userId, donorCode: `HNW-BD-${String(900000 + code)}`, bloodGroup: group, groupConfirmedAt: confirmed ? new Date(now.getTime() - 200 * DAY) : null, weightKg, city, availableForAlerts: alerts, consentAt: new Date(now.getTime() - 400 * DAY), isDemo: true } });
    await prisma.consentRecord.create({ data: { userId, purpose: 'BLOOD_DONOR', granted: true, version: 'blood-donor-v1', source: 'seed' } });
    donorRows.push({ id: d.id, userId, group, city });
    return d;
  };
  const aarav = await mkDonor(member.id, 'O_POS', 'Pune', 72, true, true);
  const cities = ['Pune', 'Pune', 'Mumbai', 'Pune', 'Hyderabad', 'Mumbai'];
  for (let i = 20; i < 44; i++) {
    const u = await prisma.user.findUnique({ where: { email: `member${i}@${DOMAIN}` } });
    if (!u) continue;
    const female = i % 2 === 1;
    await prisma.user.update({ where: { id: u.id }, data: { sex: female ? 'FEMALE' : 'MALE', dateOfBirth: u.dateOfBirth ?? new Date(Date.UTC(1975 + (i % 25), i % 12, 1 + (i % 27))) } });
    await mkDonor(u.id, GROUPS[(i * 3) % GROUPS.length]!, cities[i % cities.length]!, female ? 52 + (i % 9) : 60 + (i % 20), i % 4 !== 0, i % 3 !== 0);
  }

  // Aarav's donation history at the Pune centre (4 donations, all cleared).
  const pune = orgs[0]!;
  let bagSeq = 7000;
  for (const [k, daysAgo] of [500, 380, 250, 110].entries()) {
    const at = new Date(now.getTime() - daysAgo * DAY);
    const appt = await prisma.bloodAppointment.create({ data: { code: `HNW-BA-90${String(k + 1).padStart(4, '0')}`, donorId: aarav.id, orgId: pune.id, startsAt: at, status: 'DONATED', isDemo: true } });
    const don = await prisma.bloodDonation.create({ data: { orgId: pune.id, donorId: aarav.id, appointmentId: appt.id, bagNumber: `PLB-${bagSeq++}`, volumeMl: 350, donatedAt: at, testStatus: 'CLEAR', testedAt: new Date(at.getTime() + DAY), confirmedGroup: 'O_POS', testsCipher: encryptJson({ bloodGroup: 'O_POS', results: { HIV: 'NON_REACTIVE', HBV: 'NON_REACTIVE', HCV: 'NON_REACTIVE', SYPHILIS: 'NON_REACTIVE', MALARIA: 'NON_REACTIVE' } }), isDemo: true } });
    void don;
  }

  // Today's and recent work at the Pune centre: two donations awaiting tests, appointments today and tomorrow.
  const others = donorRows.filter((d) => d.city === 'Pune' && d.userId !== member.id);
  for (const [k, d] of others.slice(0, 2).entries()) {
    const at = new Date(now.getTime() - (k + 1) * 5 * 3_600_000);
    const appt = await prisma.bloodAppointment.create({ data: { code: `HNW-BA-91${String(k + 1).padStart(4, '0')}`, donorId: d.id, orgId: pune.id, startsAt: at, status: 'DONATED', isDemo: true } });
    const bag = `PLB-${bagSeq++}`;
    const don = await prisma.bloodDonation.create({ data: { orgId: pune.id, donorId: d.id, appointmentId: appt.id, bagNumber: bag, volumeMl: 450, donatedAt: at, isDemo: true } });
    for (const c of ['PRBC', 'FFP', 'PLATELETS'] as BloodComponent[]) {
      await prisma.bloodUnit.create({ data: { orgId: pune.id, donationId: don.id, unitNumber: `${bag}-${ABBR[c]}`, bloodGroup: d.group, component: c, volumeMl: ML[c], collectedAt: at, expiresAt: unitExpiry(c, at), status: 'QUARANTINE', isDemo: true } });
    }
  }
  const ist = (dayOffset: number, hour: number, min = 0) => { const d = new Date(new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10) + 'T00:00:00+05:30'); return new Date(d.getTime() + dayOffset * DAY + (hour * 60 + min) * 60_000); };
  for (const [k, d] of others.slice(2, 6).entries()) {
    await prisma.bloodAppointment.create({ data: { code: `HNW-BA-92${String(k + 1).padStart(4, '0')}`, donorId: d.id, orgId: pune.id, startsAt: k < 2 ? ist(0, 10 + k, 30) : ist(1, 9 + k), status: 'BOOKED', isDemo: true } });
  }

  // A blood drive at a sample company, plus a draft.
  await prisma.bloodDrive.create({ data: { orgId: pune.id, title: 'Sahyadri Infotech blood drive (Sample)', venue: 'Sahyadri Infotech campus, Hinjawadi Phase 1', city: 'Pune', organiser: 'Sahyadri Infotech (Sample)', startsAt: ist(9, 9), endsAt: ist(9, 16), capacity: 80, campApprovalRef: 'SAMPLE-CAMP-2026-118', status: 'PUBLISHED', isDemo: true } });
  await prisma.bloodDrive.create({ data: { orgId: orgs[2]!.id, title: 'Monsoon blood drive at Parel station (Sample)', venue: 'Parel community hall', city: 'Mumbai', organiser: 'Konkan Coast Blood Centre (Sample)', startsAt: ist(16, 10), endsAt: ist(16, 17), capacity: 120, campApprovalRef: 'SAMPLE-CAMP-2026-204', status: 'PUBLISHED', isDemo: true } });
  await prisma.bloodDrive.create({ data: { orgId: pune.id, title: 'College blood drive (draft, Sample)', venue: 'Fergusson Road college auditorium', city: 'Pune', startsAt: ist(30, 10), endsAt: ist(30, 15), capacity: 60, campApprovalRef: 'SAMPLE-CAMP-2026-131', status: 'DRAFT', isDemo: true } });

  // Requests: one open urgent request at the Pune centre asking donors, one reserved, one issued.
  const requester = await prisma.user.findUniqueOrThrow({ where: { email: `member3@${DOMAIN}` } });
  const patient = (name: string, age: number) => encryptJson({ name, age, hospitalName: 'Sahyadri Multispeciality Hospital (Sample)', doctorName: 'Dr Neel Kulkarni (Sample)', requisitionRef: `REQ-${age}${name.length}`, contactPhone: '9820012345' });
  const r1 = await prisma.bloodRequest.create({ data: { code: 'HNW-BR-900001', requesterId: requester.id, orgId: pune.id, patientCipher: patient('Sunita Pawar (Sample)', 54), patientInitials: 'S.P.', bloodGroup: 'B_NEG', component: 'PRBC', units: 2, city: 'Pune', neededBy: new Date(now.getTime() + 30 * 3_600_000), urgency: 'URGENT', askDonors: true, isDemo: true } });
  const helpers = donorRows.filter((d) => d.city === 'Pune' && d.userId !== member.id && d.userId !== requester.id).slice(0, 4);
  for (const [k, d] of helpers.entries()) await prisma.bloodDonorResponse.create({ data: { requestId: r1.id, donorId: d.id, willing: k < 2, alertedAt: new Date(now.getTime() - 2 * 3_600_000), respondedAt: k < 2 ? new Date(now.getTime() - 3_600_000) : null } });
  await prisma.bloodRequest.update({ where: { id: r1.id }, data: { donorsAlerted: helpers.length } });
  const r2 = await prisma.bloodRequest.create({ data: { code: 'HNW-BR-900002', requesterId: requester.id, orgId: pune.id, patientCipher: patient('Ganesh More (Sample)', 67), patientInitials: 'G.M.', bloodGroup: 'O_POS', component: 'PRBC', units: 2, unitsReserved: 2, city: 'Pune', neededBy: new Date(now.getTime() + 3 * DAY), urgency: 'ROUTINE', status: 'ACCEPTED', acceptedAt: new Date(now.getTime() - 3 * 3_600_000), isDemo: true } });
  const toReserve = await prisma.bloodUnit.findMany({ where: { orgId: pune.id, status: 'AVAILABLE', bloodGroup: 'O_POS', component: 'PRBC' }, orderBy: { expiresAt: 'asc' }, take: 2 });
  await prisma.bloodUnit.updateMany({ where: { id: { in: toReserve.map((u) => u.id) } }, data: { status: 'RESERVED', requestId: r2.id, reservedAt: new Date(now.getTime() - 3 * 3_600_000) } });
  const r3 = await prisma.bloodRequest.create({ data: { code: 'HNW-BR-900003', requesterId: member.id, orgId: orgs[2]!.id, patientCipher: patient('Kamala Sharma (Sample)', 71), patientInitials: 'K.S.', bloodGroup: 'A_POS', component: 'FFP', units: 1, unitsReserved: 1, city: 'Mumbai', neededBy: new Date(now.getTime() - 20 * DAY), urgency: 'ROUTINE', status: 'ISSUED', acceptedAt: new Date(now.getTime() - 22 * DAY), issuedAt: new Date(now.getTime() - 21 * DAY), closedAt: new Date(now.getTime() - 21 * DAY), createdAt: new Date(now.getTime() - 22 * DAY), isDemo: true } });
  await prisma.bloodUnit.create({ data: { orgId: orgs[2]!.id, unitNumber: 'S3-9001-FP', bloodGroup: 'A_POS', component: 'FFP', volumeMl: 220, collectedAt: new Date(now.getTime() - 90 * DAY), expiresAt: unitExpiry('FFP', new Date(now.getTime() - 90 * DAY)), status: 'ISSUED', requestId: r3.id, issuedAt: new Date(now.getTime() - 21 * DAY), isDemo: true } });

  return { banks: orgs.length, donors: donorRows.length, units: await prisma.bloodUnit.count(), requests: 3, drives: 3 };
}
