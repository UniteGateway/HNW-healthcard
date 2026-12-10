/**
 * Diagnostics sample data: a test catalogue and two weeks of slots for every sample lab, health-check package tests
 * linked to the sample lab agreements in Pune and Mumbai, and fictional bookings, reports and medical records for the
 * demo member and the demo lab. Idempotent: does nothing if any lab test exists.
 */
import { PrismaClient, type LabSlotKind, type Prisma } from '@prisma/client';
import { labSplit, type LabParameter } from '@hnw/validation';
import { encryptJson } from '../src/common/crypto';

const DOMAIN = 'hnw-demo.example';
const DAY = 86_400_000;
const IST = 5.5 * 3_600_000;
function istAt(dayOffset: number, hh: number, mm = 0) {
  const now = new Date(Date.now() + IST);
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + dayOffset, hh, mm) - IST);
}

interface T { code: string; name: string; category: 'PATHOLOGY' | 'IMAGING' | 'CARDIAC' | 'PACKAGE'; modality?: 'MRI' | 'CT' | 'XRAY' | 'ULTRASOUND'; sampleType: 'BLOOD' | 'URINE' | 'NONE'; home: boolean; fasting?: number; prep?: string; tat: number; price: number; params: LabParameter[]; rx?: boolean; imaging?: boolean }

const P = {
  hb: { key: 'hb', name: 'Haemoglobin', unit: 'g/dL', low: 12, high: 17 },
  wbc: { key: 'wbc', name: 'White blood cells', unit: '×10³/µL', low: 4, high: 11 },
  plt: { key: 'platelets', name: 'Platelets', unit: '×10³/µL', low: 150, high: 410 },
  glu: { key: 'glucose_f', name: 'Fasting glucose', unit: 'mg/dL', low: 70, high: 100 },
  a1c: { key: 'hba1c', name: 'HbA1c', unit: '%', low: 4, high: 5.6 },
  chol: { key: 'chol', name: 'Total cholesterol', unit: 'mg/dL', high: 200 },
  ldl: { key: 'ldl', name: 'LDL cholesterol', unit: 'mg/dL', high: 100 },
  hdl: { key: 'hdl', name: 'HDL cholesterol', unit: 'mg/dL', low: 40 },
  tg: { key: 'tg', name: 'Triglycerides', unit: 'mg/dL', high: 150 },
  tsh: { key: 'tsh', name: 'TSH', unit: 'mIU/L', low: 0.4, high: 4 },
  alt: { key: 'alt', name: 'ALT (SGPT)', unit: 'U/L', high: 40 },
  ast: { key: 'ast', name: 'AST (SGOT)', unit: 'U/L', high: 40 },
  bili: { key: 'bilirubin', name: 'Total bilirubin', unit: 'mg/dL', low: 0.2, high: 1.2 },
  crea: { key: 'creatinine', name: 'Creatinine', unit: 'mg/dL', low: 0.6, high: 1.2 },
  urea: { key: 'urea', name: 'Urea', unit: 'mg/dL', low: 15, high: 40 },
  vitd: { key: 'vitd', name: 'Vitamin D (25-OH)', unit: 'ng/mL', low: 30, high: 100 },
  ph: { key: 'ph', name: 'pH', low: 4.5, high: 8 },
  sg: { key: 'sg', name: 'Specific gravity', low: 1.005, high: 1.03 },
} satisfies Record<string, LabParameter>;

