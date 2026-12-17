# MEDIPAX — Existing HNW project audit

Status: **Phase 1 audit for review.** No pharmacy code, schema or data has been changed for this audit.
Source: *HNW + MEDIPAX Integration Master Specification* (supplied by the product owner).
Branch: `claude/happy-maxwell-p6vmaa` (all work is in git; every milestone is a separate commit, so any step can be reverted).

## 1. Stack
| Layer | Current HNW implementation |
|---|---|
| Monorepo | pnpm 10 workspaces: `apps/api`, `apps/web`, `packages/{validation,ui,design-tokens,…}` |
| Backend | NestJS 11 (TypeScript 5.9), REST under `/api`, OpenAPI at `/api/docs`, socket.io 4.8 at `/api/ws` |
| Database | PostgreSQL 16, Prisma 6.19, 12 versioned migrations, cuid primary keys |
| Frontend | Next.js 15 (App Router), React 19, Tailwind 3.4, TanStack Query 5, shared UI kit (`packages/ui`) |
| Validation | Zod schemas and pure domain rules in `packages/validation` (shared by API and web, unit-tested with Vitest) |
| Mobile | Responsive web only; the Flutter app has not been started |
| Tests | Jest API integration tests against a separate `*_test` database (125), Vitest domain tests (85), Playwright E2E (279 checks) |
| Infra | Docker Compose for Postgres locally; no production hosting yet |

## 2. Reusable for MEDIPAX
| Area | What exists | Reuse |
|---|---|---|
| Identity | Email/password, mobile OTP, passkeys, 2FA, sessions, account recovery, deactivation | As is: members order with their HNW login |
| Addresses | Encrypted member addresses with PIN code and city | Delivery address and serviceability |
| Consent | ConsentRecord with purposes and withdrawal | Add a "share prescription with pharmacy" purpose |
| Prescriptions | Telemedicine e-prescriptions (encrypted, validity date, item count) | Member sends a doctor's e-prescription straight to a pharmacy |
| Medical vault | Encrypted uploads (StoredFile + MedicalRecord), file-type checks, time-limited sharing with access log | Prescription uploads use the same encrypted storage and access log |
| Provider onboarding | Organization + OrgMembership (OWNER/ADMIN/STAFF/VIEWER), credentials with expiry, admin verification, suspension, compliance screen | New org type PHARMACY; drug licence and pharmacist registration as credential types |
| Payments | Test-mode gateway adapter with idempotency keys; double-entry ledger (gateway clearing, customer funds held, provider payable, commission, GST on commission); refunds; settlements and payouts | Pharmacy order payments, commission and settlements post to the same ledger |
| Invoices | Receipt, tax invoice, commission invoice, credit note with CGST/SGST/IGST lines | Seller tax invoice per pharmacy suborder; HNW commission invoice |
| Notifications | In-app notifications + real-time socket rooms per user and org | Order and prescription status updates |
| Admin | Permission matrix, executive dashboard, provider suspension, fraud signals, audit log, support desk | Pharmacy approvals, licence monitoring, order and settlement oversight |
| Concurrency | Advisory locks and row locks already used for slots, seats and benefit limits | Stock reservation without overselling |

## 3. Gaps against the MEDIPAX specification
* No medicine master, categories, ingredients or pharmacy inventory/batches.
* No cart or multi-vendor order model; current `Payment`, `Refund`, `Invoice` and `Settlement` rows hang off the marketplace `Booking` table (membership, tele and lab fees post to the ledger directly).
* No pharmacist role (StaffRole has no PHARMACIST) and no prescription review queue.
* No delivery-partner user type, jobs, tracking or proof of delivery.
* No pharmacy OrgType yet (only a PHARMACY *benefit category*, used by the switched-off "80% pharmacy savings" draft benefit).
* Sample data is centred on Maharashtra; the MEDIPAX pilot is Hyderabad.
* Search uses plain Postgres `ILIKE` matching; adequate for the pilot catalogue (5,000 SKUs) but not for national scale.

## 4. Risks
| Risk | Mitigation |
|---|---|
| Regulatory: online sale of medicines in India is not settled law (draft e-pharmacy rules); Schedule H/H1/X controls | A platform switch `PHARMACY_SALES_ENABLED` off by default; Schedule X never sold online; H1 needs a pharmacist-approved prescription and a register entry; legal review before go-live |
| Money flow: marketplace collections may need a payment aggregator's split-settlement product | Keep the existing adapter and ledger; settle to pharmacies through the gateway's route/split feature once chosen; no wallet |
| Overselling under concurrent checkout | Transactional reservation with row locks on batches; reservations expire |
| Mixing pharmacy tenants | Every pharmacy read/write goes through `requireOrgRole` on the suborder's pharmacy |
| Scope size (spec estimates 14 weeks) | Deliver in the phases in the integration plan, each tested and committed |

## 5. Security gaps relevant to MEDIPAX
Malware scanning for uploads, a scheduled worker for reservation expiry, CSRF tokens and distributed rate limiting are still open items in `docs/security-compliance.md`. They are tracked there and become more important once prescriptions are uploaded at scale.
