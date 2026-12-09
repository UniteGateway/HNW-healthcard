# API specification

Base path `/api`. Interactive OpenAPI: **`/api/docs`** (Swagger UI) when the API is running. Auth: the `hnw_session` httpOnly cookie, or `Authorization: Bearer <jwt>`. Request bodies are validated with the Zod schemas in `@hnw/validation`. A failed validation returns `400 { message, issues[] }`, and compliance gaps return `422 { message, gaps[] | problems[] }`.

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | /health | public | Liveness |
| POST | /auth/register, /auth/login, /auth/logout | public (10/min) | Session cookie |
| GET | /me, /me/sessions | user | Profile, orgs, sessions |
| POST | /me/sessions/:id/revoke | user | Revoke a device session |
| GET/POST | /me/notifications, /me/notifications/read | user | In-app notifications |
| GET | /marketplace/stats, /marketplace/search | public | Discovery |
| GET | /marketplace/resources/:id, /marketplace/resources/:id/availability | public | Listing, calendar, eligibility per requester type |
| GET | /marketplace/providers/:id | public | Provider profile, verified licences (no numbers), performance |
| POST | /marketplace/quote | public | Price quote (same function used for charging) |
| POST | /providers | user | Register an organisation (caller becomes OWNER) |
| GET | /orgs/:orgId, /orgs/:orgId/compliance | org VIEWER / staff | Org and compliance status |
| POST | /orgs/:orgId/credentials | org ADMIN | Submit a licence or registration |
| POST | /orgs/:orgId/submit-verification | org OWNER | Request HNW verification |
| GET/POST | /orgs/:orgId/professionals | VIEWER / ADMIN | Roster |
| GET/POST | /orgs/:orgId/resources | VIEWER / ADMIN | Listings |
| GET/PATCH | /orgs/:orgId/resources/:id | VIEWER / ADMIN | Detail (calendar, readiness) / edit |
| POST | /orgs/:orgId/resources/:id/{submit,pause,resume} | ADMIN | Lifecycle |
| POST | /orgs/:orgId/resources/:id/availability[/recurring] | STAFF | Windows |
| DELETE | /orgs/:orgId/resources/:id/availability/:windowId | STAFF | Remove an unheld window |
| POST | /orgs/:orgId/resources/:id/census | STAFF | Report vacant beds |
| POST | /bookings | user / org member | Request (`requesterOrgId` for B2B) |
| GET | /bookings/mine, /bookings/:id | party / staff | List, detail with `actions[]`, notices, patient info (parties only) |
| POST | /bookings/:id/checklist | party | Attestations |
| POST | /bookings/:id/verify-bed | provider STAFF | Hospital bed verification (valid 2 h) |
| POST | /bookings/:id/{approve,reject} | provider ADMIN | Decision (approve: lock + capacity + compliance) |
| POST | /bookings/:id/contract/accept | party | Sign the agreement |
| POST | /bookings/:id/pay | requester | Advance or balance (`idempotencyKey`, `simulateFailure` in sandbox) |
| POST | /bookings/:id/{confirm-admission,start,complete} | provider | Execution |
| POST | /bookings/:id/cancel | party | Tiered refund (provider cancellation = 100%) |
| POST | /bookings/:id/rating[/response] | requester / provider | Ratings |
| POST | /bookings/:id/disputes | party | Open a dispute (holds settlement) |
| GET | /orgs/:orgId/bookings/{incoming,outgoing} | org member / staff | Queues |
| GET | /invoices/:id | party / staff | Invoice |
| GET | /orgs/:orgId/{finance,dashboard,performance,analytics} | org | Finance and analytics |
| GET | /admin/{overview,verifications,resources,bookings,disputes,settlements,analytics,audit,ledger/trial-balance} | support + admin | Console |
| POST | /admin/orgs/:id/review, /admin/credentials/:id/review, /admin/resources/:id/review | admin | APPROVE / REJECT / SUSPEND (note required for negatives) |
| POST | /admin/disputes/:id/{assign,resolve} | admin | Disputes |
| POST | /admin/bookings/:id/settle, /admin/jobs/expire | admin | Finance ops |
| GET | /membership/plans?city= | public | Catalogue; only live benefits per city, `pendingBenefits` count |
| GET | /membership/me, /membership/orders[/:id], /membership/usage | member | Card (with QR token), orders, benefit usage |
| GET | /membership/upgrade-quote?tier= | member | Pro-rata upgrade price |
| POST | /membership/checkout, /membership/renew, /membership/upgrade | member | Create an order (`idempotencyKey`) |
| POST | /membership/orders/:id/pay, /membership/activate | member | Sandbox payment + ledger; activate a paid card |
| POST | /membership/verify, /membership/redeem | verified partner STAFF | Check a card (masked) and record a benefit use |
| POST | /auth/otp/request, /auth/otp/verify | public / member | `LOGIN` or `VERIFY_PHONE` |
| GET/PATCH | /me/profile | member | Name, city |
| GET/POST | /me/consents | member | Consent history; grant or withdraw optional purposes |
| GET | /member/home | member | Unified home summary |
| GET | /admin/membership/{plans,agreements,stats} | support + admin | Membership console |
| PATCH | /admin/membership/plans/:id | admin (launch proposed tier: super admin) | Price, approval, status |
| POST | /admin/membership/agreements/:id/status | admin | Activate requires a linked, verified partner |

## Real-time
socket.io at path `/api/ws`, authenticated by the same cookie or token. Rooms: `user:<id>`, `org:<id>` (members only), and `resource:<id>` (public availability). Events: `booking.updated` and `availability.changed`. Payloads carry ids only; clients refetch through REST, so authorisation always applies.
