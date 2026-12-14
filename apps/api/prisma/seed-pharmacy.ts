/**
 * Pharmacy (MEDIPAX) sample data: a medicine catalogue, 10 fictional pharmacies with stock and pharmacists,
 * offers and a few orders for the demo member. Idempotent: skipped when the first sample pharmacy exists.
 * Every name is fictional and marked Sample. Licence numbers are placeholders, not real registrations.
 */
import * as bcrypt from 'bcryptjs';
import type { PrismaClient, Prisma } from '@prisma/client';
import { pharmacySplit } from '@hnw/validation';
import { encryptJson } from '../src/common/crypto';
import { StorageService, blobStoreFactory } from '../src/storage/storage.service';
import type { PrismaService } from '../src/common/prisma.service';

const DOMAIN = 'hnw-demo.example';
const DAY = 86_400_000;
const MFR = 'Sample Pharma Labs (fictional)';

type M = [name: string, generic: string, strength: string, form: string, pack: string, schedule: 'OTC' | 'G' | 'H' | 'H1' | 'X', category: string, mrp: number];
const MEDICINES: M[] = [
  ['Paracetamol', 'Paracetamol', '500 mg', 'TABLET', '15 tablets', 'OTC', 'Pain & fever', 30],
  ['Feverease', 'Paracetamol', '500 mg', 'TABLET', '15 tablets', 'OTC', 'Pain & fever', 22],
  ['Paracetamol', 'Paracetamol', '650 mg', 'TABLET', '15 tablets', 'OTC', 'Pain & fever', 34],
  ['Ibuprofen', 'Ibuprofen', '400 mg', 'TABLET', '15 tablets', 'G', 'Pain & fever', 38],
  ['Cetirizine', 'Cetirizine', '10 mg', 'TABLET', '10 tablets', 'OTC', 'Cold & allergy', 25],
  ['Allerfree', 'Cetirizine', '10 mg', 'TABLET', '10 tablets', 'OTC', 'Cold & allergy', 18],
  ['Saline nasal spray', 'Sodium chloride', '0.65%', 'SPRAY', '20 ml', 'OTC', 'Cold & allergy', 95],
  ['Montelukast', 'Montelukast', '10 mg', 'TABLET', '10 tablets', 'H', 'Respiratory', 145],
  ['Salbutamol inhaler', 'Salbutamol', '100 mcg', 'INHALER', '200 doses', 'H', 'Respiratory', 160],
  ['Metformin', 'Metformin', '500 mg', 'TABLET', '20 tablets', 'H', 'Diabetes', 42],
  ['Glycomin SR', 'Metformin', '500 mg', 'TABLET', '20 tablets', 'H', 'Diabetes', 30],
  ['Glimepiride', 'Glimepiride', '1 mg', 'TABLET', '15 tablets', 'H', 'Diabetes', 85],
  ['Glucose test strips', 'Blood glucose test strip', '50 strips', 'DEVICE', '50 strips', 'OTC', 'Health devices', 950],
  ['Atorvastatin', 'Atorvastatin', '10 mg', 'TABLET', '15 tablets', 'H', 'Heart & blood pressure', 110],
  ['Lipocare', 'Atorvastatin', '10 mg', 'TABLET', '15 tablets', 'H', 'Heart & blood pressure', 78],
  ['Amlodipine', 'Amlodipine', '5 mg', 'TABLET', '15 tablets', 'H', 'Heart & blood pressure', 48],
  ['Amlocard', 'Amlodipine', '5 mg', 'TABLET', '15 tablets', 'H', 'Heart & blood pressure', 32],
  ['Telmisartan', 'Telmisartan', '40 mg', 'TABLET', '15 tablets', 'H', 'Heart & blood pressure', 98],
  ['Losartan', 'Losartan', '50 mg', 'TABLET', '15 tablets', 'H', 'Heart & blood pressure', 76],
  ['Digital BP monitor', 'Blood pressure monitor', 'Upper arm', 'DEVICE', '1 unit', 'OTC', 'Health devices', 2200],
  ['Digital thermometer', 'Thermometer', 'Standard', 'DEVICE', '1 unit', 'OTC', 'Health devices', 250],
  ['Pantoprazole', 'Pantoprazole', '40 mg', 'TABLET', '15 tablets', 'H', 'Stomach & digestion', 120],
  ['Pantocid-S', 'Pantoprazole', '40 mg', 'TABLET', '15 tablets', 'H', 'Stomach & digestion', 84],
  ['Omeprazole', 'Omeprazole', '20 mg', 'CAPSULE', '15 capsules', 'H', 'Stomach & digestion', 62],
  ['Antacid gel', 'Aluminium hydroxide + magnesium hydroxide', '170 ml', 'SUSPENSION', '170 ml', 'OTC', 'Stomach & digestion', 115],
  ['ORS', 'Oral rehydration salts', '21.8 g', 'SACHET', '1 sachet', 'OTC', 'Stomach & digestion', 22],
  ['Ondansetron', 'Ondansetron', '4 mg', 'TABLET', '10 tablets', 'H', 'Stomach & digestion', 68],
  ['Amoxicillin', 'Amoxicillin', '500 mg', 'CAPSULE', '15 capsules', 'H', 'Antibiotics', 110],
  ['Azithromycin', 'Azithromycin', '500 mg', 'TABLET', '3 tablets', 'H', 'Antibiotics', 120],
  ['Cefixime', 'Cefixime', '200 mg', 'TABLET', '10 tablets', 'H1', 'Antibiotics', 180],
  ['Levofloxacin', 'Levofloxacin', '500 mg', 'TABLET', '10 tablets', 'H1', 'Antibiotics', 135],
  ['Levothyroxine', 'Levothyroxine', '50 mcg', 'TABLET', '100 tablets', 'H', 'Thyroid', 175],
  ['Vitamin C', 'Ascorbic acid', '500 mg', 'TABLET', '15 tablets', 'OTC', 'Vitamins & supplements', 55],
  ['Vitamin D3', 'Cholecalciferol', '60000 IU', 'CAPSULE', '4 capsules', 'OTC', 'Vitamins & supplements', 130],
  ['Calcium + D3', 'Calcium carbonate + vitamin D3', '500 mg', 'TABLET', '15 tablets', 'OTC', 'Vitamins & supplements', 120],
  ['Multivitamin', 'Multivitamin and minerals', 'Daily', 'TABLET', '30 tablets', 'OTC', 'Vitamins & supplements', 260],
  ['Zinc', 'Zinc sulphate', '50 mg', 'TABLET', '15 tablets', 'OTC', 'Vitamins & supplements', 60],
  ['Iron + folic acid', 'Ferrous fumarate + folic acid', '100 mg', 'TABLET', '15 tablets', 'OTC', 'Vitamins & supplements', 45],
  ['Povidone-iodine ointment', 'Povidone-iodine', '5%', 'OINTMENT', '15 g', 'OTC', 'First aid', 75],
  ['Crepe bandage', 'Elastic bandage', '10 cm', 'DEVICE', '1 roll', 'OTC', 'First aid', 140],
  ['Clotrimazole cream', 'Clotrimazole', '1%', 'CREAM', '15 g', 'OTC', 'Skin care', 85],
  ['Calamine lotion', 'Calamine', '8%', 'SUSPENSION', '100 ml', 'OTC', 'Skin care', 110],
  ['Methylphenidate', 'Methylphenidate', '10 mg', 'TABLET', '10 tablets', 'X', 'Pain & fever', 90],
];

