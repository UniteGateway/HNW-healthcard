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

| GET | /hospitals?q=&city=&specialty= | public | Hospital search; `memberBenefit`, open and member-free slots in the next 7 days |
| GET | /hospitals/specialties, /hospitals/:id, /hospitals/:id/slots, /hospitals/doctors/:id[/slots], /hospitals/slots/:slotId | public | Profiles and open slots |
| GET | /opd/benefit?orgId=, /opd/free-slots | member | OPD benefit at a hospital; member-reserved slots |
| POST | /opd/appointments | member | Book (`slotId`, `useBenefit`, `patientName`, `reason`, `idempotencyKey`) |
| GET | /opd/appointments[/:id], /opd/referrals | member, or hospital staff for its own appointments | Detail includes the QR token for the patient only |
| POST | /opd/appointments/:id/cancel, /opd/appointments/:id/reschedule | member or hospital | Benefit returned per the 2-hour rule |
| POST | /opd/appointments/:id/status, /summary, /referrals | treating doctor (status: hospital STAFF) | IN_CONSULTATION / NO_SHOW; encrypted summary; referral |
| GET | /orgs/:orgId/opd/queue?date=&departmentId=&mine= | hospital STAFF | Day queue and totals |
| POST | /orgs/:orgId/opd/check-in | hospital STAFF | QR token or URL, or appointment id; returns a masked name |
| GET/POST/PATCH | /orgs/:orgId/opd/departments[/:id] | hospital MANAGER | Departments and doctor roster |
| GET/POST | /orgs/:orgId/opd/sessions, POST /orgs/:orgId/opd/sessions/:id/cancel | hospital MANAGER | Sessions split into slots; cancel notifies patients and returns benefits |

| GET | /tele/doctors?specialty=&mode=&status=&q=, /tele/specialties, /tele/doctors/:id | public | Live status (Online, Busy, Scheduled, Offline), wait estimate, fee, modes |
| GET | /tele/benefit?providerId= | member | Teleconsultation benefit left at that doctor's organisation |
| POST | /tele/consults | member | Request a consultation (`providerId`, `kind` INSTANT / SCHEDULED / FOLLOW_UP / SECOND_OPINION, `mode`, patient details, `notEmergency`, `consent`, `useBenefit`, `idempotencyKey`). Fee charged through the payment adapter |
| GET | /tele/consults, /tele/consults/:id, /tele/prescriptions | member, the doctor, or support (restricted) | Non-patient views are audit-logged |
| POST | /tele/consults/:id/cancel | member | Full refund and benefit returned before the doctor starts |
| GET | /tele/consults/:id/call | patient or doctor, while in call | Short-lived video room token from the video adapter |
| GET/POST | /tele/consults/:id/messages | patient or doctor | Encrypted in-call chat |
| POST | /tele/consults/:id/shares, …/shares/:shareId/revoke | member | Share a report with this doctor; revoke any time |
| POST | /tele/consults/:id/feedback | member | One rating per completed consultation |
| GET | /tele/doctor/{console,queue,follow-ups,history,earnings} | registered tele doctor | Console data |
| POST | /tele/doctor/{presence,heartbeat,training} | registered tele doctor | Going non-Online releases waiting patients with refunds |
| POST | /tele/doctor/consults/:id/{start,decline,end,notes,prescription} | the consultation's doctor | One live call at a time; notes complete and settle; prescription checked against the medicine lists |

