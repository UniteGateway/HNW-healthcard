/**
 * Hospitals & OPD sample data: departments, fictional OPD doctors with sample credentials, a week of OPD sessions,
 * a demo treating-doctor login at Sahyadri, and a few appointments for the demo member and today's queue.
 * Idempotent: does nothing if any department exists. All names are fictional and marked "(Sample)".
 */
import { randomBytes } from 'crypto';
import * as bcrypt from 'bcryptjs';
import { PrismaClient, type StaffRole } from '@prisma/client';
import { buildSlots, professionalRequiredCredentials, specialtyLabel } from '@hnw/validation';
import { encryptJson } from '../src/common/crypto';

const DOMAIN = 'hnw-demo.example';
const DAY = 86_400_000;
const IST = 5.5 * 3_600_000;
const FIRST = ['Meera', 'Arjun', 'Kavya', 'Rohan', 'Ishita', 'Vikram', 'Neha', 'Siddharth', 'Ananya', 'Karthik', 'Pooja', 'Rahul'];
const LAST = ['Kulkarni', 'Iyer', 'Banerjee', 'Reddy', 'Menon', 'Desai', 'Chatterjee', 'Nair', 'Joshi', 'Rao', 'Bhatt', 'Pillai'];
const DEPTS: Array<[string, StaffRole]> = [
  ['general-medicine', 'PHYSICIAN'], ['cardiology', 'PHYSICIAN'], ['orthopaedics', 'SURGEON'], ['paediatrics', 'PHYSICIAN'],
  ['obstetrics-gynaecology', 'SURGEON'], ['dermatology', 'PHYSICIAN'], ['ent', 'SURGEON'], ['ophthalmology', 'SURGEON'],
  ['neurology', 'PHYSICIAN'], ['endocrinology', 'PHYSICIAN'], ['physiotherapy', 'PHYSIOTHERAPIST'],
];

/** IST wall-clock time on a day offset from today, as a UTC Date. */
function istAt(dayOffset: number, hh: number, mm = 0) {
  const now = new Date(Date.now() + IST);
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + dayOffset, hh, mm) - IST);
}

