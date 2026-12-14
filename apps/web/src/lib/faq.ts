/** Frequently asked questions shown on /faq. Plain text; kept here so support can update it in one place. */
export const FAQ: Array<{ group: string; items: Array<{ q: string; a: string; href?: string }> }> = [
  { group: 'Membership', items: [
    { q: 'What is the HNW card?', a: 'A membership that works across HNW partner hospitals, doctors and labs. It holds your benefits, a QR code for check-in and your medical records vault.' },
    { q: 'Which benefits will I get?', a: 'Only benefits backed by a signed partner agreement in your city are shown. Proposed benefits, such as free MRI/CT, are not offered until partners sign.', href: '/membership-benefits' },
    { q: 'Can my family use my card?', a: 'Gold and Platinum include family seats. Each family member gets their own card that shares the main card’s limits for benefits marked as family-eligible.' },
    { q: 'Is Elite available?', a: 'Elite is a proposed tier. It can’t be bought until it is approved.' },
    { q: 'How do I renew or upgrade?', a: 'From My HNW → Membership. An upgrade credits the unused value of your current card.' },
  ] },
  { group: 'Appointments and care', items: [
    { q: 'Is HNW an emergency service?', a: 'No. Bed and theatre availability is never guaranteed. In an emergency call 112, or 108 for an ambulance.' },
    { q: 'How do I cancel an OPD appointment?', a: 'Open My appointments and choose Cancel. Cancel at least 2 hours before to get a free consultation back.' },
    { q: 'Can a doctor prescribe online?', a: 'Doctors may issue prescriptions in teleconsultations where India’s telemedicine guidelines allow it. Some medicines can’t be prescribed online.' },
    { q: 'Why do MRI and CT scans need a doctor’s order?', a: 'Imaging must be clinically appropriate, so labs ask for an order before confirming.' },
  ] },
  { group: 'Records and privacy', items: [
    { q: 'Who can see my medical records?', a: 'Only you, and doctors you choose to share with, for up to 90 days. Every view by a provider is shown in your consent history. HNW staff can’t read your records.' },
    { q: 'Can I download or delete my data?', a: 'Yes. Use the Privacy dashboard to export your data or request account deletion. Some payment and clinical records must be kept by law, without your name.', href: '/support/privacy-dashboard' },
    { q: 'Do you share data with banks or insurers?', a: 'Never without your explicit consent for a specific application.' },
  ] },
  { group: 'Payments and refunds', items: [
    { q: 'How are refunds handled?', a: 'Refunds follow the cancellation rules shown before you pay and go back to the original payment method.', href: '/legal-and-privacy#refunds' },
    { q: 'Does HNW hold money in a wallet?', a: 'No. HNW does not run a stored-value wallet. Rewards, when launched, follow published and capped campaign rules.' },
  ] },
  { group: 'Partners', items: [
    { q: 'How do I list my hospital or lab?', a: 'Register as a partner and add your licence details. Our team checks them before you go live.', href: '/partner/register' },
    { q: 'What does HNW charge partners?', a: 'A platform fee on completed bookings, shown on every settlement statement.' },
  ] },
];