const PHARMACIES = [
  { name: 'Sahyadri Sample Pharmacy', city: 'Pune', state: 'Maharashtra', pincode: '411045', area: 'Baner Road', pins: ['411045', '411007', '411008', '411021'] },
  { name: 'CareWell Sample Chemists', city: 'Pune', state: 'Maharashtra', pincode: '411004', area: 'FC Road', pins: ['411004', '411005', '411016'] },
  { name: 'Deccan Sample Medicals', city: 'Pune', state: 'Maharashtra', pincode: '411030', area: 'Sadashiv Peth', pins: ['411030', '411002', '411045'] },
  { name: 'Riverside Sample Pharmacy', city: 'Pune', state: 'Maharashtra', pincode: '411001', area: 'Camp', pins: ['411001', '411013'] },
  { name: 'Harbour Sample Chemists', city: 'Mumbai', state: 'Maharashtra', pincode: '400050', area: 'Bandra West', pins: ['400050', '400051', '400052'] },
  { name: 'Lakeside Sample Pharmacy', city: 'Mumbai', state: 'Maharashtra', pincode: '400076', area: 'Powai', pins: ['400076', '400072'] },
  { name: 'Marine Sample Medicals', city: 'Mumbai', state: 'Maharashtra', pincode: '400020', area: 'Churchgate', pins: ['400020', '400021'] },
  { name: 'Charminar Sample Pharmacy', city: 'Hyderabad', state: 'Telangana', pincode: '500001', area: 'Abids', pins: ['500001', '500004'] },
  { name: 'Hitec Sample Chemists', city: 'Hyderabad', state: 'Telangana', pincode: '500081', area: 'Madhapur', pins: ['500081', '500032', '500084'] },
  { name: 'Banjara Sample Medicals', city: 'Hyderabad', state: 'Telangana', pincode: '500034', area: 'Banjara Hills', pins: ['500034', '500033'] },
];

