/**
 * Wealth & financial partner sample data (Modules 12 and 22). Every bank, NBFC, insurer and adviser here is fictional,
 * marked "(Sample)" and isDemo, with invented registration numbers. No real partner agreement is implied.
 */
import type { Prisma, PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PARTNER_REGULATOR, subtypeCategory, type PartnerKind, type ProductInput } from '@hnw/validation';
import { encryptJson } from '../src/common/crypto';

const DOMAIN = 'hnw-demo.example';
const DAY = 86_400_000;
const L = 100_000_00; // ₹1 lakh in paise
const ago = (d: number) => new Date(Date.now() - d * DAY);
const iso = (d: number) => ago(d).toISOString();

type P = Partial<ProductInput> & Pick<ProductInput, 'subtype' | 'name' | 'summary'>;
const base = { features: [], minAge: 21, maxAge: 65, employmentTypes: [], sumInsuredOptionsPaise: [], exclusions: [] };

const PARTNERS: Array<{ key: string; email: string; owner: string; name: string; kind: PartnerKind; city: string; state: string; pincode: string; reg: string; status: 'VERIFIED' | 'PENDING'; about: string; products: P[] }> = [
  {
    key: 'bank', email: `finance@${DOMAIN}`, owner: 'Mr Rohan Desai (Sample)', name: 'Sahyadri Co-operative Bank (Sample)', kind: 'BANK', city: 'Pune', state: 'Maharashtra', pincode: '411004', reg: 'RBI/UCB/MH-0000 (fictional)', status: 'VERIFIED',
    about: 'A fictional scheduled bank used to show how bank partners appear on HNW.',
    products: [
      { subtype: 'PERSONAL', name: 'Sahyadri Personal Loan', summary: 'Unsecured personal loan for salaried members, with no prepayment charge after 12 EMIs.', features: ['No collateral', 'Part-prepay after 12 EMIs at no charge', 'Digital KYC'], minAmountPaise: 50_000_00, maxAmountPaise: 15 * L, minRateBps: 1099, maxRateBps: 1650, minTenureMonths: 12, maxTenureMonths: 60, processingFeeBps: 100, minMonthlyIncomePaise: 25_000_00, employmentTypes: ['SALARIED'] },
      { subtype: 'MEDICAL', name: 'Sahyadri Care Loan', summary: 'For planned treatment at any registered hospital. The bank pays the hospital directly on its estimate.', features: ['Paid straight to the hospital', 'Decision in 2 working days'], minAmountPaise: 25_000_00, maxAmountPaise: 10 * L, minRateBps: 1050, maxRateBps: 1500, minTenureMonths: 6, maxTenureMonths: 48, processingFeeBps: 50, minMonthlyIncomePaise: 20_000_00, employmentTypes: ['SALARIED', 'SELF_EMPLOYED', 'BUSINESS'] },
      { subtype: 'SECURED_GOLD', name: 'Sahyadri Gold Loan', summary: 'Borrow against gold jewellery kept safely in the branch vault.', features: ['Up to 75% of gold value, as RBI allows', 'Same-day at the branch'], minAmountPaise: 10_000_00, maxAmountPaise: 20 * L, minRateBps: 900, maxRateBps: 1200, minTenureMonths: 3, maxTenureMonths: 24, processingFeeBps: 25, maxAge: 75 },
      { subtype: 'CREDIT_CARD', name: 'Sahyadri Wellness Credit Card', summary: 'A credit card issued by the bank, with 5% back on pharmacy and diagnostics spends, capped each month.', features: ['Issued by Sahyadri Bank, not HNW', 'No joining fee in year one', '5% back on health spends, up to ₹500 a month'], minRateBps: 3600, maxRateBps: 4200, minMonthlyIncomePaise: 30_000_00, employmentTypes: ['SALARIED', 'SELF_EMPLOYED'] },
      { subtype: 'FIXED_DEPOSIT', name: 'Sahyadri Health Reserve FD', summary: 'A fixed deposit you can break early for hospital bills without penalty.', features: ['DICGC insured up to ₹5 lakh per depositor', 'No penalty if broken for a hospital bill'], minAmountPaise: 10_000_00, maxAmountPaise: 50 * L, minRateBps: 650, maxRateBps: 725, minTenureMonths: 12, maxTenureMonths: 60, riskLevel: 'LOW', minAge: 18, maxAge: 99 },
      { subtype: 'RECURRING_DEPOSIT', name: 'Sahyadri Monthly RD', summary: 'Save a fixed amount each month, from ₹500.', features: ['From ₹500 a month', 'DICGC insured up to ₹5 lakh'], minAmountPaise: 500_00, maxAmountPaise: 1 * L, minRateBps: 625, maxRateBps: 700, minTenureMonths: 6, maxTenureMonths: 120, riskLevel: 'LOW', minAge: 18, maxAge: 99 },
    ],
  },
  {
    key: 'nbfc', email: `nbfc@${DOMAIN}`, owner: 'Ms Farah Qureshi (Sample)', name: 'Deccan Finserv (Sample)', kind: 'NBFC', city: 'Mumbai', state: 'Maharashtra', pincode: '400051', reg: 'RBI CoR N-13.00000 (fictional)', status: 'VERIFIED',
    about: 'A fictional RBI-registered NBFC focused on healthcare finance.',
    products: [
      { subtype: 'MEDICAL', name: 'Deccan Treatment Finance', summary: 'No-cost EMI on planned surgery at partner hospitals for 3 to 12 months; regular interest beyond that.', features: ['0% for up to 12 months at partner hospitals (the hospital pays the interest)', 'Self-employed welcome'], minAmountPaise: 20_000_00, maxAmountPaise: 8 * L, minRateBps: 0, maxRateBps: 1800, minTenureMonths: 3, maxTenureMonths: 36, processingFeeBps: 200, minMonthlyIncomePaise: 18_000_00, employmentTypes: ['SALARIED', 'SELF_EMPLOYED', 'BUSINESS'] },
      { subtype: 'SECURED_PROPERTY', name: 'Deccan Loan Against Property', summary: 'Larger amounts for business or family needs, secured on residential property.', features: ['Up to 60% of property value', 'Tenure up to 15 years'], minAmountPaise: 5 * L, maxAmountPaise: 200 * L, minRateBps: 975, maxRateBps: 1350, minTenureMonths: 36, maxTenureMonths: 180, processingFeeBps: 100, minMonthlyIncomePaise: 50_000_00, employmentTypes: ['SALARIED', 'SELF_EMPLOYED', 'BUSINESS'], maxAge: 70 },
    ],
  },
  {
    key: 'insurer', email: `insurer@${DOMAIN}`, owner: 'Dr Meera Nair (Sample)', name: 'Suraksha General Insurance (Sample)', kind: 'INSURER', city: 'Bengaluru', state: 'Karnataka', pincode: '560001', reg: 'IRDAI Reg. No. 000 (fictional)', status: 'VERIFIED',
    about: 'A fictional general and health insurer.',
    products: [
      { subtype: 'HEALTH', name: 'Suraksha Family Floater', summary: 'Hospital cover for up to 2 adults and 3 children under one sum insured, with cashless treatment at network hospitals.', features: ['Cashless at network hospitals', 'No room-rent cap on 10 lakh and above', 'Annual health check'], premiumFromPaise: 14_500_00, sumInsuredOptionsPaise: [5 * L, 10 * L, 25 * L], waitingPeriodMonths: 36, exclusions: ['Pre-existing conditions for the first 36 months', 'Cosmetic treatment', 'Injuries from adventure sports'], minAge: 18, maxAge: 65 },
      { subtype: 'PERSONAL_ACCIDENT', name: 'Suraksha Accident Shield', summary: 'Pays a lump sum for accidental death or permanent disability, worldwide.', features: ['24×7 worldwide', 'Covers temporary disability income'], premiumFromPaise: 1_200_00, sumInsuredOptionsPaise: [10 * L, 25 * L, 50 * L], exclusions: ['Self-inflicted injury', 'Injury under the influence of alcohol or drugs'], minAge: 18, maxAge: 70 },
      { subtype: 'CRITICAL_ILLNESS', name: 'Suraksha Critical Care', summary: 'A lump sum on first diagnosis of any of 32 listed critical illnesses.', features: ['32 illnesses covered', 'Lump sum, spend it as you need'], premiumFromPaise: 3_800_00, sumInsuredOptionsPaise: [10 * L, 20 * L], waitingPeriodMonths: 3, exclusions: ['Illnesses diagnosed in the first 90 days', 'Pre-existing conditions for 48 months'], minAge: 18, maxAge: 60 },
    ],
  },
  {
    key: 'life', email: `lifeinsurer@${DOMAIN}`, owner: 'Mr Anil Kapoor (Sample)', name: 'Jeevan Raksha Life (Sample)', kind: 'INSURER', city: 'Mumbai', state: 'Maharashtra', pincode: '400013', reg: 'IRDAI Reg. No. 001 (fictional)', status: 'VERIFIED',
    about: 'A fictional life insurer offering pure term plans.',
    products: [
      { subtype: 'TERM_LIFE', name: 'Jeevan Raksha Term Plan', summary: 'Pure term cover: your family receives the sum assured if you die during the term. No maturity value.', features: ['Cover until 85', 'Option to add accidental death benefit'], premiumFromPaise: 9_800_00, sumInsuredOptionsPaise: [50 * L, 100 * L, 200 * L], exclusions: ['Suicide within the first 12 months, as the law allows'], minAge: 18, maxAge: 60 },
    ],
  },
  {
    key: 'adviser', email: `adviser@${DOMAIN}`, owner: 'Ms Kavita Rao, CFP (Sample)', name: 'Nivesh Planning Partners (Sample)', kind: 'INVESTMENT_ADVISER', city: 'Pune', state: 'Maharashtra', pincode: '411045', reg: 'SEBI RIA INA000000000 (fictional)', status: 'VERIFIED',
    about: 'A fictional SEBI-registered fee-only investment adviser. Advisers are paid by you, not by product commissions.',
    products: [
      { subtype: 'FINANCIAL_PLANNING', name: 'Family financial plan', summary: 'A 60-minute video session to map your goals, cover and emergency fund, with a written plan afterwards.', features: ['Fee-only: no product commissions', 'Written plan within 5 days'], sessionFeePaise: 2_500_00, sessionMinutes: 60, minAge: 18, maxAge: 99 },
      { subtype: 'RETIREMENT', name: 'Retirement check-up', summary: 'A 45-minute review of whether your savings are on track for retirement.', features: ['Bring your EPF, PPF and NPS statements'], sessionFeePaise: 1_800_00, sessionMinutes: 45, minAge: 18, maxAge: 99 },
    ],
  },
  {
    key: 'mf', email: `mfpartner@${DOMAIN}`, owner: 'Mr Vikram Joshi (Sample)', name: 'Sanchay Mutual Fund Distributors (Sample)', kind: 'MF_DISTRIBUTOR', city: 'Hyderabad', state: 'Telangana', pincode: '500034', reg: 'ARN-000000 (fictional)', status: 'PENDING',
    about: 'A fictional AMFI-registered distributor awaiting HNW verification.',
    products: [
      { subtype: 'MUTUAL_FUND', name: 'Sanchay Balanced SIP', summary: 'A SIP in a balanced advantage fund, from ₹1,000 a month. Market-linked; returns are not assured.', features: ['From ₹1,000 a month', 'Stop any time'], riskLevel: 'MODERATELY_HIGH', lockInMonths: 0, minAge: 18, maxAge: 99 },
    ],
  },
];

