# HNW progress

_Last updated: 2026-12-17_

## 1. Repository inspection (start of work)
The repository contained only a two-line `README.md` ("HNW-healthcard / Health card"). There was no framework, no code, no data, no logo or brand assets, and no integrations. The repo was therefore initialised as a new monorepo; there was no existing work to preserve or overwrite.

## 2. Gap analysis
| Area | Before | Now |
|---|---|---|
| Monorepo, tooling, shared packages | none | ✅ pnpm workspaces; `@hnw/validation`, `@hnw/ui`, `@hnw/design-tokens` |
| API, database, migrations | none | ✅ NestJS + Prisma + PostgreSQL; 1 migration; seed |
| Auth, roles, org isolation, audit | none | ✅ (MFA/OTP ⬜) |
| Payments, invoices, ledger | none | ✅ sandbox adapter, GST invoices, double-entry ledger |
| Module 29 marketplace | none | ✅ 35/35 screens |
| Modules 01–28 | none | ⬜ 424 planned, 🟡 4 partial, ✅ 6 implemented (see `docs/screen-inventory.md`) |
| Mobile (Flutter) | none | ⬜ |
| Redis, workers, object storage | none | ⬜ |

## 3. Milestone report — M29 Healthcare Infrastructure Marketplace

**Completed screens (35):** marketplace home, search, listing detail, provider profile, booking request, my bookings, booking workspace, agreement, invoice, provider registration, workspace selector, dashboards for hospital, doctor, lab, equipment owner and staffing agency, verification, professionals, listings, new listing, listing manager, incoming requests, outgoing B2B, provider booking workspace, finance, performance, analytics, and the admin overview, verifications, listings, bookings, disputes, settlements, analytics and audit pages.

**Functional APIs:** ~70 endpoints (see `docs/api-specification.md`, live Swagger at `/api/docs`), plus socket.io real-time.

**Database changes:** migration `20261209164822_init`, with 27 models (`docs/database-schema.md`).

**Tests:**
* 21 domain unit tests pass.
* 16 API integration tests pass against PostgreSQL.
* The Chromium E2E smoke test passes 44/44 checks.
* `tsc` is clean for the API and web apps, and `next build` succeeds.

**Clinical and financial safeguards:**
* Credential gates at listing go-live and again at every approval.
* Governance checklist: clinical governance, staffing, equipment readiness, infection control, regulatory approvals.
* Hospital-verified beds, valid for 2 hours.
* B2C eligibility limits.
* No-guarantee and emergency notices, plus a clause in the agreement.
* Encrypted patient data with audited reads.
* No stored-value wallet.

### Assumptions (reversible)
1. A single Next.js app hosts the public, member, partner and admin surfaces. It can be split later.
2. The master prompt says 420 screens, but its lists add up to 434. All are tracked, plus 35 for Module 29 (469 total).
3. No approved logo was found, so a text wordmark placeholder is used.
4. Payments run on the sandbox only. A real gateway is a paid service and needs approval.
5. The GST treatment is a default and needs CA review.
6. Credential documents are stored as references only; binary upload is not built.

### Outstanding blockers / decisions for the owner
* The approved HNW logo and brand assets.
* A payment aggregator choice and agreement (Razorpay, Cashfree, …), and approval to integrate.
* Hosting and production deployment approval.
* Legal review: provider terms, service agreement template, privacy notice, GST treatment.
* Default platform fee: currently 10%, configurable per organisation.

## 3b. Milestone report — UI redesign (homepage reference)
* **Brand:** SVG HNW logo, Plus Jakarta Sans typeface, CSS membership cards for all five tiers (Elite marked proposed).
* **Public site:** new header (dropdown menus, account menu) and footer; homepage rebuilt to the supplied reference with royalty-free Pexels photography; network figures shown as goals, not current figures.
* **Marketplace:** photographic hero with search, popular searches and live counts; image vertical cards; how-it-works steps; photo listing cards; detail-page photo.
* **Auth:** split-screen sign-in and registration.
* **Planned screens:** every unbuilt route now shows a module hero, its sibling screens with status and progress, and links to live features.
* **Dashboards:** navy sidebar shells for provider and admin workspaces; welcome banners with quick actions; icon KPI tiles; admin overview charts; member bookings summary with membership card.
* **Verified:** typecheck clean, production build, 44/44 E2E checks, no horizontal overflow on mobile dashboards. Screenshots in `preview/`.

## 3c. Milestone report — Phase 1: membership, cards, onboarding and member home
**Completed screens (27 newly working, 66 of 469 total now implemented, 4 partial):**
* **Module 02:** Sign In (adds OTP), Mobile OTP, Registration (records consent), Consent Management, Membership Selection, Checkout, Payment Confirmation, Digital Card Activation.
* **Module 03:** Membership Home, Digital Card (QR), Platinum, Gold, Silver, Oxygen, Elite Preview, Card Comparison, Upgrade, Renewal, Transactions, Benefit Ledger, Usage Analytics, QR Verification (partner desk).
* **Module 04:** Unified Home, Member Profile, Notifications.
* **Module 26:** Membership Plans & Partner Agreements (admin).
* **Module 28:** Device Sessions.

**Functional APIs:** `GET /membership/plans`, `/membership/me`, `/membership/orders[/:id]`, `/membership/usage`, `/membership/upgrade-quote`; `POST /membership/checkout`, `/orders/:id/pay`, `/activate`, `/renew`, `/upgrade`, `/verify`, `/redeem`; `POST /auth/otp/request|verify`; `GET/PATCH /me/profile`; `GET/POST /me/consents`; `GET /member/home`; admin plans, agreements and stats.

**Database changes:** migration `20261209184508_membership_consent_otp`. New tables MembershipPlan, PartnerAgreement, PlanBenefit, Membership, MembershipOrder, BenefitUsage, ConsentRecord and OtpChallenge. User gains `phoneVerifiedAt` and `city`.

**Rules enforced:**
* Benefits are stored in the database. A benefit is shown only if HNW provides it itself or an ACTIVE, in-force agreement covers the member's city.
* The proposed items (MRI/CT, 80% pharmacy, 30-minute delivery, ₹1 crore insurance) are DRAFT agreements with no signed partner, and the API refuses to activate an agreement without a verified partner organisation.
* Elite is PROPOSED and only a super administrator can launch it. All prices are flagged indicative until approved.
* Benefit redemption is limited to the agreement's own verified partner, locks the card row against double use, and is audit-logged. Partners see a masked name only.
* Payments use the sandbox gateway and post a double-entry ledger entry (gateway clearing / membership revenue / GST output).
* OTP codes are hashed, expire in 5 minutes, allow 5 attempts and 3 requests per 10 minutes. Sign-in codes are sent only to verified numbers, with the same response either way.

**Tests:** 29 API integration tests, 31 domain unit tests, 59/59 E2E checks (adds membership, member home, consent, devices, partner QR verification with masking, admin plans).

**Known gaps in this milestone:** no GST tax invoice for memberships (receipt only), no membership cancellation/refund flow, family-member cards not yet issued, SMS provider not configured (sandbox shows the code on screen), gifting and corporate activation not built.

## 3d. Milestone report — Module 05 Hospitals & OPD, with hospital (M16) and doctor (M17) OPD screens
**Completed screens (23 newly working, 89 of 469 total now implemented, 7 partial):**
* **Module 05:** Hospital Search, Profile, Specialties, Free OPD Slots, Doctor Availability, Booking, Confirmation, Upcoming Appointments, Rescheduling, Cancellation, Check-In, QR Check-In, Consultation Summary, Specialist Referral.
* **Module 16:** Login, Departments, Doctor Roster, OPD Allocation (sessions and slots), Appointment Queue, Check-In, Member Verification. Overview and Analytics are partial.
* **Module 17:** Consultation Queue ("my patients"), Clinical Notes (consultation summary). Patient Summary is partial.

**Functional APIs:** public `GET /hospitals`, `/hospitals/specialties`, `/hospitals/:id[/slots]`, `/hospitals/doctors/:id[/slots]`, `/hospitals/slots/:slotId`; member `GET /opd/benefit`, `/opd/free-slots`, `/opd/appointments[/:id]`, `/opd/referrals`, `POST /opd/appointments`, `…/cancel`, `…/reschedule`; hospital `GET /orgs/:orgId/opd/queue`, `POST …/check-in`, `GET/POST/PATCH …/departments`, `GET/POST …/sessions`, `POST …/sessions/:id/cancel`; treating doctor `POST /opd/appointments/:id/{status,summary,referrals}`.

**Database changes:** migration `opd_appointments`. New tables Department, DepartmentDoctor, OpdSession, OpdSlot, Appointment, ConsultationSummary and Referral.

