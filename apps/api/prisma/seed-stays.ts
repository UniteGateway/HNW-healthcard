/**
 * Hospital stay sample data (Modules 05 & 16). Patients, diagnoses, bills and insurer letters are fictional and
 * belong to sample members only. Every stay is marked isDemo.
 */
import type { Prisma, PrismaClient } from '@prisma/client';
import { encryptJson } from '../src/common/crypto';

const DOMAIN = 'hnw-demo.example';
const DAY = 86_400_000;
const ago = (d: number) => new Date(Date.now() - d * DAY);
const ahead = (d: number) => new Date(Date.now() + d * DAY);
const done = (keys: string[], by: 'MEMBER' | 'HOSPITAL', at: Date) => keys.map((key) => ({ key, done: true, by, at: at.toISOString() }));

export async function seedStays(prisma: PrismaClient) {
  if (await prisma.admission.count()) return { skipped: true };
  const hospital = await prisma.organization.findFirst({ where: { type: 'HOSPITAL', verificationStatus: 'VERIFIED', members: { some: { user: { email: `hospital@${DOMAIN}` } } } } });
  const member = await prisma.user.findUnique({ where: { email: `member@${DOMAIN}` } });
  if (!hospital || !member) return { skipped: true, reason: 'base seed missing' };
  const others = await prisma.user.findMany({ where: { email: { in: [`member1@${DOMAIN}`, `member2@${DOMAIN}`] } }, orderBy: { email: 'asc' } });
  const doctors = await prisma.professional.findMany({ where: { orgId: hospital.id, verificationStatus: 'VERIFIED', role: { in: ['PHYSICIAN', 'SURGEON'] } }, orderBy: { fullName: 'asc' } });
  const doc = doctors[0];
  if (!doc) return { skipped: true, reason: 'no verified doctor' };
  const staff = await prisma.user.findUniqueOrThrow({ where: { email: `hospital@${DOMAIN}` } });
  const policy = await prisma.insurancePolicy.findFirst({ where: { userId: member.id, source: 'HNW', kind: 'HEALTH' } });
  let seq = 0;
  const code = () => `AD${String(900_000 + ++seq)}`;
  const base = { hospitalOrgId: hospital.id, isDemo: true } as const;

  // 1. A finished stay: discharged, summary in the vault, bill paid.
  const summary = {
    admissionDiagnosis: 'Acute appendicitis (sample)',
    finalDiagnosis: 'Acute appendicitis — post laparoscopic appendicectomy (sample)',
    procedures: 'Laparoscopic appendicectomy',
    hospitalCourse: 'Admitted with right lower abdominal pain. Operated the same evening; recovery uneventful. Started on oral diet on day 1.',
    conditionAtDischarge: 'Stable, walking independently, wound healthy',
    medicines: [
      { name: 'Paracetamol 650 mg (sample)', dose: '1 tablet', frequency: 'three times a day after food', days: 5 },
      { name: 'Pantoprazole 40 mg (sample)', dose: '1 tablet', frequency: 'once before breakfast', days: 7 },
    ],
    followUp: 'Surgery OPD after 7 days for wound check',
    instructions: 'Light diet for a week. No lifting over 5 kg for 4 weeks. Keep the dressing dry.',
    warningSigns: 'Fever above 100.4°F, increasing pain, vomiting, or discharge from the wound',
    signedBy: doc.fullName,
    registration: doc.registrationNumber ? `${doc.registrationCouncil ?? ''} ${doc.registrationNumber}`.trim() : null,
    signedAt: ago(38).toISOString(),
  };
  const rec = await prisma.medicalRecord.create({
    data: { userId: member.id, kind: 'DISCHARGE_SUMMARY', source: 'HNW_HOSPITAL', title: `Discharge summary — ${hospital.displayName}`, recordDate: ago(38), provider: hospital.displayName, isDemo: true, notesCipher: encryptJson({ notes: `Final diagnosis: ${summary.finalDiagnosis}\nProcedure: ${summary.procedures}\nFollow-up: ${summary.followUp}\nSigned by ${summary.signedBy}` }) },
  });
  const closed = await prisma.admission.create({
    data: {
      ...base, code: code(), userId: member.id, source: 'ASSISTANCE', status: 'CLOSED',
      patientCipher: encryptJson({ patientName: member.name, patientAge: 34, patientSex: 'MALE', reason: 'Surgery advised for appendicitis (sample)' }),
      plannedFor: ago(41), instructionsCipher: encryptJson('Come fasting to the admission desk on the ground floor. Bring earlier scans.'), estimatePaise: 9_000_000,
      ward: 'Surgical ward B / Bed 7', admittingProfessionalId: doc.id, signingProfessionalId: doc.id, medicalRecordId: rec.id,
      checklist: [...done(['ID_PROOF', 'PRIOR_REPORTS', 'MEDICATION_LIST', 'ATTENDANT', 'INSTRUCTIONS_READ'], 'MEMBER', ago(42)), ...done(['ADMITTING_DOCTOR', 'BED_ASSIGNED', 'CONSENT_FORMS'], 'HOSPITAL', ago(41))] as unknown as Prisma.InputJsonValue,
      dischargeCipher: encryptJson(summary), admittedAt: ago(41), dischargedAt: ago(38), billFinalisedAt: ago(38), closedAt: ago(37), createdAt: ago(44),
    },
  });
  await prisma.admissionBillItem.createMany({
    data: [
      { admissionId: closed.id, category: 'ROOM', description: 'Twin-sharing room, 3 days', quantity: 3, unitPaise: 350_000, taxBps: 0, addedById: staff.id },
      { admissionId: closed.id, category: 'OT', description: 'Operation theatre and anaesthesia', quantity: 1, unitPaise: 3_500_000, taxBps: 0, addedById: staff.id },
      { admissionId: closed.id, category: 'DOCTOR', description: 'Surgeon’s fee', quantity: 1, unitPaise: 2_500_000, taxBps: 0, addedById: staff.id },
      { admissionId: closed.id, category: 'MEDICINE', description: 'Medicines and IV fluids', quantity: 1, unitPaise: 640_000, taxBps: 0, addedById: staff.id },
      { admissionId: closed.id, category: 'INVESTIGATION', description: 'Blood tests and ultrasound', quantity: 1, unitPaise: 420_000, taxBps: 0, addedById: staff.id },
    ],
  });
  await prisma.admissionPayment.createMany({
    data: [
      { admissionId: closed.id, source: 'PATIENT', method: 'UPI', amountPaise: 3_000_000, reference: 'DEPOSIT-SAMPLE-1', recordedById: staff.id, createdAt: ago(41) },
      { admissionId: closed.id, source: 'PATIENT', method: 'CARD', amountPaise: 5_110_000, reference: 'FINAL-SAMPLE-1', recordedById: staff.id, createdAt: ago(38) },
    ],
  });

  // 2. A planned cashless stay getting ready: pre-auth sent to the (sample) insurer.
  const planned = await prisma.admission.create({
    data: {
      ...base, code: code(), userId: member.id, source: 'ASSISTANCE', status: 'PRE_ADMISSION',
      patientCipher: encryptJson({ patientName: 'Neha Sharma (Sample)', patientAge: 31, patientSex: 'FEMALE', reason: 'Planned removal of gallbladder stones advised by the surgeon (sample)' }),
      plannedFor: ahead(6), instructionsCipher: encryptJson('Report at 7 am at the admission desk. Nothing to eat or drink after midnight. Stop blood thinners 5 days before only if your doctor agrees.'), estimatePaise: 14_500_000,
      paymentMode: policy ? 'CASHLESS' : 'SELF_PAY', policyId: policy?.id ?? null,
      insurance: (policy ? { insurerName: 'Suraksha General Insurance (Sample)', policyLast4: '0123', preauth: { status: 'REQUESTED', history: [{ at: ago(1).toISOString(), status: 'REQUESTED', note: 'Pre-auth form and estimate sent to the TPA (sample)' }] } } : {}) as Prisma.InputJsonValue,
      checklist: [...done(['ID_PROOF', 'INSURANCE_CARD'], 'MEMBER', ago(1)), ...done(['ADMITTING_DOCTOR'], 'HOSPITAL', ago(1))] as unknown as Prisma.InputJsonValue,
      admittingProfessionalId: doc.id, createdAt: ago(3),
    },
  });

  // 3. Hospital desk: a new request and a patient currently admitted.
  if (others[0]) {
    await prisma.admission.create({
      data: {
        ...base, code: code(), userId: others[0].id, source: 'ASSISTANCE', status: 'REQUESTED',
        patientCipher: encryptJson({ patientName: others[0].name, patientAge: 58, patientSex: 'FEMALE', reason: 'Knee replacement advised; wants a date next month (sample)' }),
        plannedFor: ahead(20), paymentMode: 'SELF_PAY', createdAt: ago(0.2),
      },
    });
  }
  if (others[1]) {
    const inpatient = await prisma.admission.create({
      data: {
        ...base, code: code(), userId: others[1].id, source: 'ASSISTANCE', status: 'ADMITTED',
        patientCipher: encryptJson({ patientName: others[1].name, patientAge: 46, patientSex: 'MALE', reason: 'Observation and treatment for dengue with low platelets (sample)' }),
        plannedFor: ago(2), ward: 'Medical ward A / Bed 3', admittingProfessionalId: doc.id, paymentMode: 'REIMBURSEMENT',
        insurance: { insurerName: 'Another Health Insurer (Sample)', policyLast4: '7788' } as Prisma.InputJsonValue,
        checklist: [...done(['ID_PROOF', 'ATTENDANT'], 'MEMBER', ago(2)), ...done(['ADMITTING_DOCTOR', 'BED_ASSIGNED', 'CONSENT_FORMS'], 'HOSPITAL', ago(2))] as unknown as Prisma.InputJsonValue,
        admittedAt: ago(2), createdAt: ago(2.2),
      },
    });
    await prisma.admissionBillItem.createMany({
      data: [
        { admissionId: inpatient.id, category: 'ROOM', description: 'General ward, per day', quantity: 2, unitPaise: 200_000, taxBps: 0, addedById: staff.id },
        { admissionId: inpatient.id, category: 'INVESTIGATION', description: 'Platelet counts and dengue tests', quantity: 1, unitPaise: 280_000, taxBps: 0, addedById: staff.id },
      ],
    });
    await prisma.admissionPayment.create({ data: { admissionId: inpatient.id, source: 'PATIENT', method: 'UPI', amountPaise: 500_000, reference: 'DEPOSIT-SAMPLE-2', recordedById: staff.id, createdAt: ago(2) } });
  }
  return { admissions: await prisma.admission.count(), closed: closed.code, planned: planned.code };
}