export async function seedWealth(prisma: PrismaClient) {
  if (await prisma.organization.count({ where: { type: 'FINANCIAL_PARTNER' } })) return { skipped: true };
  const hash = await bcrypt.hash('HnwDemo@2026', 10);
  const orgs: Record<string, string> = {};
  const products: Record<string, { id: string; code: string; orgId: string; name: string; subtype: string }> = {};
  let pseq = 1;
  for (const [i, p] of PARTNERS.entries()) {
    const owner = await prisma.user.upsert({ where: { email: p.email }, create: { email: p.email, name: p.owner, passwordHash: hash, phone: `98204${String(50000 + i).slice(-5)}`, phoneVerifiedAt: new Date(), city: p.city, isDemo: true }, update: {} });
    const verified = p.status === 'VERIFIED';
    const org = await prisma.organization.create({
      data: {
        type: 'FINANCIAL_PARTNER', legalName: `${p.name.replace(' (Sample)', '')} Ltd (fictional)`, displayName: p.name, slug: p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, ''),
        contactEmail: p.email, contactPhone: `022${String(61000000 + i * 1111)}`.slice(0, 10), addressLine: `${20 + i}, Finance Street`, city: p.city, state: p.state, pincode: p.pincode,
        verificationStatus: p.status, verifiedAt: verified ? ago(150) : null, platformFeeBps: 0, isDemo: true, description: `${p.about} Sample listing.`,
        members: { create: { userId: owner.id, role: 'OWNER' } },
        credentials: {
          create: [
            { type: 'BUSINESS_REGISTRATION', number: `U65000MH20${10 + i}PLC000000`, issuingAuthority: 'Registrar of Companies (fictional)', status: verified ? 'VERIFIED' : 'PENDING', isDemo: true },
            { type: 'FINANCIAL_REGULATOR_LICENCE', number: p.reg, issuingAuthority: `${PARTNER_REGULATOR[p.kind]} (fictional)`, expiresAt: new Date(Date.now() + 3 * 365 * DAY), status: verified ? 'VERIFIED' : 'PENDING', isDemo: true },
          ],
        },
        financeProfile: { create: { kind: p.kind, regulator: PARTNER_REGULATOR[p.kind], registrationNo: p.reg, grievanceOfficer: `${p.owner.replace(/^(Mr|Ms|Dr) /, '').split(',')[0]}`, grievanceEmail: `grievance.${p.key}@${DOMAIN}`, grievancePhone: `1800-000-00${10 + i}`, website: `https://${p.key}.example`, about: p.about } },
      },
    });
    orgs[p.key] = org.id;
    for (const prod of p.products) {
      const details = { ...base, ...prod } as ProductInput;
      const row = await prisma.financialProduct.create({
        data: { code: `FP${String(pseq++).padStart(5, '0')}`, orgId: org.id, category: subtypeCategory(prod.subtype), subtype: prod.subtype, name: prod.name, summary: prod.summary, details: details as unknown as Prisma.InputJsonValue, minRateBps: prod.minRateBps ?? null, maxRateBps: prod.maxRateBps ?? null, status: verified ? 'LIVE' : 'PENDING_REVIEW', submittedAt: ago(160), liveAt: verified ? ago(140) : null, isDemo: true },
      });
      products[prod.name] = { id: row.id, code: row.code, orgId: org.id, name: prod.name, subtype: prod.subtype };
    }
  }
  await prisma.counter.upsert({ where: { key: 'finance-product' }, create: { key: 'finance-product', value: pseq - 1 }, update: { value: pseq - 1 } });

  // A staff member at the bank who handles applications day to day.
  const bankStaff = await prisma.user.upsert({ where: { email: `loans@${DOMAIN}` }, create: { email: `loans@${DOMAIN}`, name: 'Mr Sagar Patil (Sample)', passwordHash: hash, city: 'Pune', isDemo: true }, update: {} });
  await prisma.orgMembership.create({ data: { orgId: orgs.bank!, userId: bankStaff.id, role: 'STAFF' } });

  /* ---------------- the demo member's own finances ---------------- */
  const member = await prisma.user.findUnique({ where: { email: `member@${DOMAIN}` } });
  let appSeq = 1, leadSeq = 1, claimSeq = 1, bookSeq = 1;
  const code = (p: string, n: number) => `${p}${String(n).padStart(6, '0')}`;
  const hist = (...items: Array<[number, string, 'MEMBER' | 'PARTNER' | 'SYSTEM', string?]>) => items.map(([d, status, by, note]) => ({ at: iso(d), status, by, note })) as unknown as Prisma.InputJsonValue;

  if (member) {
    const profile = { employmentType: 'SALARIED', employer: 'Fictional Tech Pvt Ltd', monthlyIncomePaise: 1_10_000_00, existingEmiPaise: 14_500_00, dependants: 2, creditScore: 768, city: 'Pune', goals: ['HEALTH_COVER', 'EMERGENCY_FUND', 'EDUCATION'] };
    await prisma.financeProfile.create({ data: { userId: member.id, cipher: encryptJson(profile) } });
    await prisma.savingsGoal.createMany({
      data: [
        { userId: member.id, name: 'Emergency fund (6 months)', kind: 'EMERGENCY_FUND', targetPaise: 4 * L, savedPaise: 2_65_000_00, targetDate: new Date(Date.now() + 240 * DAY) },
        { userId: member.id, name: 'Myra’s school fees', kind: 'EDUCATION', targetPaise: 6 * L, savedPaise: 1_40_000_00, targetDate: new Date(Date.now() + 700 * DAY) },
        { userId: member.id, name: 'Family trip to Kerala', kind: 'TRAVEL', targetPaise: 1_20_000_00, savedPaise: 45_000_00, targetDate: new Date(Date.now() + 150 * DAY) },
      ],
    });
    const applicant = { fullName: 'Aarav Sharma (Sample)', pan: 'ABCPS1234K', aadhaarLast4: '4821', addressLine: 'Flat 302, Sample Residency, Baner', pincode: '411045', phone: member.phone, email: member.email, age: 40, profile, nominee: 'Neha Sharma (Sample)' };
    // A family floater bought through HNW last year — application completed, policy issued, one claim paid.
    const floater = products['Suraksha Family Floater']!;
    const app = await prisma.financeApplication.create({
      data: {
        code: code('FA', appSeq++), userId: member.id, orgId: floater.orgId, productId: floater.id, category: 'INSURANCE', status: 'COMPLETED', cipher: encryptJson({ ...applicant, sumInsuredPaise: 10 * L }),
        healthCipher: encryptJson({ answers: { tobacco: false, hospitalised: false, chronic: false, surgery: false } }), amountPaise: 10 * L,
        offer: { premiumPaise: 21_450_00, sumInsuredPaise: 10 * L, conditions: 'Standard terms. 36-month waiting period for pre-existing conditions.', offeredAt: iso(298) }, completion: { reference: 'SGI-PRM-778812', policyNumber: 'SGI/HF/2025/000123', at: iso(295) }, completedAt: ago(295),
        history: hist([302, 'SUBMITTED', 'MEMBER'], [300, 'KYC_VERIFIED', 'PARTNER'], [298, 'OFFERED', 'PARTNER'], [297, 'ACCEPTED', 'MEMBER'], [295, 'COMPLETED', 'PARTNER', 'Reference SGI-PRM-778812']), createdAt: ago(302),
      },
    });
    await prisma.consentRecord.create({ data: { userId: member.id, purpose: 'FINANCE_SHARE', version: `v1:${floater.orgId}`, granted: true, createdAt: ago(302) } });
    const pol = await prisma.insurancePolicy.create({ data: { userId: member.id, orgId: floater.orgId, applicationId: app.id, source: 'HNW', kind: 'HEALTH', cipher: encryptJson({ insurerName: 'Suraksha General Insurance (Sample)', policyNumber: 'SGI/HF/2025/000123', planName: 'Suraksha Family Floater', sumInsuredPaise: 10 * L, premiumPaise: 21_450_00, nominee: 'Neha Sharma (Sample)', holder: 'Aarav Sharma (Sample)' }), startDate: ago(295), endDate: new Date(Date.now() + 70 * DAY) } });
    await prisma.financeEvent.create({ data: { userId: member.id, orgId: floater.orgId, kind: 'PREMIUM_PAID', amountPaise: 21_450_00, reference: 'SGI-PRM-778812', applicationId: app.id, policyId: pol.id, at: ago(295) } });
    const claim = await prisma.insuranceClaim.create({
      data: { code: code('CL', claimSeq++), userId: member.id, policyId: pol.id, orgId: floater.orgId, type: 'REIMBURSEMENT', status: 'SETTLED', claimedPaise: 38_200_00, approvedPaise: 35_900_00, clockFrom: ago(120), createdAt: ago(130),
        cipher: encryptJson({ hospitalName: 'Sample Multispeciality Hospital, Pune', admissionDate: iso(134), dischargeDate: iso(132), reason: 'Day-care procedure', holder: 'Aarav Sharma (Sample)' }),
        history: hist([130, 'INTIMATED', 'MEMBER'], [126, 'DOCS_REQUESTED', 'PARTNER', 'Please upload the final bill and discharge summary.'], [120, 'UNDER_REVIEW', 'MEMBER', 'Uploaded the final bill.'], [112, 'PARTIALLY_APPROVED', 'PARTNER', 'Approved ₹35,900. ₹2,300 deducted for non-medical items (toiletries, attendant food) as the policy excludes them.'], [109, 'SETTLED', 'PARTNER', 'Reference NEFT-SGI-55120']) },
    });
    await prisma.financeEvent.create({ data: { userId: member.id, orgId: floater.orgId, kind: 'CLAIM_SETTLED', amountPaise: 35_900_00, reference: 'NEFT-SGI-55120', policyId: pol.id, claimId: claim.id, at: ago(109) } });
    // A term plan bought elsewhere, added to the vault by hand.
    await prisma.insurancePolicy.create({ data: { userId: member.id, source: 'EXTERNAL', kind: 'TERM_LIFE', cipher: encryptJson({ insurerName: 'Another Life Insurer (Sample)', policyNumber: 'TL-99887766', planName: 'Online term plan', sumInsuredPaise: 100 * L, premiumPaise: 13_200_00, nominee: 'Neha Sharma (Sample)' }), startDate: ago(900), endDate: new Date(Date.now() + 24 * 365 * DAY) } });
    // A callback request with the adviser, and a session booked.
    const adv = products['Family financial plan']!;
    await prisma.advisorBooking.create({ data: { code: code('AB', bookSeq++), userId: member.id, orgId: adv.orgId, productId: adv.id, status: 'CONFIRMED', cipher: encryptJson({ topic: 'Balancing a home loan prepayment against our daughter’s education fund.', name: member.name, phone: member.phone, email: member.email }), preferredDate: new Date(Date.now() + 6 * DAY), preferredSlot: 'EVENING', scheduledAt: new Date(Math.floor((Date.now() + 6 * DAY) / DAY) * DAY + 13.5 * 3_600_000), note: 'Video link will be emailed the day before.', history: hist([3, 'REQUESTED', 'MEMBER'], [2, 'CONFIRMED', 'PARTNER']), createdAt: ago(3) } });
  }

  /* ---------------- other fictional applicants, so partner queues have work ---------------- */
  const others = await prisma.user.findMany({ where: { email: { in: [2, 3, 4, 5, 6, 7].map((n) => `member${n}@${DOMAIN}`) } }, orderBy: { email: 'asc' } });
  const cities = ['Pune', 'Mumbai', 'Nashik', 'Pune', 'Thane', 'Nagpur'];
  const personal = products['Sahyadri Personal Loan']!;
  const care = products['Sahyadri Care Loan']!;
  const card = products['Sahyadri Wellness Credit Card']!;
  const deccan = products['Deccan Treatment Finance']!;
  const plan: Array<{ p: typeof personal; status: string; amount?: number; tenure?: number; days: number; offer?: object; completion?: object }> = [
    { p: personal, status: 'SUBMITTED', amount: 3 * L, tenure: 36, days: 1 },
    { p: care, status: 'KYC_VERIFIED', amount: 1_80_000_00, tenure: 24, days: 3 },
    { p: card, status: 'INFO_REQUESTED', days: 4 },
    { p: personal, status: 'OFFERED', amount: 5 * L, tenure: 48, days: 6, offer: { amountPaise: 4 * L, rateBps: 1325, tenureMonths: 48, feePaise: 4_000_00, conditions: 'Approved for ₹4 lakh based on income.', coolingOffDays: 3, offeredAt: iso(2) } },
    { p: personal, status: 'COMPLETED', amount: 2 * L, tenure: 24, days: 40, offer: { amountPaise: 2 * L, rateBps: 1199, tenureMonths: 24, feePaise: 2_000_00, coolingOffDays: 3, offeredAt: iso(36) }, completion: { reference: 'SCB-DSB-40110', amountPaise: 2 * L, at: iso(33) } },
    { p: deccan, status: 'REJECTED', amount: 6 * L, tenure: 12, days: 12 },
  ];
  for (const [i, u] of others.entries()) {
    const x = plan[i];
    if (!x) break;
    const cat = subtypeCategory(x.p.subtype as ProductInput['subtype']);
    const prof = { employmentType: i % 3 === 2 ? 'SELF_EMPLOYED' : 'SALARIED', monthlyIncomePaise: (45 + i * 12) * 1000_00, existingEmiPaise: i * 3000_00, dependants: i % 3, city: cities[i], goals: [] };
    const h: Array<[number, string, 'MEMBER' | 'PARTNER' | 'SYSTEM', string?]> = [[x.days, 'SUBMITTED', 'MEMBER']];
    if (['KYC_VERIFIED', 'OFFERED', 'COMPLETED'].includes(x.status)) h.push([x.days - 1, 'KYC_VERIFIED', 'PARTNER']);
    if (x.status === 'INFO_REQUESTED') h.push([x.days - 1, 'INFO_REQUESTED', 'PARTNER', 'Please upload your last 3 salary slips.']);
    if (['OFFERED', 'COMPLETED'].includes(x.status)) h.push([x.days - 3, 'OFFERED', 'PARTNER']);
    if (x.status === 'COMPLETED') h.push([x.days - 5, 'ACCEPTED', 'MEMBER'], [x.days - 7, 'COMPLETED', 'PARTNER', 'Reference SCB-DSB-40110']);
    if (x.status === 'REJECTED') h.push([x.days - 2, 'REJECTED', 'PARTNER', 'The requested EMI would exceed 50% of declared income.']);
    const a = await prisma.financeApplication.create({
      data: {
        code: code('FA', appSeq++), userId: u.id, orgId: x.p.orgId, productId: x.p.id, category: cat, status: x.status, amountPaise: x.amount ?? null, tenureMonths: x.tenure ?? null,
        cipher: encryptJson({ fullName: u.name, pan: `AAAP${'KLMNOP'[i]}${1000 + i * 37}${'QRSTUV'[i]}`, aadhaarLast4: String(1000 + i * 1111).slice(-4), addressLine: `${10 + i}, Sample Lane`, pincode: `4110${10 + i}`, phone: u.phone, email: u.email, age: 28 + i * 3, profile: prof, purpose: x.p === care ? 'Planned knee surgery' : undefined, hospitalName: x.p === care || x.p === deccan ? 'Sample Hospital (fictional)' : undefined }),
        offer: (x.offer ?? undefined) as Prisma.InputJsonValue | undefined, completion: (x.completion ?? undefined) as Prisma.InputJsonValue | undefined, completedAt: x.status === 'COMPLETED' ? ago(x.days - 7) : null,
        offerExpiresAt: x.status === 'OFFERED' ? new Date(Date.now() + 5 * DAY) : null, history: hist(...h), createdAt: ago(x.days),
      },
    });
    if (x.status === 'COMPLETED') await prisma.financeEvent.create({ data: { userId: u.id, orgId: x.p.orgId, kind: 'DISBURSED', amountPaise: 2 * L, reference: 'SCB-DSB-40110', applicationId: a.id, at: ago(x.days - 7) } });
  }
  // Callback requests waiting for partners.
  const leadPlan: Array<[string, number, string]> = [['Sahyadri Health Reserve FD', 0, 'NEW'], ['Sahyadri Monthly RD', 1, 'CONTACTED'], ['Family financial plan', 2, 'NEW'], ['Jeevan Raksha Term Plan', 3, 'NEW']];
  for (const [name, i, status] of leadPlan) {
    const p = products[name]!;
    const u = others[i];
    if (!u) continue;
    await prisma.financeLead.create({ data: { code: code('FL', leadSeq++), userId: u.id, orgId: p.orgId, productId: p.id, status, cipher: encryptJson({ name: u.name, phone: u.phone, email: u.email, preferredTime: i % 2 ? 'EVENING' : 'MORNING', message: i === 3 ? 'Want to understand how much cover I need.' : undefined }), expiresAt: new Date(Date.now() + (30 - i * 3) * DAY), createdAt: ago(i * 3 + 1) } });
  }
  // An insurer claim under review for another policyholder.
  const insured = others[4];
  const floater = products['Suraksha Family Floater']!;
  if (insured) {
    const pol = await prisma.insurancePolicy.create({ data: { userId: insured.id, orgId: floater.orgId, source: 'HNW', kind: 'HEALTH', cipher: encryptJson({ insurerName: 'Suraksha General Insurance (Sample)', policyNumber: 'SGI/HF/2026/000456', planName: 'Suraksha Family Floater', sumInsuredPaise: 5 * L, premiumPaise: 12_900_00, holder: insured.name }), startDate: ago(200), endDate: new Date(Date.now() + 165 * DAY) } });
    await prisma.insuranceClaim.create({ data: { code: code('CL', claimSeq++), userId: insured.id, policyId: pol.id, orgId: floater.orgId, type: 'CASHLESS', status: 'UNDER_REVIEW', claimedPaise: 72_000_00, clockFrom: ago(5), createdAt: ago(6), cipher: encryptJson({ hospitalName: 'Sample Care Hospital, Thane', admissionDate: iso(7), reason: 'Planned admission', holder: insured.name }), history: hist([6, 'INTIMATED', 'MEMBER'], [5, 'UNDER_REVIEW', 'PARTNER']) } });
  }
  for (const [key, value] of [['finance-application', appSeq - 1], ['finance-lead', leadSeq - 1], ['insurance-claim', claimSeq - 1], ['advisor-booking', bookSeq - 1]] as const) {
    await prisma.counter.upsert({ where: { key }, create: { key, value }, update: { value } });
  }
  return { partners: PARTNERS.length, products: Object.keys(products).length, applications: appSeq - 1, leads: leadSeq - 1, claims: claimSeq - 1 };
}
