# Testing plan

| Layer | Tool | Location | Count | Command |
|---|---|---|---|---|
| Domain unit | Vitest | `packages/validation/src/domain.test.ts` | 21 | `pnpm --filter @hnw/validation test` |
| API integration (real PostgreSQL) | Jest + Supertest | `apps/api/test/marketplace.spec.ts` | 16 | `pnpm --filter @hnw/api test` (uses the `hnw_test` DB from `.env.test`) |
| End-to-end smoke (Chromium) | Playwright library | `tests/e2e/smoke.mjs` | 44 checks | `pnpm test:e2e` (stack running, seeded DB) |

`pnpm test` runs the unit and API suites.

## Covered
* **Pricing.** Hourly, daily, monthly and procedure units; minimum units; GST; intra- vs inter-state split; advance amount.
* **Domain rules.** Cancellation tiers; eligibility (B2C exclusions); credential evaluation, including expired credentials; checklist gaps; state-machine transitions; Indian mobile validation.
* **Auth.** Cookie, Bearer token, revocation and the rate limit.
* **Role checks.** Org isolation (404), role minimums, the admin-only console, and support's restricted view of patient data.
* **Full B2B OT lifecycle.** Request → checklist → approve → agreement → advance → balance → start → complete → settle, ending with a balanced trial balance.
* **Booking concurrency.** Four parallel approvals on a capacity-1 OT (exactly one succeeds); 2+2 beds against a capacity of 3.
* **B2C bed flow.** Including a stale bed verification blocking admission until the hospital re-verifies.
* **Staff eligibility.** Members can book home-care roles only; an expired registration blocks approval.
* **Cancellation and refunds.** Refund tiers; provider cancellation refunds 100%.
* **Disputes.** Settlement hold and partial refund.
* **Availability and expiry.** Windows, census, and capacity release on expiry.
* **E2E.** Every partner, admin and member page renders without error states or console errors, for all five provider types. Members can't open the admin console. Bed listings show the verification and no-guarantee notices. The ledger is balanced. No horizontal overflow on mobile.
* **Membership.** Catalogue gating by agreement and city; checkout → pay → activate → verify → redeem, including concurrent redemptions against a limit; upgrade credit; renewal window; expiry; Elite launch restricted to super admin; unsigned agreements cannot be activated; consent and OTP (attempts, expiry, rate limit, no account enumeration).
* **E2E (membership).** Member home, digital card QR, comparison, ledger, transactions, consent, profile, device sessions; partner QR verification shows a masked name; admin plans label unapproved prices.

* **OPD.** Setup permissions; slot splitting; overlap and lapsed-credential checks; public search; benefit booking with idempotency and encryption; four parallel bookings on one slot; parallel benefit use against a limit; early, late and hospital cancellation; reschedule rules; check-in window and cross-hospital isolation; treating-doctor-only notes and referrals; summary visibility (support restricted, views audited); queue filters; no-show; session cancellation.
* **E2E (OPD).** Hospital search, profile with the 112 notice, free slots, appointments, summary, QR, referrals; hospital queue, check-in, sessions, departments; the hospital never receives the patient's QR token.
* **Test database guard.** The API test helpers refuse to run unless `DATABASE_URL` points at a `*_test` database, and the test script overrides any loaded `.env`.

* **Telemedicine.** Presence and training declaration; stale heartbeat; paid request with idempotency and encryption; one active consultation per member; emergency red flags; offline or unsupported mode; benefit use and return; expiry refund; access isolation (support restricted, audited); one call per doctor; encrypted chat; share and revoke; prescription list rules; completion with settlement and a balanced trial balance; feedback once; follow-up with List B; earnings independent of prescribing; going offline releases and refunds; second opinion; queue limit of 10 under concurrency.
* **E2E (telemedicine).** Member home with the emergency notice, doctors, profile, specialties, history, prescriptions, follow-ups, second opinion, urgent care, a completed consultation; support and another provider can't see patient details; doctor console, earnings, follow-ups, history; a member can't open the doctor console API.

* **Labs.** Catalogue permissions and forced prescriptions for scans; slots in India time; paid booking with idempotency and encryption; prescription required, lab check before the scan, rejection refunds; concurrency on one slot; benefit with reserved places and the unsigned MRI benefit kept off; 2-hour cancellation; role isolation and audited views; report release with vault record, settlement and range flags; slot cancellation refunds; upload type and size checks; doctor shares with expiry, revocation and access logs; the prescription file opens only for the lab.
* **E2E (labs).** All 18 member diagnostics and records pages, all lab workspace pages, the doctor's shared records; a real PDF upload and a fake one refused; support and another lab can't open a report; a report released from the lab UI reaches the member vault.

