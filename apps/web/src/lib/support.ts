'use client';
import type { TicketCategory, TicketKind, TicketStatus } from '@hnw/validation';

export interface TicketSummary {
  id: string; code: string; kind: TicketKind; category: TicketCategory; subject: string; reference: string | null; status: TicketStatus;
  respondBy: string; resolveBy: string; firstResponseAt: string | null; resolvedAt: string | null; closedAt: string | null;
  responseOverdue: boolean; resolutionOverdue: boolean; rating: number | null; assignedTo: string | null; member: { name: string; email: string } | null;
  lastMessageAt: string; lastFromStaff: boolean; isDemo: boolean; createdAt: string; updatedAt: string;
}
export interface TicketDetail extends TicketSummary {
  viewer: 'member' | 'staff'; canReply: boolean; canRate: boolean;
  messages: Array<{ id: string; body: string; fromStaff: boolean; system: boolean; author: string | null; at: string }>;
}
export const STATUS_TONE: Record<TicketStatus, 'info' | 'warning' | 'success' | 'neutral' | 'orange'> = { OPEN: 'info', IN_PROGRESS: 'warning', AWAITING_MEMBER: 'orange', RESOLVED: 'success', CLOSED: 'neutral' };

/** Help centre articles. Plain guidance, no clinical advice. */
export const HELP_ARTICLES: Array<{ id: string; topic: string; q: string; a: string; link?: [string, string] }> = [
  { id: 'card', topic: 'Membership', q: 'How do I show my HNW card at a hospital or lab?', a: 'Open Digital card and show the QR code. The provider scans it and sees your plan and a masked name only.', link: ['/membership/digital-card', 'Open my card'] },
  { id: 'benefits', topic: 'Membership', q: 'Why is a benefit shown as “not available yet”?', a: 'HNW only offers a benefit where a partner has signed an agreement for your city. Proposed benefits stay switched off until then.', link: ['/membership/benefit-ledger', 'See my benefits'] },
  { id: 'opd', topic: 'Appointments', q: 'How do I cancel or reschedule an OPD appointment?', a: 'Open the appointment and choose Cancel or Reschedule. Cancel at least 2 hours before to get a free consultation back.', link: ['/hospitals/upcoming-appointments', 'My appointments'] },
  { id: 'tele', topic: 'Telemedicine', q: 'What if the doctor does not join my teleconsultation?', a: 'If the consultation expires, is declined or the doctor goes offline, the fee is refunded in full and any benefit is returned automatically.' },
  { id: 'rx', topic: 'Lab tests', q: 'Why do I need a prescription for an MRI or CT scan?', a: 'Scans must be clinically appropriate and ordered by a doctor. Attach an HNW e-prescription or upload one to your medical vault before booking.', link: ['/diagnostics/imaging', 'Book a scan'] },
  { id: 'report', topic: 'Lab tests', q: 'Where do I find my lab report?', a: 'When the lab releases it, you get a notification and the report is saved to your medical records automatically.', link: ['/diagnostics/records', 'Medical records'] },
  { id: 'share', topic: 'Privacy', q: 'Who can see my medical records?', a: 'Only you, and doctors you choose to share with, for the time you choose. Every view is logged in your consent history. HNW never shares records with advertisers, sellers or lenders.', link: ['/diagnostics/records/consent-history', 'Consent history'] },
  { id: 'export', topic: 'Privacy', q: 'Can I get a copy of my data or delete my account?', a: 'Yes. Download a copy of your data at any time. Deleting your account takes effect after 14 days, and you can cancel until then.', link: ['/support/privacy-dashboard', 'Privacy dashboard'] },
  { id: 'refund', topic: 'Payments', q: 'How long do refunds take?', a: 'HNW starts the refund immediately. Banks usually credit it within 5–7 working days. If it has not arrived after that, raise a support request with the booking code.' },
  { id: '2fa', topic: 'Security', q: 'How do I protect my account?', a: 'Turn on two-factor sign-in with an authenticator app, keep your backup codes safe, and sign out devices you do not recognise.', link: ['/support/two-factor-authentication', 'Set up two-factor sign-in'] },
  { id: 'emergency', topic: 'Emergencies', q: 'Can HNW help in an emergency?', a: 'No. HNW does not guarantee emergency beds or theatres. In an emergency call 112, or 108 for an ambulance, straight away.', link: ['/support/emergency-directory', 'Emergency numbers'] },
  { id: 'grievance', topic: 'Complaints', q: 'How do I make a formal complaint?', a: 'File a grievance. We acknowledge it within 48 hours and resolve it within 30 days. If you are not satisfied you can escalate to the Grievance Officer.', link: ['/support/grievance-tracker', 'Grievances'] },
];

/** Placeholder: a real, named Grievance Officer must be appointed before launch (see go-live checklist). */
export const GRIEVANCE_OFFICER = { name: 'Grievance Officer (to be appointed)', email: 'grievance@hnw.one', address: 'HNW — Health & Wealth, India (address to be published)' };