| GET | /labs?city=&q=&category=&home=, /labs/cities, /labs/tests, /labs/:id, /labs/:id/slots?kind= | public | Verified labs, catalogue and open places (`open`, and `memberOpen` for benefit holders) |
| GET | /diagnostics/entitlements | member | Diagnostics benefits, live only under an active signed agreement with a lab in the member's city |
| POST | /diagnostics/bookings | member | Book (`labId`, `testIds`, `slotId`, patient details, `home` + address, prescription: `rxCode` or `rxRecordId`, `useBenefit`, `prepAcknowledged`, `consent`, `idempotencyKey`). Scans require a prescription (`RX_REQUIRED`) |
| GET | /diagnostics/bookings[/:id], /diagnostics/bookings/:id/report[/file], /diagnostics/results | the patient; the lab's staff; support (restricted, no report) | Non-patient views are audit-logged |
| POST | /diagnostics/bookings/:id/cancel | member | Full refund and benefit returned 2 hours ahead |
| GET/POST/DELETE | /records, /records/:id[/file] | member | Medical vault; uploads are real PDF/PNG/JPEG up to 5 MB, stored encrypted |
| GET/POST | /records/doctors, /records/shares, /records/shares/:id/revoke, /records/consent-history | member | Consent-based sharing with a verified doctor (up to 90 days), access log |
| GET | /records/shared-with-me, /records/shared/:shareId/:recordId[/file] | the doctor shared with | Each view is logged in the patient's access history |
| GET | /orgs/:orgId/lab/{overview,tests,calendar,bookings,settlements,analytics} | lab STAFF (settlements: ADMIN) | Lab workspace |
| POST/PATCH | /orgs/:orgId/lab/tests[/:id], POST /orgs/:orgId/lab/slots, /orgs/:orgId/lab/slots/:slotId/cancel | lab ADMIN | Catalogue (scans always need a prescription); slots with reserved member places; cancelling refunds bookings |
| POST | /orgs/:orgId/lab/check-in | lab STAFF | Booking code lookup; returns a masked name |
| GET | /lab/bookings/:id/rx-file | lab STAFF | The prescription the member attached; logged |
| POST | /lab/bookings/:id/{rx,status,report} | lab STAFF | Check the prescription (rejecting refunds); collected / processing / no-show; release results with optional signed file |
| GET/POST | /support/tickets[?kind=] | signed in | A member's own requests, chats (one open at a time) and grievances; deadlines set by kind |
| GET | /support/tickets/:id | owner or support | Non-owners get 404; staff views are audited |
| POST | /support/tickets/:id/{messages,status,rating} | owner or support | Encrypted messages; resolving needs a note; one rating |
| GET | /admin/support/queue?kind=&status=&mine=1&overdue=1, /admin/support/stats | SUPPORT_AGENT, admins | Desk ordered by reply deadline; 30-day figures |
| POST | /admin/support/tickets/:id/assign | SUPPORT_AGENT, admins | Assign to self |
| GET | /me/privacy | signed in | Data held, consents, record views, shares, export and deletion state |
| GET/POST | /me/exports, GET /me/exports/:id/file | signed in | JSON copy of the member's data; 1 per 10 min; 7-day link |
| POST | /me/deletion, /me/deletion/cancel | signed in | Confirm with "DELETE"; 14 days to cancel |
| GET/POST | /admin/privacy/deletions, /admin/privacy/deletions/process | support (read), admins (process) | Erases due requests |
| GET/POST | /me/2fa, /me/2fa/{setup,enable,disable,backup-codes} | signed in | Authenticator app (TOTP) and 8 single-use backup codes |
| POST | /auth/login/2fa | public (throttled) | `{challenge, code}`; password and mobile-code sign-in return `{twoFactorRequired, challenge}` instead of a session when 2FA is on |

