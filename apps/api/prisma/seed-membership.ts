/**
 * Membership tiers, sample partner agreements and a demo member card. Idempotent: does nothing if plans exist.
 * Everything here is fictional SAMPLE data. Prices are indicative (priceApproved = false) and proposed benefits
 * (free MRI/CT, pharmacy savings, express delivery, the insurance incentive) stay behind DRAFT agreements, so the
 * benefit engine never shows them to members.
 */
import { randomBytes } from 'crypto';
import { PrismaClient, type BenefitCategory, type MembershipTier } from '@prisma/client';
import { CONSENT_VERSION } from '@hnw/validation';

const DOMAIN = 'hnw-demo.example';
const DAY = 86_400_000;

type B = { code: string; title: string; description: string; category: BenefitCategory; limitCount?: number; period?: 'YEAR' | 'MONTH' | 'TERM'; familyEligible?: boolean; self?: boolean; agreement?: string; restrictions?: string };

export async function seedMembership(prisma: PrismaClient) {
  if (await prisma.membershipPlan.count()) return { skipped: true };
  const org = (name: string) => prisma.organization.findFirst({ where: { displayName: { startsWith: name } }, select: { id: true, displayName: true, city: true } });
  const sahyadri = await org('Sahyadri Sample Hospital');
  const lakeview = await org('Lakeview Sample Medical Centre');
  const punelab = await org('Accurate Diagnostics 8');
  const mumbailab = await org('Insight Diagnostics 9');

  const now = Date.now();
  const agreements: Record<string, string> = {};
  const A = async (key: string, d: { title: string; partnerName: string; orgId?: string; category: BenefitCategory; cities: string[]; status: 'ACTIVE' | 'DRAFT'; settlementTerms: string }) => {
    const a = await prisma.partnerAgreement.create({
      data: { reference: `AGR-SMP-${String(Object.keys(agreements).length + 1).padStart(3, '0')}`, startsAt: new Date(now - 60 * DAY), endsAt: new Date(now + 670 * DAY), isDemo: true, ...d, title: `${d.title} (Sample agreement)` },
    });
    agreements[key] = a.id;
  };
  await A('OPD_PUNE', { title: 'Member OPD consultations', partnerName: sahyadri?.displayName ?? 'Sample hospital', orgId: sahyadri?.id, category: 'OPD', cities: ['Pune'], status: 'ACTIVE', settlementTerms: 'HNW pays ₹600 per redeemed consultation, monthly in arrears.' });
  await A('OPD_MUMBAI', { title: 'Member OPD consultations', partnerName: lakeview?.displayName ?? 'Sample hospital', orgId: lakeview?.id, category: 'OPD', cities: ['Mumbai'], status: 'ACTIVE', settlementTerms: 'HNW pays ₹700 per redeemed consultation, monthly in arrears.' });
  await A('LAB_PUNE', { title: 'Preventive health check & lab tests', partnerName: punelab?.displayName ?? 'Sample lab', orgId: punelab?.id, category: 'DIAGNOSTICS', cities: ['Pune'], status: 'ACTIVE', settlementTerms: 'Package rate ₹1,200 per health check; 20% off listed test prices funded by the lab.' });
  await A('LAB_MUMBAI', { title: 'Preventive health check & lab tests', partnerName: mumbailab?.displayName ?? 'Sample lab', orgId: mumbailab?.id, category: 'DIAGNOSTICS', cities: ['Mumbai'], status: 'ACTIVE', settlementTerms: 'Package rate ₹1,300 per health check.' });
  await A('MRI', { title: 'Free MRI/CT scans', partnerName: 'Imaging partner — not yet signed', category: 'DIAGNOSTICS', cities: [], status: 'DRAFT', settlementTerms: 'Proposed. Requires a signed imaging partner agreement and clinical ordering rules.' });
  await A('PHARMACY', { title: 'Up to 80% pharmacy savings', partnerName: 'Pharmacy partner — not yet signed', category: 'PHARMACY', cities: [], status: 'DRAFT', settlementTerms: 'Proposed. Location-specific; subject to pharmacy partner agreements and regulations.' });
  await A('DELIVERY', { title: '30-minute medicine delivery', partnerName: 'Delivery partner — not yet signed', category: 'PHARMACY', cities: [], status: 'DRAFT', settlementTerms: 'Proposed. City-specific service levels to be agreed.' });
  await A('INSURANCE', { title: '₹1 crore insurance incentive', partnerName: 'Licensed insurer — approval required', category: 'FINANCE', cities: [], status: 'DRAFT', settlementTerms: 'Disabled. Needs a licensed insurer to approve product, policy terms, pricing and distribution model.' });

  const common: B[] = [
    { code: 'DIGITAL_CARD', title: 'HNW digital membership card', description: 'QR card accepted at partner desks.', category: 'SUPPORT', self: true },
    { code: 'MEMBER_SUPPORT', title: 'Member help desk', description: 'Help with bookings, benefits and partners.', category: 'SUPPORT', self: true },
    { code: 'INFRA_MARKETPLACE', title: 'Healthcare marketplace requests', description: 'Request eligible bed admissions, lab capacity, home-care staff and home equipment.', category: 'HOSPITAL', self: true, restrictions: 'Availability is never guaranteed; providers confirm every request.' },
  ];
  const opd = (n: number): B[] => [
    { code: 'OPD_PUNE', title: `${n} free OPD consultations a year`, description: 'General medicine or specialist OPD at the partner hospital.', category: 'OPD', limitCount: n, agreement: 'OPD_PUNE', familyEligible: n > 2, restrictions: 'Book ahead; subject to doctor availability.' },
    { code: 'OPD_MUMBAI', title: `${n} free OPD consultations a year`, description: 'General medicine or specialist OPD at the partner hospital.', category: 'OPD', limitCount: n, agreement: 'OPD_MUMBAI', familyEligible: n > 2, restrictions: 'Book ahead; subject to doctor availability.' },
  ];
  const lab = (n: number): B[] => [
    { code: 'HEALTH_CHECK_PUNE', title: n > 1 ? `${n} preventive health checks a year` : 'Annual preventive health check', description: 'Basic blood panel, sugar, lipids and vitals at the partner lab.', category: 'DIAGNOSTICS', limitCount: n, agreement: 'LAB_PUNE', restrictions: 'Fasting sample; book a slot.' },
    { code: 'HEALTH_CHECK_MUMBAI', title: n > 1 ? `${n} preventive health checks a year` : 'Annual preventive health check', description: 'Basic blood panel, sugar, lipids and vitals at the partner lab.', category: 'DIAGNOSTICS', limitCount: n, agreement: 'LAB_MUMBAI', restrictions: 'Fasting sample; book a slot.' },
  ];
  const proposed: B[] = [
    { code: 'FREE_MRI_CT', title: 'Free MRI/CT scan', description: 'When clinically ordered by a doctor.', category: 'DIAGNOSTICS', limitCount: 1, agreement: 'MRI' },
    { code: 'PHARMACY_SAVINGS', title: 'Up to 80% pharmacy savings', description: 'On eligible generic medicines.', category: 'PHARMACY', agreement: 'PHARMACY' },
    { code: 'EXPRESS_DELIVERY', title: '30-minute medicine delivery', description: 'In serviced pin codes.', category: 'PHARMACY', agreement: 'DELIVERY' },
  ];

  const plans: Array<{ tier: MembershipTier; name: string; tagline: string; price: number; family: number; status: 'ACTIVE' | 'PROPOSED'; benefits: B[] }> = [
    { tier: 'OXYGEN', name: 'Oxygen', tagline: 'Essential access for individuals', price: 999, family: 0, status: 'ACTIVE', benefits: [...common] },
    { tier: 'SILVER', name: 'Silver', tagline: 'Everyday care for you', price: 2_999, family: 0, status: 'ACTIVE', benefits: [...common, ...opd(2), ...lab(1)] },
    { tier: 'GOLD', name: 'Gold', tagline: 'Care for you and a partner', price: 5_999, family: 1, status: 'ACTIVE', benefits: [...common, ...opd(4), ...lab(1), ...proposed.slice(0, 1)] },
    { tier: 'PLATINUM', name: 'Platinum', tagline: 'Complete care for the family', price: 11_999, family: 3, status: 'ACTIVE', benefits: [...common, ...opd(8), ...lab(2), ...proposed, { code: 'INSURANCE_1CR', title: '₹1 crore insurance incentive', description: 'Linked to HNWmart purchases.', category: 'FINANCE', agreement: 'INSURANCE' }] },
    { tier: 'ELITE', name: 'Elite', tagline: 'Proposed premium tier — not yet available', price: 24_999, family: 4, status: 'PROPOSED', benefits: [...common, ...opd(12), ...lab(4), ...proposed] },
  ];
  for (const [i, p] of plans.entries()) {
    await prisma.membershipPlan.create({
      data: {
        tier: p.tier,
        name: p.name,
        tagline: p.tagline,
        pricePaise: p.price * 100,
        familySeats: p.family,
        status: p.status,
        priceApproved: false,
        sortOrder: i,
        isDemo: true,
        benefits: {
          create: p.benefits.map((b, j) => ({
            code: b.code,
            title: b.title,
            description: b.description,
            category: b.category,
            limitCount: b.limitCount ?? null,
            period: b.period ?? 'YEAR',
            familyEligible: b.familyEligible ?? false,
            cities: [],
            selfProvided: !!b.self,
            agreementId: b.agreement ? agreements[b.agreement] : null,
            restrictions: b.restrictions,
            sortOrder: j,
          })),
        },
      },
    });
  }

  // Demo member: Platinum card in Pune, phone verified, consents recorded, one OPD visit used.
  const member = await prisma.user.findUnique({ where: { email: `member@${DOMAIN}` } });
  if (member) {
    await prisma.user.update({ where: { id: member.id }, data: { city: 'Pune', phoneVerifiedAt: new Date() } });
    const platinum = await prisma.membershipPlan.findUniqueOrThrow({ where: { tier: 'PLATINUM' }, include: { benefits: true } });
    const start = new Date(now - 45 * DAY);
    const end = new Date(start);
    end.setUTCFullYear(end.getUTCFullYear() + 1);
    const m = await prisma.membership.create({
      data: { cardNumber: '6075000000000015', verifyToken: randomBytes(24).toString('base64url'), userId: member.id, planId: platinum.id, status: 'ACTIVE', holderName: member.name, city: 'Pune', activatedAt: start, startsAt: start, endsAt: end, isDemo: true },
    });
    const base = platinum.pricePaise;
    const gst = Math.round(base * 0.18);
    await prisma.membershipOrder.create({
      data: { code: 'HNW-MO-SAMPLE-1', membershipId: m.id, userId: member.id, planId: platinum.id, kind: 'NEW', basePaise: base, gstRateBps: 1800, gstPaise: gst, totalPaise: base + gst, status: 'SUCCEEDED', gateway: 'sandbox', gatewayRef: 'sbx_sample_membership', idempotencyKey: 'seed-member-platinum', paidAt: start },
    });
    await prisma.ledgerTransaction.create({
      data: { kind: 'MEMBERSHIP_FEE', memo: 'HNW-MO-SAMPLE-1 Platinum (new, sample)', entries: { create: [
        { account: 'ASSET:GATEWAY_CLEARING', debitPaise: base + gst },
        { account: 'REVENUE:MEMBERSHIP_FEES', creditPaise: base },
        { account: 'LIABILITY:GST_OUTPUT_ON_MEMBERSHIP', creditPaise: gst },
      ] } },
    });
    const opdBenefit = platinum.benefits.find((b) => b.code === 'OPD_PUNE');
    const hospitalOwner = sahyadri ? await prisma.orgMembership.findFirst({ where: { orgId: sahyadri.id, role: 'OWNER' } }) : null;
    if (opdBenefit && hospitalOwner) {
      await prisma.benefitUsage.create({ data: { membershipId: m.id, benefitId: opdBenefit.id, providerOrgId: sahyadri!.id, recordedByUserId: hospitalOwner.userId, note: 'General medicine OPD (sample)', usedAt: new Date(now - 12 * DAY) } });
    }
  }

  // Consent history for every demo user (terms + privacy at sign-up).
  const users = await prisma.user.findMany({ where: { isDemo: true }, select: { id: true } });
  await prisma.consentRecord.createMany({
    data: users.flatMap((u) => [
      { userId: u.id, purpose: 'TERMS_OF_USE', granted: true, version: CONSENT_VERSION, source: 'seed' },
      { userId: u.id, purpose: 'PRIVACY_NOTICE', granted: true, version: CONSENT_VERSION, source: 'seed' },
    ]),
  });
  return { skipped: false, plans: plans.length, agreements: Object.keys(agreements).length };
}

if (require.main === module) {
  const prisma = new PrismaClient();
  seedMembership(prisma)
    .then((r) => console.log('Membership seed:', JSON.stringify(r)))
    .catch((e) => {
      console.error(e);
      process.exit(1);
    })
    .finally(() => prisma.$disconnect());
}
