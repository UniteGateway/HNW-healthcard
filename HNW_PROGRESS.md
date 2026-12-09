# HNW progress

_Last updated: 2026-12-09_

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

## 4. Next implementation tasks
1. Phase 1 remaining foundation: email verification, 2FA, account recovery, family members and family cards, membership tax invoice and refunds.
2. Object storage for credential documents, with malware scanning.
3. Email and SMS notifications.
4. Module 05 hospital search and OPD booking, reusing the marketplace search, availability and booking engine.
5. Module 26: super-admin role and permission management.
6. A Redis socket adapter, a scheduled worker for expiry, and CI with the test suites plus an axe accessibility scan.
7. Flutter app shell against the same API.

> The full HNW platform is **not** complete. Module 29, membership and onboarding, and the shared foundation are implemented and verified; 399 screens are still planned.