| GET/PATCH | /me/details | signed in | Name, date of birth, sex, city, language |
| GET | /me/preferences; PATCH /me/preferences/{notifications,accessibility,quick-actions} | signed in | Notification channels per category (required ones stay on in the app; OFFERS records or withdraws marketing consent), accessibility, home shortcuts |
| POST | /me/walkthrough-done | signed in | Marks the welcome walkthrough seen |
| POST | /me/email/verify; POST /auth/email/confirm | signed in; public | 24-hour single-use link (shown on screen in test mode); 3 per 10 min |
| POST | /auth/recovery/{request,reset,reset-otp} | public (throttled) | Email link (30 min) or mobile code; same answer for unknown emails; signs out every device |
| GET/POST | /me/passkeys, POST /me/passkeys/options, PATCH/DELETE /me/passkeys/:id | signed in | WebAuthn passkeys, user verification required, up to 10 |
| POST | /auth/passkey/options, /auth/passkey/login | public (throttled) | Discoverable passkey sign-in; single-use challenge |
| GET/POST | /me/family, PATCH/DELETE /me/family/:id | signed in | Up to 8 family members; adults need confirmed agreement |
| POST | /me/family/:id/card; GET /me/family-cards/:cardId; POST /me/family-cards/:cardId/revoke | signed in | Family cards within the plan's seats; QR token returned to the owner only |
| GET/POST | /me/addresses, PATCH/DELETE /me/addresses/:id | signed in | Encrypted lines; main address sets the member's city; up to 10 |
| GET/POST | /me/card-deliveries, POST /me/card-deliveries/:id/cancel, POST /me/card-replacement | signed in | First card free; 3 replacements a year; LOST/STOLEN rotate the card's QR at once |
| GET | /admin/card-deliveries[?status=]; POST /admin/card-deliveries/:id/status | support (read), admins | Queue shows city and PIN only; status moves notify the member |
| GET/POST | /me/identity | signed in | Optional; full Aadhaar refused; only the last 4 characters stored; one pending at a time |
| GET | /me/deactivation; POST /me/deactivate | signed in | Lists open items that block it; password required; sign-in reactivates |
| GET/POST | /me/saved, DELETE /me/saved/:kind/:refId | signed in | Bookmarks of verified hospitals, labs, doctors and active listings |
| GET | /directory?type=&city=&q= | public | Verified partners |
| GET | /member/{health-summary,wealth-summary,timeline?before=,recommendations}; POST /member/recommendations/:id/dismiss | signed in | Own data only; summaries never interpret results |
| GET | /member/calendar?from=&to=, /member/calendar.ics | signed in | Up to 400 days; .ics covers 180 days with no health details in titles |
| GET | /admin/executive, /admin/platform-analytics | platform admin, super admin | 30-day summary and 12-month analytics; OPD fees excluded |
| GET | /admin/members?q=&role=&state=&tier=&page=, /admin/members/:id | support, admins | 25 per page; phone masked; no health data; detail view audited |
| POST | /admin/members/:id/{disable,enable,sessions/revoke} | platform admin, super admin | `{ reason }`; staff accounts only by a super admin |
| POST | /admin/members/:id/role | super admin | `{ role, reason }`; 2FA needed for admin roles; last super admin kept |
| GET | /admin/permissions, /admin/staff | support, admins | Permission matrix; staff list and role-change history |
| GET | /admin/providers/{hospitals,labs}?q=&status=, /admin/doctors?q=&status= | support, admins | Licence and credential evaluation, recent volume |
| POST | /admin/providers/:id/action, /admin/doctors/:id/action | platform admin, super admin | `{ action: SUSPEND or REINSTATE, reason }`; reinstating re-checks licences |
| GET | /admin/activity?kind=&q=&from=&to= | support, admins | OPD, tele and lab bookings without clinical details |
| GET | /admin/orders, /admin/payments?stream= | platform admin, super admin | Membership orders; payments and refunds across services; `testMode` flag |
| GET/POST | /admin/fraud, /admin/fraud/review | platform admin, super admin | Rule-based signals; review needs `{ fingerprint, outcome, note }` |
| GET | /admin/compliance | platform admin, super admin | Credentials, licences, grievances, deletions, tele training |

## Real-time
socket.io at path `/api/ws`, authenticated by the same cookie or token. Rooms: `user:<id>`, `org:<id>` (members only), and `resource:<id>` (public availability). Events: `booking.updated`, `availability.changed` `tele.updated` and `support.updated` (support agents also join a `support` room). Payloads carry ids only; clients refetch through REST, so authorisation always applies.

## Public website
Public: `GET /site/content?kind=&category=&when=upcoming|past&page=`, `GET /site/content/:slug`, `GET /site/network`, `GET /site/doctors`, `POST /site/enquiries` (rate-limited, honeypot field `website` must be empty, `consent: true` required). Admin (`content.manage`): `GET/POST /admin/content`, `PATCH /admin/content/:id`, `POST /admin/content/:id/status`. Admin (`enquiries.handle`): `GET /admin/enquiries`, `GET /admin/enquiries/:id` (audited), `POST /admin/enquiries/:id/status`.

## Hospital and doctor practice tools
Hospital (org ADMIN or above): `PATCH /orgs/:orgId/profile`, `GET/POST /orgs/:orgId/staff`, `PATCH/DELETE /orgs/:orgId/staff/:id`, `GET /orgs/:orgId/patient-access?days=&staff=`, `GET /orgs/:orgId/billing?months=`. Doctor: `GET /doctor/me`, `PATCH /doctor/me/profile`, `GET /doctor/calendar?from=&days=` (≤31), `GET /doctor/analytics`, `GET /doctor/test-orders`, `GET/POST /doctor/visits/:source(tele|opd)/:id/test-orders`, `POST /doctor/test-orders/:id/cancel`. Member: `GET /member/test-orders`, `GET /member/test-orders/:id`. A test-order code (`HNW-TO-…`) is accepted as `rxCode` in lab booking.

## Pharmacy (M08, M19)
Public: `GET /pharmacy/medicines?q&category&city&page`, `GET /pharmacy/categories`, `GET /pharmacy/medicines/:id?city`, `GET /pharmacy/medicines/:id/generics`, `GET /pharmacy/stores?city&pincode`, `GET /pharmacy/stores/:id`, `GET /pharmacy/offers?city`, `GET /pharmacy/settings`.

