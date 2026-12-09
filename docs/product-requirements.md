# Product requirements

## Scope of this delivery

HNW — Health & Wealth is planned as a 29-module super-app (see `screen-inventory.md`). This repository was **empty** at the start of work (README only). The first milestone is **Module 29 — Healthcare Infrastructure & Resource Rental Marketplace**, built end-to-end on the shared foundation that Phase 1 needs: monorepo, design system, authentication, roles, audit, payments adapter, double-entry ledger, notifications and real-time events. Modules 01–28 are tracked screen-by-screen but are **not built** yet, apart from the few screens marked IMPLEMENTED or PARTIAL in the inventory.

## Module 29 — what it does

A two-sided marketplace in which verified healthcare providers rent out capacity to hospitals (B2B) and, where it is clinically appropriate, to HNW members (B2C).

| Vertical | Listing kinds | Typical requester |
|---|---|---|
| Operation Theatre Hiring | `OT_SUITE` | Hospitals, surgeons' practices (B2B only) |
| Doctor Hiring & Medical Staffing | `STAFF_PROFESSIONAL` | Hospitals (all roles); members (nurse, physiotherapist, caregiver only) |
| Hospital Bed Booking & Capacity | `BED_POOL` | Hospitals (transfers); members (admission requests) |
| Diagnostic Lab, Equipment & Testing | `LAB_TEST_CAPACITY`, `EQUIPMENT_TIME`, `EQUIPMENT_RENTAL` | Hospitals, labs; members (tests; home-care equipment only) |

Provider types: hospital, diagnostic lab, equipment owner, staffing agency, doctor practice. Each has its own dashboard, and its navigation adapts to the type.

### Required capabilities → implementation

| Requirement | Where |
|---|---|
| Provider registration & verification | `/partner/register`, `/partner/[orgId]/verification`, `/admin/marketplace/verifications`; `ProvidersService`, `AdminService.reviewOrg/reviewCredential` |
| Listings & availability calendars | `/partner/[orgId]/listings/*`; one-off and recurring windows, blocked windows, capacity overrides |
| Location & specialty search | `/marketplace/search` (city, PIN, radius from geolocation, specialty, role, bed type, equipment class, dates, price, B2C-only) |
| Real-time availability | socket.io `/api/ws`; capacity computed from windows minus holds; bed census with freshness |
| Hourly / daily / monthly / procedure pricing | `PricingPlan.unit`; `computeQuote` in `@hnw/validation` (shared by UI and API) |
| Booking requests & provider approvals | state machine in `booking-state.ts`; approve takes a row lock and re-checks capacity and compliance |
| Contracts / service agreements | auto-generated on approval, SHA-256 hashed, accepted by both parties |
| Advance payments, invoices, settlements | sandbox gateway, receipts, GST tax invoices, commission invoices, credit notes, settlement with fee and GST on the fee |
| Cancellation & refund rules | per-listing tiered policy; provider cancellation always refunds 100% |
| Ratings & performance | 5 dimensions; acceptance rate, median response, provider cancellation rate |
| Utilisation & revenue analytics | org and platform analytics, computed without patient data |
| Admin approval & disputes | listing approval queue, dispute assign/resolve with refunds, settlement hold |

### Clinical safety rules (enforced server-side, not only in the UI)

* **Credentials before go-live.** An organisation needs verified mandatory licences: clinical establishment registration, fire NOC, bio-medical waste authorisation, plus type-specific ones (NABL for labs, etc.). A listing needs its own documents: OT sterility and infection-control audit, AERB for radiation equipment, PC-PNDT for ultrasound. Professionals need council registration and, where the role requires them, specialist qualification and indemnity.
* **Checked again at approval.** Approval re-evaluates everything. An expired licence or registration blocks it (HTTP 422 with the list of gaps).
* **Governance checklist per booking.** Requester and provider attest to clinical governance, appropriate staffing, equipment readiness, infection control and regulatory approvals. Some items require a reference, e.g. the named surgeon's registration or the anaesthesia team.
* **Beds are verified by the hospital.** A bed booking cannot be approved, or have its admission confirmed, without a hospital user verifying the bed. A verification is valid for 2 hours and must be repeated if it goes stale.
* **No guarantees.** Every bed, OT and emergency surface shows that availability is indicative, and directs the user to 112/108 in an emergency. The service agreement includes a "No guarantee of emergency availability" clause.
* **B2C eligibility.** Members can never book OTs or on-site clinical equipment time. Staff are bookable by members only in home-care roles, and equipment rental only for home-care equipment.

## Assumptions (reversible)

1. **One Next.js app** (`apps/web`) serves the public site, member area, partner portal and admin console in separate route groups, instead of the four apps the master prompt suggests. It can be split later; the API boundary is already clean.
2. **Screen count.** The master prompt says 420 screens, but its module lists add up to 434. All 434 are tracked, plus the 35 Module 29 screens.
3. **Logo.** No approved HNW logo exists in the repository, so a text wordmark placeholder is used (`components/brand.tsx`). Replace it with the approved asset.
4. **Payments.** The sandbox gateway only. A real adapter requires a payment-aggregator agreement and keys; this is a paid external service, so the user must approve it.
5. **Taxes.** GST handling (CGST+SGST within a state, IGST across states; 18% on the marketplace fee; listing-level GST rate) is a reasonable default. **It is not tax advice** and needs review by a chartered accountant.
6. **Document upload.** Credentials record a document reference; the binary upload to object storage is not implemented yet.
7. **Mobile (Flutter), Redis and background workers** are not built yet. Stale-booking expiry runs as an in-process interval, and admins can also trigger it manually.
