import type { PrismaClient } from '@prisma/client';

/** Draft legal texts (version 1). They must be reviewed by a lawyer before launch. Idempotent. */
const DOCS: Array<{ slug: string; title: string; body: string }> = [
  { slug: 'terms', title: 'Terms of use', body: `HNW is a membership and marketplace platform. It connects members with independent, verified hospitals, doctors, labs and other partners, and with licensed financial institutions.

Clinical care is provided by the partner you choose, who is responsible for clinical decisions. HNW does not practise medicine and does not guarantee any outcome, availability or bed.

You must give accurate information, keep your sign-in details safe, and use the platform lawfully. We may suspend accounts that misuse the platform, after telling you why.

## Draft notice

These terms are a draft written for the demo and must be reviewed by a lawyer before launch.` },
  { slug: 'privacy', title: 'Privacy notice', body: `We follow India’s Digital Personal Data Protection Act, 2023. HNW is the data fiduciary for your account data. Partners are responsible for the clinical records they create.

- What we collect: your account details, membership, bookings and payments, and the records you or your providers add.
- Why: to provide membership, bookings, records and support, and to meet legal duties. Marketing only with your consent, which you can withdraw in Settings.
- Health records are encrypted. Providers see them only when you share; every view is shown in your consent history. HNW staff cannot read them.
- We never share health data with employers, advertisers, banks, lenders or insurers without your explicit consent for a specific purpose.
- AI assistance runs only with your consent; you can switch it off at any time and see what it was asked in AI transparency.
- Website enquiries are kept for one year and then deleted.

Your rights: see, correct, export or delete your data, withdraw consent, and nominate someone to act for you. Use the Privacy dashboard or contact the Grievance Officer.` },
  { slug: 'refunds', title: 'Cancellation and refunds', body: `The cancellation rules for each service are shown before you pay. Refunds go back to the original payment method.

- OPD visits: fees are paid at the hospital. A free consultation used from your membership is returned if you cancel at least 2 hours before.
- Teleconsultations: refunded in full if the doctor declines, does not start the call, or the request expires.
- Lab tests: refunded in full if you cancel before the sample is collected.
- Infrastructure marketplace: refunds follow the provider’s cancellation policy shown on the listing and in the service agreement.
- Hospital stays: bills are raised and collected by the hospital under its own policy; HNW shows the bill and payments recorded.` },
  { slug: 'grievance', title: 'Grievance redressal', body: `Complaints are acknowledged within 48 hours and resolved within 30 days, as required by the Consumer Protection (E-Commerce) Rules, 2020 and the IT Rules, 2021.

Grievance Officer: to be appointed before launch (name, designation and contact details will appear here).` },
  { slug: 'disclaimers', title: 'Medical and financial disclaimers', body: `HNW is not an emergency service. In an emergency call 112, or 108 for an ambulance.

Content on HNW, including articles and AI-assisted summaries, is general information, not medical advice. AI features never diagnose; always follow your doctor’s advice.

HNW is not a bank, lender, insurer or investment adviser. Regulated products are offered by licensed partners under their own terms. Nothing on HNW is financial advice.

Proposed benefits, including free MRI/CT, pharmacy discounts, express delivery and the insurance incentive linked to HNWmart purchases, are not offered until partners and, where required, licensed insurers approve them.` },
];

export async function seedLegal(prisma: PrismaClient) {
  const admin = await prisma.user.findFirst({ where: { platformRole: 'SUPER_ADMIN' }, select: { id: true } });
  let created = 0;
  for (const d of DOCS) {
    if (await prisma.legalDocument.count({ where: { slug: d.slug } })) continue;
    await prisma.legalDocument.create({ data: { ...d, version: 1, status: 'PUBLISHED', effectiveAt: new Date(), createdById: admin?.id ?? 'seed', publishedById: admin?.id ?? null } });
    created++;
  }
  // Sample members registered before acceptance records existed accepted the then-current terms at sign-up.
  const docs = await prisma.legalDocument.findMany({ where: { slug: { in: ['terms', 'privacy'] }, status: 'PUBLISHED' } });
  const members = await prisma.user.findMany({ where: { email: { endsWith: '@hnw-demo.example' }, platformRole: 'MEMBER' }, select: { id: true } });
  for (const m of members) for (const d of docs) await prisma.legalAcceptance.upsert({ where: { userId_documentId: { userId: m.id, documentId: d.id } }, create: { userId: m.id, documentId: d.id, slug: d.slug, version: d.version }, update: {} });
  return { documents: created, acceptances: members.length * docs.length };
}