Member: `GET/POST/DELETE /pharmacy/cart` (409 `DIFFERENT_PHARMACY` unless `replaceCart`), `PATCH /pharmacy/cart/:productId`; `POST /pharmacy/orders` (400 `RX_REQUIRED` without a prescription; idempotency key), `GET /pharmacy/orders[/:id]`, `POST /pharmacy/orders/:id/cancel|reorder|returns`, `GET /pharmacy/returns`; `GET /pharmacy/rx`, `POST /pharmacy/rx/upload`, `POST /pharmacy/rx/from-erx`, `GET /pharmacy/rx/:id`, `GET /pharmacy/rx/:id/matches?orgId`, `GET /pharmacy/rx/:id/file`, `DELETE /pharmacy/rx/:id`; `GET/POST /pharmacy/questions`; `GET/POST /pharmacy/refills`, `PATCH/DELETE /pharmacy/refills/:id`.

Pharmacy workspace: `GET /orgs/:orgId/pharmacy/overview`, `PUT /orgs/:orgId/pharmacy/profile`, `GET /orgs/:orgId/pharmacy/master?q`, `GET/POST /orgs/:orgId/pharmacy/products`, `PATCH /orgs/:orgId/pharmacy/products/:id`, `POST /orgs/:orgId/pharmacy/batches`, `POST /pharmacy/batches/:id/adjust|recall`, `GET /pharmacy/batches/:id/movements`, `GET/POST /orgs/:orgId/pharmacy/discounts`, `PATCH /orgs/:orgId/pharmacy/discounts/:id`, `GET /orgs/:orgId/pharmacy/orders?queue=rx|accept|pack|dispatch|out&status`, `GET /pharmacy/staff/orders/:id`, `POST /pharmacy/staff/orders/:id/rx-review|accept|pack|dispatch|handover|reject`, `GET /orgs/:orgId/pharmacy/returns`, `POST /pharmacy/staff/returns/:id/decide`, `GET /orgs/:orgId/pharmacy/questions`, `POST /pharmacy/staff/questions/:id/answer`, `GET /orgs/:orgId/pharmacy/reports`.

Admin: `GET /admin/pharmacy/settings` (providers.view), `PUT /admin/pharmacy/settings` (pharmacy.manage), `GET /admin/pharmacies`, `PATCH /admin/pharmacies/:orgId/commission` (pharmacy.manage), `GET /admin/pharmacy/orders` (payments.view), `GET /admin/medicines`, `POST/PATCH /admin/medicines` (pharmacy.manage).

## HNWmart (M10, M21)
Public: `GET /mart/home`, `GET /mart/categories`, `GET /mart/products?q&store&category&seller&sort&min&max&inStock&page`, `GET /mart/products/:id`, `GET /mart/products/:id/reviews`, `GET /mart/compare?ids=`, `GET /mart/sellers/:orgId`, `GET /mart/coupons`, `GET /mart/settings`, `GET /mart/images/:productId`.

Member: `GET/POST/DELETE /mart/cart` (`?coupon=` previews a coupon), `PATCH /mart/cart/:productId` (`qty` 0 removes; `subscribe`); `GET/POST /mart/wishlist`, `DELETE /mart/wishlist/:productId`; `POST /mart/checkout` (address, coupon, idempotency key; one order per seller); `GET /mart/checkouts/:code`; `GET /mart/orders[/:id]`, `POST /mart/orders/:id/cancel|received|returns`; `GET /mart/returns`; `GET /mart/my-reviews`, `POST /mart/reviews`; `GET/POST /mart/subscriptions`, `PATCH /mart/subscriptions/:id` (`pause|resume|cancel|skip|order`); `GET /mart/recommendations`; `GET /mart/payments`.

Seller workspace: `GET /orgs/:orgId/mart/overview`, `GET/PUT /orgs/:orgId/mart/profile`, `GET/POST /orgs/:orgId/mart/products`, `PUT /orgs/:orgId/mart/products/:id` (400 `FSSAI_REQUIRED` for food without a verified FSSAI licence), `GET /mart/seller/products/:id`, `POST /orgs/:orgId/mart/images` (PNG/JPEG), `POST /mart/seller/products/:id/stock`, `GET /mart/seller/products/:id/moves`, `GET /orgs/:orgId/mart/orders?queue=accept|pack|ship|transit|open&status`, `GET /mart/seller/orders/:id`, `POST /mart/seller/orders/:id/accept|pack|ship|delivered|reject`, `GET /orgs/:orgId/mart/returns`, `POST /mart/seller/returns/:id/decide`, `GET/POST /orgs/:orgId/mart/coupons`, `PUT /orgs/:orgId/mart/coupons/:id`, `GET /orgs/:orgId/mart/settlements` (admins), `GET /orgs/:orgId/mart/analytics`, `GET /orgs/:orgId/mart/reviews`, `POST /mart/seller/reviews/:id/reply`.

