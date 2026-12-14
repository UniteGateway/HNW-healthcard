/**
 * Master screen inventory — single source of truth for docs/screen-inventory.md, docs/screen-route-map.md
 * and the web app's route registry. Modules 01–28 form the master plan (the spec states 420 screens, but its per-module lists sum to 434 — all 434 are tracked); Module 29 is the
 * Healthcare Infrastructure & Resource Rental Marketplace.
 *
 * Status is only "IMPLEMENTED" when the screen is wired to working APIs — not merely rendered.
 */
export type ScreenStatus = 'IMPLEMENTED' | 'PARTIAL' | 'PLANNED';

export interface ScreenDef {
  id: string;
  module: string;
  moduleName: string;
  name: string;
  role: string;
  route: string;
  status: ScreenStatus;
  api: string[];
  db: string[];
  tests: string;
}

interface ModuleDef {
  no: number;
  name: string;
  base: string;
  role: string;
  phase: number;
  screens: string[];
}

const M = (no: number, name: string, base: string, role: string, phase: number, screens: string): ModuleDef => ({
  no,
  name,
  base,
  role,
  phase,
  screens: screens.split(',').map((s) => s.trim()).filter(Boolean),
});

export const MASTER_MODULES: ModuleDef[] = [
  M(1, 'Public Website', '/', 'Guest', 1, 'Homepage, About HNW, How HNW Works, Health Solutions, Wealth Solutions, Membership Benefits, Membership Comparison, Hospital Network, Doctor Network, Diagnostic Network, HNWmart Preview, Corporate Membership, Gift a Card, Become a Partner, Partner Categories, Health Camp & Events, Success Stories, News & Blog, Contact Us, FAQ, Legal & Privacy, Careers'),
  M(2, 'Authentication & Onboarding', '/auth', 'Guest', 1, 'Splash, Language Selection, Welcome Walkthrough, Sign In, Mobile OTP, Email Verification, Registration, Profile Details, Family Setup, Address & Location, Identity Verification, Consent Management, Membership Selection, Checkout, Payment Confirmation, Digital Card Activation, Physical Card Delivery, Biometric Login, Account Recovery, Notification Preferences'),
  M(3, 'Membership Cards', '/membership', 'HNW Member', 1, 'Membership Home, Digital Card, Platinum, Gold, Silver, Oxygen, Elite Preview, Card Comparison, Upgrade, Renewal, Transactions, Benefit Ledger, Gift Membership, Gift Redemption, Family Card Management, Corporate Activation, Physical Card Tracking, Card Replacement, Usage Analytics, QR Verification'),
  M(4, 'Member Dashboard', '/member', 'HNW Member', 1, 'Unified Home, Health Summary, Wealth Summary, Quick Actions, Member Profile, Family Dashboard, Personalized Recommendations, Notifications, Calendar, Activity Timeline, Saved Services, Partner Directory, Help, Settings, Accessibility, Account Deactivation'),
  M(5, 'Hospitals & OPD', '/hospitals', 'HNW Member', 1, 'Hospital Search, Map, Profile, Specialties, Free OPD Slots, Doctor Availability, Booking, Confirmation, Upcoming Appointments, Rescheduling, Cancellation, Check-In, QR Check-In, Consultation Summary, Specialist Referral, Bed Request, Admission Assistance, Discharge Summary, Billing, Insurance Coordination'),
  M(6, 'Telemedicine', '/telemedicine', 'HNW Member', 1, 'Instant Doctor Home, Available Doctors, Doctor Profile, Specialty Filter, Call Queue, Audio Call, Video Call, In-Call Chat, Share Medical Reports, Consultation Notes, E-Prescription, Follow-Up, Consultation History, Second Opinion, Feedback, Urgent Care Guidance'),
  M(7, 'Labs & Medical Records', '/diagnostics', 'HNW Member', 1, 'Diagnostic Home, Lab Search, Lab Profile, Test Catalogue, Free Test Entitlements, MRI/CT Booking, Slot Booking, Home Sample Collection, Preparation Instructions, Confirmation, Sample Tracking, Report Viewer, Historical Results, Trend Charts, Upload Record, Medical Vault, Doctor Sharing, Consent History'),
  M(8, 'Pharmacy', '/pharmacy', 'HNW Member', 2, 'Pharmacy Home, Medicine Search, Nearby Pharmacies, Prescription Upload, Prescription Validation, Product Details, Generic Comparison, Cart, Checkout, Discount Eligibility, Address, Delivery Tracking, Refill Reminder, Order History, Returns, Pharmacist Request'),
  M(9, 'Blood Bank', '/blood-bank', 'HNW Member', 3, 'Blood Bank Home, Availability Search, Directory, Request Form, Request Tracking, Donor Registration, Eligibility Screening, Donor Matching, Donation Appointment, Donation History, Blood Drives, Donor Recognition'),
  M(10, 'HNWmart', '/mart', 'HNW Member', 2, 'Marketplace Home, Categories, Search, Listings, Product Details, Vendor Storefront, Comparison, Reviews, Wishlist, Cart, Coupons, Checkout, Shipping, Payments, Confirmation, Tracking, Orders, Returns, Subscriptions, Support, Recommendations, Organic Store, Nutrition Store, Fitness Store'),
  M(11, 'Referral & Cashback', '/rewards', 'HNW Member', 2, 'Rewards Dashboard, Referral Program, Referral Code, Share Link, Referral Network, Conversion Status, Cashback Products, Campaign Details, Progress Meter, Qualifying Referrals, Reward Calculation, Reward Wallet, Transaction History, Withdrawal, Payout Details, Disputes'),
  M(12, 'Wealth & Finance', '/wealth', 'HNW Member', 3, 'Wealth Dashboard, Financial Profile, Bank Directory, Loan Marketplace, Personal Loans, Medical Loans, Secured Loans, Eligibility, Application, Documents, Status, Comparison, Insurance Marketplace, Product Details, Insurance Application, Policy Vault, Claim Assistance, Investment Education, Investment Opportunities, Savings Goals, Calculators, Advisor Booking, Bank Card, Transactions'),
  M(13, 'Fitness & Lifestyle', '/wellness', 'HNW Member', 3, 'Wellness Dashboard, Fitness Assessment, Fitness Plan, Workout Tracker, BMI Trends, Nutrition Assessment, Meal Plan, Dietitian Booking, Weight Management, Wearables, Sleep Dashboard, Mental Wellness, Meditation, Challenges, Travel Offers, Hotels'),
  M(14, 'BSquare Children', '/bsquare', 'Family Account Manager', 3, 'BSquare Welcome, Child Registration, Parental Consent, Child Card, Health Dashboard, Growth Percentiles, Pediatric Screening, Nutrition, Developmental Assessment, Cognitive Activities, School Calendar, Expert Booking, Reports, Parent Guidance, Safety Education, Wellness Plan, School Communications, Child Privacy'),
  M(15, 'Community', '/community', 'HNW Member', 3, 'Community Home, Groups, Discussion Feed, Post Details, Create Post, Events, Health Camp Registration, Event Ticket, Volunteering, CSR, Adoption Information, Safety Reporting'),
  M(16, 'Hospital Dashboard', '/portal/hospital', 'Hospital Administrator', 1, 'Login, Overview, Profile, Departments, Doctor Roster, OPD Allocation, Appointment Queue, Check-In, Member Verification, Admission Requests, Patient Access, Billing, Analytics, Staff Permissions'),
  M(17, 'Doctor Dashboard', '/portal/doctor', 'Doctor', 1, 'Login, Verification, Profile, Calendar, Live Status, Consultation Queue, Patient Summary, Video Consultation, Clinical Notes, E-Prescription, Diagnostic Referral, Follow-Ups, Earnings, Analytics'),
  M(18, 'Laboratory Dashboard', '/portal/lab', 'Diagnostic Laboratory', 1, 'Login, Overview, Profile, Test Catalogue, Free Slot Allocation, Calendar, Check-In, Sample Collection, Report Upload, Equipment Capacity, Settlements, Analytics'),
  M(19, 'Pharmacy Dashboard', '/portal/pharmacy', 'Pharmacy', 2, 'Login, Overview, Verification, Catalogue, Inventory, Prescription Verification, Orders, Fulfillment, Delivery Assignment, Discount Rules, Returns, Reports'),
  M(20, 'Blood Bank Dashboard', '/portal/blood-bank', 'Blood Bank', 3, 'Login, Overview, Licensing, Inventory, Blood Type & Expiry, Requests, Donors, Calendar, Testing Records, Blood Drives'),
  M(21, 'Seller Dashboard', '/portal/seller', 'HNWmart Seller', 2, 'Registration, Verification, Overview, Catalogue, Add Product, Inventory, Orders, Shipping, Returns, Promotions, Settlements, Analytics, Reviews, Support'),
  M(22, 'Financial Partner Dashboard', '/portal/finance-partner', 'Bank / NBFC / Insurance Partner', 3, 'Login, Verification, Overview, Offers, Consented Leads, Applications, KYC Review, Underwriting, Disbursement Tracking, Insurance Administration, Claims, Analytics'),
  M(23, 'Corporate Dashboard', '/portal/corporate', 'Corporate HR Administrator', 2, 'Login, Profile, Dashboard, Employee Enrollment, Bulk Purchase, Card Allocation, Gifting, Billing, Benefit Utilization, HR Reports'),
  M(24, 'School Dashboard', '/portal/school', 'School Administrator', 3, 'Login, Profile, Overview, Student Enrollment, Parental Consent, Camp Scheduling, Attendance, Aggregate Reports, Expert Coordination, Safeguarding'),
  M(25, 'Health Kiosk Dashboard', '/portal/kiosk', 'Kiosk Operator / Franchise Partner', 3, 'Welcome/Login, Operator Overview, Card Scan, Membership Sale, Device Check, Vital Capture, Measurement Result, Doctor Referral, Earnings, Maintenance'),
  M(26, 'Super Admin', '/admin', 'HNW Platform Administrator', 1, 'Admin Login, Executive Dashboard, Members, Membership Plans, Partner Approval, Hospitals, Doctors, Labs, Pharmacies, Blood Banks, Sellers, Financial Partners, Corporates/Schools, Kiosks, Appointments, Orders, Payments, Rewards, Fraud Monitoring, Campaigns, Support, Compliance, Permissions, Analytics'),
  M(27, 'AI & IoT', '/ai', 'HNW Member', 4, 'AI Assistant, Health Summary, Wellness Recommendations, Symptom Guidance, Medical Report Explanation, Financial Education Assistant, Product Discovery, Doctor Matching, Wearable Manager, Device Readings, Health Alert Review, AI Transparency'),
  M(28, 'Support, Safety & Security', '/support', 'HNW Member', 1, 'Help Center, Support Ticket, Live Chat, Grievance Tracker, Emergency Directory, Privacy Dashboard, Data Export, Data Deletion, Device Sessions, Two-Factor Authentication'),
];

