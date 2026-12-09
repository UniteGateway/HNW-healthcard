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

## Not yet covered (next)
Automated accessibility (axe) scan, visual regression, payment-adapter contract tests against a real sandbox, load tests on search and approval, migration up/down tests in CI, and UI-driven E2E of the full booking flow (today the flow is covered at the API level and the E2E test checks that each page renders).
