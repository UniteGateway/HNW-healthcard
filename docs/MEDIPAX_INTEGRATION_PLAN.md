# MEDIPAX — Integration plan

> **Owner decisions (14 Dec 2026) and what was built.** Prescription medicines can be sold online against an HNW teleconsultation e-prescription or a prescription uploaded from any registered doctor, so sales are **on** (an admin can pause them). No separate MEDIPAX logo: it is the HNW Pharmacy section. Razorpay later; payments run in test mode. Commission is editable by HNW admins (default 8%, per pharmacy). Delivery is free initially. Any existing licensed pharmacy can onboard. Simplifications from this plan: one order comes from one pharmacy (no multi-pharmacy split); the pharmacy's own delivery person with a 4-digit hand-over code instead of a separate rider app. See `HNW_PROGRESS.md` §3l.

**Recommendation:** build MEDIPAX inside the existing HNW API and web app as Module 08 (member pharmacy), Module 19 (pharmacy dashboard) and a new delivery-partner area, reusing HNW identity, records, payments, ledger and admin. Do **not** add Mercur/Medusa: it would bring a second user model, a second payment and order system and a second admin, all of which HNW already has and has tested. Revisit only if a later need (for example a large third-party seller ecosystem) cannot be met.

## Principles
* HNW stays the parent platform; MEDIPAX is a branded section (`/pharmacy`, `/partner/[orgId]/pharmacy`, `/delivery`).
* Additive migrations only; no existing table is renamed or dropped.
* Every external service stays in test mode until you choose a provider (payments, SMS, maps, couriers).
* Medicine sales sit behind `PHARMACY_SALES_ENABLED` (off by default, on only for the sample environment) until the legal review is complete.
* All sample pharmacies, pharmacists, riders and products are marked Sample and are fictional.

## Phases
| # | Deliverable | Main screens | Done when |
|---|---|---|---|
| P1 | This audit and plan | — | Reviewed by you |
| P2 | Pharmacy onboarding and partner portal | Pharmacy registration, drug licence and pharmacist verification, staff, service areas (PIN codes), bank details (masked) | Admin can approve; expired licence blocks sales |
| P3 | Medicine catalogue and inventory | Medicine master (admin), pharmacy products and prices, batches, expiry and stock alerts, recalls | Expired/recalled batches can't be sold; stock history audited |
| P4 | Member pharmacy and search | Pharmacy home, medicine search (name, brand, generic, ingredient), product page with per-pharmacy price and stock, nearby pharmacies, generic comparison | Member sees seller identity and price for each offer |
| P5 | Prescriptions and pharmacist review | Upload or attach an HNW e-prescription, consent to share, pharmacist queue, match items, approve/reject with reason | Only verified pharmacists approve; never automatic |
| P6 | Multi-pharmacy cart and order engine | Cart grouped by pharmacy, checkout, parent order + suborders, invoices, cancellation | Stock reserved transactionally; split per pharmacy |
| P7 | Payments, commission, settlement | Test-mode payment, refunds, commission (8% default, configurable by pharmacy/category/contract), pharmacy settlements | Ledger balances; reconciliation report |
| P8 | Delivery | Pharmacy-managed delivery and MEDIPAX riders: job offers, pickup code, location updates, customer OTP, proof of delivery, earnings | Both models share one tracking timeline |
| P9 | Admin and analytics | Pharmacy approvals and licence monitoring, catalogue, orders, commissions, settlements, delivery monitoring, disputes | Admin screens for M26 Pharmacies |
| P10 | Hardening and Hyderabad pilot data | Security tests, tenant-isolation tests, load test of checkout, sample data for Hyderabad | All suites green; docs updated |

Each phase ends with API tests, E2E checks, screenshots, docs and a commit, like the other modules.

## Mapping to the HNW screen inventory
* Module 08 Pharmacy (16 screens) → P4–P8 member side.
* Module 19 Pharmacy Dashboard (12 screens) → P2, P3, P5, P6, P8.
* Module 26 Super Admin → Pharmacies screen (P9).
* New: Delivery partner screens (about 8) are added to the inventory as Module 30 *Delivery Partner*, since the master brief did not list them.

## Decisions needed from you (none block P2–P6 in test mode)
1. Confirm the MEDIPAX name and whether it needs its own logo.
2. Commission default: 8% (spec) for pharmacy orders while other services stay at 10%?
3. Delivery fee and free-delivery threshold for the pilot.
4. Payment gateway with marketplace split settlement (Razorpay Route or Cashfree Easy Split are the usual options).
5. Legal review of online medicine sales before `PHARMACY_SALES_ENABLED` is switched on outside the sample environment.