export const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** Explicit routes for screens that are implemented elsewhere than the generated path. */
const OVERRIDES: Record<string, Partial<ScreenDef>> = {
  'M01-001': { route: '/', status: 'IMPLEMENTED', api: ['GET /api/marketplace/stats'], tests: 'e2e' },
  'M01-014': { route: '/partner/register', status: 'IMPLEMENTED', api: ['POST /api/providers'], db: ['Organization'], tests: 'api+e2e' },
  'M01-002': { status: 'IMPLEMENTED', api: [], tests: 'e2e' },
  'M01-003': { status: 'IMPLEMENTED', api: [], tests: 'e2e' },
  'M01-004': { status: 'IMPLEMENTED', api: [], tests: 'e2e' },
  'M01-005': { status: 'IMPLEMENTED', api: [], tests: 'e2e' },
  'M01-006': { status: 'IMPLEMENTED', api: ['GET /api/membership/plans'], db: ['MembershipPlan', 'MembershipBenefit', 'PartnerAgreement'], tests: 'e2e' },
  'M01-007': { status: 'IMPLEMENTED', api: ['GET /api/membership/plans'], db: ['MembershipPlan', 'MembershipBenefit'], tests: 'e2e' },
  'M01-008': { status: 'IMPLEMENTED', api: ['GET /api/site/network', 'GET /api/directory?type=HOSPITAL'], db: ['Organization'], tests: 'api+e2e' },
  'M01-009': { status: 'IMPLEMENTED', api: ['GET /api/site/network', 'GET /api/site/doctors'], db: ['Professional', 'TeleProvider'], tests: 'api+e2e' },
  'M01-010': { status: 'IMPLEMENTED', api: ['GET /api/site/network', 'GET /api/directory?type=DIAGNOSTIC_LAB'], db: ['Organization'], tests: 'api+e2e' },
  'M01-011': { status: 'IMPLEMENTED', api: [], tests: 'e2e' },
  'M01-012': { status: 'IMPLEMENTED', api: ['POST /api/site/enquiries (CORPORATE)'], db: ['Enquiry'], tests: 'api+e2e' },
  'M01-013': { status: 'PARTIAL', api: ['POST /api/site/enquiries (GIFTING)'], db: ['Enquiry'], tests: 'e2e' },
  'M01-015': { status: 'IMPLEMENTED', api: [], tests: 'e2e' },
  'M01-016': { status: 'IMPLEMENTED', api: ['GET /api/site/content?kind=EVENT', 'GET /api/site/content/:slug', 'POST /api/site/enquiries (EVENT)'], db: ['SiteContent', 'Enquiry'], tests: 'api+e2e' },
  'M01-017': { status: 'IMPLEMENTED', api: ['GET /api/site/content?kind=STORY', 'GET /api/site/content/:slug'], db: ['SiteContent'], tests: 'api+e2e' },
  'M01-018': { status: 'IMPLEMENTED', api: ['GET /api/site/content?kind=ARTICLE', 'GET /api/site/content/:slug'], db: ['SiteContent'], tests: 'api+e2e' },
  'M01-019': { status: 'IMPLEMENTED', api: ['POST /api/site/enquiries (CONTACT)'], db: ['Enquiry'], tests: 'api+e2e' },
  'M01-020': { status: 'IMPLEMENTED', api: [], tests: 'e2e' },
  'M01-021': { status: 'PARTIAL', api: [], tests: 'e2e' },
  'M01-022': { status: 'IMPLEMENTED', api: ['GET /api/site/content?kind=JOB', 'POST /api/site/enquiries (CAREERS)'], db: ['SiteContent', 'Enquiry'], tests: 'api+e2e' },
  'M02-004': { route: '/login', status: 'IMPLEMENTED', api: ['POST /api/auth/login', 'POST /api/auth/otp/verify'], db: ['User', 'Session', 'OtpChallenge'], tests: 'api+e2e' },
  'M02-005': { route: '/auth/mobile-otp', status: 'IMPLEMENTED', api: ['POST /api/auth/otp/request', 'POST /api/auth/otp/verify'], db: ['OtpChallenge', 'User', 'Session'], tests: 'api' },
  'M02-007': { route: '/register', status: 'IMPLEMENTED', api: ['POST /api/auth/register'], db: ['User', 'ConsentRecord'], tests: 'api' },
  'M02-012': { route: '/auth/consent-management', status: 'IMPLEMENTED', api: ['GET /api/me/consents', 'POST /api/me/consents'], db: ['ConsentRecord'], tests: 'api' },
  'M02-013': { route: '/auth/membership-selection', status: 'IMPLEMENTED', api: ['GET /api/membership/plans', 'POST /api/membership/checkout'], db: ['MembershipPlan', 'MembershipOrder'], tests: 'api' },
  'M02-014': { route: '/auth/checkout', status: 'IMPLEMENTED', api: ['GET /api/membership/orders/:id', 'POST /api/membership/orders/:id/pay'], db: ['MembershipOrder', 'Payment', 'LedgerTransaction'], tests: 'api' },
  'M02-015': { route: '/auth/payment-confirmation', status: 'IMPLEMENTED', api: ['GET /api/membership/orders/:id'], db: ['MembershipOrder'], tests: 'api' },
  'M02-016': { route: '/auth/digital-card-activation', status: 'IMPLEMENTED', api: ['POST /api/membership/activate'], db: ['Membership'], tests: 'api' },
  'M03-001': { route: '/membership', status: 'IMPLEMENTED', api: ['GET /api/membership/plans', 'GET /api/membership/me'], db: ['MembershipPlan', 'Membership'], tests: 'api+e2e' },
  'M03-002': { route: '/membership/digital-card', status: 'IMPLEMENTED', api: ['GET /api/membership/me'], db: ['Membership'], tests: 'api+e2e' },
  'M03-003': { route: '/membership/platinum', status: 'IMPLEMENTED', api: ['GET /api/membership/plans'], db: ['MembershipPlan', 'PlanBenefit', 'PartnerAgreement'], tests: 'api' },
  'M03-004': { route: '/membership/gold', status: 'IMPLEMENTED', api: ['GET /api/membership/plans'], db: ['MembershipPlan', 'PlanBenefit', 'PartnerAgreement'], tests: 'api' },
  'M03-005': { route: '/membership/silver', status: 'IMPLEMENTED', api: ['GET /api/membership/plans'], db: ['MembershipPlan', 'PlanBenefit', 'PartnerAgreement'], tests: 'api' },
  'M03-006': { route: '/membership/oxygen', status: 'IMPLEMENTED', api: ['GET /api/membership/plans'], db: ['MembershipPlan', 'PlanBenefit', 'PartnerAgreement'], tests: 'api' },
  'M03-007': { route: '/membership/elite-preview', status: 'IMPLEMENTED', api: ['GET /api/membership/plans'], db: ['MembershipPlan'], tests: 'api' },
  'M03-008': { route: '/membership/card-comparison', status: 'IMPLEMENTED', api: ['GET /api/membership/plans'], db: ['MembershipPlan', 'PlanBenefit'], tests: 'api+e2e' },
  'M03-009': { route: '/membership/upgrade', status: 'IMPLEMENTED', api: ['GET /api/membership/upgrade-quote', 'POST /api/membership/upgrade'], db: ['MembershipOrder', 'Membership'], tests: 'api' },
  'M03-010': { route: '/membership/renewal', status: 'IMPLEMENTED', api: ['POST /api/membership/renew'], db: ['MembershipOrder', 'Membership'], tests: 'api' },
  'M03-011': { route: '/membership/transactions', status: 'IMPLEMENTED', api: ['GET /api/membership/orders'], db: ['MembershipOrder', 'Payment'], tests: 'api' },
  'M03-012': { route: '/membership/benefit-ledger', status: 'IMPLEMENTED', api: ['GET /api/membership/me', 'GET /api/membership/usage'], db: ['BenefitUsage', 'PlanBenefit'], tests: 'api' },
  'M03-019': { route: '/membership/usage-analytics', status: 'IMPLEMENTED', api: ['GET /api/membership/usage'], db: ['BenefitUsage'], tests: 'api' },
  'M03-020': { route: '/membership/qr-verification', status: 'IMPLEMENTED', api: ['POST /api/membership/verify', 'POST /api/membership/redeem'], db: ['Membership', 'BenefitUsage', 'AuditEvent'], tests: 'api+e2e' },
  'M04-001': { route: '/member', status: 'IMPLEMENTED', api: ['GET /api/member/home'], db: ['User', 'Membership', 'Booking', 'Notification', 'ConsentRecord'], tests: 'api+e2e' },
  'M04-005': { route: '/member/member-profile', status: 'IMPLEMENTED', api: ['GET /api/me/profile', 'PATCH /api/me/profile'], db: ['User'], tests: 'api' },
  'M04-008': { route: '/notifications', status: 'IMPLEMENTED', api: ['GET /api/me/notifications'], db: ['Notification'], tests: 'api' },
  'M26-004': { route: '/admin/marketplace/membership', status: 'IMPLEMENTED', api: ['GET /api/admin/membership/plans', 'PATCH /api/admin/membership/plans/:id', 'GET /api/admin/membership/agreements', 'POST /api/admin/membership/agreements/:id/status'], db: ['MembershipPlan', 'PartnerAgreement', 'AuditEvent'], tests: 'api' },
  'M28-009': { route: '/support/device-sessions', status: 'IMPLEMENTED', api: ['GET /api/me/sessions', 'POST /api/me/sessions/:id/revoke'], db: ['Session'], tests: 'api' },
  'M05-001': { route: '/hospitals', status: 'IMPLEMENTED', api: ['GET /api/hospitals'], db: ['Organization', 'Department', 'OpdSlot', 'PartnerAgreement'], tests: 'api+e2e' },
  'M05-003': { route: '/hospitals/[id]', status: 'IMPLEMENTED', api: ['GET /api/hospitals/:id', 'GET /api/hospitals/:id/slots'], db: ['Organization', 'Department', 'DepartmentDoctor', 'OpdSlot'], tests: 'api+e2e' },
  'M05-004': { route: '/hospitals/specialties', status: 'IMPLEMENTED', api: ['GET /api/hospitals/specialties'], db: ['Department'], tests: 'api' },
  'M05-005': { route: '/hospitals/free-opd-slots', status: 'IMPLEMENTED', api: ['GET /api/opd/free-slots'], db: ['OpdSlot', 'Membership', 'PlanBenefit', 'BenefitUsage'], tests: 'api+e2e' },
  'M05-006': { route: '/hospitals/doctors/[id]', status: 'IMPLEMENTED', api: ['GET /api/hospitals/doctors/:id', 'GET /api/hospitals/doctors/:id/slots'], db: ['Professional', 'OpdSlot'], tests: 'api' },
  'M05-007': { route: '/hospitals/book/[slotId]', status: 'IMPLEMENTED', api: ['GET /api/hospitals/slots/:slotId', 'GET /api/opd/benefit', 'POST /api/opd/appointments'], db: ['Appointment', 'OpdSlot', 'BenefitUsage'], tests: 'api+e2e' },
  'M05-008': { route: '/hospitals/appointments/[id]?new=1', status: 'IMPLEMENTED', api: ['GET /api/opd/appointments/:id'], db: ['Appointment'], tests: 'api' },
  'M05-009': { route: '/hospitals/upcoming-appointments', status: 'IMPLEMENTED', api: ['GET /api/opd/appointments'], db: ['Appointment'], tests: 'api+e2e' },
  'M05-010': { route: '/hospitals/appointments/[id]/reschedule', status: 'IMPLEMENTED', api: ['POST /api/opd/appointments/:id/reschedule'], db: ['Appointment', 'OpdSlot'], tests: 'api' },
  'M05-011': { route: '/hospitals/appointments/[id]', status: 'IMPLEMENTED', api: ['POST /api/opd/appointments/:id/cancel'], db: ['Appointment', 'OpdSlot', 'BenefitUsage'], tests: 'api' },
  'M05-012': { route: '/hospitals/appointments/[id]', status: 'IMPLEMENTED', api: ['GET /api/opd/appointments/:id'], db: ['Appointment'], tests: 'api' },
  'M05-013': { route: '/hospitals/appointments/[id]/qr', status: 'IMPLEMENTED', api: ['GET /api/opd/appointments/:id'], db: ['Appointment'], tests: 'api' },
  'M05-014': { route: '/hospitals/appointments/[id]/summary', status: 'IMPLEMENTED', api: ['GET /api/opd/appointments/:id'], db: ['ConsultationSummary', 'AuditEvent'], tests: 'api+e2e' },
  'M05-015': { route: '/hospitals/specialist-referral', status: 'IMPLEMENTED', api: ['GET /api/opd/referrals'], db: ['Referral'], tests: 'api' },
  'M16-001': { route: '/login', status: 'IMPLEMENTED', api: ['POST /api/auth/login'], db: ['User', 'OrgMembership'], tests: 'api+e2e' },
  'M16-002': { route: '/partner/[orgId]', status: 'PARTIAL', api: ['GET /api/orgs/:orgId/dashboard'], db: ['Booking', 'Resource'], tests: 'api' },
  'M16-004': { route: '/partner/[orgId]/opd/departments', status: 'IMPLEMENTED', api: ['GET/POST /api/orgs/:orgId/opd/departments', 'PATCH /api/orgs/:orgId/opd/departments/:id'], db: ['Department'], tests: 'api+e2e' },
  'M16-005': { route: '/partner/[orgId]/opd/departments', status: 'IMPLEMENTED', api: ['PATCH /api/orgs/:orgId/opd/departments/:id'], db: ['DepartmentDoctor', 'Professional', 'Credential'], tests: 'api' },
  'M16-006': { route: '/partner/[orgId]/opd/sessions', status: 'IMPLEMENTED', api: ['GET/POST /api/orgs/:orgId/opd/sessions', 'POST /api/orgs/:orgId/opd/sessions/:id/cancel'], db: ['OpdSession', 'OpdSlot'], tests: 'api+e2e' },
  'M16-007': { route: '/partner/[orgId]/opd', status: 'IMPLEMENTED', api: ['GET /api/orgs/:orgId/opd/queue', 'POST /api/opd/appointments/:id/status'], db: ['Appointment'], tests: 'api+e2e' },
  'M16-008': { route: '/partner/[orgId]/opd/check-in', status: 'IMPLEMENTED', api: ['POST /api/orgs/:orgId/opd/check-in'], db: ['Appointment', 'AuditEvent'], tests: 'api+e2e' },
  'M16-009': { route: '/membership/qr-verification', status: 'IMPLEMENTED', api: ['POST /api/membership/verify', 'POST /api/membership/redeem'], db: ['Membership', 'BenefitUsage'], tests: 'api+e2e' },
  'M16-013': { route: '/partner/[orgId]/analytics', status: 'PARTIAL', api: ['GET /api/orgs/:orgId/analytics'], db: ['Booking'], tests: 'api' },
  'M06-001': { route: '/telemedicine', status: 'IMPLEMENTED', api: ['GET /api/tele/doctors', 'GET /api/tele/specialties', 'GET /api/tele/consults'], db: ['TeleProvider', 'TeleConsult'], tests: 'api+e2e' },
  'M06-002': { route: '/telemedicine/available-doctors', status: 'IMPLEMENTED', api: ['GET /api/tele/doctors'], db: ['TeleProvider'], tests: 'api+e2e' },
  'M06-003': { route: '/telemedicine/doctors/[id]', status: 'IMPLEMENTED', api: ['GET /api/tele/doctors/:id', 'POST /api/tele/consults'], db: ['TeleProvider', 'TeleFeedback'], tests: 'api+e2e' },
  'M06-004': { route: '/telemedicine/specialty-filter', status: 'IMPLEMENTED', api: ['GET /api/tele/specialties'], db: ['TeleProvider'], tests: 'e2e' },
  'M06-005': { route: '/telemedicine/consultations/[id]', status: 'IMPLEMENTED', api: ['GET /api/tele/consults/:id', 'POST /api/tele/consults/:id/cancel'], db: ['TeleConsult'], tests: 'api+e2e' },
  'M06-006': { route: '/telemedicine/consultations/[id]', status: 'PARTIAL', api: ['GET /api/tele/consults/:id/call'], db: ['TeleConsult'], tests: 'api' },
  'M06-007': { route: '/telemedicine/consultations/[id]', status: 'PARTIAL', api: ['GET /api/tele/consults/:id/call'], db: ['TeleConsult'], tests: 'api' },
  'M06-008': { route: '/telemedicine/consultations/[id]', status: 'IMPLEMENTED', api: ['GET/POST /api/tele/consults/:id/messages'], db: ['TeleMessage'], tests: 'api' },
  'M06-009': { route: '/telemedicine/consultations/[id]', status: 'PARTIAL', api: ['POST /api/tele/consults/:id/shares', 'POST /api/tele/consults/:id/shares/:shareId/revoke'], db: ['TeleShare'], tests: 'api' },
  'M06-010': { route: '/telemedicine/consultations/[id]', status: 'IMPLEMENTED', api: ['GET /api/tele/consults/:id'], db: ['TeleConsult'], tests: 'api+e2e' },
  'M06-011': { route: '/telemedicine/e-prescription', status: 'IMPLEMENTED', api: ['GET /api/tele/prescriptions'], db: ['Prescription'], tests: 'api+e2e' },
  'M06-012': { route: '/telemedicine/follow-up', status: 'IMPLEMENTED', api: ['GET /api/tele/consults', 'POST /api/tele/consults'], db: ['TeleConsult'], tests: 'api+e2e' },
  'M06-013': { route: '/telemedicine/consultation-history', status: 'IMPLEMENTED', api: ['GET /api/tele/consults'], db: ['TeleConsult'], tests: 'e2e' },
  'M06-014': { route: '/telemedicine/second-opinion', status: 'IMPLEMENTED', api: ['GET /api/tele/doctors', 'POST /api/tele/consults'], db: ['TeleConsult'], tests: 'api+e2e' },
  'M06-015': { route: '/telemedicine/consultations/[id]', status: 'IMPLEMENTED', api: ['POST /api/tele/consults/:id/feedback'], db: ['TeleFeedback'], tests: 'api' },
  'M06-016': { route: '/telemedicine/urgent-care-guidance', status: 'IMPLEMENTED', api: [], db: [], tests: 'e2e' },
  'M16-003': { route: '/partner/[orgId]/profile', status: 'IMPLEMENTED', api: ['GET /api/orgs/:orgId', 'PATCH /api/orgs/:orgId/profile'], db: ['Organization', 'AuditEvent'], tests: 'api+e2e' },
  'M16-011': { route: '/partner/[orgId]/patient-access', status: 'IMPLEMENTED', api: ['GET /api/orgs/:orgId/patient-access'], db: ['AuditEvent'], tests: 'api+e2e' },
  'M16-012': { route: '/partner/[orgId]/billing', status: 'IMPLEMENTED', api: ['GET /api/orgs/:orgId/billing'], db: ['LedgerEntry', 'Appointment'], tests: 'api+e2e' },
  'M16-014': { route: '/partner/[orgId]/staff', status: 'IMPLEMENTED', api: ['GET/POST /api/orgs/:orgId/staff', 'PATCH/DELETE /api/orgs/:orgId/staff/:id'], db: ['OrgMembership', 'AuditEvent'], tests: 'api+e2e' },
  'M17-002': { route: '/portal/doctor/verification', status: 'IMPLEMENTED', api: ['GET /api/doctor/me'], db: ['Professional', 'Credential'], tests: 'api+e2e' },
  'M17-003': { route: '/portal/doctor/profile', status: 'IMPLEMENTED', api: ['GET /api/doctor/me', 'PATCH /api/doctor/me/profile'], db: ['Professional'], tests: 'api+e2e' },
  'M17-004': { route: '/portal/doctor/calendar', status: 'IMPLEMENTED', api: ['GET /api/doctor/calendar'], db: ['OpdSession', 'TeleConsult'], tests: 'api+e2e' },
  'M17-014': { route: '/portal/doctor/analytics', status: 'IMPLEMENTED', api: ['GET /api/doctor/analytics'], db: ['Appointment', 'TeleConsult', 'TeleFeedback'], tests: 'api+e2e' },
  'M17-001': { route: '/login', status: 'IMPLEMENTED', api: ['POST /api/auth/login'], db: ['User', 'Session'], tests: 'api+e2e' },
  'M17-005': { route: '/portal/doctor/live-status', status: 'IMPLEMENTED', api: ['GET /api/tele/doctor/console', 'POST /api/tele/doctor/presence', 'POST /api/tele/doctor/heartbeat'], db: ['TeleProvider'], tests: 'api+e2e' },
  'M17-008': { route: '/portal/doctor/consultations/[id]', status: 'PARTIAL', api: ['POST /api/tele/doctor/consults/:id/start', 'POST /api/tele/doctor/consults/:id/end'], db: ['TeleConsult'], tests: 'api' },
  'M17-010': { route: '/portal/doctor/consultations/[id]', status: 'IMPLEMENTED', api: ['POST /api/tele/doctor/consults/:id/prescription'], db: ['Prescription'], tests: 'api' },
  'M17-012': { route: '/portal/doctor/follow-ups', status: 'IMPLEMENTED', api: ['GET /api/tele/doctor/follow-ups'], db: ['TeleConsult'], tests: 'api+e2e' },
  'M17-013': { route: '/portal/doctor/earnings', status: 'IMPLEMENTED', api: ['GET /api/tele/doctor/earnings'], db: ['TeleConsult'], tests: 'api+e2e' },
  'M17-006': { route: '/portal/doctor/consultation-queue', status: 'IMPLEMENTED', api: ['GET /api/tele/doctor/queue', 'GET /api/orgs/:orgId/opd/queue?mine=1'], db: ['TeleConsult', 'Appointment'], tests: 'api+e2e' },
  'M17-007': { route: '/portal/doctor/consultations/[id]', status: 'IMPLEMENTED', api: ['GET /api/tele/consults/:id', 'GET /api/opd/appointments/:id'], db: ['TeleConsult', 'Appointment'], tests: 'api' },
  'M17-009': { route: '/partner/[orgId]/opd/appointments/[id]', status: 'IMPLEMENTED', api: ['POST /api/opd/appointments/:id/summary', 'POST /api/opd/appointments/:id/referrals'], db: ['ConsultationSummary', 'Referral'], tests: 'api' },
  'M05-016': { route: '/marketplace/search?vertical=HOSPITAL_BED', status: 'PARTIAL', api: ['GET /api/marketplace/search', 'POST /api/bookings'], db: ['Resource', 'Booking'], tests: 'api+e2e' },
  'M16-010': { route: '/partner', status: 'PARTIAL', api: ['GET /api/orgs/:orgId/bookings/incoming'], db: ['Booking'], tests: 'api' },
  'M18-010': { route: '/partner/[orgId]/lab/calendar', status: 'PARTIAL', api: ['GET /api/orgs/:orgId/lab/calendar', 'GET /api/orgs/:orgId/resources'], db: ['LabSlot', 'Resource'], tests: 'api' },
  'M28-001': { status: 'IMPLEMENTED', api: ['GET /api/support/tickets'], db: ['SupportTicket'], tests: 'e2e' },
  'M28-002': { status: 'IMPLEMENTED', api: ['POST /api/support/tickets', 'GET /api/support/tickets/:id', 'POST /api/support/tickets/:id/messages', 'POST /api/support/tickets/:id/status', 'POST /api/support/tickets/:id/rating'], db: ['SupportTicket', 'SupportMessage'], tests: 'api+e2e' },
  'M28-003': { status: 'IMPLEMENTED', api: ['POST /api/support/tickets (CHAT)', 'WS support.updated'], db: ['SupportTicket', 'SupportMessage'], tests: 'api+e2e' },
  'M28-004': { status: 'IMPLEMENTED', api: ['POST /api/support/tickets (GRIEVANCE)', 'GET /api/support/tickets?kind=GRIEVANCE'], db: ['SupportTicket'], tests: 'api+e2e' },
  'M28-005': { status: 'IMPLEMENTED', api: [], db: [], tests: 'e2e' },
  'M28-006': { status: 'IMPLEMENTED', api: ['GET /api/me/privacy'], db: ['ConsentRecord', 'RecordAccess', 'RecordShare'], tests: 'e2e' },
  'M28-007': { status: 'IMPLEMENTED', api: ['GET /api/me/exports', 'POST /api/me/exports', 'GET /api/me/exports/:id/file'], db: ['DataExport', 'StoredFile'], tests: 'api+e2e' },
  'M28-008': { status: 'IMPLEMENTED', api: ['POST /api/me/deletion', 'POST /api/me/deletion/cancel', 'POST /api/admin/privacy/deletions/process'], db: ['DeletionRequest', 'User'], tests: 'api+e2e' },
  'M28-010': { status: 'IMPLEMENTED', api: ['GET /api/me/2fa', 'POST /api/me/2fa/setup', 'POST /api/me/2fa/enable', 'POST /api/me/2fa/disable', 'POST /api/me/2fa/backup-codes', 'POST /api/auth/login/2fa'], db: ['User'], tests: 'api+e2e' },
  'M26-021': { route: '/admin/marketplace/support', status: 'IMPLEMENTED', api: ['GET /api/admin/support/queue', 'GET /api/admin/support/stats', 'POST /api/admin/support/tickets/:id/assign', 'GET /api/admin/privacy/deletions'], db: ['SupportTicket', 'DeletionRequest'], tests: 'api+e2e' },
  'M02-001': { status: 'IMPLEMENTED', api: ['GET /api/me'], db: ['User'], tests: 'e2e' },
  'M02-002': { status: 'PARTIAL', api: ['PATCH /api/me/details'], db: ['User'], tests: 'e2e' },
  'M02-003': { status: 'IMPLEMENTED', api: ['POST /api/me/walkthrough-done'], db: ['User'], tests: 'e2e' },
  'M02-006': { status: 'IMPLEMENTED', api: ['POST /api/me/email/verify', 'POST /api/auth/email/confirm'], db: ['EmailToken', 'User'], tests: 'api+e2e' },
  'M02-008': { status: 'IMPLEMENTED', api: ['GET /api/me/details', 'PATCH /api/me/details'], db: ['User'], tests: 'api+e2e' },
  'M02-009': { status: 'IMPLEMENTED', api: ['GET /api/me/family', 'POST /api/me/family', 'PATCH /api/me/family/:id', 'DELETE /api/me/family/:id'], db: ['FamilyMember'], tests: 'api+e2e' },
  'M02-010': { status: 'IMPLEMENTED', api: ['GET /api/me/addresses', 'POST /api/me/addresses', 'PATCH /api/me/addresses/:id', 'DELETE /api/me/addresses/:id'], db: ['Address', 'User'], tests: 'api+e2e' },
  'M02-011': { status: 'PARTIAL', api: ['GET /api/me/identity', 'POST /api/me/identity'], db: ['IdentityCheck'], tests: 'api+e2e' },
  'M02-017': { status: 'IMPLEMENTED', api: ['GET /api/me/card-deliveries', 'POST /api/me/card-deliveries'], db: ['CardDelivery', 'Address'], tests: 'api+e2e' },
  'M02-018': { status: 'IMPLEMENTED', api: ['GET /api/me/passkeys', 'POST /api/me/passkeys/options', 'POST /api/me/passkeys', 'POST /api/auth/passkey/options', 'POST /api/auth/passkey/login'], db: ['Passkey', 'Session'], tests: 'api+e2e' },
  'M02-019': { status: 'IMPLEMENTED', api: ['POST /api/auth/recovery/request', 'POST /api/auth/recovery/reset', 'POST /api/auth/recovery/reset-otp'], db: ['EmailToken', 'OtpCode', 'Session'], tests: 'api+e2e' },
  'M02-020': { status: 'IMPLEMENTED', api: ['GET /api/me/preferences', 'PATCH /api/me/preferences/notifications'], db: ['User', 'ConsentRecord'], tests: 'api+e2e' },
  'M03-015': { status: 'IMPLEMENTED', api: ['GET /api/me/family', 'POST /api/me/family/:id/card', 'GET /api/me/family-cards/:cardId', 'POST /api/me/family-cards/:cardId/revoke', 'POST /api/membership/verify'], db: ['FamilyCard', 'BenefitUsage'], tests: 'api+e2e' },
  'M03-017': { status: 'IMPLEMENTED', api: ['GET /api/me/card-deliveries', 'POST /api/me/card-deliveries/:id/cancel', 'POST /api/admin/card-deliveries/:id/status'], db: ['CardDelivery'], tests: 'api+e2e' },
  'M03-018': { status: 'IMPLEMENTED', api: ['POST /api/me/card-replacement'], db: ['CardDelivery', 'Membership'], tests: 'api+e2e' },
  'M04-002': { status: 'IMPLEMENTED', api: ['GET /api/member/health-summary'], db: ['Appointment', 'TeleConsult', 'LabReport', 'Prescription', 'MedicalRecord'], tests: 'e2e' },
  'M04-003': { status: 'IMPLEMENTED', api: ['GET /api/member/wealth-summary'], db: ['MembershipOrder', 'Payment', 'BenefitUsage'], tests: 'e2e' },
  'M04-004': { status: 'IMPLEMENTED', api: ['PATCH /api/me/preferences/quick-actions'], db: ['User'], tests: 'api+e2e' },
  'M04-006': { status: 'IMPLEMENTED', api: ['GET /api/me/family'], db: ['FamilyMember', 'FamilyCard'], tests: 'api+e2e' },
  'M04-007': { status: 'IMPLEMENTED', api: ['GET /api/member/recommendations', 'POST /api/member/recommendations/:id/dismiss'], db: ['User'], tests: 'api+e2e' },
  'M04-009': { status: 'IMPLEMENTED', api: ['GET /api/member/calendar', 'GET /api/member/calendar.ics'], db: ['Appointment', 'TeleConsult', 'LabBooking', 'Booking', 'Membership', 'CardDelivery'], tests: 'api+e2e' },
  'M04-010': { status: 'IMPLEMENTED', api: ['GET /api/member/timeline'], db: ['AuditEvent', 'Session'], tests: 'api+e2e' },
  'M04-011': { status: 'IMPLEMENTED', api: ['GET /api/me/saved', 'POST /api/me/saved', 'DELETE /api/me/saved/:kind/:refId'], db: ['SavedService'], tests: 'api+e2e' },
  'M04-012': { status: 'IMPLEMENTED', api: ['GET /api/directory'], db: ['Organization'], tests: 'api+e2e' },
  'M04-013': { status: 'IMPLEMENTED', api: ['GET /api/support/tickets'], db: ['SupportTicket'], tests: 'e2e' },
  'M04-014': { status: 'IMPLEMENTED', api: ['GET /api/me/details'], db: ['User'], tests: 'e2e' },
  'M04-015': { status: 'IMPLEMENTED', api: ['PATCH /api/me/preferences/accessibility'], db: ['User'], tests: 'api+e2e' },
  'M04-016': { status: 'IMPLEMENTED', api: ['GET /api/me/deactivation', 'POST /api/me/deactivate'], db: ['User', 'Session'], tests: 'api+e2e' },
  'M07-001': { route: '/diagnostics', status: 'IMPLEMENTED', api: ['GET /api/labs', 'GET /api/diagnostics/entitlements'], db: ['LabTest', 'LabBooking'], tests: 'e2e' },
  'M07-002': { route: '/diagnostics/labs', status: 'IMPLEMENTED', api: ['GET /api/labs', 'GET /api/labs/cities'], db: ['Organization', 'LabTest'], tests: 'api+e2e' },
  'M07-003': { route: '/diagnostics/labs/[id]', status: 'IMPLEMENTED', api: ['GET /api/labs/:id', 'GET /api/labs/:id/slots'], db: ['Organization', 'LabTest', 'LabSlot'], tests: 'api+e2e' },
  'M07-004': { route: '/diagnostics/tests', status: 'IMPLEMENTED', api: ['GET /api/labs/tests'], db: ['LabTest'], tests: 'e2e' },
  'M07-005': { route: '/diagnostics/free-tests', status: 'IMPLEMENTED', api: ['GET /api/diagnostics/entitlements'], db: ['Benefit', 'PartnerAgreement', 'BenefitUsage'], tests: 'api+e2e' },
  'M07-006': { route: '/diagnostics/imaging', status: 'IMPLEMENTED', api: ['GET /api/labs/tests?category=IMAGING'], db: ['LabTest'], tests: 'e2e' },
  'M07-007': { route: '/diagnostics/book', status: 'IMPLEMENTED', api: ['GET /api/labs/:id/slots', 'POST /api/diagnostics/bookings'], db: ['LabSlot', 'LabBooking', 'Payment'], tests: 'api+e2e' },
  'M07-008': { route: '/diagnostics/home-collection', status: 'IMPLEMENTED', api: ['GET /api/labs?home=1'], db: ['LabTest', 'LabSlot'], tests: 'e2e' },
  'M07-009': { route: '/diagnostics/preparation', status: 'IMPLEMENTED', api: ['GET /api/diagnostics/bookings/:id'], db: ['LabTest'], tests: 'e2e' },
  'M07-010': { route: '/diagnostics/bookings/[id]', status: 'IMPLEMENTED', api: ['GET /api/diagnostics/bookings/:id', 'POST /api/diagnostics/bookings/:id/cancel'], db: ['LabBooking', 'LabBookingEvent'], tests: 'api+e2e' },
  'M07-011': { route: '/diagnostics/bookings', status: 'IMPLEMENTED', api: ['GET /api/diagnostics/bookings'], db: ['LabBooking'], tests: 'api+e2e' },
  'M07-012': { route: '/diagnostics/reports/[id]', status: 'IMPLEMENTED', api: ['GET /api/diagnostics/bookings/:id/report', 'GET /api/diagnostics/bookings/:id/report/file'], db: ['LabReport', 'StoredFile'], tests: 'api+e2e' },
  'M07-013': { route: '/diagnostics/results', status: 'IMPLEMENTED', api: ['GET /api/diagnostics/results'], db: ['LabReport'], tests: 'api+e2e' },
  'M07-014': { route: '/diagnostics/trends', status: 'IMPLEMENTED', api: ['GET /api/diagnostics/results'], db: ['LabReport'], tests: 'e2e' },
  'M07-015': { route: '/diagnostics/records/upload', status: 'IMPLEMENTED', api: ['POST /api/records'], db: ['MedicalRecord', 'StoredFile'], tests: 'api+e2e' },
  'M07-016': { route: '/diagnostics/records', status: 'IMPLEMENTED', api: ['GET /api/records', 'GET /api/records/:id', 'DELETE /api/records/:id'], db: ['MedicalRecord', 'RecordAccess'], tests: 'api+e2e' },
  'M07-017': { route: '/diagnostics/records/share', status: 'IMPLEMENTED', api: ['GET /api/records/doctors', 'POST /api/records/shares', 'GET /api/records/shared-with-me'], db: ['RecordShare', 'ConsentRecord'], tests: 'api+e2e' },
  'M07-018': { route: '/diagnostics/records/consent-history', status: 'IMPLEMENTED', api: ['GET /api/records/consent-history', 'POST /api/records/shares/:id/revoke'], db: ['ConsentRecord', 'RecordShare', 'RecordAccess'], tests: 'api+e2e' },
  'M18-001': { route: '/login', status: 'IMPLEMENTED', api: ['POST /api/auth/login'], db: ['User', 'Session'], tests: 'api+e2e' },
  'M18-002': { route: '/partner/[orgId]/lab', status: 'IMPLEMENTED', api: ['GET /api/orgs/:orgId/lab/overview', 'GET /api/orgs/:orgId/lab/bookings'], db: ['LabBooking', 'LabSlot'], tests: 'api+e2e' },
  'M18-003': { route: '/partner/[orgId]', status: 'IMPLEMENTED', api: ['GET /api/orgs/:orgId', 'PATCH /api/orgs/:orgId'], db: ['Organization'], tests: 'api+e2e' },
  'M18-004': { route: '/partner/[orgId]/lab/tests', status: 'IMPLEMENTED', api: ['GET/POST/PATCH /api/orgs/:orgId/lab/tests'], db: ['LabTest'], tests: 'api+e2e' },
  'M18-005': { route: '/partner/[orgId]/lab/slots', status: 'IMPLEMENTED', api: ['POST /api/orgs/:orgId/lab/slots'], db: ['LabSlot'], tests: 'api+e2e' },
  'M18-006': { route: '/partner/[orgId]/lab/calendar', status: 'IMPLEMENTED', api: ['GET /api/orgs/:orgId/lab/calendar', 'POST /api/orgs/:orgId/lab/slots/:slotId/cancel'], db: ['LabSlot'], tests: 'api+e2e' },
  'M18-007': { route: '/partner/[orgId]/lab/check-in', status: 'IMPLEMENTED', api: ['POST /api/orgs/:orgId/lab/check-in'], db: ['LabBooking'], tests: 'api+e2e' },
  'M18-008': { route: '/partner/[orgId]/lab/collection', status: 'IMPLEMENTED', api: ['GET /api/orgs/:orgId/lab/bookings?kind=HOME_COLLECTION', 'POST /api/lab/bookings/:id/status'], db: ['LabBooking'], tests: 'api+e2e' },
  'M18-009': { route: '/partner/[orgId]/lab/bookings/[id]', status: 'IMPLEMENTED', api: ['POST /api/lab/bookings/:id/rx', 'POST /api/lab/bookings/:id/report', 'GET /api/lab/bookings/:id/rx-file'], db: ['LabReport', 'StoredFile', 'MedicalRecord'], tests: 'api+e2e' },
  'M18-011': { route: '/partner/[orgId]/lab/settlements', status: 'IMPLEMENTED', api: ['GET /api/orgs/:orgId/lab/settlements'], db: ['LabBooking', 'LedgerEntry'], tests: 'api+e2e' },
  'M18-012': { route: '/partner/[orgId]/lab/analytics', status: 'IMPLEMENTED', api: ['GET /api/orgs/:orgId/lab/analytics'], db: ['LabBooking'], tests: 'api+e2e' },
  'M17-011': { route: '/portal/doctor/test-orders', status: 'IMPLEMENTED', api: ['POST /api/doctor/visits/:source/:id/test-orders', 'GET /api/doctor/test-orders', 'GET /api/member/test-orders', 'POST /api/diagnostics/bookings'], db: ['TestOrder', 'LabBooking', 'RecordShare'], tests: 'api+e2e' },
  'M26-001': { route: '/login', status: 'IMPLEMENTED', api: ['POST /api/auth/login'], db: ['User'], tests: 'api' },
  'M26-005': { route: '/admin/marketplace/verifications', status: 'IMPLEMENTED', api: ['GET /api/admin/verifications', 'POST /api/admin/orgs/:id/review'], db: ['Organization', 'Credential'], tests: 'api' },
  'M26-022': { route: '/admin/compliance', status: 'IMPLEMENTED', api: ['GET /api/admin/compliance'], db: ['Credential', 'Organization', 'SupportTicket', 'DeletionRequest', 'RecordAccess', 'ConsentRecord'], tests: 'api+e2e' },
  'M26-002': { status: 'IMPLEMENTED', api: ['GET /api/admin/executive'], db: ['User', 'Membership', 'Organization', 'MembershipOrder', 'TeleConsult', 'LabBooking', 'Payment', 'Refund'], tests: 'api+e2e' },
  'M26-003': { status: 'IMPLEMENTED', api: ['GET /api/admin/members', 'GET /api/admin/members/:id', 'POST /api/admin/members/:id/disable', 'POST /api/admin/members/:id/enable', 'POST /api/admin/members/:id/sessions/revoke'], db: ['User', 'Session', 'ConsentRecord', 'AuditEvent'], tests: 'api+e2e' },
  'M26-006': { status: 'IMPLEMENTED', api: ['GET /api/admin/providers/hospitals', 'POST /api/admin/providers/:id/action'], db: ['Organization', 'Credential'], tests: 'api+e2e' },
  'M26-007': { status: 'IMPLEMENTED', api: ['GET /api/admin/doctors', 'POST /api/admin/doctors/:id/action'], db: ['Professional', 'Credential', 'TeleProvider'], tests: 'api+e2e' },
  'M26-008': { status: 'IMPLEMENTED', api: ['GET /api/admin/providers/labs', 'POST /api/admin/providers/:id/action'], db: ['Organization', 'Credential', 'LabTest'], tests: 'api+e2e' },
  'M26-015': { status: 'IMPLEMENTED', api: ['GET /api/admin/activity'], db: ['Appointment', 'TeleConsult', 'LabBooking'], tests: 'api+e2e' },
  'M26-016': { status: 'PARTIAL', api: ['GET /api/admin/orders'], db: ['MembershipOrder'], tests: 'api+e2e' },
  'M26-017': { status: 'IMPLEMENTED', api: ['GET /api/admin/payments'], db: ['MembershipOrder', 'TeleConsult', 'LabBooking', 'Payment', 'Refund'], tests: 'api+e2e' },
  'M26-019': { status: 'IMPLEMENTED', api: ['GET /api/admin/fraud', 'POST /api/admin/fraud/review'], db: ['FraudReview', 'AuditEvent'], tests: 'api+e2e' },
  'M26-023': { status: 'IMPLEMENTED', api: ['GET /api/admin/permissions', 'GET /api/admin/staff', 'POST /api/admin/members/:id/role'], db: ['User', 'Session', 'AuditEvent'], tests: 'api+e2e' },
  'M26-024': { status: 'IMPLEMENTED', api: ['GET /api/admin/platform-analytics'], db: ['User', 'MembershipOrder', 'Appointment', 'TeleConsult', 'LabBooking'], tests: 'api+e2e' },
  // Pharmacy (M08 member, M19 pharmacy workspace)
  'M08-001': { status: 'IMPLEMENTED', api: ['GET /api/pharmacy/medicines', 'GET /api/pharmacy/categories', 'GET /api/pharmacy/stores', 'GET /api/pharmacy/offers'], db: ['Medicine', 'PharmacyProduct', 'StockBatch'], tests: 'api+e2e' },
  'M08-002': { status: 'IMPLEMENTED', api: ['GET /api/pharmacy/medicines?q&category&city'], db: ['Medicine', 'PharmacyProduct', 'StockBatch'], tests: 'api+e2e' },
  'M08-003': { status: 'IMPLEMENTED', api: ['GET /api/pharmacy/stores?city&pincode', 'GET /api/pharmacy/stores/:id'], db: ['Organization', 'PharmacyProfile'], tests: 'api+e2e' },
  'M08-004': { status: 'IMPLEMENTED', api: ['POST /api/pharmacy/rx/upload', 'POST /api/pharmacy/rx/from-erx', 'GET /api/pharmacy/rx', 'DELETE /api/pharmacy/rx/:id'], db: ['PharmacyRx', 'StoredFile', 'Prescription'], tests: 'api+e2e' },
  'M08-005': { status: 'IMPLEMENTED', api: ['GET /api/pharmacy/rx/:id/matches', 'GET /api/pharmacy/rx/:id/file'], db: ['PharmacyRx', 'PharmacyOrder'], tests: 'api+e2e' },
  'M08-006': { route: '/pharmacy/product-details?id=', status: 'IMPLEMENTED', api: ['GET /api/pharmacy/medicines/:id'], db: ['Medicine', 'PharmacyProduct', 'StockBatch'], tests: 'api+e2e' },
  'M08-007': { route: '/pharmacy/generic-comparison?id=', status: 'IMPLEMENTED', api: ['GET /api/pharmacy/medicines/:id/generics'], db: ['Medicine', 'PharmacyProduct', 'StockBatch'], tests: 'api+e2e' },
  'M08-008': { status: 'IMPLEMENTED', api: ['GET/POST/DELETE /api/pharmacy/cart', 'PATCH /api/pharmacy/cart/:productId'], db: ['CartItem', 'PharmacyDiscount'], tests: 'api+e2e' },
  'M08-009': { status: 'IMPLEMENTED', api: ['POST /api/pharmacy/orders'], db: ['PharmacyOrder', 'PharmacyOrderItem', 'StockBatch', 'StockMovement', 'Payment', 'LedgerTransaction'], tests: 'api+e2e' },
  'M08-010': { status: 'IMPLEMENTED', api: ['GET /api/pharmacy/offers'], db: ['PharmacyDiscount'], tests: 'api+e2e' },
  'M08-011': { status: 'IMPLEMENTED', api: ['GET/POST /api/me/addresses'], db: ['Address'], tests: 'api+e2e' },
  'M08-012': { route: '/pharmacy/delivery-tracking?order=', status: 'IMPLEMENTED', api: ['GET /api/pharmacy/orders/:id', 'POST /api/pharmacy/orders/:id/cancel', 'POST /api/pharmacy/orders/:id/reorder'], db: ['PharmacyOrder', 'PharmacyOrderEvent'], tests: 'api+e2e' },
  'M08-013': { status: 'IMPLEMENTED', api: ['GET/POST /api/pharmacy/refills', 'PATCH/DELETE /api/pharmacy/refills/:id'], db: ['RefillReminder', 'Notification'], tests: 'api+e2e' },
  'M08-014': { status: 'IMPLEMENTED', api: ['GET /api/pharmacy/orders'], db: ['PharmacyOrder'], tests: 'api+e2e' },
  'M08-015': { status: 'IMPLEMENTED', api: ['POST /api/pharmacy/orders/:id/returns', 'GET /api/pharmacy/returns'], db: ['PharmacyReturn', 'Refund', 'LedgerTransaction'], tests: 'api+e2e' },
  'M08-016': { status: 'IMPLEMENTED', api: ['GET/POST /api/pharmacy/questions'], db: ['PharmacistQuery'], tests: 'api+e2e' },
  'M19-001': { route: '/login', status: 'IMPLEMENTED', api: ['POST /api/auth/login'], db: ['User', 'Session'], tests: 'api+e2e' },
  'M19-002': { route: '/partner/[orgId]/pharmacy', status: 'IMPLEMENTED', api: ['GET /api/orgs/:orgId/pharmacy/overview'], db: ['PharmacyOrder', 'StockBatch'], tests: 'api+e2e' },
  'M19-003': { route: '/partner/[orgId]/verification', status: 'IMPLEMENTED', api: ['GET/POST /api/orgs/:orgId/credentials', 'POST /api/orgs/:orgId/professionals'], db: ['Credential', 'Professional'], tests: 'api+e2e' },
  'M19-004': { route: '/partner/[orgId]/pharmacy/catalogue', status: 'IMPLEMENTED', api: ['GET /api/orgs/:orgId/pharmacy/master', 'GET/POST /api/orgs/:orgId/pharmacy/products', 'PATCH /api/orgs/:orgId/pharmacy/products/:id'], db: ['Medicine', 'PharmacyProduct'], tests: 'api+e2e' },
  'M19-005': { route: '/partner/[orgId]/pharmacy/inventory', status: 'IMPLEMENTED', api: ['POST /api/orgs/:orgId/pharmacy/batches', 'POST /api/pharmacy/batches/:id/adjust', 'POST /api/pharmacy/batches/:id/recall', 'GET /api/pharmacy/batches/:id/movements'], db: ['StockBatch', 'StockMovement'], tests: 'api+e2e' },
  'M19-006': { route: '/partner/[orgId]/pharmacy/prescriptions', status: 'IMPLEMENTED', api: ['GET /api/orgs/:orgId/pharmacy/orders?queue=rx', 'POST /api/pharmacy/staff/orders/:id/rx-review'], db: ['PharmacyOrder', 'PharmacyRx', 'AuditEvent'], tests: 'api+e2e' },
  'M19-007': { route: '/partner/[orgId]/pharmacy/orders', status: 'IMPLEMENTED', api: ['GET /api/orgs/:orgId/pharmacy/orders', 'GET /api/pharmacy/staff/orders/:id', 'POST /api/pharmacy/staff/orders/:id/accept', 'POST /api/pharmacy/staff/orders/:id/reject'], db: ['PharmacyOrder'], tests: 'api+e2e' },
  'M19-008': { route: '/partner/[orgId]/pharmacy/fulfillment', status: 'IMPLEMENTED', api: ['POST /api/pharmacy/staff/orders/:id/pack'], db: ['PharmacyOrder', 'StockBatch'], tests: 'api+e2e' },
  'M19-009': { route: '/partner/[orgId]/pharmacy/delivery', status: 'IMPLEMENTED', api: ['POST /api/pharmacy/staff/orders/:id/dispatch', 'POST /api/pharmacy/staff/orders/:id/handover'], db: ['PharmacyOrder', 'LedgerTransaction'], tests: 'api+e2e' },
  'M19-010': { route: '/partner/[orgId]/pharmacy/discounts', status: 'IMPLEMENTED', api: ['GET/POST /api/orgs/:orgId/pharmacy/discounts', 'PATCH /api/orgs/:orgId/pharmacy/discounts/:id'], db: ['PharmacyDiscount'], tests: 'api+e2e' },
  'M19-011': { route: '/partner/[orgId]/pharmacy/returns', status: 'IMPLEMENTED', api: ['GET /api/orgs/:orgId/pharmacy/returns', 'POST /api/pharmacy/staff/returns/:id/decide'], db: ['PharmacyReturn', 'Refund', 'LedgerTransaction'], tests: 'api+e2e' },
  'M19-012': { route: '/partner/[orgId]/pharmacy/reports', status: 'IMPLEMENTED', api: ['GET /api/orgs/:orgId/pharmacy/reports'], db: ['PharmacyOrder', 'AuditEvent'], tests: 'api+e2e' },
  'M26-009': { status: 'IMPLEMENTED', api: ['GET /api/admin/pharmacies', 'PATCH /api/admin/pharmacies/:orgId/commission', 'GET/PUT /api/admin/pharmacy/settings', 'GET /api/admin/pharmacy/orders', 'GET/POST/PATCH /api/admin/medicines'], db: ['Organization', 'PlatformSetting', 'Medicine', 'AuditEvent'], tests: 'api+e2e' },
};