const CATALOGUE: T[] = [
  { code: 'CBC', name: 'Complete blood count (CBC)', category: 'PATHOLOGY', sampleType: 'BLOOD', home: true, tat: 12, price: 35000, params: [P.hb, P.wbc, P.plt] },
  { code: 'FBS', name: 'Fasting blood sugar', category: 'PATHOLOGY', sampleType: 'BLOOD', home: true, fasting: 8, tat: 8, price: 15000, params: [P.glu] },
  { code: 'HBA1C', name: 'HbA1c (3-month sugar average)', category: 'PATHOLOGY', sampleType: 'BLOOD', home: true, tat: 24, price: 55000, params: [P.a1c] },
  { code: 'LIPID', name: 'Lipid profile', category: 'PATHOLOGY', sampleType: 'BLOOD', home: true, fasting: 10, prep: 'Water is fine. Avoid alcohol for 24 hours before the test.', tat: 12, price: 70000, params: [P.chol, P.ldl, P.hdl, P.tg] },
  { code: 'TSH', name: 'Thyroid (TSH)', category: 'PATHOLOGY', sampleType: 'BLOOD', home: true, tat: 24, price: 45000, params: [P.tsh] },
  { code: 'LFT', name: 'Liver function test', category: 'PATHOLOGY', sampleType: 'BLOOD', home: true, fasting: 8, tat: 24, price: 80000, params: [P.alt, P.ast, P.bili] },
  { code: 'KFT', name: 'Kidney function test', category: 'PATHOLOGY', sampleType: 'BLOOD', home: true, tat: 24, price: 75000, params: [P.crea, P.urea] },
  { code: 'VITD', name: 'Vitamin D', category: 'PATHOLOGY', sampleType: 'BLOOD', home: true, tat: 48, price: 120000, params: [P.vitd] },
  { code: 'URINE', name: 'Urine routine', category: 'PATHOLOGY', sampleType: 'URINE', home: true, prep: 'Collect a mid-stream sample of the first urine of the morning in the sterile container provided.', tat: 12, price: 20000, params: [P.ph, P.sg] },
  { code: 'ECG', name: 'ECG (resting)', category: 'CARDIAC', sampleType: 'NONE', home: false, prep: 'Wear loose clothing. Avoid heavy exercise for an hour before.', tat: 2, price: 30000, params: [] },
  { code: 'USG-ABD', name: 'Ultrasound — whole abdomen', category: 'IMAGING', modality: 'ULTRASOUND', sampleType: 'NONE', home: false, fasting: 6, prep: 'Drink 4–5 glasses of water an hour before and do not pass urine until the scan.', tat: 24, price: 120000, params: [], imaging: true },
  { code: 'XRAY-CHEST', name: 'X-ray — chest (PA view)', category: 'IMAGING', modality: 'XRAY', sampleType: 'NONE', home: false, prep: 'Remove jewellery and metal. Tell the technician if you may be pregnant.', tat: 12, price: 50000, params: [], imaging: true },
  { code: 'MRI-KNEE', name: 'MRI — knee (plain)', category: 'IMAGING', modality: 'MRI', sampleType: 'NONE', home: false, prep: 'Tell the centre about any pacemaker, implant, metal fragment or claustrophobia. Remove all metal.', tat: 48, price: 650000, params: [], imaging: true },
  { code: 'CT-CHEST', name: 'CT scan — chest (plain)', category: 'IMAGING', modality: 'CT', sampleType: 'NONE', home: false, prep: 'Tell the centre if you may be pregnant or have had a reaction to contrast before.', tat: 24, price: 350000, params: [], imaging: true },
];
const PACKAGE = (benefitCode: string | null): T & { benefitCode: string | null } => ({
  code: 'HEALTH-CHECK', name: 'Preventive health check (basic)', category: 'PACKAGE', sampleType: 'BLOOD', home: true, fasting: 10, prep: 'Fast for 10–12 hours (water is fine). Take regular medicines unless your doctor says otherwise.', tat: 24, price: 149900, params: [P.glu, P.chol, P.hb, P.crea, P.tsh], benefitCode,
});