const rnd = (seed: number) => () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);

export async function seedPharmacy(prisma: PrismaClient) {
  if (await prisma.organization.findFirst({ where: { type: 'PHARMACY', displayName: PHARMACIES[0].name } })) return { skipped: true };
  const hash = await bcrypt.hash('HnwDemo@2026', 10);
  const now = new Date();
  const r = rnd(42);

  const meds = [];
  for (const [name, genericName, strength, form, packSize, schedule, category, mrp] of MEDICINES) {
    meds.push(await prisma.medicine.upsert({
      where: { name_strength_form: { name, strength, form } },
      create: { name, genericName, strength, form, packSize, schedule, category, manufacturer: MFR, mrpPaise: mrp * 100, isDemo: true, description: schedule === 'X' ? 'Listed for reference only. Schedule X medicines are not sold online on HNW.' : `${genericName} ${strength}. Sample catalogue entry for demonstration.` },
      update: {},
    }));
  }
  const sellable = meds.filter((m) => m.schedule !== 'X');

  const orgs = [];
  for (const [i, p] of PHARMACIES.entries()) {
    const email = i === 0 ? `pharmacy@${DOMAIN}` : `pharmacy${i + 1}@${DOMAIN}`;
    const owner = await prisma.user.upsert({ where: { email }, create: { email, name: i === 0 ? 'Ritu Deshpande (Sample)' : `Pharmacist ${i + 1} (Sample)`, passwordHash: hash, phone: `98200${String(10000 + i).slice(-5)}`, city: p.city, isDemo: true }, update: {} });
    const slug = p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const org = await prisma.organization.create({
      data: {
        type: 'PHARMACY', legalName: `${p.name} Pvt Ltd (fictional)`, displayName: p.name, slug, contactEmail: email, contactPhone: `020${String(41000000 + i * 1111)}`.slice(0, 10),
        addressLine: `${12 + i}, ${p.area}`, city: p.city, state: p.state, pincode: p.pincode, verificationStatus: 'VERIFIED', verifiedAt: new Date(now.getTime() - 60 * DAY), platformFeeBps: 800, isDemo: true,
        description: `Neighbourhood pharmacy on ${p.area} with a registered pharmacist on every shift. Sample listing.`,
        members: { create: { userId: owner.id, role: 'OWNER' } },
        pharmacyProfile: { create: { homeDelivery: true, storePickup: true, servicePincodes: p.pins, openingHours: i % 3 === 0 ? '8:00 am – 11:00 pm' : '9:00 am – 10:00 pm', deliveryEstimate: 'Same day within the delivery area' } },
        credentials: {
          create: [
            { type: 'DRUG_LICENCE_RETAIL', number: `SAMPLE-DL-20/21-${1000 + i}`, issuingAuthority: `${p.state} FDA (sample)`, issuedAt: new Date(now.getTime() - 400 * DAY), expiresAt: new Date(now.getTime() + 900 * DAY), status: 'VERIFIED', isDemo: true },
            { type: 'GST_REGISTRATION', number: `SAMPLE-GST-${2000 + i}`, issuingAuthority: 'GSTN (sample)', issuedAt: new Date(now.getTime() - 400 * DAY), status: 'VERIFIED', isDemo: true },
          ],
        },
      },
    });
    const ph = await prisma.professional.create({ data: { orgId: org.id, userId: owner.id, fullName: owner.name, role: 'PHARMACIST', qualifications: 'B.Pharm (sample)', registrationCouncil: `${p.state} State Pharmacy Council (sample)`, registrationNumber: `SAMPLE-PH-${3000 + i}`, yearsExperience: 4 + i, verificationStatus: 'VERIFIED', isDemo: true } });
    await prisma.credential.create({ data: { orgId: org.id, professionalId: ph.id, type: 'PHARMACIST_REGISTRATION', number: `SAMPLE-PH-${3000 + i}`, issuingAuthority: `${p.state} State Pharmacy Council (sample)`, issuedAt: new Date(now.getTime() - 1000 * DAY), expiresAt: new Date(now.getTime() + 700 * DAY), status: 'VERIFIED', isDemo: true } });

    // A pharmacy stocks most of the catalogue, at or below MRP.
    for (const [j, m] of sellable.entries()) {
      if (i > 0 && r() < 0.25) continue;
      const price = Math.round((m.mrpPaise * (0.82 + r() * 0.18)) / 100) * 100;
      const prod = await prisma.pharmacyProduct.create({ data: { orgId: org.id, medicineId: m.id, pricePaise: Math.min(price, m.mrpPaise), mrpPaise: m.mrpPaise, isDemo: true } });
      const batches = [{ no: `B${i}${j}A`, months: 8 + Math.floor(r() * 16), qty: 20 + Math.floor(r() * 80) }];
      if (j % 5 === 0) batches.push({ no: `B${i}${j}B`, months: 2, qty: 6 });
      if (i === 0 && j % 13 === 3) batches.push({ no: `B${i}${j}S`, months: 0.6, qty: 4 });
      for (const b of batches) {
        const batch = await prisma.stockBatch.create({ data: { productId: prod.id, batchNo: b.no, expiresOn: new Date(now.getTime() + b.months * 30 * DAY), qtyOnHand: b.qty, purchasePricePaise: Math.round(prod.pricePaise * 0.7) } });
        await prisma.stockMovement.create({ data: { batchId: batch.id, kind: 'RECEIPT', qty: b.qty, actorUserId: owner.id, reason: 'Opening stock (sample)', at: new Date(now.getTime() - 20 * DAY) } });
      }
    }
    if (i < 4) {
      await prisma.pharmacyDiscount.create({ data: { orgId: org.id, name: '10% off over-the-counter medicines', percentBps: 1000, appliesTo: 'OTC', minOrderPaise: 0 } });
      if (i === 0) await prisma.pharmacyDiscount.create({ data: { orgId: org.id, name: 'Vitamins week: 15% off', percentBps: 1500, appliesTo: 'CATEGORY', category: 'Vitamins & supplements', minOrderPaise: 30000, endsAt: new Date(now.getTime() + 20 * DAY) } });
    }
    orgs.push({ org, owner });
  }

  // Sample orders for the demo member from the first pharmacy.
  const member = await prisma.user.findUnique({ where: { email: `member@${DOMAIN}` }, include: { addresses: true } });
  let orders = 0;
  if (member) {
    const { org, owner } = orgs[0];
    const addr = member.addresses[0];
    const delivery = { patientName: member.name, phone: member.phone ?? '9876500000', line1: '402, Sample Residency', line2: 'Baner', city: 'Pune', state: 'Maharashtra', pincode: addr?.pincode ?? '411045' };
    const prods = await prisma.pharmacyProduct.findMany({ where: { orgId: org.id }, include: { medicine: true, batches: { orderBy: { expiresOn: 'desc' } } } });
    const pick = (name: string, strength: string) => prods.find((p) => p.medicine.name === name && p.medicine.strength === strength)!;
    const make = async (seq: number, lines: Array<{ p: (typeof prods)[number]; qty: number }>, status: 'DELIVERED' | 'PLACED', placedAt: Date, rx?: { id: string }) => {
      const code = `HNW-PO-${900000 + seq}`;
      const items = lines.map(({ p, qty }) => {
        const b = p.batches[0];
        const otc = p.medicine.schedule === 'OTC';
        const gross = p.pricePaise * qty;
        const disc = otc ? Math.floor(gross * 0.1) : 0;
        return { productId: p.id, medicineId: p.medicineId, name: p.medicine.name, strength: p.medicine.strength, packSize: p.medicine.packSize, schedule: p.medicine.schedule, qty, unitPricePaise: p.pricePaise, mrpPaise: p.mrpPaise, discountPaise: disc, lineTotalPaise: gross - disc, batches: [{ batchId: b.id, batchNo: b.batchNo, expiresOn: b.expiresOn.toISOString().slice(0, 10), qty }] as unknown as Prisma.InputJsonValue };
      });
      const gross = items.reduce((s, x) => s + x.unitPricePaise * x.qty, 0);
      const disc = items.reduce((s, x) => s + x.discountPaise, 0);
      const total = gross - disc;
      const delivered = status === 'DELIVERED';
      const o = await prisma.pharmacyOrder.create({
        data: {
          code, userId: member.id, orgId: org.id, status, rxStatus: rx ? (delivered ? 'APPROVED' : 'PENDING') : 'NOT_REQUIRED', rxId: rx?.id, rxConsentAt: rx ? placedAt : null,
          mode: 'HOME_DELIVERY', deliveryCipher: encryptJson(delivery), city: 'Pune', pincode: delivery.pincode, grossPaise: gross, discountPaise: disc, deliveryFeePaise: 0, totalPaise: total, commissionBps: 800,
          gateway: 'sandbox', gatewayRef: `sbx_pay_seed_${seq}`, paidAt: placedAt, idempotencyKey: `seed-${code}`, isDemo: true, createdAt: placedAt,
          ...(delivered ? { confirmedAt: new Date(placedAt.getTime() + 20 * 60_000), packedAt: new Date(placedAt.getTime() + 50 * 60_000), dispatchedAt: new Date(placedAt.getTime() + 70 * 60_000), deliveredAt: new Date(placedAt.getTime() + 140 * 60_000), settledAt: new Date(placedAt.getTime() + 140 * 60_000), riderName: 'Sunil (Sample)', riderPhone: '9820011111' } : {}),
          items: { create: items },
          events: { create: [{ label: 'Order placed', at: placedAt, actorUserId: member.id }, ...(delivered ? [{ label: 'Accepted', at: new Date(placedAt.getTime() + 20 * 60_000) }, { label: 'Packed', at: new Date(placedAt.getTime() + 50 * 60_000) }, { label: 'Out for delivery', note: 'With Sunil (Sample)', at: new Date(placedAt.getTime() + 70 * 60_000) }, { label: 'Delivered', note: 'Confirmed with your code.', at: new Date(placedAt.getTime() + 140 * 60_000) }] : [])] },
        },
      });
      for (const it of items) for (const b of it.batches as unknown as Array<{ batchId: string; qty: number }>) {
        await prisma.stockBatch.update({ where: { id: b.batchId }, data: { qtyOnHand: { decrement: b.qty } } });
        await prisma.stockMovement.create({ data: { batchId: b.batchId, kind: 'SALE', qty: -b.qty, orderId: o.id, actorUserId: member.id, at: placedAt } });
      }
      await prisma.ledgerTransaction.create({ data: { kind: 'PHARMACY_COLLECTED', memo: `${code} medicine order`, createdAt: placedAt, entries: { create: [{ account: 'ASSET:GATEWAY_CLEARING', debitPaise: total }, { account: 'LIABILITY:CUSTOMER_FUNDS_HELD', orgId: org.id, creditPaise: total }] } } });
      if (delivered) {
        const s = pharmacySplit(total, 0, 800);
        await prisma.ledgerTransaction.create({ data: { kind: 'PHARMACY_SETTLED', memo: `${code} delivered`, createdAt: o.deliveredAt!, entries: { create: [{ account: 'LIABILITY:CUSTOMER_FUNDS_HELD', orgId: org.id, debitPaise: total }, { account: 'LIABILITY:PROVIDER_PAYABLE', orgId: org.id, creditPaise: s.providerNet }, { account: 'REVENUE:PLATFORM_COMMISSION', creditPaise: s.platformFee }, { account: 'LIABILITY:GST_OUTPUT_ON_COMMISSION', creditPaise: s.gst }] } } });
      }
      orders++;
      return o;
    };
    await make(1, [{ p: pick('Vitamin D3', '60000 IU'), qty: 1 }, { p: pick('ORS', '21.8 g'), qty: 4 }, { p: pick('Digital thermometer', 'Standard'), qty: 1 }], 'DELIVERED', new Date(now.getTime() - 34 * DAY));
    // A prescription uploaded by the member (a sample PDF) for a regular medicine, delivered 3 days ago and still returnable.
    const pdf = Buffer.from('%PDF-1.4\n% Sample prescription for demonstration only\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
    const file = await new StorageService(prisma as unknown as PrismaService, blobStoreFactory()).saveGenerated(pdf, 'prescription-sample.pdf', 'application/pdf', { userId: member.id });
    const rx = await prisma.pharmacyRx.create({ data: { code: 'HNW-PX-900001', userId: member.id, source: 'UPLOAD', fileId: file.id, cipher: encryptJson({ doctorName: 'Dr Anil Joshi (Sample)', doctorRegNo: 'SAMPLE-MMC-12345', patientName: member.name, issuedOn: new Date(now.getTime() - 40 * DAY).toISOString() }), issuedOn: new Date(now.getTime() - 40 * DAY), isDemo: true } });
    await make(2, [{ p: pick('Metformin', '500 mg'), qty: 2 }, { p: pick('Atorvastatin', '10 mg'), qty: 1 }], 'DELIVERED', new Date(now.getTime() - 3 * DAY), rx);
    // One waiting for the pharmacist to check the prescription.
    await make(3, [{ p: pick('Amoxicillin', '500 mg'), qty: 1 }, { p: pick('Paracetamol', '650 mg'), qty: 1 }], 'PLACED', new Date(now.getTime() - 2 * 3_600_000), rx);
    const met = pick('Metformin', '500 mg');
    await prisma.refillReminder.create({ data: { userId: member.id, medicineId: met.medicineId, orgId: org.id, everyDays: 30, nextDueAt: new Date(now.getTime() + 27 * DAY) } });
    await prisma.pharmacistQuery.create({ data: { userId: member.id, orgId: org.id, medicineId: met.medicineId, questionCipher: encryptJson({ text: 'Should metformin be taken before or after food? (sample question)' }), answerCipher: encryptJson({ text: 'Take it with or right after a meal to reduce stomach upset. Follow your doctor’s timing. (sample answer)', by: owner.name }), answeredAt: new Date(now.getTime() - 2 * DAY), createdAt: new Date(now.getTime() - 3 * DAY) } });
    void owner;
  }
  return { medicines: meds.length, pharmacies: orgs.length, orders };
}