/** Module 29 — HNW Healthcare Infrastructure & Resource Rental Marketplace. */
export const MODULE_29_SCREENS: Array<Omit<ScreenDef, 'id' | 'module' | 'moduleName'>> = [
  // Member / customer experience
  { name: 'Marketplace Home', role: 'Guest / Member / Provider', route: '/marketplace', status: 'IMPLEMENTED', api: ['GET /api/marketplace/stats'], db: ['Resource'], tests: 'e2e' },
  { name: 'Search & Results (location, specialty, vertical)', role: 'Guest / Member / Provider', route: '/marketplace/search', status: 'IMPLEMENTED', api: ['GET /api/marketplace/search'], db: ['Resource', 'Organization', 'AvailabilityWindow'], tests: 'api+e2e' },
  { name: 'Resource Detail & Availability Calendar', role: 'Guest / Member / Provider', route: '/marketplace/resources/[id]', status: 'IMPLEMENTED', api: ['GET /api/marketplace/resources/:id', 'GET /api/marketplace/resources/:id/availability'], db: ['Resource', 'PricingPlan', 'AvailabilityWindow'], tests: 'api+e2e' },
  { name: 'Provider Public Profile & Ratings', role: 'Guest / Member / Provider', route: '/marketplace/providers/[id]', status: 'IMPLEMENTED', api: ['GET /api/marketplace/providers/:id'], db: ['Organization', 'Rating'], tests: 'api' },
  { name: 'Booking Request (quote, eligibility, compliance notices)', role: 'Member / Provider (B2B)', route: '/marketplace/resources/[id]/book', status: 'IMPLEMENTED', api: ['POST /api/marketplace/quote', 'POST /api/bookings'], db: ['Booking', 'BookingChecklistItem', 'BookingPatientInfo'], tests: 'api+e2e' },
  { name: 'My Bookings', role: 'Member', route: '/marketplace/bookings', status: 'IMPLEMENTED', api: ['GET /api/bookings/mine'], db: ['Booking'], tests: 'api+e2e' },
  { name: 'Booking Detail (timeline, checklist, agreement, payments, rating, dispute)', role: 'Member / Provider', route: '/marketplace/bookings/[id]', status: 'IMPLEMENTED', api: ['GET /api/bookings/:id', 'POST /api/bookings/:id/*'], db: ['Booking', 'Contract', 'Payment', 'Invoice', 'Rating', 'Dispute'], tests: 'api' },
  { name: 'Service Agreement', role: 'Member / Provider', route: '/marketplace/bookings/[id]/agreement', status: 'IMPLEMENTED', api: ['GET /api/bookings/:id', 'POST /api/bookings/:id/contract/accept'], db: ['Contract'], tests: 'api' },
  { name: 'Invoice', role: 'Member / Provider / Admin', route: '/marketplace/invoices/[id]', status: 'IMPLEMENTED', api: ['GET /api/invoices/:id'], db: ['Invoice', 'InvoiceLine'], tests: 'api' },
  // Provider side
  { name: 'Provider Registration', role: 'Provider', route: '/partner/register', status: 'IMPLEMENTED', api: ['POST /api/providers'], db: ['Organization', 'OrgMembership'], tests: 'api' },
  { name: 'Provider Workspace Selector', role: 'Provider', route: '/partner', status: 'IMPLEMENTED', api: ['GET /api/me'], db: ['OrgMembership'], tests: 'api' },
  { name: 'Hospital Dashboard', role: 'Hospital Administrator', route: '/partner/[orgId]', status: 'IMPLEMENTED', api: ['GET /api/orgs/:orgId/dashboard'], db: ['Booking', 'Resource'], tests: 'api' },
  { name: 'Doctor Dashboard', role: 'Doctor', route: '/partner/[orgId]', status: 'IMPLEMENTED', api: ['GET /api/orgs/:orgId/dashboard'], db: ['Booking', 'Professional'], tests: 'api' },
  { name: 'Lab Dashboard', role: 'Diagnostic Laboratory', route: '/partner/[orgId]', status: 'IMPLEMENTED', api: ['GET /api/orgs/:orgId/dashboard'], db: ['Booking', 'Resource'], tests: 'api' },
  { name: 'Equipment Owner Dashboard', role: 'Equipment Owner', route: '/partner/[orgId]', status: 'IMPLEMENTED', api: ['GET /api/orgs/:orgId/dashboard'], db: ['Booking', 'Resource'], tests: 'api' },
  { name: 'Staffing Agency Dashboard', role: 'Staffing Agency', route: '/partner/[orgId]', status: 'IMPLEMENTED', api: ['GET /api/orgs/:orgId/dashboard'], db: ['Booking', 'Professional'], tests: 'api' },
  { name: 'Verification & Credentials', role: 'Provider', route: '/partner/[orgId]/verification', status: 'IMPLEMENTED', api: ['GET /api/orgs/:orgId/compliance', 'POST /api/orgs/:orgId/credentials', 'POST /api/orgs/:orgId/submit-verification'], db: ['Credential'], tests: 'api' },
  { name: 'Professionals Roster', role: 'Staffing Agency / Doctor / Hospital', route: '/partner/[orgId]/professionals', status: 'IMPLEMENTED', api: ['GET/POST /api/orgs/:orgId/professionals'], db: ['Professional', 'Credential'], tests: 'api' },
  { name: 'Listings', role: 'Provider', route: '/partner/[orgId]/listings', status: 'IMPLEMENTED', api: ['GET /api/orgs/:orgId/resources'], db: ['Resource'], tests: 'api' },
  { name: 'Create Listing (pricing, cancellation, B2C opt-in)', role: 'Provider', route: '/partner/[orgId]/listings/new', status: 'IMPLEMENTED', api: ['POST /api/orgs/:orgId/resources'], db: ['Resource', 'PricingPlan'], tests: 'api' },
  { name: 'Listing Manager & Availability Calendar', role: 'Provider', route: '/partner/[orgId]/listings/[id]', status: 'IMPLEMENTED', api: ['POST /api/orgs/:orgId/resources/:id/availability', 'POST /api/orgs/:orgId/resources/:id/census', 'POST /api/orgs/:orgId/resources/:id/submit'], db: ['AvailabilityWindow', 'CensusUpdate'], tests: 'api' },
  { name: 'Incoming Requests & Approvals', role: 'Provider', route: '/partner/[orgId]/requests', status: 'IMPLEMENTED', api: ['GET /api/orgs/:orgId/bookings/incoming', 'POST /api/bookings/:id/approve'], db: ['Booking'], tests: 'api' },
  { name: 'Outgoing B2B Bookings', role: 'Hospital / Provider', route: '/partner/[orgId]/outgoing', status: 'IMPLEMENTED', api: ['GET /api/orgs/:orgId/bookings/outgoing'], db: ['Booking'], tests: 'api' },
  { name: 'Booking Workspace (provider)', role: 'Provider', route: '/partner/[orgId]/bookings/[id]', status: 'IMPLEMENTED', api: ['GET /api/bookings/:id', 'POST /api/bookings/:id/*'], db: ['Booking', 'BookingChecklistItem'], tests: 'api' },
  { name: 'Finance: Invoices, Payments & Settlements', role: 'Provider', route: '/partner/[orgId]/finance', status: 'IMPLEMENTED', api: ['GET /api/orgs/:orgId/finance'], db: ['Invoice', 'Settlement', 'LedgerEntry'], tests: 'api' },
  { name: 'Ratings & Performance', role: 'Provider', route: '/partner/[orgId]/performance', status: 'IMPLEMENTED', api: ['GET /api/orgs/:orgId/performance'], db: ['Rating', 'Booking'], tests: 'api' },
  { name: 'Utilization & Revenue Analytics', role: 'Provider', route: '/partner/[orgId]/analytics', status: 'IMPLEMENTED', api: ['GET /api/orgs/:orgId/analytics'], db: ['Booking', 'AvailabilityWindow'], tests: 'api' },
  // Admin
  { name: 'Marketplace Admin Overview', role: 'HNW Administrator', route: '/admin/marketplace', status: 'IMPLEMENTED', api: ['GET /api/admin/overview'], db: ['Booking', 'Organization'], tests: 'api' },
  { name: 'Provider & Credential Verification Queue', role: 'HNW Administrator', route: '/admin/marketplace/verifications', status: 'IMPLEMENTED', api: ['GET /api/admin/verifications', 'POST /api/admin/orgs/:id/review', 'POST /api/admin/credentials/:id/review'], db: ['Organization', 'Credential'], tests: 'api' },
  { name: 'Listing Approval Queue', role: 'HNW Administrator', route: '/admin/marketplace/listings', status: 'IMPLEMENTED', api: ['GET /api/admin/resources', 'POST /api/admin/resources/:id/review'], db: ['Resource'], tests: 'api' },
  { name: 'Bookings Monitor', role: 'HNW Administrator', route: '/admin/marketplace/bookings', status: 'IMPLEMENTED', api: ['GET /api/admin/bookings'], db: ['Booking'], tests: 'api' },
  { name: 'Dispute Management', role: 'HNW Administrator', route: '/admin/marketplace/disputes', status: 'IMPLEMENTED', api: ['GET /api/admin/disputes', 'POST /api/admin/disputes/:id/resolve'], db: ['Dispute', 'Refund'], tests: 'api' },
  { name: 'Settlements & Ledger', role: 'HNW Administrator', route: '/admin/marketplace/settlements', status: 'IMPLEMENTED', api: ['GET /api/admin/settlements', 'POST /api/admin/bookings/:id/settle'], db: ['Settlement', 'LedgerTransaction'], tests: 'api' },
  { name: 'Marketplace Analytics', role: 'HNW Administrator', route: '/admin/marketplace/analytics', status: 'IMPLEMENTED', api: ['GET /api/admin/analytics'], db: ['Booking'], tests: 'api' },
  { name: 'Audit Log', role: 'HNW Administrator', route: '/admin/marketplace/audit', status: 'IMPLEMENTED', api: ['GET /api/admin/audit'], db: ['AuditEvent'], tests: 'api' },
];

export function buildScreenInventory(): ScreenDef[] {
  const out: ScreenDef[] = [];
  for (const m of MASTER_MODULES) {
    const mod = `M${String(m.no).padStart(2, '0')}`;
    m.screens.forEach((name, i) => {
      const id = `${mod}-${String(i + 1).padStart(3, '0')}`;
      const route = i === 0 ? m.base : `${m.base === '/' ? '' : m.base}/${slugify(name)}`;
      out.push({
        id,
        module: mod,
        moduleName: m.name,
        name,
        role: m.role,
        route,
        status: 'PLANNED',
        api: [],
        db: [],
        tests: 'none',
        ...OVERRIDES[id],
      });
    });
  }
  MODULE_29_SCREENS.forEach((s, i) => {
    out.push({ id: `M29-${String(i + 1).padStart(3, '0')}`, module: 'M29', moduleName: 'Healthcare Infrastructure Marketplace', ...s });
  });
  return out;
}

export const MODULE_PHASE: Record<string, number> = Object.fromEntries(
  MASTER_MODULES.map((m) => [`M${String(m.no).padStart(2, '0')}`, m.phase]),
);