**Rules enforced:**
* A slot can never be over-booked: capacity is taken with one conditional update, tested with four parallel bookings.
* Member-reserved free slots go only to members whose card has a live OPD benefit backed by an active agreement with that hospital. The benefit is locked against double use.
* The benefit is returned if the member cancels at least 2 hours ahead or the hospital cancels; a late cancellation or no-show keeps it used.
* At most 2 reschedules, at least 2 hours ahead, same hospital and department. Each reschedule issues a new check-in QR.
* Check-in opens 60 minutes before and closes 30 minutes after the slot; the hospital sees a masked name when scanning.
* Only the treating doctor can write the consultation summary and referrals. Notes and reasons are encrypted. Support staff cannot read them, and every view by someone other than the patient is audit-logged.
* Doctors must hold valid credentials before sessions are opened for them. Hospital OPD fees are paid at the hospital; HNW collects nothing.
* Every hospital page and the booking form state that OPD is for planned care and point to 112 and 108.

**Tests:** 43 API integration tests (14 new for OPD), 40 domain unit tests, 74/74 E2E checks. The test script now always uses the test database and refuses to run against any other.

**Known gaps in this milestone:** hospital map (needs a maps provider), bed request from OPD, admission assistance, discharge summary, OPD billing and insurance coordination, e-prescription, the doctor's follow-up list, SMS/email reminders, and a patient history view for doctors.

## 3e. Milestone report — Module 06 Telemedicine, with the doctor console (M17)
**Completed screens (19 newly working, 108 of 469 total now implemented, 10 partial):**
* **Module 06:** Instant Doctor Home, Available Doctors, Doctor Profile, Specialty Filter, Call Queue, In-Call Chat, Consultation Notes, E-Prescription, Follow-Up, Consultation History, Second Opinion, Feedback, Urgent Care Guidance. Audio Call, Video Call and Share Medical Reports are partial (sandbox video; text-only reports).
* **Module 17:** Login, Live Status, Consultation Queue, Video Consultation, E-Prescription, Follow-Ups, Earnings. Clinical Notes now covers teleconsultations too.

**Functional APIs:** see the telemedicine rows in `docs/api-specification.md` (`/tele/...`).

**Database changes:** migration `telemedicine`. New tables TeleProvider, TeleConsult, TeleMessage, TeleShare, Prescription and TeleFeedback.

**Rules enforced:**
* Doctor status is Online, Busy, Scheduled or Offline; a doctor whose console stops sending a heartbeat for 15 minutes shows as Offline. Doctors must declare telemedicine training before going online.
* Each consultation records consent; under-18 patients need a guardian; red-flag symptoms are routed to 112/108.
* At most 10 patients wait per doctor, one live consultation per member, one call at a time per doctor.
* Fees are charged when requesting and fully refunded (with any benefit returned) if the consultation is cancelled, declined, expires, or the doctor goes offline. Settlement happens only after notes are saved: 10% platform fee plus GST on that fee.
* E-prescriptions follow the Telemedicine Practice Guidelines medicine lists; Schedule X and narcotic drugs are blocked; second opinions carry no prescription. Doctor earnings never depend on prescribing, tests or referrals.
* Patient details, notes, chat, reports and prescriptions are encrypted; support sees "restricted"; non-patient views are audit-logged.

**Tests:** 62 API integration tests (19 new), 48 domain unit tests, 96/96 E2E checks.

**Known gaps:** a real video provider (paid; owner decision), file upload for reports, pharmacy fulfilment of e-prescriptions, doctor payouts, SMS/email reminders, doctor calendar and analytics.

## 3f. Milestone report — Module 07 Labs & Medical Records, with the laboratory dashboard (M18)
**Completed screens (29 newly working, 137 of 469 total now implemented, 11 partial):**
* **Module 07 (all 18):** Diagnostic Home, Lab Search, Lab Profile, Test Catalogue, Free Test Entitlements, MRI/CT Booking, Slot Booking, Home Sample Collection, Preparation Instructions, Confirmation, Sample Tracking, Report Viewer, Historical Results, Trend Charts, Upload Record, Medical Vault, Doctor Sharing, Consent History.
* **Module 18:** Login, Overview, Profile, Test Catalogue, Free Slot Allocation, Calendar, Check-In, Sample Collection, Report Upload, Settlements, Analytics. Equipment Capacity is partial (slot capacity plus the marketplace equipment listings).
* **Module 17:** Shared records for doctors (partial for Diagnostic Referral: doctors can read shared reports but cannot yet order tests).

**Functional APIs:** `/labs`, `/diagnostics/...`, `/records/...` and `/orgs/:orgId/lab/...`; see `docs/api-specification.md`.

**Database changes:** migration `labs_records`. New tables LabTest, LabSlot, LabBooking, LabBookingItem, LabBookingEvent, LabReport, StoredFile, MedicalRecord, RecordShare, RecordShareItem and RecordAccess.

