# Feature status

Legend: ✅ working with API, persistence and tests · 🟡 partial · ⬜ planned

## Module 29 — Healthcare Infrastructure & Resource Rental Marketplace
| Capability | Status | Notes |
|---|---|---|
| Provider registration (5 provider types) | ✅ | |
| Credential submission & admin verification | ✅ | Document upload to storage ⬜ (reference only) |
| Listings for all 4 verticals / 6 kinds | ✅ | |
| Availability calendar (one-off, recurring, blocked) | ✅ | |
| Bed census + hospital bed verification gate | ✅ | 2 h validity |
| Search: vertical, city, PIN, radius, specialty, role, bed type, equipment class, dates, price, B2C | ✅ | |
| Pricing: hour / day / month / procedure, GST | ✅ | |
| Booking request (B2B + eligible B2C) with notices & acknowledgement | ✅ | |
| Governance checklist & provider approval with capacity lock | ✅ | |
| Service agreement generation & dual acceptance | ✅ | Click-to-accept; e-sign (Aadhaar/DSC) ⬜ |
| Advance & balance payment, receipts | ✅ | Sandbox gateway only |
| GST tax invoices, commission invoices, credit notes | ✅ | IRN e-invoicing ⬜ |
| Cancellation & tiered refunds | ✅ | |
| Settlement, double-entry ledger, trial balance | ✅ | Payouts in the sandbox |
| Ratings, provider responses, performance metrics | ✅ | |
| Utilisation & revenue analytics (org + platform) | ✅ | |
| Disputes with settlement hold & refunds | ✅ | |
| Real-time updates (socket.io) | ✅ | Single node |
| Stale booking expiry | ✅ | In-process interval + admin trigger |
| Email/SMS notifications | ⬜ | In-app only |
| Mobile app (Flutter) | ⬜ | |

## Modules 01–28
Only the sign-in, registration, homepage and partner-signup screens and the admin partner-approval screen are implemented; a few more are partially covered by Module 29 screens (`screen-inventory.md`). Everything else is **planned** — routes resolve to an honest "planned" page and are tracked at `/roadmap`.
