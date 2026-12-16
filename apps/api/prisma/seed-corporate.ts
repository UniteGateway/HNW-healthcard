/**
 * Corporate memberships and gifting sample data (Module 23, M03-013/014/016): three fictional companies
 * (two verified, one awaiting verification), an employee roster, paid voucher orders with invoices,
 * vouchers at every stage, sponsored memberships with benefit use for the counts-only reports, and one
 * member gift order. Every row is marked sample. Idempotent.
 */
import { randomBytes } from 'node:crypto';
import * as bcrypt from 'bcryptjs';
import type { MembershipPlan, Organization, PrismaClient, User } from '@prisma/client';
import { voucherQuote, volumeDiscountBps } from '@hnw/validation';
import { encryptJson, sha256 } from '../src/common/crypto';
import { LedgerService } from '../src/finance/ledger.service';
import { VOUCHER_ACCOUNTS } from '../src/corporate/corporate.service';
import { newCardNumber } from '../src/membership/membership.service';

const DOMAIN = 'hnw-demo.example';
const DAY = 86_400_000;
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const COMPANIES = [
  { key: 'sahyadri', name: 'Sahyadri Infotech', legal: 'Sahyadri Infotech Private Limited (fictional)', city: 'Pune', state: 'Maharashtra', pincode: '411057', gstin: '27AAACS1234F1Z5', owner: 'Neha Joshi (Sample)', status: 'VERIFIED' as const },
  { key: 'konkan', name: 'Konkan Logistics', legal: 'Konkan Logistics Limited (fictional)', city: 'Mumbai', state: 'Maharashtra', pincode: '400093', gstin: '27AABCK5678M1Z2', owner: 'Rohan Desai (Sample)', status: 'VERIFIED' as const },
  { key: 'deccan', name: 'Deccan Foods', legal: 'Deccan Foods Private Limited (fictional)', city: 'Hyderabad', state: 'Telangana', pincode: '500081', gstin: '36AAECD9012K1Z8', owner: 'Farah Ali (Sample)', status: 'PENDING' as const },
];

const FIRST = ['Aditi', 'Rahul', 'Sneha', 'Vikram', 'Pooja', 'Arjun', 'Kiran', 'Meghna', 'Nikhil', 'Shreya', 'Tanvi', 'Yash', 'Ishaan', 'Ritu', 'Omkar', 'Lata', 'Sameer', 'Priya', 'Gaurav', 'Divya', 'Harsh', 'Anjali', 'Varun', 'Neel', 'Swati', 'Manoj', 'Rekha', 'Akash'];
const LAST = ['Patil', 'Kulkarni', 'Deshpande', 'Rao', 'Iyer', 'Gokhale', 'Shinde', 'Menon', 'Bhat', 'Pawar', 'Nair', 'Joshi', 'Mehta', 'Kapoor'];
const DEPTS = ['Engineering', 'Engineering', 'Engineering', 'Operations', 'Engineering', 'Operations', 'Finance', 'Engineering', 'Operations', 'Human resources'];