export async function seedLabs(prisma: PrismaClient) {
  if (await prisma.labTest.count()) return { skipped: true };
  const labs = await prisma.organization.findMany({ where: { type: 'DIAGNOSTIC_LAB', isDemo: true }, orderBy: { createdAt: 'asc' } });
  const agreements = await prisma.partnerAgreement.findMany({ where: { category: 'DIAGNOSTICS', status: 'ACTIVE', orgId: { not: null } }, include: { benefits: { select: { code: true } } } });
  const benefitFor = new Map(agreements.map((a) => [a.orgId!, a.benefits[0]?.code ?? null]));
  const testsBy = new Map<string, Map<string, { id: string; name: string; params: LabParameter[]; price: number }>>();
  let slots = 0;

  for (const [i, lab] of labs.entries()) {
    const imaging = i % 2 === 0 || benefitFor.has(lab.id);
    const list = [...CATALOGUE.filter((t) => imaging || !t.imaging), PACKAGE(benefitFor.get(lab.id) ?? null)];
    const m = new Map<string, { id: string; name: string; params: LabParameter[]; price: number }>();
    for (const t of list) {
      const price = Math.round((t.price * (0.9 + (i % 4) * 0.05)) / 1000) * 1000;
      const row = await prisma.labTest.create({
        data: { orgId: lab.id, code: t.code, name: t.name, category: t.category, modality: t.modality ?? null, sampleType: t.sampleType, requiresPrescription: !!t.modality && t.modality !== 'ULTRASOUND', homeCollection: t.home, fastingHours: t.fasting ?? 0, preparation: t.prep ?? (t.fasting ? `Fast for ${t.fasting} hours before the sample (water is fine).` : null), turnaroundHours: t.tat, pricePaise: price, benefitCode: 'benefitCode' in t ? (t as { benefitCode: string | null }).benefitCode : null, parameters: t.params as unknown as Prisma.InputJsonValue, isDemo: true },
      });
      m.set(t.code, { id: row.id, name: row.name, params: t.params, price });
    }
    testsBy.set(lab.id, m);
    const partner = benefitFor.has(lab.id);
    const rows: Prisma.LabSlotCreateManyInput[] = [];
    for (let d = 0; d < 10; d++) {
      for (let h = 8; h < 12; h += 0.5) rows.push({ orgId: lab.id, kind: 'LAB_VISIT', startsAt: istAt(d, Math.floor(h), (h % 1) * 60), endsAt: istAt(d, Math.floor(h + 0.5), ((h + 0.5) % 1) * 60), capacity: 4, memberFree: partner ? 1 : 0 });
      for (let h = 7; h < 11; h++) rows.push({ orgId: lab.id, kind: 'HOME_COLLECTION', startsAt: istAt(d, h), endsAt: istAt(d, h + 1), capacity: 3, memberFree: partner ? 1 : 0 });
      if (imaging) for (let h = 10; h < 17; h++) rows.push({ orgId: lab.id, kind: 'IMAGING', startsAt: istAt(d, h), endsAt: istAt(d, h + 1), capacity: 1, memberFree: 0 });
    }
    slots += (await prisma.labSlot.createMany({ data: rows, skipDuplicates: true })).count;
  }

  /* ---------------- sample bookings ---------------- */
  let seq = 900000;
  const users = new Map((await prisma.user.findMany({ where: { email: { in: ['member', 'member1', 'member2', 'member3', 'member4', 'member5'].map((e) => `${e}@${DOMAIN}`) } } })).map((u) => [u.email.split('@')[0], u]));
  const FEMALE = new Set(['Diya', 'Ananya', 'Ishita', 'Meera', 'Saanvi']);
  const sexOf = (n: string) => (FEMALE.has(n.split(' ')[0]) ? 'FEMALE' : 'MALE');

  async function slotAt(orgId: string, kind: LabSlotKind, at: Date, free = false) {
    const s = await prisma.labSlot.upsert({ where: { orgId_kind_startsAt: { orgId, kind, startsAt: at } }, update: {}, create: { orgId, kind, startsAt: at, endsAt: new Date(at.getTime() + 3_600_000), capacity: 4, memberFree: 1 } });
    await prisma.labSlot.update({ where: { id: s.id }, data: { booked: { increment: 1 }, ...(free ? { freeBooked: { increment: 1 } } : {}) } });
    return s;
  }

  async function booking(o: { user: { id: string; name: string }; orgId: string; codes: string[]; kind: LabSlotKind; at: Date; status: 'BOOKED' | 'COLLECTED' | 'PROCESSING' | 'REPORT_READY'; values?: Record<string, Record<string, string>>; impression?: string; benefit?: boolean; age?: number; rx?: object; rxPending?: boolean; home?: string }) {
    const lab = labs.find((l) => l.id === o.orgId)!;
    const tests = o.codes.map((c) => testsBy.get(o.orgId)!.get(c)!);
    let benefitUsageId: string | undefined;
    if (o.benefit) {
      const mem = await prisma.membership.findFirst({ where: { userId: o.user.id, status: 'ACTIVE' }, include: { plan: { include: { benefits: { where: { category: 'DIAGNOSTICS', agreement: { orgId: o.orgId } } } } } } });
      const b = mem?.plan.benefits[0];
      if (mem && b) benefitUsageId = (await prisma.benefitUsage.create({ data: { membershipId: mem.id, benefitId: b.id, providerOrgId: o.orgId, recordedByUserId: o.user.id, usedAt: new Date(o.at.getTime() - DAY), note: 'Lab booking (sample)' } })).id;
    }
    const slot = await slotAt(o.orgId, o.kind, o.at, !!benefitUsageId);
    const fee = benefitUsageId ? 0 : tests.reduce((s, t) => s + t.price, 0);
    const created = new Date(Math.min(o.at.getTime() - DAY, Date.now() - 3_600_000));
    const collected = o.status !== 'BOOKED' ? new Date(o.at.getTime() + 15 * 60_000) : null;
    const reportAt = o.status === 'REPORT_READY' ? new Date(o.at.getTime() + 20 * 3_600_000) : null;
    const code = `HNW-LB-${++seq}`;
    const events: Prisma.LabBookingEventCreateWithoutBookingInput[] = [{ label: 'Booked', at: created }];
    if (o.rx && !o.rxPending) events.push({ label: 'Prescription verified', at: new Date(created.getTime() + 3_600_000) });
    if (collected) events.push({ label: o.kind === 'IMAGING' ? 'Scan done' : 'Sample collected', at: collected });
    if (o.status === 'PROCESSING' || reportAt) events.push({ label: 'Processing at the lab', at: new Date(collected!.getTime() + 2 * 3_600_000) });
    if (reportAt) events.push({ label: 'Report ready', note: 'Verified by Dr Sample Pathologist, MD (sample)', at: reportAt });
    const b = await prisma.labBooking.create({
      data: {
        code, userId: o.user.id, orgId: o.orgId, slotId: slot.id, kind: o.kind, freePlace: !!benefitUsageId, status: o.status,
        rxStatus: o.rx ? (o.rxPending ? 'PENDING' : 'VERIFIED') : 'NOT_REQUIRED', rxCipher: o.rx ? encryptJson(o.rx) : null,
        patientCipher: encryptJson({ patientName: o.user.name, patientAge: o.age ?? 34, patientSex: sexOf(o.user.name), phone: '9876500000', ...(o.home ? { address: o.home, pincode: '411001' } : {}) }),
        totalPaise: tests.reduce((s, t) => s + t.price, 0), feePaise: fee, gateway: fee ? 'sandbox' : null, gatewayRef: fee ? `sbx_seed_${code}` : null, paidAt: fee ? created : null,
        benefitUsageId, idempotencyKey: `seed-${code}`, collectedAt: collected, reportAt, settledAt: reportAt && fee ? reportAt : null, consentAt: created, isDemo: true, createdAt: created,
        items: { create: tests.map((t) => ({ testId: t.id, name: t.name, pricePaise: benefitUsageId ? 0 : t.price })) },
        events: { create: events },
      },
    });
    if (fee) {
      await prisma.ledgerTransaction.create({ data: { kind: 'LAB_FEE_COLLECTED', memo: `${code} lab booking`, createdAt: created, entries: { create: [{ account: 'ASSET:GATEWAY_CLEARING', debitPaise: fee }, { account: 'LIABILITY:CUSTOMER_FUNDS_HELD', orgId: o.orgId, creditPaise: fee }] } } });
      if (reportAt) {
        const s = labSplit(fee);
        await prisma.ledgerTransaction.create({ data: { kind: 'LAB_SETTLED', memo: `${code} report released`, createdAt: reportAt, entries: { create: [{ account: 'LIABILITY:CUSTOMER_FUNDS_HELD', orgId: o.orgId, debitPaise: fee }, { account: 'LIABILITY:PROVIDER_PAYABLE', orgId: o.orgId, creditPaise: s.providerNet }, { account: 'REVENUE:PLATFORM_COMMISSION', creditPaise: s.platformFee }, { account: 'LIABILITY:GST_OUTPUT_ON_COMMISSION', creditPaise: s.gst }] } } });
      }
    }
    if (reportAt) {
      await prisma.labReport.create({ data: { bookingId: b.id, releasedAt: reportAt, releasedById: o.user.id, resultsCipher: encryptJson({ results: tests.map((t, k) => ({ testId: t.id, name: t.name, values: o.values?.[o.codes[k]] ?? {}, parameters: t.params, remarks: t.params.length ? undefined : 'No abnormality detected (sample).' })), impression: o.impression, verifiedBy: 'Dr Sample Pathologist, MD (sample)', labName: lab.displayName, releasedAt: reportAt.toISOString() }) } });
      await prisma.medicalRecord.create({ data: { userId: o.user.id, kind: o.kind === 'IMAGING' ? 'IMAGING' : 'LAB_REPORT', source: 'HNW_LAB', title: tests.map((t) => t.name).join(', ').slice(0, 100), recordDate: collected!, provider: lab.displayName, labBookingId: b.id, notesCipher: encryptJson({ notes: `${o.user.name} · ${code}${o.impression ? ` · ${o.impression}` : ''}` }), isDemo: true, createdAt: reportAt } });
    }
    return b;
  }

  const member = users.get('member');
  const punelab = labs.find((l) => l.city === 'Pune' && benefitFor.has(l.id));
  let bookings = 0;
  if (member && punelab) {
    await booking({ user: member, orgId: punelab.id, codes: ['CBC', 'FBS', 'LIPID'], kind: 'LAB_VISIT', at: istAt(-160, 8, 30), status: 'REPORT_READY', values: { CBC: { hb: '14.6', wbc: '6.8', platelets: '245' }, FBS: { glucose_f: '96' }, LIPID: { chol: '198', ldl: '118', hdl: '46', tg: '142' } } });
    await booking({ user: member, orgId: punelab.id, codes: ['HEALTH-CHECK'], kind: 'HOME_COLLECTION', at: istAt(-75, 7), status: 'REPORT_READY', benefit: true, home: '12 Sample Lane, Koregaon Park, Pune', values: { 'HEALTH-CHECK': { glucose_f: '108', chol: '224', hb: '14.1', creatinine: '0.9', tsh: '2.1' } }, impression: 'Fasting glucose and cholesterol above range. Discuss with your doctor. (sample)' });
    await booking({ user: member, orgId: punelab.id, codes: ['FBS', 'HBA1C', 'LIPID'], kind: 'LAB_VISIT', at: istAt(-12, 9), status: 'REPORT_READY', values: { FBS: { glucose_f: '101' }, HBA1C: { hba1c: '5.9' }, LIPID: { chol: '205', ldl: '128', hdl: '44', tg: '160' } } });
    await booking({ user: member, orgId: punelab.id, codes: ['CBC', 'TSH'], kind: 'HOME_COLLECTION', at: istAt(1, 8), status: 'BOOKED', home: '12 Sample Lane, Koregaon Park, Pune' });
    bookings += 4;

    // Vault: uploaded records, an MRI booked against a prescription in the vault, and a share with the demo doctor.
    const rxRec = await prisma.medicalRecord.create({ data: { userId: member.id, kind: 'PRESCRIPTION', source: 'UPLOAD', title: 'Orthopaedic prescription — knee MRI advised (sample)', recordDate: new Date(Date.now() - 5 * DAY), provider: 'Dr Sample Orthopaedics, Pune (sample)', notesCipher: encryptJson({ notes: 'Right knee pain after a fall 3 weeks ago; locking episodes. Advised: MRI right knee (plain). (sample)' }), isDemo: true } });
    await prisma.medicalRecord.create({ data: { userId: member.id, kind: 'DISCHARGE_SUMMARY', source: 'UPLOAD', title: 'Discharge summary — appendectomy 2019 (sample)', recordDate: new Date('2019-06-14T00:00:00Z'), provider: 'Sample City Hospital (sample)', notesCipher: encryptJson({ notes: 'Laparoscopic appendectomy. Uneventful recovery. (sample)' }), isDemo: true } });
    await prisma.medicalRecord.create({ data: { userId: member.id, kind: 'VACCINATION', source: 'UPLOAD', title: 'Influenza vaccine 2026 (sample)', recordDate: new Date(Date.now() - 60 * DAY), provider: 'Sample clinic', isDemo: true } });
    await booking({ user: member, orgId: punelab.id, codes: ['MRI-KNEE'], kind: 'IMAGING', at: istAt(3, 11), status: 'BOOKED', rx: { rxRecordId: rxRec.id, referringDoctor: 'Dr Sample Orthopaedics (sample)', clinicalReason: 'Right knee pain with locking after a fall (sample)' }, rxPending: true });
    bookings++;
    const doctorUser = await prisma.user.findUnique({ where: { email: `opd-doctor@${DOMAIN}` }, include: { professional: true } });
    const latest = await prisma.medicalRecord.findFirst({ where: { userId: member.id, source: 'HNW_LAB' }, orderBy: { recordDate: 'desc' } });
    if (doctorUser?.professional && latest) {
      const share = await prisma.recordShare.create({ data: { userId: member.id, professionalId: doctorUser.professional.id, purpose: 'Review of sugar and cholesterol results (sample)', expiresAt: new Date(Date.now() + 14 * DAY), createdAt: new Date(Date.now() - 2 * DAY), items: { create: [{ recordId: latest.id }, { recordId: rxRec.id }] } } });
      await prisma.recordAccess.create({ data: { recordId: latest.id, shareId: share.id, viewerUserId: doctorUser.id, viewerName: doctorUser.professional.fullName, action: 'Viewed record', at: new Date(Date.now() - DAY) } });
    }
  }

  // The demo lab's own queue (lab@ — the first sample lab).
  const demoLab = labs[0];
  if (demoLab) {
    const ppl = ['member1', 'member2', 'member3', 'member4', 'member5'].map((k) => users.get(k)).filter(Boolean) as { id: string; name: string }[];
    const pick = (k: number) => ppl[k % ppl.length];
    for (let k = 0; k < 8; k++) {
      await booking({ user: pick(k), orgId: demoLab.id, codes: [['CBC', 'LIPID'], ['FBS', 'HBA1C'], ['TSH'], ['KFT', 'LFT'], ['VITD'], ['URINE', 'CBC'], ['ECG'], ['LIPID']][k], kind: k === 6 ? 'LAB_VISIT' : k % 2 ? 'HOME_COLLECTION' : 'LAB_VISIT', at: istAt(-(5 + k * 9), 8 + (k % 3)), status: 'REPORT_READY', age: 28 + k * 5, home: k % 2 ? '4 Sample Street, Banjara Hills, Hyderabad' : undefined, values: { CBC: { hb: String(12.5 + k * 0.3), wbc: '7.1', platelets: '260' }, LIPID: { chol: String(180 + k * 9), ldl: String(98 + k * 6), hdl: '48', tg: String(120 + k * 10) }, FBS: { glucose_f: String(92 + k * 4) }, HBA1C: { hba1c: '5.5' }, TSH: { tsh: '3.2' }, KFT: { creatinine: '1.0', urea: '28' }, LFT: { alt: '34', ast: '29', bilirubin: '0.8' }, VITD: { vitd: '21' }, URINE: { ph: '6', sg: '1.015' } } });
    }
    await booking({ user: pick(0), orgId: demoLab.id, codes: ['CBC', 'FBS'], kind: 'LAB_VISIT', at: istAt(0, 9), status: 'BOOKED', age: 41 });
    await booking({ user: pick(1), orgId: demoLab.id, codes: ['LIPID', 'TSH'], kind: 'HOME_COLLECTION', at: istAt(0, 10), status: 'BOOKED', age: 37, home: '4 Sample Street, Banjara Hills, Hyderabad' });
    await booking({ user: pick(2), orgId: demoLab.id, codes: ['KFT'], kind: 'LAB_VISIT', at: istAt(0, 8), status: 'COLLECTED', age: 66 });
    await booking({ user: pick(3), orgId: demoLab.id, codes: ['HBA1C', 'VITD'], kind: 'LAB_VISIT', at: istAt(-1, 9), status: 'PROCESSING', age: 52 });
    await booking({ user: pick(4), orgId: demoLab.id, codes: ['CT-CHEST'], kind: 'IMAGING', at: istAt(1, 12), status: 'BOOKED', age: 58, rx: { referringDoctor: 'Dr Sample Pulmonologist (sample)', clinicalReason: 'Persistent cough for 6 weeks; abnormal chest X-ray (sample)', rxRecordId: undefined, rxCode: undefined }, rxPending: true });
    bookings += 13;
  }
  return { tests: await prisma.labTest.count(), slots, bookings };
}