Admin: `GET /admin/mart/settings` (providers.view), `PUT /admin/mart/settings` (mart.manage), `GET /admin/sellers`, `PATCH /admin/sellers/:orgId/commission` (mart.manage), `GET /admin/mart/products?q&status=down`, `POST /admin/mart/products/:id/takedown|restore` (mart.manage), `POST /admin/mart/reviews/:id/hide` (mart.manage), `GET /admin/mart/orders?status` (payments.view), `POST /admin/mart/settle-due` (mart.manage), `GET/POST /admin/mart/coupons`, `PUT /admin/mart/coupons/:id` (mart.manage).

## Referral & cashback (M11)
Public: `GET /rewards/code/:code` (referrer's short name and welcome bonus), `GET /rewards/campaigns`, `GET /rewards/campaigns/:code` (adds the member's progress when signed in), `GET /rewards/cashback-products`. `POST /auth/register` accepts an optional `referralCode`.

Member: `GET /rewards/summary` (creates the code on first use and brings rewards up to date), `POST /rewards/campaigns/:code/join` (referral-unlock; needs a verified mobile; reserves the cap), `GET /rewards/referrals`, `GET /rewards/entries?status`, `GET /rewards/entries/:code` (with calculation), `GET/POST /rewards/payouts` (UPI or bank; minimum ₹100; one open request; 409 on a second), `GET/POST /rewards/disputes`.

Admin (`rewards.manage`): `GET /admin/rewards/overview`, `POST /admin/rewards/process-due`, `GET /admin/rewards/payouts?status`, `GET /admin/rewards/payouts/:id/destination` (logged), `POST /admin/rewards/payouts/:id` (`PAY` or `REJECT` with a note), `GET /admin/rewards/referrals?status`, `POST /admin/rewards/referrals/:id` (`APPROVE` or `REJECT`), `GET /admin/rewards/disputes?status`, `POST /admin/rewards/disputes/:id` (optional adjustment), `GET /admin/rewards/entries?status`, `POST /admin/rewards/entries/:id/reverse`, `GET/POST /admin/campaigns`, `PUT /admin/campaigns/:id` (live campaigns: name, summary, budget up, end date later only), `POST /admin/campaigns/:id/status`.

## Corporate memberships and gifts (M23, M03)
Company (organisation members; buying and profile need ADMIN, assigning needs STAFF): `GET /corporate/:orgId/dashboard`, `PATCH /corporate/:orgId/profile`, `GET/POST /corporate/:orgId/employees`, `POST /corporate/:orgId/employees/bulk`, `PATCH /corporate/:orgId/employees/:id`, `GET/POST /corporate/:orgId/orders` (409 until the company is verified with a GSTIN), `POST /corporate/:orgId/orders/:id/pay`, `GET /corporate/:orgId/orders/:id/invoice`, `GET /corporate/:orgId/vouchers`, `POST /corporate/:orgId/vouchers/:id/assign|gift|reissue|recall` (assign, gift and reissue return the code once), `GET /corporate/:orgId/utilization` (counts; groups under 5 suppressed), `GET /corporate/:orgId/hr-report` (logged). `GET /corporate/quote?tier&quantity`.

Member: `GET /gifts/quote`, `POST /gifts` (up to 5; verified mobile), `GET /gifts/orders`, `POST /gifts/orders/:id/pay`, `POST /gifts/:id/send|reissue|recall`; `POST /vouchers/check` (404 for unknown, used or expired codes alike) and `POST /vouchers/redeem` (employee codes need `sponsorAcknowledged`), both limited to 10 a minute.

Admin (`corporates.manage`): `GET /admin/corporates`, `GET /admin/corporates/orders`, `GET /admin/corporates/:orgId/vouchers`, `POST /admin/corporates/vouchers/:id/revoke`, `POST /admin/corporates/expire-due`.

