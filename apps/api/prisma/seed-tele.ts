/**
 * Telemedicine sample data: teleconsultation profiles for the fictional OPD doctors and the demo doctor, a sample
 * teleconsultation agreement with Sahyadri (member benefit), a completed visit with notes and an e-prescription for
 * the demo member, and a live queue for the demo OPD doctor. Idempotent: does nothing if any profile exists.
 */
import { PrismaClient, type TeleMode, type TeleStatus } from '@prisma/client';
import { SPECIALTIES, teleSplit } from '@hnw/validation';
import { encryptJson } from '../src/common/crypto';

const DOMAIN = 'hnw-demo.example';
const DAY = 86_400_000;
const IST = 5.5 * 3_600_000;
function istAt(dayOffset: number, hh: number, mm = 0) {
  const now = new Date(Date.now() + IST);
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + dayOffset, hh, mm) - IST);
}

export async function seedTele(prisma: PrismaClient) {
  if (await prisma.teleProvider.count()) return { skipped: true };
  const now = Date.now();
  let seq = 0;
  let rxSeq = 0;
  const slugFor = (spec: string | null) => SPECIALTIES.find(([slug, label]) => slug === spec || label.toLowerCase() === (spec ?? '').toLowerCase())?.[0] ?? null;

  // OPD doctors (one per sample hospital) plus the independent demo doctor.
  const opdDocs = await prisma.professional.findMany({
    where: { isDemo: true, role: { in: ['PHYSICIAN', 'SURGEON'] }, departments: { some: {} }, verificationStatus: 'VERIFIED' },
    include: { departments: { include: { department: true } } },
    orderBy: { createdAt: 'asc' },
  });
  const demoDoctor = await prisma.professional.findFirst({ where: { user: { email: `doctor@${DOMAIN}` } } });
  const statuses: TeleStatus[] = ['ONLINE', 'ONLINE', 'BUSY', 'SCHEDULED', 'ONLINE', 'OFFLINE', 'SCHEDULED', 'ONLINE', 'BUSY', 'OFFLINE', 'ONLINE', 'SCHEDULED'];
  const providers = [];
  for (const [i, d] of opdDocs.entries()) {
    const spec = d.departments[0]?.department.specialty ?? 'general-medicine';
    const opdDoctor = d.userId ? await prisma.user.findUnique({ where: { id: d.userId } }) : null;
    const status: TeleStatus = opdDoctor?.email === `opd-doctor@${DOMAIN}` ? 'ONLINE' : statuses[i % statuses.length];
    providers.push(
      await prisma.teleProvider.create({
        data: {
          professionalId: d.id,
          orgId: d.orgId,
          specialty: spec,
          feePaise: (300 + (i % 6) * 100) * 100,
          modes: (i % 4 === 3 ? ['AUDIO', 'CHAT'] : ['VIDEO', 'AUDIO', 'CHAT']) as TeleMode[],
          acceptsSecondOpinion: spec !== 'general-medicine',
          status,
          nextOnlineAt: status === 'SCHEDULED' ? istAt(1, 9 + (i % 4)) : null,
          lastSeenAt: new Date(now),
          trainingDeclaredAt: new Date(now - 40 * DAY),
          ratingAvg: 0,
          isDemo: true,
        },
      }),
    );
  }
  if (demoDoctor) {
    providers.push(
      await prisma.teleProvider.create({
        data: { professionalId: demoDoctor.id, orgId: demoDoctor.orgId, specialty: slugFor(demoDoctor.specialty) ?? 'orthopaedics', feePaise: 700_00, acceptsSecondOpinion: true, status: 'OFFLINE', trainingDeclaredAt: new Date(now - 40 * DAY), isDemo: true },
      }),
    );
  }

  // Member benefit: a sample teleconsultation agreement with Sahyadri, available in every city.
  const sahyadri = await prisma.organization.findFirst({ where: { displayName: { startsWith: 'Sahyadri Sample Hospital' } } });
  if (sahyadri) {
    const n = await prisma.partnerAgreement.count();
    const agreement = await prisma.partnerAgreement.create({
      data: { reference: `AGR-SMP-${String(n + 1).padStart(3, '0')}`, title: 'Member teleconsultations (Sample agreement)', partnerName: sahyadri.displayName, orgId: sahyadri.id, category: 'TELEMEDICINE', cities: [], status: 'ACTIVE', startsAt: new Date(now - 60 * DAY), endsAt: new Date(now + 670 * DAY), settlementTerms: 'HNW pays ₹350 per completed member teleconsultation, monthly in arrears.', isDemo: true },
    });
    const limits: Record<string, number> = { SILVER: 2, GOLD: 6, PLATINUM: 12, ELITE: 24 };
    for (const plan of await prisma.membershipPlan.findMany()) {
      const lim = limits[plan.tier];
      if (!lim) continue;
      await prisma.planBenefit.create({
        data: { planId: plan.id, code: 'TELECONSULT', title: `${lim} free doctor teleconsultations a year`, description: 'Video, audio or chat consultations with the partner hospital’s doctors.', category: 'TELEMEDICINE', limitCount: lim, period: 'YEAR', familyEligible: lim > 2, cities: [], agreementId: agreement.id, restrictions: 'Not for emergencies. Subject to doctor availability.', sortOrder: 4 },
      });
    }
  }

  const users = async (emails: string[]) => Promise.all(emails.map((e) => prisma.user.findUnique({ where: { email: e } })));
  const opdDoctorUser = await prisma.user.findUnique({ where: { email: `opd-doctor@${DOMAIN}` } });
  const live = providers.find((p) => opdDoctorUser && opdDocs.find((d) => d.id === p.professionalId)?.userId === opdDoctorUser.id);
  const [member, m1, m2, m3, m4, m5] = await users([`member@${DOMAIN}`, ...[1, 2, 3, 4, 5].map((i) => `member${i}@${DOMAIN}`)]);
  let consults = 0;

  const make = async (d: {
    userId: string; providerId: string; orgId: string; kind?: 'INSTANT' | 'SCHEDULED' | 'FOLLOW_UP' | 'SECOND_OPINION'; mode?: TeleMode; status: 'WAITING' | 'COMPLETED';
    patient: { patientName: string; patientAge: number; patientSex: string; complaint: string }; queuedAt: Date; scheduledFor?: Date; feePaise?: number; benefitUsageId?: string;
    notes?: object; followUpBy?: Date;
  }) => {
    seq++;
    consults++;
    const completedAt = d.status === 'COMPLETED' ? new Date(d.queuedAt.getTime() + 25 * 60_000) : null;
    const c = await prisma.teleConsult.create({
      data: {
        code: `HNW-TC-${String(900_000 + seq)}`,
        userId: d.userId, providerId: d.providerId, orgId: d.orgId, kind: d.kind ?? 'INSTANT', mode: d.mode ?? 'VIDEO', status: d.status,
        patientCipher: encryptJson(d.patient), queuedAt: d.queuedAt, scheduledFor: d.scheduledFor,
        startedAt: completedAt ? new Date(d.queuedAt.getTime() + 6 * 60_000) : null, endedAt: completedAt ? new Date(d.queuedAt.getTime() + 20 * 60_000) : null, completedAt,
        feePaise: d.feePaise ?? 0, gateway: d.feePaise ? 'sandbox' : null, gatewayRef: d.feePaise ? `sbx_pay_seed_${seq}` : null, paidAt: d.feePaise ? d.queuedAt : null,
        benefitUsageId: d.benefitUsageId, notesCipher: d.notes ? encryptJson({ ...d.notes, recordedAt: completedAt?.toISOString() }) : null, notesAt: d.notes ? completedAt : null, followUpBy: d.followUpBy,
        videoRoomId: (d.mode ?? 'VIDEO') === 'CHAT' ? null : `sbx_room_seed_${seq}`, consentAt: d.queuedAt, idempotencyKey: `seed-tele-${seq}`, isDemo: true,
      },
    });
    if (d.feePaise) {
      const s = teleSplit(d.feePaise);
      await prisma.ledgerTransaction.create({ data: { kind: 'TELE_FEE_COLLECTED', memo: `${c.code} teleconsultation fee`, createdAt: d.queuedAt, entries: { create: [{ account: 'ASSET:GATEWAY_CLEARING', debitPaise: s.feePaise }, { account: 'LIABILITY:CUSTOMER_FUNDS_HELD', orgId: d.orgId, creditPaise: s.feePaise }] } } });
      if (d.status === 'COMPLETED') {
        await prisma.ledgerTransaction.create({ data: { kind: 'TELE_SETTLED', memo: `${c.code} completed`, createdAt: completedAt!, entries: { create: [{ account: 'LIABILITY:CUSTOMER_FUNDS_HELD', orgId: d.orgId, debitPaise: s.feePaise }, { account: 'LIABILITY:PROVIDER_PAYABLE', orgId: d.orgId, creditPaise: s.providerNet }, { account: 'REVENUE:PLATFORM_COMMISSION', creditPaise: s.platformFee }, { account: 'LIABILITY:GST_OUTPUT_ON_COMMISSION', creditPaise: s.gst }] } } });
      }
    }
    return c;
  };

  // Sample names follow seed.ts FIRST (even index = male); keep each patient's sex consistent with the name.
  const FEMALE = new Set(['Diya', 'Ananya', 'Ishita', 'Meera', 'Saanvi', 'Kavya', 'Nisha', 'Pooja', 'Riya', 'Tara']);
  const sexOf = (name: string) => (FEMALE.has(name.split(' ')[0]) ? 'FEMALE' : 'MALE');
  if (live && opdDoctorUser && member) {
    const doc = await prisma.professional.findUniqueOrThrow({ where: { id: live.professionalId }, include: { org: true, credentials: { where: { type: 'MEDICAL_REGISTRATION' } } } });
    // The demo member's completed video consultation, covered by the membership benefit, with notes and a prescription.
    const card = await prisma.membership.findFirst({ where: { userId: member.id, status: 'ACTIVE' }, include: { plan: { include: { benefits: { where: { code: 'TELECONSULT' } } } } } });
    const ben = card?.plan.benefits[0];
    const when = istAt(-3, 19, 10);
    const usage = card && ben ? await prisma.benefitUsage.create({ data: { membershipId: card.id, benefitId: ben.id, providerOrgId: live.orgId, recordedByUserId: member.id, usedAt: when, note: 'Teleconsultation (sample)' } }) : null;
    const patient = { patientName: member.name, patientAge: 34, patientSex: 'MALE', complaint: 'Fever with body ache and sore throat for 2 days (sample)' };
    const past = await make({
      userId: member.id, providerId: live.id, orgId: live.orgId, status: 'COMPLETED', patient, queuedAt: when, benefitUsageId: usage?.id,
      notes: { history: 'Fever up to 101°F for 2 days, sore throat, body ache. No breathlessness, no rash. Eating and drinking well. (sample)', examination: 'On video: alert, comfortable, no laboured breathing. Throat mildly congested. (sample)', provisionalDiagnosis: 'Acute viral upper respiratory infection (sample)', advice: 'Rest, warm fluids, salt-water gargles. Seek in-person care or call 108 if breathing becomes difficult or fever lasts beyond 3 more days.', investigations: 'CBC if fever persists beyond 5 days', followUpInDays: 7, referInPerson: false, doctorName: doc.fullName },
      followUpBy: new Date(when.getTime() + 7 * DAY),
    });
    rxSeq++;
    const issuedAt = new Date(when.getTime() + 22 * 60_000);
    const rxCode = `HNW-RX-${String(900_000 + rxSeq)}`;
    await prisma.prescription.create({
      data: {
        code: rxCode, consultId: past.id, itemCount: 2, issuedAt, validUntil: new Date(issuedAt.getTime() + 30 * DAY), isDemo: true,
        cipher: encryptJson({
          code: rxCode, diagnosis: 'Acute viral upper respiratory infection (sample)', inPersonSeen: false, advice: 'Take after food. Stop if a rash appears.',
          items: [
            { name: 'Paracetamol', strength: '650 mg', dose: '1 tablet', frequency: 'Up to 3 times a day if fever', durationDays: 3, instructions: 'After food; not more than 3 in 24 hours', list: 'O' },
            { name: 'Cetirizine', strength: '10 mg', dose: '1 tablet', frequency: 'Once at night', durationDays: 5, instructions: 'May cause drowsiness', list: 'A' },
          ],
          doctor: { name: doc.fullName, qualifications: doc.qualifications, council: doc.registrationCouncil, registration: doc.credentials[0]?.number ?? doc.registrationNumber, org: doc.org.displayName, address: doc.org.addressLine, phone: doc.org.contactPhone },
          patient: { name: patient.patientName, age: patient.patientAge, sex: patient.patientSex }, mode: 'VIDEO', consultCode: past.code, issuedAt: issuedAt.toISOString(), validUntil: new Date(issuedAt.getTime() + 30 * DAY).toISOString(),
        }),
      },
    });
    await prisma.teleMessage.createMany({
      data: [
        { consultId: past.id, senderUserId: opdDoctorUser.id, fromDoctor: true, bodyCipher: encryptJson({ body: 'Hello, I can see you clearly. Could you show me your throat with the phone torch on?' }), createdAt: new Date(when.getTime() + 8 * 60_000) },
        { consultId: past.id, senderUserId: member.id, fromDoctor: false, bodyCipher: encryptJson({ body: 'Sure, one moment.' }), createdAt: new Date(when.getTime() + 9 * 60_000) },
      ],
    });
    await prisma.teleShare.create({ data: { consultId: past.id, title: 'Home thermometer readings (sample)', contentCipher: encryptJson({ content: 'Day 1: 100.4°F evening\nDay 2: 101.0°F morning, 99.8°F after paracetamol' }), createdAt: new Date(when.getTime() + 2 * 60_000) } });
    await prisma.teleFeedback.create({ data: { consultId: past.id, rating: 5, comment: 'Clear advice and quick prescription. (sample)' } });

    // Paid history for earnings (other sample members), last two months.
    const others = [m1, m2, m3].filter(Boolean);
    for (let k = 0; k < 9; k++) {
      const u = others[k % others.length]!;
      const c = await make({ userId: u.id, providerId: live.id, orgId: live.orgId, status: 'COMPLETED', mode: (['VIDEO', 'AUDIO', 'CHAT'] as TeleMode[])[k % 3], feePaise: live.feePaise, queuedAt: new Date(now - (6 + k * 5) * DAY), patient: { patientName: u.name, patientAge: 25 + k * 4, patientSex: sexOf(u.name), complaint: 'Follow-up of seasonal allergy (sample)' }, notes: { history: 'Seasonal sneezing and itchy eyes (sample)', provisionalDiagnosis: 'Allergic rhinitis (sample)', advice: 'Avoid triggers; saline rinse.', referInPerson: false, doctorName: doc.fullName } });
      if (k % 3 === 0) await prisma.teleFeedback.create({ data: { consultId: c.id, rating: 4 + (k % 2), comment: null } });
    }
    const agg = await prisma.teleFeedback.aggregate({ where: { consult: { providerId: live.id } }, _avg: { rating: true }, _count: true });
    await prisma.teleProvider.update({ where: { id: live.id }, data: { ratingAvg: Math.round((agg._avg.rating ?? 0) * 10) / 10, ratingCount: agg._count } });

    // Live queue: two patients waiting now, one scheduled for tomorrow.
    if (m2) await make({ userId: m2.id, providerId: live.id, orgId: live.orgId, status: 'WAITING', mode: 'VIDEO', feePaise: live.feePaise, queuedAt: new Date(now - 4 * 60_000), patient: { patientName: m2.name, patientAge: 41, patientSex: sexOf(m2.name), complaint: 'Burning while passing urine since yesterday (sample)' } });
    if (m3) await make({ userId: m3.id, providerId: live.id, orgId: live.orgId, status: 'WAITING', mode: 'AUDIO', feePaise: live.feePaise, queuedAt: new Date(now - 1 * 60_000), patient: { patientName: `Kian ${m3.name.split(' ')[1]} (Sample)`, patientAge: 9, patientSex: 'MALE', guardianName: m3.name, complaint: 'Mild cough and runny nose for 3 days (sample)' } as never });
    if (m4) await make({ userId: m4.id, providerId: live.id, orgId: live.orgId, kind: 'SCHEDULED', status: 'WAITING', mode: 'VIDEO', feePaise: live.feePaise, queuedAt: new Date(now - 60 * 60_000), scheduledFor: istAt(1, 11), patient: { patientName: m4.name, patientAge: 58, patientSex: sexOf(m4.name), complaint: 'Review of home blood-pressure readings (sample)' } });
  }
  // A second-opinion case waiting for a specialist.
  const specialist = providers.find((p) => p.acceptsSecondOpinion && p.specialty === 'cardiology') ?? providers.find((p) => p.acceptsSecondOpinion);
  if (specialist && m5) await make({ userId: m5.id, providerId: specialist.id, orgId: specialist.orgId, kind: 'SECOND_OPINION', mode: 'CHAT', status: 'WAITING', feePaise: specialist.feePaise, queuedAt: new Date(now - 3 * 3_600_000), patient: { patientName: m5.name, patientAge: 63, patientSex: sexOf(m5.name), complaint: 'Advised angiography after a treadmill test; would like a second opinion before deciding (sample)' } });

  return { providers: providers.length, consults };
}