* **Support, privacy & 2FA.** TOTP against RFC 6238 vectors; enabling, replay refusal, backup-code use, the sign-in challenge never acting as a session; ticket lifecycle, isolation and deadlines; one open chat; data export contents and rate limit; deletion request, cancel and erasure.
* **E2E (support).** Help centre, emergency numbers, requests, conversation, live chat, grievances with a 30-day deadline, privacy dashboard, export, deletion confirmation, two-factor settings; a full two-factor browser sign-in with no cookie before the second step; the support desk and a staff reply; members refused the support queue.
* **Member account.** Profile and preferences; required notices can't be turned off; offers tied to marketing consent; family cards within seats under concurrency; family-card verify and redeem against the shared limit; removal stops the card; encrypted addresses; delivery lifecycle and admin-only moves; a lost card blocked at once; email verification; recovery by link and by code; deactivation, reactivation, a deactivated member's cards refused and notices muted; full Aadhaar refused; saved services and directory; calendar and .ics; timeline; recommendations; data export includes family and addresses without card tokens; a forged passkey sign-in refused.
* **E2E (member account).** All Module 02, 03 and 04 pages render; saving a hospital; a new account completes profile, address, family (adult consent enforced) and notifications; accessibility applies at once and persists; email verification link; a passkey added with a virtual authenticator and used to sign in; password reset by link; deactivation signs the member out; the admin printed-card queue.

* **Super admin (M26):** 12 API tests (permissions per role, member search and audited detail, disable/enable, self and staff protections, role changes with 2FA and the concurrent-demotion race, provider and doctor suspension, activity and payments, fraud review and reopen, compliance, executive and analytics) and E2E checks of every new admin page, a UI disable/enable round trip, a fraud review, support-agent refusals and four mobile layouts.

* **Practice tools (M16, M17):** 10 API tests (profile permissions, staff role matrix and concurrent owner demotion, patient-access log without names, billing from the ledger, doctor profile, calendar, analytics without prescribing metrics, test orders: treating doctor, window, scan reason, encryption, lab-booking acceptance, other member, cancelled, expired, lapsed credentials) and E2E checks of every new page, issuing an order from a consultation (then cancelling it) and seven phone layouts.

* **HNWmart (M10, M21):** 17 API tests (claim and prohibited-product checks, FSSAI for food, live sellers only, multi-seller checkout with one payment and balanced ledger, idempotent retries, concurrent last-stock race, coupon funding and limits, listed-state shipping, cancel and stock return, accept/pack/ship/deliver, return windows and refunds, settlement with commission, GST, TCS and TDS, reviews from buyers only, subscriptions without charging, seller isolation and support redaction, commission change and snapshot, takedown) and E2E checks of every member, seller and admin page, a browser purchase taken through to delivery by the seller, a health-claim listing refused, a support agent refused on settings, and the phone layout.
* **Pharmacy (M08, M19):** 20 API tests (catalogue MRP and Schedule X rules, batches and short-dated stock, search and brand comparison, one-pharmacy cart, OTC order with FEFO and balanced ledger, prescription required and consent, another member's prescription refused, concurrent last-stock race, paused sales, pharmacist-only approval and logged file access, pack/dispatch/code hand-over and 8% settlement, H1 register, decline refund and restock, cancel rules, recall blocks packing, returns, isolation and support redaction, questions, refills, commission change and snapshot, pharmacy registration and pharmacist linking) and E2E checks of every member, pharmacy and admin page, a browser order handed over with the member's code, and the phone layout.

## Not yet covered (next)
Automated accessibility (axe) scan, visual regression, payment-adapter contract tests against a real sandbox, load tests on search and approval, migration up/down tests in CI, and UI-driven E2E of the full booking flow (today the flow is covered at the API level and the E2E test checks that each page renders).
* **Public website (M01):** 7 API tests (content permissions and drafts, slug stability, story consent, started events, encrypted and audited enquiries, concurrent event capacity and duplicates, job applications, corporate validation, retention purge, verified-only network) and E2E checks of all 20 public pages, contact and event forms, the honeypot, publishing an article, the enquiry inbox for support agents and five phone layouts.