export async function seedOpd(prisma: PrismaClient) {
  if (await prisma.department.count()) return { skipped: true };
  let seq = 0;
  const hospitals = await prisma.organization.findMany({ where: { type: 'HOSPITAL', verificationStatus: 'VERIFIED', isDemo: true }, orderBy: { createdAt: 'asc' } });
  const opdPartners = new Set((await prisma.partnerAgreement.findMany({ where: { category: 'OPD', status: 'ACTIVE' }, select: { orgId: true } })).map((a) => a.orgId));
  const hash = await bcrypt.hash('HnwDemo@2026', 10);

  async function doctor(orgId: string, role: StaffRole, specialty: string, i: number, userId?: string) {
    const prefix = role === 'PHYSIOTHERAPIST' ? '' : 'Dr ';
    const p = await prisma.professional.create({
      data: {
        orgId, userId, role, specialty: specialtyLabel(specialty),
        fullName: `${prefix}${FIRST[i % FIRST.length]} ${LAST[(i * 5 + 3) % LAST.length]} (Sample)`,
        qualifications: role === 'SURGEON' ? 'MBBS, MS (sample)' : role === 'PHYSIOTHERAPIST' ? 'BPT, MPT (sample)' : 'MBBS, MD (sample)',
        registrationCouncil: role === 'PHYSIOTHERAPIST' ? 'Sample Allied Health Council' : 'Sample State Medical Council',
        registrationNumber: `SAMPLE-OPD-${20_000 + i}`,
        yearsExperience: 5 + (i % 20),
        languages: ['English', 'Hindi', ['Marathi', 'Kannada', 'Tamil', 'Telugu', 'Bengali', 'Malayalam'][i % 6]],
        bio: 'Fictional OPD doctor profile for demonstration purposes. Not a real practitioner.',
        verificationStatus: 'VERIFIED',
        isDemo: true,
      },
    });
    const types = professionalRequiredCredentials(role);
    if (types.length)
      await prisma.credential.createMany({
        data: types.map((type) => ({ orgId, professionalId: p.id, type, number: `SAMPLE-${type.slice(0, 6)}-OPD-${++seq}`, issuingAuthority: 'Sample Issuing Authority (demo)', issuedAt: new Date(Date.now() - 400 * DAY), expiresAt: new Date(Date.now() + 730 * DAY), status: 'VERIFIED' as const, isDemo: true, documentRef: 'demo://sample-document.pdf' })),
      });
    return p;
  }

  async function session(orgId: string, departmentId: string, professionalId: string, startsAt: Date, endsAt: Date, slotMinutes: number, memberFree: number, feePaise: number, createdByUserId: string) {
    const s = await prisma.opdSession.create({ data: { orgId, departmentId, professionalId, startsAt, endsAt, slotMinutes, feePaise, createdByUserId } });
    await prisma.opdSlot.createMany({ data: buildSlots(startsAt, endsAt, slotMinutes, memberFree).map((x) => ({ sessionId: s.id, ...x, capacity: 1 })) });
    return s;
  }

  let docIndex = 0;
  let sessions = 0;
  let sahyadriDoctor: { id: string; userId: string; departmentId: string } | null = null;
  for (const [h, org] of hospitals.entries()) {
    const owner = await prisma.orgMembership.findFirst({ where: { orgId: org.id, role: 'OWNER' } });
    const picks = [DEPTS[0], ...[1, 2, 3].map((k) => DEPTS[1 + ((h * 3 + k) % (DEPTS.length - 1))])];
    for (const [k, [specialty, role]] of picks.entries()) {
      const dept = await prisma.department.create({
        data: { orgId: org.id, specialty, name: specialtyLabel(specialty), location: `OPD Block ${String.fromCharCode(65 + k)}, Ground floor`, description: `${specialtyLabel(specialty)} outpatient clinic (sample).` },
      });
      // Sahyadri's general medicine doctor gets a login so the treating-doctor workflow can be demonstrated.
      let userId: string | undefined;
      if (h === 0 && k === 0) {
        const u = await prisma.user.create({ data: { email: `opd-doctor@${DOMAIN}`, name: 'Dr Meera Kulkarni (Sample)', passwordHash: hash, phone: '9810000099', city: org.city, isDemo: true } });
        await prisma.orgMembership.create({ data: { userId: u.id, orgId: org.id, role: 'STAFF' } });
        userId = u.id;
      }
      const doc = await doctor(org.id, role, specialty, docIndex++, userId);
      if (userId) await prisma.professional.update({ where: { id: doc.id }, data: { fullName: 'Dr Meera Kulkarni (Sample)' } });
      await prisma.departmentDoctor.create({ data: { departmentId: dept.id, professionalId: doc.id } });
      if (userId) sahyadriDoctor = { id: doc.id, userId, departmentId: dept.id };
      const memberFree = opdPartners.has(org.id) ? 3 : 0;
      const fee = (400 + ((h + k) % 6) * 100) * 100;
      for (let d = 1; d <= 7; d++) {
        if (istAt(d, 12).getUTCDay() === 0) continue; // no OPD on Sundays
        const morning = k % 2 === 0;
        await session(org.id, dept.id, doc.id, istAt(d, morning ? 10 : 15), istAt(d, morning ? 13 : 18), 15, memberFree, fee, owner!.userId);
        sessions++;
      }
    }
  }

  // Today's demo clinic at Sahyadri: a queue with completed, waiting and booked patients.
  let appointments = 0;
  if (sahyadriDoctor) {
    const sahyadri = hospitals[0];
    const owner = await prisma.orgMembership.findFirst({ where: { orgId: sahyadri.id, role: 'OWNER' } });
    const today = await session(sahyadri.id, sahyadriDoctor.departmentId, sahyadriDoctor.id, istAt(0, 8), istAt(0, 20), 20, 0, 50_000, owner!.userId);
    const slots = await prisma.opdSlot.findMany({ where: { sessionId: today.id }, orderBy: { startsAt: 'asc' } });
    const now = Date.now();
    // A completed visit from yesterday's clinic, with a consultation summary and a referral.
    const yesterday = await session(sahyadri.id, sahyadriDoctor.departmentId, sahyadriDoctor.id, istAt(-1, 10), istAt(-1, 13), 20, 0, 50_000, owner!.userId);
    const past = await prisma.opdSlot.findMany({ where: { sessionId: yesterday.id }, orderBy: { startsAt: 'asc' }, take: 1 });
    const soon = slots.filter((s) => s.startsAt.getTime() >= now - 20 * 60_000);
    const member = await prisma.user.findUniqueOrThrow({ where: { email: `member@${DOMAIN}` } });
    const others = await prisma.user.findMany({ where: { email: { in: [1, 2, 3, 4, 5].map((i) => `member${i}@${DOMAIN}`) } }, orderBy: { email: 'asc' } });
    const mk = async (userId: string, slotId: string, status: 'BOOKED' | 'CHECKED_IN' | 'COMPLETED', name: string, reason: string, extra: Record<string, unknown> = {}) => {
      await prisma.opdSlot.update({ where: { id: slotId }, data: { booked: { increment: 1 } } });
      appointments++;
      return prisma.appointment.create({
        data: {
          code: `HNW-OPD-${String(++seq + 900_000).slice(-6)}`, userId, orgId: sahyadri.id, departmentId: sahyadriDoctor!.departmentId, professionalId: sahyadriDoctor!.id, slotId, status,
          patientCipher: encryptJson({ patientName: name, reason }), feePaise: 50_000, checkInToken: randomBytes(24).toString('base64url'), idempotencyKey: `seed-${seq}`, isDemo: true, ...extra,
        },
      });
    };
    if (past[0]) {
      const done = await mk(member.id, past[0].id, 'COMPLETED', member.name, 'Recurring headaches for two weeks (sample)', { checkedInAt: past[0].startsAt, consultStartedAt: past[0].startsAt, completedAt: past[0].endsAt });
      await prisma.consultationSummary.create({
        data: {
          appointmentId: done.id, authoredByUserId: sahyadriDoctor.userId, followUpOn: new Date(now + 14 * DAY),
          ciphertext: encryptJson({
            chiefComplaint: 'Recurring headaches for two weeks (sample)', findings: 'Alert, oriented. No focal neurological deficit. BP mildly raised (sample).',
            assessment: 'Likely tension-type headache; raised blood pressure to be re-checked (sample).', advice: 'Hydration, regular sleep and screen breaks. Home BP log twice daily for 2 weeks. Return earlier if headache is severe or sudden (sample).',
            vitals: { bpSystolic: 138, bpDiastolic: 88, pulse: 78, temperatureC: 36.8, spo2: 98, weightKg: 72 }, followUpInDays: 14,
            doctorName: 'Dr Meera Kulkarni (Sample)', hospitalName: sahyadri.displayName, recordedAt: past[0].endsAt.toISOString(),
          }),
        },
      });
      await prisma.referral.create({ data: { appointmentId: done.id, fromOrgId: sahyadri.id, toSpecialty: 'cardiology', urgency: 'ROUTINE', reasonCipher: encryptJson({ reason: 'Raised BP readings — cardiology review if home readings stay above 135/85 (sample).' }), createdByUserId: sahyadriDoctor.userId } });
    }
    const queue = soon.slice(0, 5);
    for (const [i, s] of queue.entries()) {
      const u = others[i % others.length];
      if (!u) break;
      await mk(u.id, s.id, i === 0 ? 'CHECKED_IN' : 'BOOKED', u.name, ['Fever and cough for 3 days (sample)', 'Follow-up for diabetes review (sample)', 'Back pain after a fall (sample)', 'Skin rash on forearm (sample)', 'Routine health check (sample)'][i], i === 0 ? { checkedInAt: new Date() } : {});
    }
    // The demo member's next visit, tomorrow, using the OPD membership benefit.
    const tomorrow = await prisma.opdSlot.findFirst({ where: { memberFree: true, booked: 0, session: { professionalId: sahyadriDoctor.id, startsAt: { gt: istAt(1, 0) } } }, orderBy: { startsAt: 'asc' } });
    const card = await prisma.membership.findFirst({ where: { userId: member.id, status: 'ACTIVE' }, include: { plan: { include: { benefits: { where: { category: 'OPD' }, include: { agreement: true } } } } } });
    const ben = card?.plan.benefits.find((b) => b.agreement?.orgId === sahyadri.id);
    if (tomorrow && card && ben) {
      const usage = await prisma.benefitUsage.create({ data: { membershipId: card.id, benefitId: ben.id, providerOrgId: sahyadri.id, recordedByUserId: member.id, note: 'OPD appointment booking' } });
      await mk(member.id, tomorrow.id, 'BOOKED', member.name, 'Follow-up: blood pressure log review (sample)', { benefitUsageId: usage.id, feePaise: 0 });
    }
  }
  return { skipped: false, hospitals: hospitals.length, departments: await prisma.department.count(), sessions, appointments };
}

if (require.main === module) {
  const prisma = new PrismaClient();
  seedOpd(prisma)
    .then((r) => console.log('OPD seed:', JSON.stringify(r)))
    .catch((e) => {
      console.error(e);
      process.exit(1);
    })
    .finally(() => prisma.$disconnect());
}