export async function seedCorporate(prisma: PrismaClient) {
  if (await prisma.organization.findFirst({ where: { type: 'CORPORATE', displayName: 'Sahyadri Infotech (Sample)' } })) return { skipped: true };
  const ledger = new LedgerService();
  const now = Date.now();
  const at = (days: number) => new Date(now + days * DAY);
  const hash = await bcrypt.hash('HnwDemo@2026', 10);
  const plans = Object.fromEntries((await prisma.membershipPlan.findMany()).map((p) => [p.tier, p])) as Record<string, MembershipPlan>;
  const staff = await prisma.user.findUnique({ where: { email: `hospital@${DOMAIN}` } });
  if (!plans.GOLD || !staff) return { skipped: true, reason: 'plans or hospital user missing' };

  const orgs: Record<string, { org: Organization; owner: User }> = {};
  for (const [i, c] of COMPANIES.entries()) {
    const email = i === 0 ? `corporate@${DOMAIN}` : `corporate${i + 1}@${DOMAIN}`;
    const owner = await prisma.user.upsert({ where: { email }, create: { email, name: c.owner, passwordHash: hash, phone: `98400${String(10000 + i).slice(-5)}`, phoneVerifiedAt: at(-200), emailVerifiedAt: at(-200), city: c.city, isDemo: true }, update: {} });
    const verified = c.status === 'VERIFIED';
    const name = `${c.name} (Sample)`;
    const org = await prisma.organization.create({ data: {
      type: 'CORPORATE', legalName: c.legal, displayName: name, slug: slug(name), gstin: c.gstin, contactEmail: `hr@${c.key}.example`, contactPhone: `+91 20 4100 ${1000 + i}`,
      addressLine: `${4 + i} Sample Tech Park`, city: c.city, state: c.state, pincode: c.pincode, verificationStatus: c.status, verifiedAt: verified ? at(-120 + i * 10) : null, isDemo: true,
      description: 'Fictional company used to demonstrate corporate memberships. Not a real business.',
      members: { create: { userId: owner.id, role: 'OWNER' } },
      credentials: { create: [
        { type: 'BUSINESS_REGISTRATION', number: `SAMPLE-CIN-U72${100 + i}MH2015PTC`, issuingAuthority: 'Registrar of Companies (sample)', issuedAt: at(-3000), status: verified ? 'VERIFIED' : 'PENDING', isDemo: true },
        { type: 'GST_REGISTRATION', number: c.gstin, issuingAuthority: 'GSTN (sample)', issuedAt: at(-2500), status: verified ? 'VERIFIED' : 'PENDING', isDemo: true },
      ] },
    } });
    orgs[c.key] = { org, owner };
  }

  /* ---- roster ---- */
  const sahyadri = orgs.sahyadri;
  const employees = [];
  for (let i = 0; i < 28; i++) {
    const name = `${FIRST[i]} ${LAST[i % LAST.length]} (Sample)`;
    employees.push(await prisma.corporateEmployee.create({ data: {
      orgId: sahyadri.org.id, employeeCode: `SI-${1001 + i}`, name, workEmail: `${FIRST[i].toLowerCase()}.${LAST[i % LAST.length].toLowerCase()}@sahyadri.example`,
      department: DEPTS[i % DEPTS.length], status: i >= 26 ? 'LEFT' : 'ACTIVE', leftAt: i >= 26 ? at(-12) : null, isDemo: true, createdAt: at(-60),
    } }));
  }
  const konkanEmps = [];
  for (let i = 0; i < 6; i++) {
    konkanEmps.push(await prisma.corporateEmployee.create({ data: { orgId: orgs.konkan.org.id, employeeCode: `KL-${201 + i}`, name: `${FIRST[27 - i]} ${LAST[(i + 5) % LAST.length]} (Sample)`, workEmail: `staff${201 + i}@konkan.example`, department: i < 4 ? 'Fleet' : 'Accounts', isDemo: true } }));
  }

  /* ---- orders ---- */
  let orderNo = 0;
  async function order(buyer: { org?: Organization; user: User }, tier: string, quantity: number, paidDaysAgo: number) {
    orderNo++;
    const plan = plans[tier];
    const q = voucherQuote(plan.pricePaise, plan.gstRateBps, quantity, volumeDiscountBps(quantity, !!buyer.org));
    const code = `HNW-VO-S${String(orderNo).padStart(4, '0')}`;
    const paidAt = at(-paidDaysAgo);
    const o = await prisma.voucherOrder.create({ data: {
      code, buyerOrgId: buyer.org?.id, buyerUserId: buyer.user.id, planId: plan.id, quantity, unitPaise: q.unitPaise, discountBps: q.discountBps, discountPaise: q.discountPaise,
      basePaise: q.basePaise, gstRateBps: q.gstRateBps, gstPaise: q.gstPaise, totalPaise: q.totalPaise, buyerGstin: buyer.org?.gstin ?? null, poNumber: buyer.org ? `PO-SAMPLE-${400 + orderNo}` : null,
      invoiceNumber: `HNW/VO/SAMPLE/${String(orderNo).padStart(4, '0')}`, status: 'SUCCEEDED', gateway: 'sandbox', gatewayRef: `sbx_seed_${randomBytes(6).toString('hex')}`,
      idempotencyKey: `seed-${code}`, paidAt, isDemo: true, createdAt: paidAt,
    } });
    const vouchers = [];
    for (let i = 0; i < quantity; i++) {
      vouchers.push(await prisma.membershipVoucher.create({ data: {
        reference: `${code.replace('HNW-VO-', 'HNW-GV-')}-${String(i + 1).padStart(4, '0')}`, orderId: o.id, orgId: buyer.org?.id ?? null, purchaserUserId: buyer.org ? null : buyer.user.id,
        planId: plan.id, purpose: buyer.org ? 'EMPLOYEE' : 'GIFT', basePaise: q.perVoucherBasePaise + (i < q.remainder ? 1 : 0), expiresAt: new Date(paidAt.getTime() + 365 * DAY), isDemo: true, createdAt: paidAt,
      } }));
    }
    await ledger.post(prisma as never, { kind: 'VOUCHER_SALE', memo: `${code} ${quantity} × ${plan.name} voucher (sample)`, entries: [
      { account: VOUCHER_ACCOUNTS.GATEWAY_CLEARING, debitPaise: q.totalPaise },
      { account: VOUCHER_ACCOUNTS.UNREDEEMED, creditPaise: q.basePaise },
      { account: VOUCHER_ACCOUNTS.GST_OUTPUT, creditPaise: q.gstPaise },
    ] });
    return { o, plan, vouchers };
  }
  const assignCode = async (id: string, extra: object) => {
    const code = `HNWG-SMPL-${randomBytes(3).toString('hex').toUpperCase().replace(/[01IO]/g, 'X').slice(0, 4)}-${randomBytes(3).toString('hex').toUpperCase().replace(/[01IO]/g, 'Y').slice(0, 4)}`;
    await prisma.membershipVoucher.update({ where: { id }, data: { status: 'ASSIGNED', codeHash: sha256(code), codeLast4: code.slice(-4), codeIssuedAt: at(-5), ...extra } });
  };

  // Sahyadri: 30 Gold seats. 16 activated by employees with HNW accounts, 6 sent and waiting, 8 not yet assigned.
  const gold = await order({ org: sahyadri.org, user: sahyadri.owner }, 'GOLD', 30, 45);
  const freeMembers = await prisma.user.findMany({ where: { email: { startsWith: 'member' }, isDemo: true, hnwMemberships: { none: { status: { in: ['ACTIVE', 'PAID'] } } } }, orderBy: { email: 'desc' }, take: 16 });
  const benefits = await prisma.planBenefit.findMany({ where: { planId: plans.GOLD.id } });
  const benefit = (code: string) => benefits.find((b) => b.code === code);
  const opd = benefit('OPD_PUNE'), tele = benefit('TELECONSULT'), check = benefit('HEALTH_CHECK_PUNE');
  let redeemed = 0;
  for (let i = 0; i < 22; i++) {
    const v = gold.vouchers[i];
    const e = employees[i];
    if (i < 16 && freeMembers[i]) {
      const u = freeMembers[i];
      const when = at(-40 + i);
      const m = await prisma.membership.create({ data: {
        cardNumber: newCardNumber(), verifyToken: randomBytes(24).toString('base64url'), userId: u.id, planId: plans.GOLD.id, status: 'ACTIVE', holderName: u.name, city: 'Pune',
        activatedAt: when, startsAt: when, endsAt: new Date(when.getTime() + 365 * DAY), sponsorName: sahyadri.org.displayName, isDemo: true,
      } });
      await prisma.membershipVoucher.update({ where: { id: v.id }, data: { status: 'REDEEMED', employeeId: e.id, recipientName: e.name, codeLast4: 'SMPL', codeIssuedAt: at(-42), redeemedById: u.id, redeemedAt: when, membershipId: m.id, sponsorAcknowledgedAt: when } });
      await ledger.post(prisma as never, { kind: 'VOUCHER_REDEEMED', memo: `${v.reference} activated (sample)`, entries: [
        { account: VOUCHER_ACCOUNTS.UNREDEEMED, debitPaise: v.basePaise },
        { account: VOUCHER_ACCOUNTS.MEMBERSHIP_REVENUE, creditPaise: v.basePaise },
      ] });
      // Benefit use for the counts-only report: OPD and teleconsults by enough people to show; health checks by too few.
      const uses: Array<[typeof opd, number]> = [];
      if (opd && i < 9) uses.push([opd, -30 + i]);
      if (tele && i % 2 === 0) uses.push([tele, -20 + i]);
      if (check && i < 3) uses.push([check, -10 + i]);
      for (const [b, d] of uses) await prisma.benefitUsage.create({ data: { membershipId: m.id, benefitId: b!.id, recordedByUserId: staff.id, note: 'Sample use', usedAt: at(d) } });
      redeemed++;
    } else {
      await assignCode(v.id, { employeeId: e.id, recipientName: e.name });
    }
  }

  // Sahyadri also bought 6 Silver seats to gift to clients: two sent.
  const silver = await order({ org: sahyadri.org, user: sahyadri.owner }, 'SILVER', 6, 20);
  await assignCode(silver.vouchers[0].id, { purpose: 'GIFT', recipientName: 'Client partner A (Sample)', recipientPhoneCipher: encryptJson('9822000101'), recipientMasked: '••••••0101', message: 'Thank you for a great year together.' });
  await assignCode(silver.vouchers[1].id, { purpose: 'GIFT', recipientName: 'Client partner B (Sample)', recipientPhoneCipher: encryptJson('9822000102'), recipientMasked: '••••••0102', message: 'With our best wishes.' });

  // Konkan: 10 Silver seats, 3 sent.
  const konkan = await order({ org: orgs.konkan.org, user: orgs.konkan.owner }, 'SILVER', 10, 15);
  for (let i = 0; i < 3; i++) await assignCode(konkan.vouchers[i].id, { employeeId: konkanEmps[i].id, recipientName: konkanEmps[i].name });

  // The demo member bought two Gold gift memberships: one sent to a friend, one still to send.
  const member = await prisma.user.findUnique({ where: { email: `member@${DOMAIN}` } });
  if (member) {
    const g = await order({ user: member }, 'GOLD', 2, 7);
    await assignCode(g.vouchers[0].id, { recipientName: 'Meera Sharma (Sample)', recipientPhoneCipher: encryptJson('9890001122'), recipientMasked: '••••••1122', message: 'Happy birthday, Meera! Look after yourself.' });
  }
  return { companies: COMPANIES.length, employees: employees.length + konkanEmps.length, orders: orderNo, sponsoredActive: redeemed };
}
