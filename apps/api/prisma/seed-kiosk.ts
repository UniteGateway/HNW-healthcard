/**
 * Health kiosk sample data (Module 25). The operator, its kiosks, devices, serial numbers and calibration
 * certificates are fictional and marked "(Sample)" / isDemo. Readings belong to sample members only.
 */
import type { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { DEFAULT_KIOSK_FEES, classifyReading, maskName, saleCommission, voucherQuote, type KioskDeviceType, type MeasurementValues } from '@hnw/validation';
import { encryptJson, sha256 } from '../src/common/crypto';
import { LedgerService } from '../src/finance/ledger.service';

const DOMAIN = 'hnw-demo.example';
const DAY = 86_400_000;
const ago = (d: number) => new Date(Date.now() - d * DAY);
const ahead = (d: number) => new Date(Date.now() + d * DAY);

const KIOSKS = [
  { name: 'Swasthya Point — Kothrud Market (Sample)', addressLine: 'Shop 4, Kothrud Market, Paud Road', city: 'Pune', state: 'Maharashtra', pincode: '411038', status: 'ACTIVE' },
  { name: 'Swasthya Point — Baner Pharmacy Corner (Sample)', addressLine: 'Ground floor, Baner Road', city: 'Pune', state: 'Maharashtra', pincode: '411045', status: 'ACTIVE' },
  { name: 'Swasthya Point — Andheri Station (Sample)', addressLine: 'Concourse level, Andheri East', city: 'Mumbai', state: 'Maharashtra', pincode: '400069', status: 'ACTIVE' },
  { name: 'Swasthya Point — Sitabuldi (Sample)', addressLine: 'Main Road, Sitabuldi', city: 'Nagpur', state: 'Maharashtra', pincode: '440012', status: 'ACTIVE' },
  { name: 'Swasthya Point — Nashik Road (Sample)', addressLine: 'Bus stand complex, Nashik Road', city: 'Nashik', state: 'Maharashtra', pincode: '422101', status: 'PENDING' },
] as const;

const DEVICES: Array<{ type: KioskDeviceType; make: string; model: string }> = [
  { type: 'BP_MONITOR', make: 'SampleMed', model: 'BP-200 (fictional)' },
  { type: 'PULSE_OXIMETER', make: 'SampleMed', model: 'OX-10 (fictional)' },
  { type: 'GLUCOMETER', make: 'GlucoSample', model: 'GS-5 (fictional)' },
  { type: 'THERMOMETER', make: 'SampleMed', model: 'IR-3 (fictional)' },
  { type: 'WEIGHING_SCALE', make: 'WeighWell', model: 'WS-150 (fictional)' },
  { type: 'STADIOMETER', make: 'WeighWell', model: 'HT-2 (fictional)' },
];

export async function seedKiosk(prisma: PrismaClient) {
  if (await prisma.organization.count({ where: { type: 'KIOSK_OPERATOR' } })) return { skipped: true };
  const hash = await bcrypt.hash('HnwDemo@2026', 10);
  const ledger = new LedgerService();
  const fees = DEFAULT_KIOSK_FEES;

  const owner = await prisma.user.upsert({ where: { email: `kiosk@${DOMAIN}` }, create: { email: `kiosk@${DOMAIN}`, name: 'Mr Prakash Jadhav (Sample)', passwordHash: hash, phone: '9820460001', phoneVerifiedAt: new Date(), city: 'Pune', isDemo: true }, update: {} });
  const staff = await prisma.user.upsert({ where: { email: `kioskstaff@${DOMAIN}` }, create: { email: `kioskstaff@${DOMAIN}`, name: 'Ms Sneha More (Sample)', passwordHash: hash, city: 'Pune', isDemo: true }, update: {} });
  const org = await prisma.organization.create({
    data: {
      type: 'KIOSK_OPERATOR', legalName: 'Swasthya Point Health Kiosks LLP (fictional)', displayName: 'Swasthya Point Kiosks (Sample)', slug: 'swasthya-point-kiosks-sample',
      contactEmail: `kiosk@${DOMAIN}`, contactPhone: '0206100000', addressLine: '12, Karve Road', city: 'Pune', state: 'Maharashtra', pincode: '411004',
      gstin: '27AAAAA0000A1Z5', verificationStatus: 'VERIFIED', verifiedAt: ago(120), platformFeeBps: 0, isDemo: true,
      description: 'A fictional franchise partner running HNW health kiosks in markets and transit hubs. Sample listing.',
      members: { create: [{ userId: owner.id, role: 'OWNER' }, { userId: staff.id, role: 'STAFF' }] },
      credentials: { create: [
        { type: 'BUSINESS_REGISTRATION', number: 'AAA-0000 (fictional LLPIN)', issuingAuthority: 'Registrar of Companies (fictional)', status: 'VERIFIED', isDemo: true },
        { type: 'GST_REGISTRATION', number: '27AAAAA0000A1Z5', issuingAuthority: 'GSTN (fictional)', status: 'VERIFIED', isDemo: true },
      ] },
    },
  });

  const kiosks = [];
  for (const [i, k] of KIOSKS.entries()) {
    const kiosk = await prisma.kiosk.create({ data: { ...k, code: `HNW-KS-${String(i + 1).padStart(4, '0')}`, orgId: org.id, hours: '8 am – 8 pm, every day', approvedAt: k.status === 'ACTIVE' ? ago(100) : null, isDemo: true } });
    const devs = [];
    for (const [j, d] of DEVICES.entries()) {
      // Variety for the demo: the Andheri glucometer is overdue for calibration; the Sitabuldi oximeter is out of service.
      const overdue = i === 2 && d.type === 'GLUCOMETER';
      const oos = i === 3 && d.type === 'PULSE_OXIMETER';
      const dueSoon = i === 1 && d.type === 'BP_MONITOR';
      const dev = await prisma.kioskDevice.create({ data: {
        kioskId: kiosk.id, ...d, serialNumber: `SMP-${i + 1}${j + 1}-${1000 + i * 10 + j}`,
        calibratedAt: overdue ? ago(380) : ago(60), calibrationDueAt: overdue ? ago(15) : dueSoon ? ahead(9) : ahead(300),
        certificateRef: `CAL/${2026}/${String(i * 10 + j + 100)} (fictional lab)`, status: oos ? 'OUT_OF_SERVICE' : 'ACTIVE',
      } });
      if (i < 2) await prisma.kioskDeviceCheck.create({ data: { deviceId: dev.id, checkedById: staff.id, result: 'PASS', note: 'Control reading within range', checkedAt: new Date(Date.now() - 2 * 3_600_000) } });
      devs.push(dev);
    }
    kiosks.push({ kiosk, devs });
  }
  await prisma.counter.upsert({ where: { key: 'kiosk' }, create: { key: 'kiosk', value: KIOSKS.length }, update: { value: KIOSKS.length } });

  /* ---------------- past visits by sample members with active memberships ---------------- */
  const members = await prisma.membership.findMany({ where: { status: 'ACTIVE', user: { email: { startsWith: 'member' } } }, include: { user: { select: { email: true } } }, orderBy: { createdAt: 'asc' }, take: 8 });
  const READINGS: MeasurementValues[][] = [
    [{ type: 'BLOOD_PRESSURE', systolic: 122, diastolic: 78, pulse: 72 }, { type: 'SPO2', spo2: 98, pulse: 74 }, { type: 'WEIGHT', kg: 71.4 }, { type: 'HEIGHT', cm: 174 }],
    [{ type: 'BLOOD_PRESSURE', systolic: 146, diastolic: 92, pulse: 80 }, { type: 'GLUCOSE', mgdl: 118, fasting: true }, { type: 'WEIGHT', kg: 82 }, { type: 'HEIGHT', cm: 168 }],
    [{ type: 'TEMPERATURE', celsius: 36.8 }, { type: 'SPO2', spo2: 97, pulse: 68 }],
    [{ type: 'GLUCOSE', mgdl: 162, fasting: false }, { type: 'BLOOD_PRESSURE', systolic: 128, diastolic: 84, pulse: 76 }],
    [{ type: 'BLOOD_PRESSURE', systolic: 116, diastolic: 74, pulse: 66 }, { type: 'WEIGHT', kg: 58.2 }, { type: 'HEIGHT', cm: 160 }],
  ];
  const deviceFor = (devs: Array<{ id: string; type: string }>, t: string) => devs.find((d) => d.type === ({ BLOOD_PRESSURE: 'BP_MONITOR', SPO2: 'PULSE_OXIMETER', GLUCOSE: 'GLUCOMETER', TEMPERATURE: 'THERMOMETER', WEIGHT: 'WEIGHING_SCALE', HEIGHT: 'STADIOMETER' } as Record<string, string>)[t])!.id;
  let visit = 0;
  for (let n = 0; n < 14; n++) {
    const m = members[n % Math.max(1, members.length)];
    if (!m) break;
    const { kiosk, devs } = kiosks[n % 4]!;
    const when = ago(2 + n * 6);
    const set = READINGS[n % READINGS.length]!;
    visit += 1;
    const code = `HNW-KV-${String(visit).padStart(6, '0')}`;
    const s = await prisma.kioskSession.create({ data: { code, kioskId: kiosk.id, userId: m.userId, membershipId: m.id, holderMasked: maskName(m.holderName), operatorUserId: staff.id, status: 'COMPLETED', consentAt: when, startedAt: when, completedAt: new Date(when.getTime() + 12 * 60_000), feePaise: fees.sessionFeePaise, isDemo: true } });
    for (const v of set) await prisma.kioskMeasurement.create({ data: { sessionId: s.id, userId: m.userId, deviceId: deviceFor(devs, v.type), type: v.type, valuesCipher: encryptJson(v), flag: classifyReading(v).flag, takenAt: when } });
    const flagged = set.filter((v) => classifyReading(v).flag !== 'NORMAL');
    if (flagged.length) await prisma.kioskReferral.create({ data: { sessionId: s.id, userId: m.userId, specialty: 'general-medicine', urgency: 'SOON', reasons: [...new Set(flagged.map((v) => v.type))], status: n % 3 === 0 ? 'BOOKED' : 'SUGGESTED', createdAt: when } });
    await prisma.$transaction((tx) => ledger.post(tx, { kind: 'KIOSK_SCREENING_FEE', memo: `${code} screening visit at ${kiosk.code} (sample)`, entries: [{ account: 'EXPENSE:KIOSK_SCREENING_FEES', debitPaise: fees.sessionFeePaise }, { account: 'LIABILITY:PROVIDER_PAYABLE', orgId: org.id, creditPaise: fees.sessionFeePaise }] }));
  }
  await prisma.counter.upsert({ where: { key: 'kiosk-visit' }, create: { key: 'kiosk-visit', value: visit }, update: { value: visit } });

  /* ---------------- memberships sold at kiosks ---------------- */
  const plan = await prisma.membershipPlan.findUnique({ where: { tier: 'SILVER' } });
  let sales = 0;
  if (plan && plan.status === 'ACTIVE') {
    const q = voucherQuote(plan.pricePaise, plan.gstRateBps, 1, 0);
    const commission = saleCommission(q.basePaise, fees);
    const buyers = [['Ramesh Kulkarni (Sample)', '9820470011'], ['Anita Shinde (Sample)', '9820470012'], ['Imran Shaikh (Sample)', '9820470013']] as const;
    for (const [i, [name, phone]] of buyers.entries()) {
      const when = ago(10 + i * 15);
      const seq = await prisma.counter.upsert({ where: { key: 'voucher-order' }, create: { key: 'voucher-order', value: 1 }, update: { value: { increment: 1 } } });
      const oc = `HNW-VO-${String(seq.value).padStart(6, '0')}`;
      const o = await prisma.voucherOrder.create({ data: { code: oc, buyerOrgId: org.id, buyerUserId: staff.id, planId: plan.id, quantity: 1, unitPaise: q.unitPaise, basePaise: q.basePaise, gstRateBps: q.gstRateBps, gstPaise: q.gstPaise, totalPaise: q.totalPaise, idempotencyKey: `kiosk_seed_${i}`, status: 'SUCCEEDED', gateway: 'sandbox', gatewayRef: `sandbox_seed_kiosk_${i}`, paidAt: when, isDemo: true, createdAt: when } });
      const v = await prisma.membershipVoucher.create({ data: { reference: oc.replace('HNW-VO-', 'HNW-GV-') + '-0001', orderId: o.id, orgId: org.id, planId: plan.id, purpose: 'KIOSK', status: 'ASSIGNED', basePaise: q.basePaise, codeHash: sha256(`HNWG-SAMPLE-KIOSK-${i}`), codeLast4: `K00${i}`, codeIssuedAt: when, recipientName: name, recipientPhoneCipher: encryptJson(phone), recipientMasked: `••••••${phone.slice(-4)}`, expiresAt: ahead(365 - 10 - i * 15), isDemo: true, createdAt: when } });
      await prisma.kioskSale.create({ data: { code: `HNW-KSL-${String(i + 1).padStart(6, '0')}`, kioskId: kiosks[i % 3]!.kiosk.id, orgId: org.id, operatorUserId: staff.id, voucherOrderId: o.id, voucherId: v.id, tier: plan.tier, buyerName: name, buyerPhoneCipher: encryptJson(phone), buyerMasked: `••••••${phone.slice(-4)}`, basePaise: q.basePaise, totalPaise: q.totalPaise, commissionPaise: commission, idempotencyKey: `seed-kiosk-sale-${i}`, isDemo: true, createdAt: when } });
      await prisma.$transaction(async (tx) => {
        await ledger.post(tx, { kind: 'VOUCHER_SALE', memo: `${oc} ${plan.name} sold at kiosk (sample)`, entries: [{ account: 'ASSET:GATEWAY_CLEARING', debitPaise: q.totalPaise }, { account: 'LIABILITY:MEMBERSHIP_VOUCHERS_UNREDEEMED', creditPaise: q.basePaise }, { account: 'LIABILITY:GST_OUTPUT_ON_MEMBERSHIP', creditPaise: q.gstPaise }] });
        await ledger.post(tx, { kind: 'KIOSK_SALE_COMMISSION', memo: `HNW-KSL-${String(i + 1).padStart(6, '0')} commission (sample)`, entries: [{ account: 'EXPENSE:KIOSK_SALE_COMMISSION', debitPaise: commission }, { account: 'LIABILITY:PROVIDER_PAYABLE', orgId: org.id, creditPaise: commission }] });
      });
      sales += 1;
    }
    await prisma.counter.upsert({ where: { key: 'kiosk-sale' }, create: { key: 'kiosk-sale', value: sales }, update: { value: sales } });
  }

  /* ---------------- one earlier payout, and maintenance tickets ---------------- */
  const gross = 6 * fees.sessionFeePaise;
  const tds = Math.round((gross * fees.tdsBps) / 10_000);
  await prisma.kioskPayout.create({ data: { code: 'HNW-KP-00001', orgId: org.id, grossPaise: gross, tdsPaise: tds, netPaise: gross - tds, reference: 'TEST-SAMPLE01', createdById: owner.id, isDemo: true, createdAt: ago(30) } });
  await prisma.$transaction((tx) => ledger.post(tx, { kind: 'KIOSK_PAYOUT', memo: 'HNW-KP-00001 payout (sample)', entries: [{ account: 'LIABILITY:PROVIDER_PAYABLE', orgId: org.id, debitPaise: gross }, { account: 'LIABILITY:TDS_194H_PAYABLE', creditPaise: tds }, { account: 'ASSET:GATEWAY_CLEARING', creditPaise: gross - tds }] }));
  await prisma.counter.upsert({ where: { key: 'kiosk-payout' }, create: { key: 'kiosk-payout', value: 1 }, update: { value: 1 } });
  const oxi = kiosks[3]!.devs.find((d) => d.type === 'PULSE_OXIMETER')!;
  const glu = kiosks[2]!.devs.find((d) => d.type === 'GLUCOMETER')!;
  await prisma.kioskTicket.create({ data: { code: 'HNW-KT-00001', kioskId: kiosks[3]!.kiosk.id, deviceId: oxi.id, category: 'DEVICE_FAULT', description: 'Display flickers and readings jump between values. Taken out of service.', raisedById: staff.id, createdAt: ago(3) } });
  await prisma.kioskTicket.create({ data: { code: 'HNW-KT-00002', kioskId: kiosks[2]!.kiosk.id, deviceId: glu.id, category: 'CALIBRATION', description: 'Calibration certificate expired; technician visit requested.', status: 'IN_PROGRESS', raisedById: owner.id, createdAt: ago(12) } });
  await prisma.kioskTicket.create({ data: { code: 'HNW-KT-00003', kioskId: kiosks[0]!.kiosk.id, category: 'SUPPLIES', description: 'Need 200 glucometer strips and 2 adult BP cuffs.', status: 'RESOLVED', resolution: 'Delivered by the supplier', resolvedAt: ago(20), raisedById: staff.id, createdAt: ago(25) } });
  await prisma.counter.upsert({ where: { key: 'kiosk-ticket' }, create: { key: 'kiosk-ticket', value: 3 }, update: { value: 3 } });

  return { kiosks: kiosks.length, devices: kiosks.length * DEVICES.length, visits: visit, sales };
}