**Rules enforced:**
* MRI, CT, X-ray and mammography always need a prescription (an HNW e-prescription or one from the member's vault). The lab must check it before doing the scan; rejecting it cancels the booking with a full refund. Scans can't be mixed with other tests or done at home.
* Free-test benefits apply only under an active, signed agreement with that lab, using places the lab reserves in each slot. The unsigned "free MRI/CT" benefit stays off.
* No over-booking under concurrent requests; members cancel at least 2 hours ahead for a full refund; labs can mark a no-show only 60 minutes after the slot.
* Payments are held until the report is released, then settled: 10% platform fee plus 18% GST on the fee.
* Results are flagged against each test's reference range; the report carries the name of the person who verified it.
* Uploads: real PDF, PNG or JPEG only (checked by file content), up to 5 MB, encrypted at rest.
* Patient details, prescriptions and results are encrypted. Support sees "restricted"; other labs can't open a booking; every view by a lab or doctor is logged and shown to the member in their consent history.
* Sharing with a doctor needs explicit consent, lasts at most 90 days, can be revoked at any time, and is recorded as a consent record.

**Tests:** 76 API integration tests (14 new), 54 domain unit tests, 143/143 E2E checks (including a report released from the lab UI and a real PDF upload). All 28 new pages checked on a phone-sized screen with no sideways scrolling.

**Known gaps:** file storage uses an encrypted local disk until a cloud store is chosen (`STORAGE_PROVIDER`); no malware scanning of uploads; doctors can't order tests from a consultation yet; no SMS/email reminders; equipment capacity isn't linked to lab slots.

## 3g. Milestone report — Module 28 Support, Safety & Security, with the admin support desk (M26)
**Completed screens (10 newly working, 147 of 469 total now implemented, 11 partial):**
* **Module 28 (all 10):** Help Center, Support Ticket, Live Chat, Grievance Tracker, Emergency Directory, Privacy Dashboard, Data Export, Data Deletion, Device Sessions (built earlier), Two-Factor Authentication.
* **Module 26:** Support (the support desk at `/admin/marketplace/support`), plus an account deletion queue at `/admin/marketplace/privacy`.
* A two-factor step on password sign-in and mobile-code sign-in.
* A go-live checklist, `docs/go-live-checklist.md`: every test-mode service and the setting to change when a real provider is chosen.

**Functional APIs:** `/support/tickets...`, `/admin/support/...`, `/me/privacy`, `/me/exports...`, `/me/deletion...`, `/admin/privacy/...`, `/me/2fa...` and `/auth/login/2fa`; see `docs/api-specification.md`.

**Database changes:** migrations `support_privacy` and `totp_replay_guard`. New tables SupportTicket, SupportMessage, DataExport and DeletionRequest; User gains two-factor fields and `deletedAt`.

**Rules enforced:**
* Response and resolution deadlines: requests 24 h / 7 days, chats 1 h / 2 days, grievances acknowledged in 48 h and resolved in 30 days (Consumer Protection (E-Commerce) Rules 2020). Overdue items are flagged on the desk.
* Subjects and messages are encrypted. Members see only their own requests (others get 404); every staff view is audited; updates arrive live.
* One open chat per member. Resolving needs a note; a member reply reopens a resolved request; closed requests take no replies; one rating per request.
* Two-factor sign-in uses standard authenticator codes (RFC 6238, checked against the RFC test vectors). A code can't be reused, eight single-use backup codes are stored hashed, no session cookie is issued until the second step passes, and turning it on signs out other devices.
* Data export: one JSON file of everything held about the member, decrypted, secrets left out; one export per 10 minutes; the download lasts 7 days.
* Account deletion: 14 days to cancel. The account owner of a provider organisation must hand it over first. On deletion, vault records and files, shares, sessions, notifications and optional consents are removed and the account is anonymised; payment, tax and clinical records are kept without the member's name, as the law requires.

**Tests:** 85 API integration tests (9 new), domain unit tests, 169/169 E2E checks, including a full two-factor sign-in in the browser, grievance deadlines, and members being refused the support queue.

**Known gaps:** a real, named Grievance Officer must be appointed; deletion runs when an admin presses a button rather than nightly; no email notice when an export is ready (needs an email provider); account recovery is still to build.

## 3h. Milestone report — Modules 02 and 04 account set-up and member dashboard, with family cards and printed cards (M03)
**Completed screens (26 newly working, 173 of 469 total now implemented, 13 partial):**
* **Module 02:** Splash, Welcome Walkthrough, Email Verification, Profile Details, Family Setup, Address & Location, Physical Card Delivery, Biometric Login (passkeys), Account Recovery, Notification Preferences. *Partial:* Language Selection (only the onboarding screens are translated, into Hindi and Marathi) and Identity Verification (no licensed verification partner yet).
* **Module 03:** Family Card Management, Physical Card Tracking, Card Replacement.
* **Module 04:** Health Summary, Wealth Summary (spending and savings), Quick Actions, Family Dashboard, Personalized Recommendations, Calendar (with a phone-calendar download), Activity Timeline, Saved Services, Partner Directory, Help, Settings, Accessibility, Account Deactivation.
* **Module 26:** an admin queue for printed card deliveries at `/admin/marketplace/card-deliveries`.
* Save buttons on hospital, lab, doctor and marketplace listing pages; Calendar, Family and Settings in the account menu.

**Functional APIs:** `/me/details`, `/me/preferences/...`, `/me/family...`, `/me/family-cards/...`, `/me/addresses...`, `/me/card-deliveries...`, `/me/card-replacement`, `/me/email/verify`, `/auth/email/confirm`, `/auth/recovery/...`, `/me/passkeys...`, `/auth/passkey/...`, `/me/deactivation`, `/me/deactivate`, `/me/identity`, `/me/saved...`, `/member/{health-summary,wealth-summary,calendar,calendar.ics,timeline,recommendations}`, `/directory`, `/admin/card-deliveries...`; see `docs/api-specification.md`.

**Database changes:** migrations `member_account` and `family_card_usage`. New tables FamilyMember, FamilyCard, Address, CardDelivery, EmailToken, Passkey, SavedService and IdentityCheck; User gains email verification, language, date of birth, sex, preferences and `deactivatedAt`; BenefitUsage records which family card used a benefit. Sample family, address and printed-card data for the demo member (`prisma/seed-member.ts`).

**Rules enforced:**
* Family cards: only plans with family seats (Gold, Platinum) issue them, never more than the seats, even when requested at the same moment. A family card shares the main card's benefit limits and only works for benefits the plan extends to family; partners see the dependant's masked name only. Removing a family member stops their card at once.
* Adults (18+) can be added only after the manager confirms the person agreed; a "child" must be under 25.
* Addresses are encrypted. The admin delivery queue shows only city and PIN code.
* Printed cards: the first is free; three replacements a year, only after a card has been delivered. A lost or stolen report blocks the old card's QR code at once and issues a new one to the digital card.
* Account recovery by email link (30 minutes) or mobile code; both sign out every device. Unknown emails get the same answer as known ones.
* Passkeys (WebAuthn): the server stores only a public key; user verification is required; each sign-in challenge works once.
* Identity verification never accepts a full Aadhaar number and keeps only the last four characters of any document.
* Notification choices: booking, payment and security notices always reach the app; turning offers on records marketing consent and turning them off withdraws it.
* Recommendations come only from the member's own account and doctors' follow-up dates, show why each appears, and are never paid placements or medical advice. Summaries show reports as released and never interpret results.
* Deactivation needs the password and is blocked while visits, consultations, lab tests or bookings are open; it signs out everywhere, stops the member's cards and family cards at partners, and mutes everything but security notices. Signing in again reactivates the account.

**Tests:** 106 API integration tests (21 new), 66 domain unit tests, 208/208 E2E checks. The browser checks walk a new account through set-up, add a passkey with a virtual authenticator and sign in with it, reset the password by email link, apply accessibility settings, and deactivate the account. All 27 new pages fit a phone screen without sideways scrolling.

**Known gaps:** email, SMS, identity verification and the courier run in test mode; only the onboarding screens are translated; passkey challenges are held in memory (Redis is needed once there are several API servers); membership GST invoices and cancellation refunds, gifting and corporate activation are still to build.

## 3i. Milestone report — Module 26 Super Admin
**Completed screens (11 newly working, 184 of 469 total now implemented, 13 partial):** Executive Dashboard, Members (list and account page), Hospitals, Doctors, Labs, Appointments, Payments, Fraud Monitoring, Compliance (now at `/admin/compliance`), Permissions, Analytics. *Partial:* Orders (membership orders only until HNWmart and pharmacy exist). Still planned in M26: Pharmacies, Blood Banks, Sellers, Financial Partners, Corporates/Schools, Kiosks, Rewards and Campaigns, which follow their own modules.

The admin console now has one side menu, grouped and filtered by role. `/admin` opens the executive dashboard for administrators and the support desk for support agents.

**Functional APIs:** `/admin/executive`, `/admin/platform-analytics`, `/admin/members[/:id]`, `/admin/members/:id/{disable,enable,sessions/revoke,role}`, `/admin/permissions`, `/admin/staff`, `/admin/providers/{hospitals,labs}`, `/admin/providers/:id/action`, `/admin/doctors[/:id/action]`, `/admin/activity`, `/admin/orders`, `/admin/payments`, `/admin/fraud[/review]`, `/admin/compliance`; see `docs/api-specification.md`.

**Database changes:** migration `super_admin` adds FraudReview.

**Rules enforced:**
* One permission matrix (`packages/validation/src/admin.ts`) drives both the API guards and the menu. Support agents can look up members and run the support desk; platform administrators manage members, providers, payments, fraud and compliance; only a super administrator changes roles.
* Role changes: never your own, never on a deleted account, always leaving at least one super administrator (two simultaneous demotions are serialised by a database lock), and administrator roles need two-factor sign-in on first. The person is signed out everywhere and notified.
* Disabling, enabling and signing out an account need a written reason, are audited, and only a super administrator can disable staff. A disabled account cannot sign in and its cards stop working.
* The member page shows account facts, consents and sign-in events, never health records, notes, results or patient details; every view is audited. Appointment oversight shows codes, providers, times and status only.
* Suspending a hospital or lab hides it at once; reinstating re-checks its licences. Suspending a doctor takes them offline for telemedicine, and a suspended doctor can no longer be found or booked (bug found and fixed in this milestone).
* Fraud signals (six rules: failed sign-ins, code floods, unknown card scans, fast benefit use, repeated refunds, many accounts on one network) are prompts for a person and never block anyone. A review needs a note, and new activity reopens a reviewed signal.
* Money figures exclude OPD fees, which are paid at the hospital; payments are labelled as test mode.

**Fixed while testing:** member search pulled digits out of any text, so "member99@" also matched phones ending in 99 (now only phone-like searches match phones; regression test added); the site header and the marketplace overview overflowed on phones for signed-in staff.

**Tests:** 118 API integration tests (12 new), 74 domain unit tests, 242/242 E2E checks. The browser checks disable and re-enable an account through the UI, confirm a disabled account cannot sign in, review a fraud signal, confirm a support agent is refused payments and the executive API, and check four admin pages on a phone screen.

**Known gaps:** payments, SMS and email remain in test mode; fraud rules are fixed thresholds, not tuned models; there is no admin data export yet.

## 3j. Milestone report — Module 01 Public Website
**Completed screens (18 newly working, 202 of 469 total now implemented, 15 partial):** About HNW, How HNW Works, Health Solutions, Wealth Solutions, Membership Benefits, Membership Comparison, Hospital Network, Doctor Network, Diagnostic Network, HNWmart Preview, Corporate Membership, Partner Categories, Health Camp & Events (with event pages and registration), Success Stories, News & Blog, Contact Us, FAQ, Careers (with job pages and applications). *Partial:* Gift a Card (a notify-me form until gifting is built) and Legal & Privacy (draft text awaiting legal review; Grievance Officer to be appointed). Homepage and Become a Partner were already done. Two admin screens were added: Website content and Website enquiries.

**Functional APIs:** public `GET /site/content`, `/site/content/:slug`, `/site/network`, `/site/doctors`, `POST /site/enquiries` (5 a minute per address); admin `GET/POST/PATCH /admin/content`, `POST /admin/content/:id/status`, `GET /admin/enquiries[/:id]`, `POST /admin/enquiries/:id/status`.

**Database changes:** migration `public_website` adds SiteContent (articles, stories, events, jobs) and Enquiry.

**Rules enforced:**
* Network pages list only verified hospitals, labs and doctors, with public fields only. Membership pages read plans and benefits from the database, so proposed benefits stay off and prices are labelled indicative.
* Stories must be marked illustrative or carry a written-consent reference. All seeded content is marked Sample.
* Events can't be published once started; registration stops when full or started, and two people can't take the last seat at once (database lock). One registration per email per event.
* Enquiry contact details and messages are encrypted; the inbox shows names only until a staff member opens one, which is audited. Enquiries are deleted after a year. A hidden honeypot field and a rate limit stop bots, and the form tells anyone describing an emergency to call 112 or 108.
* Support agents handle enquiries; only platform and super administrators edit website content.

**Tests:** 125 API integration tests (7 new), 85 domain unit tests (11 new), 279/279 E2E checks. The browser checks open all 20 public pages, send a contact message, register for an event, confirm a honeypot submission is refused, publish an article as admin and see it on News & Blog, and check five public pages on a phone screen.

**Known gaps:** no email confirmation to visitors until an email provider is chosen; the Grievance Officer, contact email and phone line are placeholders; the legal text needs review.

## 3k. Milestone report — Hospital (M16) and doctor (M17) practice tools
**Completed screens (9 newly working, 211 of 469 total now implemented, 14 partial):** Hospital Profile, Staff Permissions, Patient Access, Billing (M16); Doctor Verification, Profile, Calendar, Diagnostic Referral (doctor test orders), Analytics (M17). Members also get "Doctor's test orders" under Diagnostics. *Still partial:* hospital Overview, Admission Requests and Analytics, and the doctor's video consultation (needs a video provider).

**Functional APIs:** `PATCH /orgs/:orgId/profile`; `GET/POST /orgs/:orgId/staff`, `PATCH/DELETE /orgs/:orgId/staff/:id`; `GET /orgs/:orgId/patient-access`; `GET /orgs/:orgId/billing`; `GET /doctor/me`, `PATCH /doctor/me/profile`, `GET /doctor/calendar`, `GET /doctor/analytics`, `GET /doctor/test-orders`, `GET/POST /doctor/visits/:source/:id/test-orders`, `POST /doctor/test-orders/:id/cancel`; `GET /member/test-orders[/:id]`.

**Database changes:** migration `doctor_test_orders` adds TestOrder (encrypted contents).

**Rules enforced:**
* Owners manage every role, admins only staff and viewers; nobody changes their own role; there is always an owner. Role changes take a per-organisation lock and re-check the actor's role, so two owners can't demote each other at once.
* The patient-access log shows who opened which booking reference, never patient names, and only the organisation's own staff (current or former) and HNW staff. A bug that logged a member reading their own booking against the provider's organisation is fixed.
* Billing comes straight from the ledger (collected, refunded, commission, paid out, balances) plus OPD fees paid at the desk; CSV download.
* Doctors can't change registration details; a doctor whose credentials lapsed can't issue test orders.
* Test orders: only the treating doctor, within 7 days of the visit, valid 30 days, scans need a clinical reason, contents encrypted, cancellable. The member chooses any lab; the order names no lab. Its code (HNW-TO-…) is accepted at lab booking only for that member while valid.
* Doctor analytics show visits and missed visits only — no prescription, referral or test-order counts, so pay and performance stay independent of clinical decisions.

**Tests:** 135 API integration tests (10 new), 91 domain unit tests (6 new), 309/309 E2E checks. A race in the "Save" button (it could toggle before the saved list loaded) is fixed.

**Known gaps:** hospital overview, admission requests and analytics are still partial; video consultation needs a provider.

## 3l. Milestone report — Pharmacy (Module 08), pharmacy dashboard (Module 19) and admin Pharmacies (M26)
**Decisions from the owner (applied):** prescription medicines can be sold online when the member has an HNW teleconsultation e-prescription or uploads a prescription from any registered doctor; no separate MEDIPAX logo (HNW branding); Razorpay later (test-mode payments now); pharmacy commission editable by HNW admins (default 8%); delivery free initially; any existing licensed pharmacy can onboard.

**Completed screens (29 newly working, 240 of 469 total now implemented, 14 partial):** all 16 member pharmacy screens (home, medicine search, nearby pharmacies, prescription upload, prescription check, medicine details, brand comparison, cart, checkout, offers, delivery addresses, order tracking, refill reminders, order history, returns, ask a pharmacist), all 12 pharmacy dashboard screens (sign-in, overview, verification, catalogue, inventory, prescription verification, orders, packing, delivery assignment, offers, returns, reports) and the admin Pharmacies screen, plus a pharmacy page per store, pharmacy questions and delivery settings, and an admin medicine catalogue. Telemedicine e-prescriptions have an "Order these medicines" button.

**Functional APIs:** public `GET /pharmacy/medicines`, `/categories`, `/medicines/:id`, `/medicines/:id/generics`, `/stores`, `/stores/:id`, `/offers`; member cart, prescriptions (`/pharmacy/rx/upload`, `/rx/from-erx`, `/rx/:id/matches`, `/rx/:id/file`), checkout, orders, cancel, reorder, returns, questions, refills; pharmacy workspace (`/orgs/:orgId/pharmacy/...` overview, profile, master search, products, batches, discounts, orders, returns, questions, reports; `/pharmacy/staff/orders/:id/rx-review|accept|pack|dispatch|handover|reject`); admin `GET/PUT /admin/pharmacy/settings`, `GET /admin/pharmacies`, `PATCH /admin/pharmacies/:orgId/commission`, `GET /admin/pharmacy/orders`, `GET/POST/PATCH /admin/medicines`.

**Database changes:** migration `pharmacy` (additive) adds Medicine, PharmacyProfile, PharmacyProduct, StockBatch, StockMovement, PharmacyDiscount, PharmacyRx, CartItem, PharmacyOrder, PharmacyOrderItem, PharmacyOrderEvent, PharmacyReturn, PharmacistQuery, RefillReminder and PlatformSetting; enums for drug schedules, order and prescription-check status and delivery mode; organisation type PHARMACY, staff role PHARMACIST and two credential types (retail drug licence, pharmacist registration).

**Rules enforced:**
* A pharmacy goes live only with a verified retail drug licence, GST registration and a registered pharmacist; the pharmacist must be linked to their own HNW account.
* Schedule H, H1 and X medicines need a prescription; Schedule X is never sold online. Only the pharmacy's own registered pharmacist, with a valid registration, can approve or decline a prescription and must attest each decision. A declined prescription closes the order with a full refund and puts the stock back.
* Uploaded prescriptions older than 6 months and expired e-prescriptions are refused; the member consents to sharing the prescription with that pharmacy; the pharmacy can open the file only for an order that uses it, and every view is logged.
* One order comes from one pharmacy. Stock is reserved at checkout first-expiry-first-out under a row lock; batches expiring within 30 days, expired or recalled are never sold; a recalled batch blocks packing.
* Prices are never above MRP; one best offer per medicine, never stacked. Commission is snapshotted per order (8% default, admin-editable per pharmacy with a reason); delivery is free by default.
* The money is held until hand-over with the member's 4-digit code; then the ledger pays the pharmacy its net amount and records HNW's commission and GST. Cancels, declines and approved returns are refunded and reversed in the ledger.
* Returns within 7 days; prescription medicines only if damaged, wrong or near expiry; only unopened "not needed" items can go back on the shelf.
* The Schedule H1 register is visible only to the pharmacy's admins, and viewing it is logged. HNW support sees order progress, never patients or prescriptions. Online sales can be paused platform-wide.

**Tests:** 155 API integration tests (20 new), 99 domain unit tests (8 new), 343/343 E2E checks, including a member placing a store-pickup order in the browser, the pharmacy accepting, packing and handing it over with the member's code, checkout refused without a prescription, and the pharmacy home on a phone.

**Known gaps:** no separate delivery-rider app (the pharmacy enters its own rider's name and phone); real payments, payment splitting and payouts wait for Razorpay; no SMS for the hand-over code; no medicine images; the sample catalogue (43 medicines) is fictional, and a real catalogue should come from a licensed drug database; membership pharmacy discounts stay off until a pharmacy agreement is signed. Each E2E run leaves one delivered sample order.

## 3m. Milestone report — HNWmart (Module 10), seller dashboard (Module 21) and admin Sellers (M26)
**Completed screens (40 newly working, 280 of 469 total now implemented, 13 partial):** all 24 HNWmart member screens (home, categories, search, listings, product details, seller storefront, comparison, reviews, wishlist, cart, coupons, checkout, shipping, payments, confirmation, tracking, orders, returns, subscribe & save, help, recommendations, and the organic, nutrition and fitness stores), all 14 seller screens (registration, verification, overview, catalogue, add/edit product with photo upload, inventory, orders, shipping, returns, promotions, payouts, analytics, reviews, help, plus store settings), the admin Sellers screen (settings, commission per seller, product moderation, HNW-funded coupons, settle-due) and an HNWmart tab on admin Orders. The public HNWmart page and site menu now link to the live store.

**Functional APIs:** public `GET /mart/home`, `/categories`, `/products`, `/products/:id`, `/products/:id/reviews`, `/compare`, `/sellers/:orgId`, `/coupons`, `/settings`, `/images/:productId`; member cart, wishlist, checkout (`POST /mart/checkout`, idempotent), checkouts, orders, cancel, received, returns, reviews, subscriptions, recommendations, payments; seller workspace (`/orgs/:orgId/mart/overview|profile|products|images|orders|returns|coupons|settlements|analytics|reviews`, `/mart/seller/products/:id/stock|moves`, `/mart/seller/orders/:id/accept|pack|ship|delivered|reject`, `/mart/seller/returns/:id/decide`, `/mart/seller/reviews/:id/reply`); admin `GET/PUT /admin/mart/settings`, `GET /admin/sellers`, `PATCH /admin/sellers/:orgId/commission`, `GET /admin/mart/products`, `POST .../takedown|restore`, `POST /admin/mart/reviews/:id/hide`, `GET /admin/mart/orders`, `POST /admin/mart/settle-due`, `GET/POST/PUT /admin/mart/coupons`.

**Database changes:** migrations `mart` and `mart_item_shares` (additive) add SellerProfile, MartProduct, MartStockMove, MartCartItem, MartWishlist, MartCoupon, MartCouponUse, MartCheckout, MartOrder, MartOrderItem, MartOrderEvent, MartReturn, MartReview and MartSubscription, the MartOrderStatus enum, organisation type SELLER and the FSSAI licence credential. Three ledger accounts were added: GST TCS payable, TDS (194-O) payable and platform promotion expense.

**Demo data:** 20 fictional sellers (one pending verification, one shipping only to three states), 200 products, 4 coupons, 48 delivered and settled orders with reviews, and sample orders, a subscription and a wishlist for the demo member. Sign in as `seller@hnw-demo.example` (Green Basket Organics).

**Rules enforced:**
* A seller goes live only with verified business and GST registration; food and nutrition products also need a verified FSSAI licence. A pending or lapsed seller's products disappear from the store.
* Listings are checked for health claims ("cures", "treats", "lose 10 kg", "no side effects", "replaces medicine" and similar) and for prohibited products (medicines, tobacco, alcohol, vapes). Prices can't exceed MRP; food has a shelf life and can be returned only if damaged, wrong or expired.
* One payment can cover several sellers. Stock is reserved inside the payment transaction with a guarded update, so two members can't buy the last unit; any failure refunds the payment.
* Coupons show who funds them, the minimum order and the end date; one coupon per order; per-member and total-use limits; HNW-funded discounts are booked as HNW's promotion expense and never reduce the seller's earnings.
* Members can cancel free until shipping. Returns follow each product's published window. Approved returns refund the member automatically and adjust the seller's payout.
* HNW holds the money until delivery and the return window close, then the ledger pays the seller after commission (10% default, admin-editable per seller with a reason), 18% GST on commission, GST TCS (0.5%) and TDS (0.1%). Orders keep the rates they were placed with.
* Sellers see a member's delivery details only for their own orders; HNW staff see city and progress only. Reviews come only from members who received the item; sellers can reply once; HNW can hide reviews and take products down (removing them from carts).
* Subscribe & save is a reminder, never an automatic charge. Recommendations use only HNWmart wishlist, cart and orders, never health records.

**Tests:** 172 API integration tests (17 new), 111 domain unit tests (12 new) and 377/377 E2E checks, including a member buying in the browser, the seller accepting, packing, shipping and delivering the order, a health-claim listing refused, admin seeing the order, a support agent refused on settings, and the HNWmart home on a phone.

**Known gaps:** product photos are gradient tiles until sellers upload real photos; payouts to sellers' banks, payment splitting and refunds to cards wait for Razorpay (Route); settle-due runs from an admin button, not a schedule; no courier integration (sellers enter tracking numbers); TCS and TDS rates need a chartered accountant's confirmation; cashback campaigns are not built (Module 11). Each E2E run leaves one delivered sample order.

## 3n. Milestone report — Referral & cashback (Module 11), admin Rewards and Campaigns (M26)
**Completed screens (18 newly working, 298 of 469 total now implemented, 13 partial):** all 16 Module 11 member screens (rewards dashboard, referral programme, referral code, share link, people invited, sign-up-to-reward status, cashback products, campaign details and terms, progress meter, qualified referrals, reward calculation, rewards balance, history, withdrawal, withdrawals, disputes), admin Rewards (M26-018: withdrawals, held referrals, disputes, reward lines, process due) and admin Campaigns (M26-020: draft, launch checks, pause, end, budget). The sign-up page now takes a referral code from an invite link.

**Functional APIs:** public `GET /rewards/code/:code`, `/rewards/campaigns[/:code]`, `/rewards/cashback-products`; member `GET /rewards/summary`, `POST /rewards/campaigns/:code/join`, `GET /rewards/referrals`, `GET /rewards/entries[/:code]`, `GET/POST /rewards/payouts`, `GET/POST /rewards/disputes`; admin `/admin/rewards/overview|process-due|payouts|referrals|disputes|entries` and `/admin/campaigns`. Registration accepts `referralCode`; a paid membership qualifies the referral.

**Database changes:** migration `rewards` (additive) adds User.referralCode and RewardCampaign, RewardReferral, RewardEnrollment, RewardEntry, RewardPayout and RewardDispute, plus two ledger accounts (reward expense, member rewards payable) and the `rewards.manage` staff permission. Two new fraud rules: referral bursts and shared payout accounts.

**Demo data:** three running sample campaigns (₹200/₹100 referral bonus; 5% back on organic staples; 100% back up to ₹1,000 when 3 friends join in 30 days), a draft and an ended campaign; the demo member's code `HNWAARAV` with four sample referrals (two qualified), rewards at each stage, a sent withdrawal and an open dispute; one held referral for the admin queue.

**Rules enforced:**
* Single level only, free to join, funded by HNW's campaign budget, never by the friend's payment. A referral qualifies only when the friend buys a paid membership; self-referral and shared phones are rejected; bursts are held for a person to check.
* Each campaign shows its budget left, cap per member, dates and full terms; it can't launch without them and its terms are locked once live. Grants lock the campaign row so the budget is never overspent; referral-unlock campaigns reserve each member's cap on joining.
* Rewards are held until refunds and returns are no longer possible, then released into the ledger; returns reduce or cancel cashback, and a failed membership payment cancels the referral bonus.
* Withdrawal-only balance (not a wallet): verified mobile, minimum ₹100, one request at a time (race-safe), encrypted destination, flagged if another member used the same account; an administrator sends or rejects it.

**Tests:** 186 API integration tests (14 new), 118 domain unit tests (7 new) and 418 E2E checks, including a ₹100 UPI withdrawal requested in the browser and rejected by an administrator, support-agent refusals and five phone layouts.

**Known gaps:** rewards are released by an admin button or when a member opens Rewards, not by a schedule; real bank and UPI payouts wait for Razorpay; TDS on rewards (section 194R) and campaign wording need a chartered accountant's and a lawyer's review; the sample campaigns must be ended before launch. Each E2E run leaves one rejected ₹100 sample withdrawal.

## 3o. Milestone report — Corporate dashboard (Module 23), gift memberships (M03) and admin Corporates (M26)
**Completed screens (14 newly working, 312 of 469 total now implemented, 13 partial):** all 10 Module 23 screens (entry and sign-in, profile, dashboard, employee enrolment, bulk purchase, card allocation, gifting, billing and invoices, benefit utilisation, HR reports); Module 03 gift membership, gift redemption and corporate activation; Module 01 Gift a Card now links to real buying and redeeming. Admin Corporates & schools (M26-013) is partial: the schools tab waits for Module 24.

**Functional APIs:** company `GET /corporate/:orgId/dashboard`, `PATCH …/profile`, `GET/POST …/employees`, `POST …/employees/bulk`, `PATCH …/employees/:id`, `GET/POST …/orders`, `POST …/orders/:id/pay`, `GET …/orders/:id/invoice`, `GET …/vouchers`, `POST …/vouchers/:id/assign|gift|reissue|recall`, `GET …/utilization`, `GET …/hr-report`; `GET /corporate/quote`; member `GET /gifts/quote`, `POST /gifts`, `GET /gifts/orders`, `POST /gifts/orders/:id/pay`, `POST /gifts/:id/send|reissue|recall`; `POST /vouchers/check` and `/vouchers/redeem` (rate-limited); admin `/admin/corporates[/orders|/:orgId/vouchers|/vouchers/:id/revoke|/expire-due]`.

**Database changes:** migration `corporate` (additive) adds organisation type CORPORATE, CorporateEmployee, VoucherOrder and MembershipVoucher, Membership.sponsorName, the `corporates.manage` staff permission and two ledger accounts (unredeemed membership vouchers; expired-voucher revenue).

**Demo data:** three sample companies (two verified, one pending), 34 sample employees, four voucher orders (30 Gold and 6 Silver for Sahyadri, 10 Silver for Konkan, 2 Gold gifts from the demo member) with 16 sponsored memberships active and their benefit use.

**Rules enforced:**
* A company can buy only after its business and GST registration are verified; volume discounts are indicative. Payment failure creates no cards; each order gets a GST invoice number and a balanced ledger entry (money held as unredeemed vouchers until a card is activated).
* Activation codes are shown once, stored only as a hash, and invalidated when re-issued, recalled, redeemed or expired. Unknown, used and expired codes give the same answer. One card per employee; an employee who leaves frees an unused card but keeps an active membership.
* The employee must acknowledge what the employer will see before activating. Employers never see health records, appointments, prescriptions or results; usage reports show only totals, and any group or month under 5 people is hidden. Opening the HR report is logged.
* Members can buy up to 5 gift memberships after verifying their mobile; recipient phone numbers are encrypted and masked. Someone with an active membership can't activate another.

**Tests:** 200 API integration tests (14 new), 123 domain unit tests (5 new) and 458 E2E checks (40 new): a company buys a card in test mode, adds an employee, assigns the card, and a brand-new account activates it after the acknowledgement; gift pages, an invalid code refused, support-agent refusal, the admin page and four phone layouts.

**Known gaps:** refunds of unused vouchers aren't built; codes are shown on screen to copy, not sent by email or SMS; voucher expiry runs when a page loads or an admin presses a button, not on a schedule; GST timing on vouchers and SAC 999799 need a chartered accountant's review; the schools tab waits for Module 24. Each E2E run adds one sample voucher order, employee and member account.

## 3p. Milestone report — Blood bank (Module 09), blood centre dashboard (Module 20) and admin Blood banks (M26)
**Completed screens (23 newly working, 335 of 469 total now implemented, 13 partial):** all 12 Module 09 member screens (home, availability search, directory, request form, request tracking, donor registration, eligibility screening, patients near you, donation booking, donation history with a printable certificate, blood drives, donor recognition), all 10 Module 20 blood centre screens (entry, overview, licensing and profile, inventory, groups and expiry, requests, donors with walk-ins, donor calendar, testing records, blood drives) and admin Blood banks (M26-010).

**Functional APIs:** public `GET /blood/banks`, `/blood/banks/:id`, `/blood/banks/:id/slots`, `/blood/availability`, `/blood/drives`; donor `GET/PUT /blood/donor`, `POST /blood/donor/screening`, `POST /blood/appointments`, `DELETE /blood/appointments/:id`, `GET /blood/matching`, `POST /blood/matching/:id`; requests `POST/GET /blood/requests`, `GET /blood/requests/:code`, `POST …/cancel`; blood centre `/blood-bank/:orgId/overview|profile|units|units/:id/discard|expiry|requests|requests/:code|calendar|walk-in|appointments/:id/record|donors|tests|tests/:id|drives|drives/:id/status`; admin `GET /admin/blood-banks`, `POST /admin/blood-banks/expire-due`.

**Database changes:** migration `blood_bank` (additive) adds organisation type BLOOD_BANK, the blood centre licence credential, BloodBankProfile, BloodDonor, BloodDrive, BloodAppointment, BloodDonation, BloodUnit, BloodRequest and BloodDonorResponse.

**Demo data:** five sample blood centres (Pune ×2, Mumbai with a licence expiring in 20 days, Hyderabad, and a pending Bengaluru centre), 191 units roughly following India's blood group mix, 25 sample donors (the demo member is an O+ donor with 4 donations), bookings today and tomorrow, two donations awaiting tests, three drives and three requests.

**Rules enforced:**
* Only verified centres with a current blood centre licence and bio-medical waste authorisation appear or accept requests. Blood is never sold: centres show processing charges paid at the centre, and HNW charges nothing. Every page says availability is not guaranteed and points to 112 and 108.
* Units are created in quarantine and become available only after grouping and all five mandatory infection tests are clear; expired units leave stock automatically. Accepting a request reserves compatible units, same group first and earliest expiry first, with row locks so two requests can't take the last unit.
* Patient details are encrypted and visible only to the requester and the centre; opening a request is logged; support staff see neither patients nor willing donors. Donors answering alerts stay anonymous to families; up to 25 eligible donors are alerted per request.
* Donor eligibility follows national rules (age 18–65, weight, 90/120-day gaps, temporary and permanent deferrals); online screening is guidance and the centre decides on the day. A reactive test discards the units, defers the donor and sends only a confidential "please contact the centre" notice. Badges carry no rewards.

**Tests:** 214 API integration tests (14 new), 131 domain unit tests (8 new) and 53 new E2E checks: a new member registers as a donor, screens, books and cancels; requests blood for a patient; the centre accepts and reserves; the member cancels; the centre records a walk-in donation and clear tests that release three components; privacy refusals for support and other providers; the admin page and five phone layouts.

**Known gaps:** expiry runs on read or by an admin button, not on a schedule; no SMS alerts to donors until an SMS provider is chosen; no link to the national e-RaktKosh stock network yet; processing charges must be checked against state limits; legal review against NBTC guidelines and the Drugs and Cosmetics Rules. Each E2E run adds one sample donor and a tested bag (three units) at the Pune centre.

## 3q. Milestone report — BSquare children's health (Module 14), school dashboard (Module 24) and admin Schools & safeguarding (M26)
**Completed screens (29 newly working, 364 of 469 total now implemented, 12 partial):** all 18 Module 14 parent screens (home, child registration, parental consent, child card, health dashboard, growth, screening results, nutrition, development milestones, play activities, school calendar, expert booking with share codes, printable report, parent guidance, safety education with concern reporting, wellness plan, school communications with invitations, child privacy), all 10 Module 24 school screens (entry, profile and recognition, overview, student enrolment, parental consent by class, health camps, attendance with card check-in, aggregate reports, experts and notices, safeguarding), a provider "School camps" page for hospitals, clinics and labs, and admin Corporates & schools (M26-013) with Schools and Safeguarding tabs.

**Functional APIs:** parents `GET/POST /bsq/children`, `GET/DELETE /bsq/children/:id`, `…/consents` (GET, POST, DELETE `/:purpose`), `…/card`, `…/card/rotate`, `…/growth` (GET, POST, DELETE `/:gid`), `…/screenings`, `…/report`, `…/export`, `…/checklist`, `POST /bsq/checklist`, `…/wellness`, `PUT /bsq/wellness`, `POST /bsq/link`, `POST /bsq/invites/:id/decline`, `DELETE …/schools/:eid`, `GET /bsq/calendar`, `GET /bsq/messages`, `…/shares` (GET, POST, DELETE `/:sid`), `POST /bsq/expert-view`, `…/privacy`, `POST /bsq/safeguarding`; schools `/schools/:orgId/overview|profile|students|students/:id/reinvite|students/:id/withdraw|consents|camp-providers|camps|camps/:id/cancel|camps/:id/roster|camps/:id/attendance|camps/:id/card|reports|notices|safeguarding|safeguarding/:id`; providers `/providers/:orgId/camps`, `…/camps/:id/decide|children|screenings|release`; admin `GET /admin/schools`, `GET /admin/safeguarding`, `POST /admin/safeguarding/:id`.

**Database changes:** migrations `bsquare` and `bsquare_share` (additive) add organisation type SCHOOL, the school recognition credential, BsqChild, BsqConsent, BsqGrowth, BsqScreening, BsqChecklist, BsqWellnessLog, BsqShare, SchoolProfile, SchoolEnrolment, SchoolCamp, BsqCampAttendance, SchoolNotice and SafeguardingConcern.

**Demo data:** three sample schools (Pune and Mumbai verified, Bengaluru pending), a teacher account, 10 sample parents, 11 linked children and 5 unlinked students; the demo member's child Vihaan with growth, wellness and a checklist, plus a school invitation for a younger sibling; a completed camp with released vision, dental and growth results, a confirmed hearing camp and a requested general check; four notices and one bullying concern.

**Rules enforced:**
* A parent with a verified mobile adds a child under 18 and gives consent per purpose (profile, growth tracking, school screening, school notices, sharing with an expert), each recorded with its wording version; withdrawing profile consent closes the profile, deletes parent-entered data and unlinks schools.
* HNW never predicts disease or diagnoses. Percentiles appear only when a professional entered them; milestone checklists have no score; wellness compares with published age guidance only.
* Schools invite by the guardian's mobile, stored as a one-way fingerprint and last four digits; only that parent can link. Schools see attendance and totals only; any group under 5 children is hidden, and each report view is logged.
* Only verified clinicians of the chosen provider record screenings, only for children marked present with screening consent, as drafts released to parents together.
* Doctors outside a camp see records only with a parent's one-time share code (48 hours, verified professionals only); the parent sees each access on the privacy page.
* Safeguarding details are encrypted and seen by the school's admins and HNW admins only; sexual-abuse concerns can't be closed without a recorded referral (POCSO). No child data reaches sellers, advertisers or financial partners.

**Tests:** 239 API integration tests (25 new), 144 domain unit tests (13 new) and 69 new E2E checks (full suite 580 of 580 passing): the parent flows across all 18 screens (adding and deleting a growth entry, a checklist, a wellness day, a share code), the school portal (adding a student, requesting a camp, sending a notice, suppressed reports), the hospital accepting the camp and the school cancelling it, a verified doctor opening the share code, the access showing on the child's privacy page, refusals for teachers, support staff and other organisations, the admin tabs and four phone layouts.

**Known gaps:** invitation codes and notices are in-app only until SMS and email providers are connected; camp-day card scanning uses typed codes (no camera scanner yet); expiry of invitations and share codes is checked on read; growth charts show the child's own measurements without reference curves; legal review against DPDP rules for children's data (verifiable parental consent), POCSO and state school-health guidelines is needed. Each E2E run adds one sample student, one cancelled camp and one notice at the Pune sample school.

## 3r. Milestone report — Fitness & lifestyle (Module 13), Community (Module 15) and admin moderation
**Completed screens (28 newly working, 392 of 469 total now implemented, 12 partial):** all 16 Module 13 screens (wellness home, fitness assessment, fitness plan, workout tracker, BMI trends, nutrition check, meal plan, dietitian routes, weight goal, wearables, sleep, mental wellness, meditation, challenges, retreats, hotels) and all 12 Module 15 screens (community home, groups, discussions, post details, new post, events, health camps, tickets, volunteering, CSR, adoption information, safety reporting), plus admin Community moderation and Wellness challenges.

**Functional APIs:** see `docs/api-specification.md` — 31 wellness and 25 community routes, with admin moderation, safety and challenge routes.

**Database changes:** migration `wellness_community` (additive, 21 tables).

**Demo data:** six sample peer groups with nine posts, four challenges, six sample offers, three volunteering opportunities, and the demo member's two-month wellness history (assessment, weigh-ins, workouts, sleep, mood and meditation).

**Rules enforced:** adults only; any readiness "yes" keeps the plan light; weight goals no faster than 1 kg a week and never below BMI 18.5; wellness logs and self-checks encrypted and private; crisis help on every self-harm answer; wearables need consent and can delete their data; challenges award badges only; offers are sample and interest-only; posts can't carry contact details or sell medicines; three reports or one self-harm report hide a post; event tickets share capacity with website sign-ups; clinical volunteers wait for a verified registration; safety reports are encrypted, can be anonymous and child-safety ones need a recorded referral before closing; adoption is information only.

**Tests:** 257 API integration tests (18 new), 155 domain unit tests (11 new) and 50 new E2E checks.

**Known gaps:** real wearable integrations, travel and hotel partners, and event check-in scanning aren't built; HNW has no dietitian network of its own yet; clinical review of the wellness content and the mental-health flow is needed. Each E2E run adds one deleted post, one cancelled ticket and one self-check (with crisis help shown) for the demo member.

## 3s. Milestone report — Wealth & finance (Module 12), financial partner dashboard (Module 22) and admin Financial partners (M26)
**Completed screens (37 newly working, 429 of 469 total now implemented, 12 partial):** all 24 Module 12 member screens (wealth home, financial profile, partner directory, loan marketplace, personal, medical and secured loans, eligibility, application, documents, application status with offers, loan comparison, insurance marketplace, product details, insurance proposal with health declaration, policy vault, claim assistance, learn, savings and investing, savings goals, calculators, adviser booking, bank cards, transactions), all 12 Module 22 partner screens (entry, verification, overview, products and offers, consented leads, applications, KYC review, underwriting, disbursement and issue, policies, claims, analytics) and admin Financial partners (M26-012) with the product review queue.

**Functional APIs:** member `/wealth/dashboard|profile|partners|products|products/:code|products/:code/eligibility|applications|applications/:id|applications/:id/action|applications/:id/documents|documents/:id|documents/:id/file|leads|leads/:id|advisor-bookings|advisor-bookings/:id|policies|policies/:id|claims|claims/:id/action|goals|goals/:id|transactions` (catalogue routes are public); partner `/orgs/:orgId/finance/profile|overview|products|products/:id|products/:id/action|leads|leads/:id|applications|applications/:id|applications/:id/kyc|applications/:id/offer|applications/:id/complete|documents/:docId/review|policies|policies/:id/renew|claims|claims/:id|bookings/:id|analytics`; admin `/admin/finance/partners|products|products/:id/review`.

**Database changes:** migration `wealth_finance` (additive): organisation type FINANCIAL_PARTNER, credential FINANCIAL_REGULATOR_LICENCE, and FinancePartnerProfile, FinancialProduct, FinanceProfile, FinanceApplication, FinanceDocument, FinanceLead, InsurancePolicy, InsuranceClaim, SavingsGoal, AdvisorBooking and FinanceEvent.

**Demo data:** six fictional partners (a co-operative bank, an NBFC, a general and a life insurer, a SEBI-registered adviser, and a pending mutual fund distributor) with 15 products; the demo member's profile, three goals, a family-floater policy with a paid claim, a policy they added themselves and an adviser session; applications at every stage for six other sample members, four callback requests and an open claim.

**Rules enforced:** HNW is never the lender, insurer or adviser and holds no money; products go live only after HNW reviews them and only from verified partners with valid licences; loans must disclose APR range, fees and tenure, insurance its premium, cover, waiting period and exclusions, investments a SEBI riskometer level, and "guaranteed / risk-free" wording is refused; members share details only with the partner they choose, with a recorded consent they can withdraw; at most five open applications; PAN is masked and only the last four Aadhaar digits are ever taken; health declarations go only to the chosen insurer and only if the member ticks the box, never medical records; offers can't exceed the request or the published rate range and expire after 7 days; loans show a 3-day cooling-off; partner views of applications and documents are logged; support staff see names only; claims decisions are flagged after 30 days; callback requests expire after 30 days and contact details are wiped when closed; the ₹1 crore HNWmart insurance benefit stays off.

**Tests:** 278 API integration tests (21 new), 165 domain unit tests (10 new) and 49 new E2E checks (679 in total) for every wealth page, a guest browsing loans, a full loan journey (application, document upload, KYC and document review, offer, an over-limit offer refused, acceptance, disbursal and the transaction), the insurer's policies and claims, an unverified partner, support refused and the admin review page, plus four phone layouts.

**Known gaps:** no live bureau, eKYC, payment or e-sign integrations (each partner uses its own); no account aggregator link; partner payouts and HNW commissions on financial products are not modelled; legal review needed. Each E2E run adds one disbursed sample loan for the demo member.

## 3t. Milestone report — Health kiosks (Module 25) and admin Kiosks (M26)
**Completed screens (11 newly working, 440 of 469 total now implemented, 12 partial):** all 10 Module 25 screens (welcome and sign-in, operator overview, card scan, membership sale, device check, vital capture, measurement result, doctor referral, earnings, maintenance) and admin Kiosks (M26-014). Members also get a Kiosk health checks page (`/kiosk-visits`), linked from the health summary.

**Functional APIs:** operator `/orgs/:orgId/kiosk/profile|overview|devices|sessions|sales|earnings|tickets`, `POST /orgs/:orgId/kiosks`, `POST /kiosks/:id/devices`, `POST /kiosk-devices/:id/checks`, `PUT /kiosk-devices/:id/calibration`, `PATCH /kiosk-devices/:id`; visits `POST /kiosk/sessions`, `GET /kiosk/sessions/:id`, `POST|DELETE /kiosk/sessions/:id/measurements`, `POST /kiosk/sessions/:id/referral|complete|cancel`; `POST /kiosk/sales`, `POST /kiosk/tickets`, `PATCH /kiosk/tickets/:id`; member `GET /kiosk/my-visits`, `PATCH /kiosk/my-visits/:id/referral`; admin `GET /admin/kiosks`, `PATCH /admin/kiosks/:id`, `PUT /admin/kiosks/fees`, `POST /admin/kiosks/operators/:orgId/payout`.

**Database changes:** migration `health_kiosks` (additive): organisation type KIOSK_OPERATOR, voucher purpose KIOSK, and Kiosk, KioskDevice, KioskDeviceCheck, KioskSession, KioskMeasurement, KioskReferral, KioskSale, KioskTicket and KioskPayout.

**Demo data:** one fictional operator (Swasthya Point Kiosks) with five kiosks (four live in Pune, Mumbai and Nagpur, one waiting for approval), 30 devices including one overdue for calibration, one out of service and one due soon, 14 completed visits with readings and suggestions, three membership sales, a recorded payout and three maintenance tickets. Sign-ins `kiosk@` (owner) and `kioskstaff@` (staff).

**Rules enforced:** visits need an active, non-family HNW card, the member's spoken consent (recorded) and confirmation they are 18 or older; operators can't screen themselves; readings can only come from a device that passed today's check, is in calibration and is in service; readings are encrypted and visible to the kiosk only during the visit and for 12 hours after, with each view logged; every result says it is a screening check, not a diagnosis; ranges follow published guidance (ISH 2020 for BP, Asian BMI cut-offs) and need clinician sign-off; an urgent reading must have emergency advice recorded before the visit can finish; suggestions are general (a kind of doctor, never a named one) and the member decides; operators earn a flat fee per member per kiosk per day and a commission on memberships sold, never anything tied to suggestions; membership sales go through the payment gateway (no cash), return a one-time activation code and never reveal the buyer's number; kiosks go live only after HNW approves them with a verified operator and a calibrated device; payouts deduct TDS under section 194H; account deletion removes kiosk readings and suggestions.

**Tests:** 298 API integration tests (20 new), 178 domain unit tests (12 new) and 29 new E2E checks (707 in total): device checks, a full visit through card scan, three readings, BMI, a doctor suggestion and finishing; a membership sale with its activation code; a maintenance ticket; earnings for the owner and a refusal for staff; the member's kiosk page; admin kiosks; support refused; and five phone layouts. Each run adds one sample visit and one Silver sale at the Kothrud kiosk.

**Fixed while testing:** the kiosk, blood centre and school consoles could be wider than a phone screen when a page held a wide table.

**Known gaps:** no camera QR scanner (a handheld scanner types into the card box) and no Bluetooth device link (readings are typed in); no cash sales; payouts are recorded in the ledger only until a payout provider is connected; the screening ranges and advice need review by a clinician before launch.

## 3u. Milestone report — last screens: hospital stays, calls, legal, languages, identity, and AI & IoT (Module 27)
**Completed screens (29 newly working; all 469 now implemented, 0 partial, 0 planned):**
- Hospitals & OPD (M05): map, bed request, admission assistance, discharge summary, billing, insurance coordination; hospital admission requests, overview and analytics (M16); lab equipment capacity (M18).
- Telemedicine (M06/M17): audio and video calls (browser-to-browser WebRTC, signalled through the HNW server) and sharing vault files with the doctor.
- Public website and onboarding (M01/M02): versioned legal documents with acceptance, Hindi and Marathi across menus and the member home, and identity verification with an admin review queue.
- AI & IoT (M27, all 12): AI assistant, health summary, wellness ideas, symptom guidance, report explainer, money basics assistant, product discovery, doctor matching, wearable manager, device readings, health alert review, and AI privacy & transparency.

**Database changes (additive):** migrations `hospital_stays`, `tele_share_records`, `legal_documents` and `ai_iot`: Admission, AdmissionBillItem, AdmissionPayment, LegalDocument, LegalAcceptance, AiSettings, AiInteraction, IotDevice, IotReading, HealthAlert.

**Rules enforced (AI & IoT):** emergency and self-harm words are answered with 112/108 and Tele-MANAS before any model call and never reach the model; answers are filtered for diagnoses, doses and investment instructions; health records, device readings and the financial profile are used only with separate consents, all off by default; summaries, symptom guidance, report explanations and doctor matching are fixed rules, not model output; the live model (Claude) runs only when `AI_PROVIDER=claude` and a key are set, otherwise test-mode texts; device tokens are shown once and stored hashed; readings are encrypted, never seen by staff or partners, and an urgent alert needs a reason to dismiss; account deletion removes the AI log and devices.

**Tests:** 324 API integration tests, 195 domain unit tests and 756 E2E checks (the last full run passed 755; the one failure was a check matching the agent's name in the header, which is now hidden at laptop widths; it was corrected to look for the page title and passes on its own), including an emergency question blocked from the model, consent refusal and approval for the health summary, symptom guidance, doctor matching, a device sending normal and high readings, the alert review, a disconnected device refused, the hospital-stay, legal and identity pages, and phone layouts.

**Known gaps:** the live AI model, real identity partner, TURN relay for calls on strict networks, and connected devices all need your accounts (see `docs/go-live-checklist.md`).

## 3v. Milestone report — sales partner commissions, camera QR scanning and an Apple-style refresh

**Sales partners (agents and marketing partners).** Individuals and businesses apply at `/agents/apply` (verified mobile, PAN stored encrypted, code of conduct). HNW staff approve them at `/admin/agents`, optionally with an agreed rate. Each partner gets a code (`HNWA-XXXXXX`), a share link and a QR. Members enter the code at checkout, renewal or upgrade; a shared link is remembered in the browser for 30 days. The price never changes.
- Commission: a rate per card on the fee before GST (defaults 10/10/12/15% for Oxygen/Silver/Gold/Platinum, editable by admins, max 30%).
- Held for 15 days (minimum 7) while refunds are possible, then ready to pay; payouts deduct TDS (2%, s.194H, to be confirmed by a CA), have a ₹500 minimum, and post to the double-entry ledger (expense → partner payable → TDS payable + clearing).
- **Single level only.** Nothing is paid for recruiting other partners; a partner can't use their own code; suspended or pending codes are refused. Admins can reverse a held or ready commission (e.g. after a refund).
- Members are shown to partners by initials only. Deleting a partner's account suspends them and removes bank details; PAN and payout history stay for tax records.
- API: `GET /agents/program`, `GET /agents/validate/:code`, `POST /agents/apply`, `GET /agents/me`, `/agents/me/sales`, `/agents/me/payouts`, `PUT /agents/me/payout-details`; admin `GET /admin/agents`, `POST /admin/agents/:id/review`, `PUT /admin/agents/settings`, `POST /admin/agents/commissions/:id/reverse`, `POST /admin/agents/:id/payout`, `GET /admin/agents/:id/sales` (permission `agents.manage`).
- Database: `SalesAgent`, `AgentCommission`, `AgentPayout`, `MembershipOrder.agentId` (migration `20261224090000_sales_agents`).
- Sample data: active partner `agent@hnw-demo.example` (HNWA-KD7P4M) with held, ready and paid commission; pending business `marketing@hnw-demo.example`.
- Not yet: gift and corporate card sales aren't attributed to partners; payouts are recorded only until a payout provider is connected; the partner agreement needs legal review.

**Camera QR scanning.** Partner card desks (`/membership/qr-verification`) and kiosks (`/portal/kiosk/card-scan`) can scan a member card with the device camera (built-in BarcodeDetector, jsQR fallback). Video stays on the device. Manual and handheld-scanner entry remain. Provider dashboards have a "Scan member card" shortcut. The kiosk now accepts a full card link as well as the token.

**Design refresh.** Inter typeface, Apple-style neutrals (#F5F5F7 background, #1D1D1F text), softer shadows, 22px card corners, 44px touch targets on phones, segmented tabs that scroll, dialogs that open as bottom sheets on phones, a frosted header and an iOS-style bottom tab bar (Home, Care, Card, Shop, Me) for signed-in members on phones. Three more royalty-free Unsplash photos (credited in `apps/web/public/images/CREDITS.md`).

**Tests.** API 23 suites; agents spec covers apply, approve, attribution, own/invalid/suspended codes, hold and release, payout with TDS and ledger balance, minimum payout, reversal, single level, support refused, account deletion. Kiosk spec covers the card link. E2E adds the partner landing, link capture, dashboard, admin queue, card desk camera button and mobile tab bar.

## 4. Next implementation tasks
1. Connect real services when the owner provides accounts: Razorpay, SMS, email, TURN for calls, identity partner, AI key, file storage, hosting (`docs/go-live-checklist.md`).
2. Membership GST invoice and cancellation refunds (Module 03), and refunds of unused vouchers.
3. Malware scanning for uploads; provider credential documents through the storage adapter.
4. A Redis socket adapter, a scheduled worker for expiries and payouts, and CI with the test suites plus an axe accessibility scan.
5. Flutter app against the same API.
6. Legal, clinical and tax reviews before real users.

> All 469 tracked screens are implemented and covered by tests with fictional sample data and test-mode stand-ins for outside services. The platform is **not** ready for real users: real payment, SMS, email, video relay, identity, AI and storage accounts, production hosting, the Flutter app and legal, clinical and tax reviews are still needed.