## BSquare and schools (M14, M24)
Parents (own children only; others get 404): `GET/POST /bsq/children`, `GET/DELETE /bsq/children/:id`, `GET/POST …/consents`, `DELETE …/consents/:purpose`, `GET …/card`, `POST …/card/rotate`, `GET/POST …/growth` (3 parent entries a day; returns a plausibility warning), `DELETE …/growth/:gid` (parent entries only), `GET …/screenings` (released only), `GET …/report` (logged), `GET …/export`, `GET …/checklist`, `POST /bsq/checklist`, `GET …/wellness`, `PUT /bsq/wellness`, `POST /bsq/link` (invite code or enrolment matching the guardian's mobile), `POST /bsq/invites/:id/decline`, `DELETE …/schools/:eid`, `GET /bsq/calendar`, `GET /bsq/messages`, `GET/POST …/shares`, `DELETE …/shares/:sid`, `POST /bsq/expert-view` (verified professionals; logged), `GET …/privacy`, `POST /bsq/safeguarding`.

Schools (VIEWER reads, STAFF operates, ADMIN edits and handles safeguarding): `GET /schools/:orgId/overview`, `GET/PUT …/profile`, `GET/POST …/students`, `POST …/students/:id/reinvite`, `POST …/students/:id/withdraw`, `GET …/consents`, `GET …/camp-providers`, `GET/POST …/camps`, `POST …/camps/:id/cancel`, `GET …/camps/:id/roster`, `PUT …/camps/:id/attendance`, `POST …/camps/:id/card`, `GET …/reports?campId` (suppressed totals; logged), `GET/POST …/notices`, `GET/POST …/safeguarding`, `POST …/safeguarding/:id`.

Providers (hospital, doctor practice, lab): `GET /providers/:orgId/camps`, `POST …/camps/:id/decide` (ADMIN), `GET …/camps/:id/children` (logged), `POST …/camps/:id/screenings` (verified clinician; draft), `POST …/camps/:id/release`.

Admin: `GET /admin/schools` (`providers.view`), `GET /admin/safeguarding`, `POST /admin/safeguarding/:id` (`providers.manage`).

## Blood bank (M09, M20)
Public: `GET /blood/banks?city&category&open24x7&q`, `GET /blood/banks/:id`, `GET /blood/banks/:id/slots?date` (India time; slots under an hour away hidden), `GET /blood/availability?group&component&city` (400 without a group), `GET /blood/drives?city`.

Donor: `GET/PUT /blood/donor` (registration needs `consent: true`; a confirmed group can't be changed), `POST /blood/donor/screening` (guidance; valid 30 days), `POST /blood/appointments` (centre slot or drive; one upcoming at a time; 409 when full), `DELETE /blood/appointments/:id`, `GET /blood/matching`, `POST /blood/matching/:id` (`willing`).

Requests: `POST /blood/requests` (20 a minute; up to 3 open; needed within 14 days; optional `onBehalfOfOrgId` for a hospital member; `askDonors` alerts up to 25 donors), `GET /blood/requests`, `GET /blood/requests/:code`, `POST /blood/requests/:code/cancel`.

Blood centre (organisation members; VIEWER reads, STAFF operates, ADMIN edits profile and drives): `GET /blood-bank/:orgId/overview`, `GET/PUT …/profile`, `GET …/units?status&group&component&search`, `POST …/units/:id/discard`, `GET …/expiry`, `GET …/requests?status=open|closed|SUBMITTED|ACCEPTED`, `GET …/requests/:code` (logged), `POST …/requests/:code` (`ACCEPT` with optional units, `DECLINE` with a reason, `ISSUE`), `GET …/calendar?from&days`, `POST …/walk-in`, `POST …/appointments/:id/record` (`DONATED` with bag, volume and components; `DEFERRED`; `NO_SHOW`), `GET …/donors?search`, `GET …/tests?status=PENDING|done`, `GET …/tests/:id` (staff only, logged), `POST …/tests/:id`, `GET/POST …/drives`, `POST …/drives/:id/status`. Outsiders get 404.

Admin: `GET /admin/blood-banks` (`providers.view`), `POST /admin/blood-banks/expire-due` (`providers.manage`).

## Wellness (Module 13)
Members (adults; own data only): `GET /wellness/dashboard`, `GET /wellness/profile`, `POST /wellness/assessment`, `GET /wellness/plan`, `PUT /wellness/diet`, `POST /wellness/nutrition`, `GET/POST /wellness/workouts`, `DELETE /wellness/workouts/:id`, `GET/POST /wellness/measurements`, `DELETE /wellness/measurements/:id`, `PUT/DELETE /wellness/goal`, `GET/POST /wellness/sleep`, `GET/POST /wellness/mood`, `POST /wellness/mood-check`, `GET/POST /wellness/mindful`, `GET/POST /wellness/wearables`, `POST /wellness/wearables/:id/sync`, `POST /wellness/wearables/:id/disconnect`, `GET /wellness/challenges`, `POST /wellness/challenges/:id/join|leave`, `GET /wellness/offers?kind=`, `POST/DELETE /wellness/offers/:id/interest`. Admin (`wellness.manage`): `GET/POST /admin/wellness/challenges`, `POST /admin/wellness/challenges/:id/status`.

## Community (Module 15)
Members: `GET /community/home`, `GET /community/groups`, `POST /community/groups/:slug/membership`, `GET/POST /community/posts` (5 a day; contact details and selling refused), `GET/DELETE /community/posts/:code`, `POST /community/posts/:code/comments|helpful|report`, `DELETE /community/comments/:id`, `GET /community/events?camps=1`, `POST /community/events/:id/register`, `GET /community/tickets`, `GET /community/tickets/:code`, `POST /community/tickets/:code/cancel`, `GET /community/volunteering`, `POST/DELETE /community/volunteering/:id`, `GET/POST /community/safety-reports`. Moderators (`community.moderate`: support and admins): `GET /admin/community/moderation?status=OPEN|DONE`, `POST /admin/community/posts/:id/moderate`, `GET /admin/community/safety`, `POST /admin/community/safety/:id`.

## Wealth & finance (Modules 12 and 22)
Catalogue (public): `GET /wealth/partners`, `GET /wealth/products?category=&subtype=&q=&partner=`, `GET /wealth/products/:code`.
Members (own data only): `GET /wealth/dashboard`, `GET/PUT /wealth/profile`, `GET /wealth/products/:code/eligibility?amount=&tenure=`, `GET/POST /wealth/applications` (consent required; at most 5 open), `GET /wealth/applications/:id`, `POST /wealth/applications/:id/action` (WITHDRAW, ACCEPT, DECLINE, RESPOND), `POST /wealth/applications/:id/documents` (PDF, PNG or JPG), `DELETE /wealth/documents/:id`, `GET /wealth/documents/:id/file`, `GET/POST /wealth/leads`, `DELETE /wealth/leads/:id`, `GET/POST /wealth/advisor-bookings`, `DELETE /wealth/advisor-bookings/:id`, `GET/POST /wealth/policies`, `DELETE /wealth/policies/:id` (own added policies only), `GET/POST /wealth/claims`, `POST /wealth/claims/:id/action`, `GET/POST /wealth/goals`, `PATCH/DELETE /wealth/goals/:id`, `GET /wealth/transactions`.
Partners (organisation staff; KYC and claims need STAFF, products, offers, completion and renewals need ADMIN, and actions need a verified organisation): `GET/PUT /orgs/:orgId/finance/profile`, `GET …/overview`, `GET/POST …/products`, `PUT …/products/:id`, `POST …/products/:id/action` (SUBMIT, PAUSE, RESUME), `GET …/leads`, `POST …/leads/:id`, `GET …/applications?status=`, `GET …/applications/:id` (logged), `POST …/applications/:id/kyc|offer|complete`, `POST …/documents/:docId/review`, `GET …/policies`, `POST …/policies/:id/renew`, `GET …/claims`, `POST …/claims/:id`, `POST …/bookings/:id`, `GET …/analytics`.
Admin (`finance.manage`): `GET /admin/finance/partners`, `GET /admin/finance/products?status=`, `POST /admin/finance/products/:id/review` (APPROVE, REJECT, PAUSE).

## Health kiosks (Module 25)
Operators (organisation staff; VIEWER can read, STAFF runs visits, device checks, sales and tickets, ADMIN manages kiosks, devices, calibration and sees earnings): `GET /orgs/:orgId/kiosk/profile|overview|devices|sessions?status=|sales|earnings|tickets`, `POST /orgs/:orgId/kiosks`, `POST /kiosks/:id/devices`, `POST /kiosk-devices/:id/checks` (PASS or FAIL with a note), `PUT /kiosk-devices/:id/calibration`, `PATCH /kiosk-devices/:id` (ACTIVE, OUT_OF_SERVICE, RETIRED).
Visits (live kiosk and verified operator required): `POST /kiosk/sessions` (card token or number, memberConsent and adultConfirmed must be true), `GET /kiosk/sessions/:id` (readings only while open or within 12 hours; logged), `POST /kiosk/sessions/:id/measurements`, `DELETE /kiosk/sessions/:id/measurements/:mid`, `POST /kiosk/sessions/:id/referral`, `POST /kiosk/sessions/:id/complete`, `POST /kiosk/sessions/:id/cancel`.
Sales and maintenance: `POST /kiosk/sales` (idempotent; returns the activation code once), `POST /kiosk/tickets`, `PATCH /kiosk/tickets/:id`.
Members (own data only): `GET /kiosk/my-visits`, `PATCH /kiosk/my-visits/:id/referral` (BOOKED or DISMISSED).
Admin (`kiosks.manage`): `GET /admin/kiosks`, `PATCH /admin/kiosks/:id` (ACTIVE, SUSPENDED or CLOSED with a reason), `PUT /admin/kiosks/fees`, `POST /admin/kiosks/operators/:orgId/payout`.

## Hospital stays (Module 05)
Members: `POST /admissions` (planned-stay request to a hospital; never an emergency booking), `GET /admissions/mine`, `GET /admissions/:id`, `POST /admissions/:id/checklist`, `POST /admissions/:id/payment-mode` (self-pay, cashless or reimbursement with insurer details), `POST /admissions/:id/cancel`, `POST /admissions/:id/claim`.
Hospitals (organisation staff): `GET /orgs/:orgId/admissions`, `POST /admissions/:id/accept` (bed verified within 2 hours), `POST …/decline`, `POST …/hospital-cancel`, `POST …/hospital-checklist`, `POST …/admit`, `POST …/preauth`, `POST …/discharge` (summary by a verified doctor), `POST …/bill/items`, `DELETE …/bill/items/:itemId`, `POST …/bill/finalise`, `POST …/bill/payments`. Lab capacity: `GET /orgs/:orgId/lab/capacity`.

## Telemedicine calls and shared files
`GET /tele/consults/:id/call` (ICE servers; only the two parties), WebSocket event `call-signal` relayed between the patient and the doctor in an active consultation. `POST /tele/consults/:id/shares` (a vault file the member owns), `POST /tele/consults/:id/shares/:shareId/revoke`, `GET /tele/consults/:id/shares/:shareId/file` (doctor, while the consultation is open; logged).

## Legal documents and identity
Public: `GET /legal`, `GET /legal/:slug` (current version). Members: `GET /me/legal`, `POST /me/legal/accept`. Admin: `GET/POST /admin/legal`, `GET/PATCH/DELETE /admin/legal/:id`, `POST /admin/legal/:id/publish`. Identity: `GET/POST /me/identity`; admin (`members.manage`): `GET /admin/identity-checks?status=`, `POST /admin/identity-checks/:id/decide`.

## AI & IoT (Module 27)
AI (members): `GET/PUT /ai/settings` (useHealthData, useFinanceProfile, keepHistory), `POST /ai/ask` (mode GENERAL, HEALTH or FINANCE; 20 a minute; emergency and crisis words are answered by the safety check and never reach the model), `GET /ai/health-summary` and `GET /ai/wellness` (403 without health-data consent), `POST /ai/symptom-guidance` (rule-based care level and online doctors), `GET /ai/reports`, `GET /ai/reports/:id/explain` (own released reports; consent required), `POST /ai/discover` (HNWmart search; never uses health data), `POST /ai/doctor-match` (specialty suggestion and available doctors), `GET /ai/transparency`, `DELETE /ai/history`.
Devices: `GET/POST /iot/devices` (token returned once; at most 8), `POST /iot/devices/:id/revoke`, `POST /iot/readings` (public; header `x-device-token`; 30 a minute; reading type must match the device; no future or older-than-7-day readings), `POST /iot/readings/manual`, `GET /iot/readings?type=&days=`, `GET /iot/alerts?status=`, `POST /iot/alerts/:id/review` (ACKNOWLEDGE, DISMISS with a note for urgent alerts, BOOK_DOCTOR).

## Sales partners
Public: `GET /agents/program` (rates per card, hold days, TDS, minimum payout, code of conduct), `GET /agents/validate/:code` (30/min; first name or business name only).
Member: `POST /agents/apply` (verified mobile, PAN, code of conduct), `GET /agents/me`, `GET /agents/me/sales`, `GET /agents/me/payouts`, `PUT /agents/me/payout-details` (UPI or bank, encrypted).
Checkout, renewal and upgrade accept an optional `agentCode`.
Admin (`agents.manage`): `GET /admin/agents?status=`, `POST /admin/agents/:id/review` (APPROVE, REJECT, SUSPEND, REINSTATE; optional `commissionBps`), `PUT /admin/agents/settings`, `POST /admin/agents/commissions/:id/reverse`, `POST /admin/agents/:id/payout`, `GET /admin/agents/:id/sales`.
Kiosk: `POST /kiosk/sessions` now accepts the full card link as `card`.
