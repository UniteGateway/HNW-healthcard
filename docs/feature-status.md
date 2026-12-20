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

## Phase 1 — membership and onboarding
| Feature | Status | Notes |
|---|---|---|
| Membership plans & benefit engine | ✅ | Database-driven, per city, agreement-gated |
| Checkout, payment, activation | ✅ | Sandbox gateway only |
| Upgrade (pro-rata) & renewal | ✅ | |
| Digital card + QR verification + redemption | ✅ | Masked name, partner-scoped |
| Elite tier | ⏸ | Proposed; super-admin launch only |
| Proposed benefits (MRI/CT, 80% pharmacy, 30-min delivery, ₹1 cr insurance) | ⏸ | Draft agreements, cannot go live without a signed partner |
| OTP sign-in & phone verification | ✅ | Sandbox SMS; needs a provider |
| Consent records | ✅ | Versioned, append-only |
| Member home, profile, device sessions | ✅ | |
| Family cards, gifting, corporate activation, physical card | ⬜ | |
| Membership tax invoice & refunds | ⬜ | |

## Module 05 — Hospitals & OPD (with M16/M17 OPD screens)
| Feature | Status | Notes |
|---|---|---|
| Hospital search, profile, specialties, doctor availability | ✅ | |
| OPD booking with member free slots and benefit use | ✅ | Agreement-gated, race-safe |
| Reschedule, cancellation, QR check-in, no-show | ✅ | 2-hour rule; rotating token |
| Consultation summary and specialist referral | ✅ | Treating doctor only, encrypted |
| Hospital departments, sessions, queue, front-desk check-in | ✅ | |
| Hospital map | ⬜ | Needs a maps provider |
| Bed request, admission assistance, discharge summary, billing, insurance | ⬜ | Bed booking exists in Module 29 |
| SMS / email reminders | ⬜ | Needs providers |

## Module 06 — Telemedicine (with M17 doctor console)
| Feature | Status | Notes |
|---|---|---|
| Live doctor status: Online, Busy, Scheduled, Offline | ✅ | Heartbeat; stale doctors shown Offline |
| Doctor search, specialty filter, profile, wait estimate | ✅ | |
| Consult now, book a time, follow-up, second opinion | ✅ | Queue limit, expiry, refunds, benefit use |
| Call queue, in-call chat, shared reports, notes | ✅ | Encrypted; one call per doctor |
| E-prescription with medicine-list rules | ✅ | Telemedicine guideline defaults |
| Feedback, history, doctor earnings and follow-ups | ✅ | Earnings independent of prescribing |
| Audio and video calls | 🟡 | Sandbox video adapter; needs a video provider |
| Report sharing | 🟡 | Text only until file storage exists |
| Pharmacy fulfilment of e-prescriptions, payouts, SMS reminders | ⬜ | Later modules / providers |

## Module 07 — Labs & Medical Records (with M18 laboratory dashboard)
| Feature | Status | Notes |
|---|---|---|
| Lab search, profile, catalogue, imaging and home collection | ✅ | Verified labs only |
| Slot booking with payment, preparation and consent | ✅ | Idempotent; no over-booking |
| Prescription required for scans; lab check before the test | ✅ | Rejection refunds in full |
| Free-test benefits with reserved places | ✅ | Only under a signed agreement; free MRI/CT stays off |
| Tracking, report viewer, results history and trends | ✅ | Range flags |
| Medical vault, uploads, doctor sharing, consent history | ✅ | Encrypted; every view logged |
| Lab dashboard: today, check-in, home visits, results release, catalogue, slots, calendar, settlements, analytics | ✅ | |
| Equipment capacity | 🟡 | Slot capacity plus marketplace equipment listings |
| Cloud file storage, malware scan, doctor-ordered tests, reminders | ⬜ | Storage adapter ready (`STORAGE_PROVIDER`) |

## Module 28 — Support, Safety & Security (with M26 support desk)
| Feature | Status | Notes |
|---|---|---|
| Help centre, emergency directory | ✅ | 112/108 on every support page |
| Support requests, live chat, grievances | ✅ | Encrypted; deadlines and overdue flags; live updates |
| Support desk for agents | ✅ | Queue, filters, assign, reply, resolve |
| Privacy dashboard, data export, account deletion | ✅ | 14-day cooling-off; legal records kept de-identified |
| Two-factor sign-in with backup codes | ✅ | Password and mobile-code sign-in |
| Device sessions | ✅ | Built in Phase 1 |
| Email when export is ready; nightly deletion job; named Grievance Officer | ⬜ | Need email provider, worker and appointment |

## Modules 02, 03 and 04 — account set-up, family and printed cards, member dashboard
| Feature | Status | Notes |
|---|---|---|
| Splash, walkthrough, profile, address, family, notification set-up | ✅ | Each step also opens from Settings |
| Language selection | 🟡 | English, Hindi and Marathi on onboarding screens only |
| Email verification, account recovery, passkeys | ✅ | Email and SMS in test mode |
| Identity verification | 🟡 | Last 4 characters only; waits for a licensed partner |
| Family members and family cards | ✅ | Seats per plan, shared limits, masked names at partners |
| Printed card delivery, tracking, replacement | ✅ | Test courier; admin moves each step |
| Health and spending summaries, calendar (.ics), activity, recommendations | ✅ | No result interpretation; no paid placements |
| Saved services, partner directory, quick actions, help, settings, accessibility | ✅ | |
| Account deactivation | ✅ | Blocked while visits or bookings are open; sign-in reactivates |
| Gifting, corporate activation, membership GST invoice and refunds | ⬜ | Next |

## Module 26 — Super Admin
| Feature | Status | Notes |
|---|---|---|
| Executive dashboard and platform analytics | ✅ | 30-day and 12-month views; charts have table views |
| Members: search, account page, disable / enable / sign out | ✅ | No health data; every view audited; reasons required |
| Staff roles and permission matrix | ✅ | Super admin only; 2FA required for admin roles; last super admin protected |
| Hospitals, labs, doctors: licences, suspend / reinstate | ✅ | Reinstating re-checks licences |
| Appointments, orders, payments oversight | ✅ / 🟡 | Orders cover memberships only until HNWmart |
| Fraud monitoring | ✅ | Six rule-based signals; never automatic blocks |
| Compliance | ✅ | Credentials, licences, grievance deadlines, deletions, tele training |
| Financial partners, kiosks | ⬜ | With their modules |

## Module 01 — Public Website
| Feature | Status | Notes |
|---|---|---|
| About, how it works, health and wealth solutions, partner categories, HNWmart preview | ✅ | Unbuilt services are labelled "coming soon" |
| Membership benefits and comparison | ✅ | From the database; prices indicative |
| Hospital, doctor and diagnostic networks | ✅ | Verified partners only, public fields |
| News & blog, success stories, events, careers | ✅ | Admin-managed; stories need consent or an illustrative label |
| Event registration and job applications | ✅ | Capacity enforced under a lock |
| Contact and corporate enquiries, admin inbox | ✅ | Encrypted, audited, deleted after a year |
| Gift a card | 🟡 | Notify-me form until gifting is built |
| Legal & privacy | 🟡 | Draft for legal review |

## Modules 16 and 17 — Hospital and doctor practice tools
| Feature | Status | Notes |
|---|---|---|
| Hospital profile | ✅ | Contact and description; licence fields locked |
| Staff & permissions | ✅ | Role matrix, last owner kept, locked against races |
| Patient access log | ✅ | Booking references only, no patient names |
| Billing statement | ✅ | From the ledger, CSV download |
| Doctor verification, profile, calendar, analytics | ✅ | No prescribing or referral metrics |
| Doctor test orders | ✅ | Treating doctor, 7-day window, any lab, encrypted |
| Hospital overview, admission requests, analytics | 🟡 | Partly covered by marketplace screens |
| Video consultation | 🟡 | Test stand-in until a video provider is chosen |

## Modules 08 and 19 — Pharmacy and pharmacy dashboard
| Feature | Status | Notes |
|---|---|---|
| Medicine search, details, brand comparison | ✅ | Fictional sample catalogue of 43 medicines |
| Pharmacies near you, store pages | ✅ | Verified pharmacies only; delivery area by PIN code |
| Prescriptions: HNW e-prescription or upload from any doctor | ✅ | Encrypted; consent; file views logged |
| Cart, checkout, test-mode payment | ✅ | One pharmacy per order; free delivery by default |
| Pharmacist prescription check | ✅ | Registered pharmacist only, with attestation |
| Orders, packing, delivery assignment, code hand-over | ✅ | Pharmacy's own rider; paid out after hand-over |
| Catalogue, batch inventory, recalls, offers | ✅ | FEFO, 30-day shelf rule, MRP cap |
| Returns, refill reminders, ask a pharmacist | ✅ | 7-day returns; in-app reminders |
| Reports and Schedule H1 register | ✅ | Admins only; viewing logged |
| Admin pharmacies, commission, settings, medicine catalogue | ✅ | Commission editable with a reason |
| Delivery-rider app, SMS hand-over code, real payment split | ⏳ | Waiting on Razorpay and SMS provider |

## Modules 10 and 21 — HNWmart and seller dashboard
| Feature | Status | Notes |
|---|---|---|
| Home, categories, search, listings, organic/nutrition/fitness stores | ✅ | 20 fictional sellers, 200 products; filters in the URL |
| Product details, seller storefront, comparison, reviews, wishlist | ✅ | Reviews only from buyers who received the item |
| Multi-seller cart, coupons, checkout, test-mode payment | ✅ | One payment, one parcel per seller; idempotent; stock race-safe |
| Tracking, orders, cancel, returns, payments, help | ✅ | Free cancel until shipped; refunds booked in the ledger |
| Subscribe & save, recommendations | ✅ | Reminders only, never auto-charge; shopping signals only |
| Seller catalogue, photos, inventory, orders, shipping, returns | ✅ | Health-claim and prohibited-product checks; FSSAI for food |
| Seller promotions, payouts, analytics, reviews, settings | ✅ | Commission + GST + TCS + TDS shown per order |
| Admin sellers, commission, moderation, HNW coupons, orders | ✅ | Commission editable with a reason; settle-due button |
| Bank payouts, payment split, courier integration, scheduled settlement | ⏳ | Waiting on Razorpay Route and a courier partner |

## Module 11 — Referral & cashback (with admin Rewards and Campaigns, M26)
| Feature | Status | Notes |
|---|---|---|
| Referral code, invite link, WhatsApp/SMS/email sharing, sign-up with a code | ✅ | Single level only; code looked up on sign-up; a bad code never blocks sign-up |
| People invited, sign-up-to-reward status, qualified referrals | ✅ | Short names only; qualifies only after the friend buys a paid membership |
| Campaigns with budget, per-member cap, dates and full terms | ✅ | Referral bonus, HNWmart cashback, cashback unlocked by referrals; budget left always shown |
| Cashback products, progress meter, reward calculation | ✅ | Every reward stores how it was worked out |
| Rewards balance, history, withdrawals to bank or UPI, payout details | ✅ | Withdrawal only; not a wallet; test-mode payouts |
| Disputes | ✅ | Admin can resolve with a positive or negative adjustment |
| Admin withdrawals, held referrals, disputes, reward lines, process due | ✅ | Payout destination shown only on request and logged |
| Admin campaigns: draft, launch checks, pause, end, budget increase | ✅ | Live terms locked; one referral bonus at a time |
| Fraud signals: referral bursts and shared payout accounts | ✅ | Bursts are held for a person to check |
| Scheduled release, real bank payouts, TDS (194R) | ⏳ | Button today; Razorpay payouts and CA confirmation needed |

## Module 23 — Corporate dashboard (with gift memberships, M03, and admin Corporates, M26)
| Feature | Status | Notes |
|---|---|---|
| Company registration and verification | ✅ | Business and GST registration required before buying |
| Employee roster: add one, paste a list, mark as left | ✅ | Up to 500 per paste; duplicates skipped with a reason |
| Bulk purchase with quote, test-mode payment and GST invoice | ✅ | Volume discounts indicative; CGST/SGST or IGST by state |
| Card allocation: assign, new code, take back | ✅ | One card per employee; codes shown once, stored hashed |
| Corporate gifting | ✅ | Recipient phone encrypted and masked |
| Benefit utilisation and HR reports | ✅ | Totals only; groups under 5 hidden; HR report logged; CSV download |
| Member gift memberships and gift redemption | ✅ | Up to 5; verified mobile |
| Corporate activation with employer acknowledgement | ✅ | Active members can't activate a second membership |
| Admin companies, voucher orders, withdraw a voucher, expire overdue | ✅ | `corporates.manage` |
| Refunds of unused vouchers, emailing codes | ⏳ | Not built; email provider |

## Modules 09 and 20 — Blood bank and blood centre dashboard (with admin Blood banks, M26)
| Feature | Status | Notes |
|---|---|---|
| Directory and live availability search | ✅ | Verified, licensed centres only; compatible groups by component |
| Blood request with requisition details and tracking | ✅ | Encrypted patient details; not guaranteed; max 3 open per member |
| Anonymous donor alerts and "patients near you" | ✅ | Up to 25 eligible donors per request; families never see donors |
| Donor registration, eligibility screening, booking and drives | ✅ | National eligibility rules; screening valid 30 days |
| Donation history, certificate and badges | ✅ | Badges carry no rewards |
| Centre: requests (accept/decline/issue), inventory, expiry, discards | ✅ | Earliest-expiry-first reservation with row locks |
| Centre: calendar, walk-ins, donation recording, testing records | ✅ | Quarantine until tests clear; reactive results confidential |
| Centre: drives with camp approval reference; licensing and profile | ✅ | Publishing needs a verified centre |
| Admin blood banks, suspend/reinstate, expiry sweep | ✅ | |
| SMS donor alerts, e-RaktKosh link, scheduled expiry | ⏳ | SMS provider; optional national integration; worker |

## Modules 14 and 24 — BSquare children's health and school dashboard (with admin Schools & safeguarding, M26)
| Feature | Status | Notes |
|---|---|---|
| Child registration with per-purpose parental consent | ✅ | Verified mobile; under 18; consent wording versioned |
| Child card with rotating QR, health dashboard, printable report and data export | ✅ | |
| Growth entries and charts; percentiles from professionals only | ✅ | No reference curves or automated labels |
| Screening results released by verified clinicians | ✅ | Plain-language outcomes; never a diagnosis |
| Milestone checklist, wellness log, nutrition, activities, guidance, safety | ✅ | No scores; age guidance from WHO and IAP |
| School invitations, linking, calendar and notices | ✅ | Invite tied to the guardian's mobile fingerprint |
| Share codes for experts and the child's access log | ✅ | 48 hours; verified professionals only |
| School: students, consent by class, camps, attendance, aggregate reports, notices, profile | ✅ | Totals only; groups under 5 hidden |
| Provider: accept camps, record and release screenings | ✅ | Verified clinicians; present children with consent only |
| Safeguarding: parent, school and admin flows | ✅ | Encrypted; POCSO referral before closing |
| SMS invitations, camera QR scanner, scheduled expiry | ⏳ | SMS provider; device camera; worker |

## Modules 13 and 15 — Fitness & lifestyle and Community (with admin moderation and wellness challenges)
| Feature | Status | Notes |
|---|---|---|
| Fitness readiness check (PAR-Q style) and conservative weekly plan | ✅ | Any "yes" keeps the plan light until a doctor agrees; adults only |
| Workouts, weigh-ins with Asian BMI cut-offs and waist flag, sleep | ✅ | WHO 150-minute goal; vigorous minutes count double |
| Safe weight goals | ✅ | At most 1 kg a week; never below BMI 18.5 |
| Nutrition check, meal ideas by diet, dietitian routes | ✅ | General guidance only; dietitians reached through doctors and hospital OPDs |
| Mood check-ins, PHQ-4 self-check with crisis help, guided breathing | ✅ | Encrypted, private to the member; Tele-MANAS 14416 and 112 shown |
| Wearables (test device) with consent, sync and delete | ✅ | Real providers wait for approved integrations |
| Challenges (badges only) and admin challenge management | ✅ | No cash, prizes or leaderboards |
| Retreats and hotels | 🟡 | Sample offers, register interest only; no partner agreements yet |
| Groups, posts, replies, helpful, anonymous posting | ✅ | Contact details and medicine selling blocked |
| Reports, auto-hide and moderation queue | ✅ | 3 reports or 1 self-harm report hides a post |
| Event and health-camp registration with QR tickets | ✅ | Shares capacity with website sign-ups; cancel frees the seat |
| Volunteering | ✅ | Clinical roles wait for a verified registration |
| CSR and adoption information | ✅ | Adoption is information only (CARA); no matching |
| Safety reports | ✅ | Encrypted; anonymous option; child-safety closure needs a recorded referral |
| Real wearable integrations, travel partners, ticket scanning at events | ⏳ | Partner approvals; device camera |

## Modules 12 and 22 — Wealth & finance and the financial partner dashboard (with admin Financial partners)
| Feature | Status | Notes |
|---|---|---|
| Financial profile, indicative eligibility, calculators (EMI, SIP, FD, life cover) | ✅ | Illustrations only; no credit check by HNW |
| Loan, card, insurance, savings and advisory marketplace | ✅ | Only verified, licensed partners; every product reviewed by HNW |
| Applications with consent, documents, KYC, offers (key fact statement), acceptance, disbursal / issue | ✅ | Partner does KYC, underwriting and disbursal under its own licence |
| Insurance proposals with optional health declaration | ✅ | Goes only to the chosen insurer; never medical records |
| Policy vault, renewals, claims with a 30-day decision flag | ✅ | Members can add policies they already hold |
| Callback requests (consented leads), adviser sessions | ✅ | Leads expire in 30 days; contact wiped on close |
| Savings goals and transactions | ✅ | HNW holds no money; no wallet |
| Partner portal: products, leads, queues, policies, claims, analytics | ✅ | Every application view is logged |
| Admin partner list and product review | ✅ | Refuses incomplete disclosures and "guaranteed return" claims |
| Bureau, eKYC, e-sign, account aggregator, payouts to HNW | ⏳ | Partner integrations and commercial agreements needed |
| ₹1 crore HNWmart insurance incentive | ⛔ | Disabled until a licensed insurer approves it |

## Module 25 — Health kiosks (with admin Kiosks)
| Feature | Status | Notes |
|---|---|---|
| Operator set-up: kiosks, devices, calibration certificates | ✅ | HNW approves each kiosk before it goes live |
| Daily device checks; out-of-service and calibration gating | ✅ | Readings only from devices that passed today's check |
| Card scan with recorded consent and adult check | ✅ | Active, non-family cards only; no self-screening |
| BP, SpO₂, glucose, temperature, weight, height and BMI | ✅ | Screening ranges; never a diagnosis; clinician review needed |
| Doctor suggestion, urgent-reading emergency advice | ✅ | General specialty only; member decides; urgent needs advice before finishing |
| Membership sale with one-time activation code | ✅ | Card or UPI through the gateway; no cash |
| Earnings, payouts with TDS, maintenance tickets | ✅ | Flat fee per visit, commission on sales; payouts recorded only |
| Member kiosk readings page | ✅ | Kiosk loses access 12 hours after the visit |
| Camera QR scanning, Bluetooth device link, bank payouts | ⏳ | Typed entry today; needs device and payout integrations |

## Last screens — hospital stays, calls, legal, languages, identity
| Feature | Status | Notes |
|---|---|---|
| Hospital map, planned admissions, discharge summaries, bills, insurance coordination | ✅ | Bed verified by the hospital before acceptance; never an emergency booking |
| Telemedicine audio and video calls; sharing vault files with the doctor | ✅ | Browser-to-browser WebRTC; a TURN relay is needed for strict mobile networks |
| Versioned legal documents with acceptance | ✅ | Drafts need a lawyer's review |
| Hindi and Marathi for menus, onboarding and member home | 🟡 | Other pages are English |
| Identity verification with admin review | ✅ | Sandbox decision in the demo; real partner needed |

## Module 27 — AI & IoT
| Feature | Status | Notes |
|---|---|---|
| AI assistant and money basics chat | ✅ | Test-mode texts until `AI_PROVIDER=claude` and a key are set |
| Emergency and crisis safety check before any model call | ✅ | 112/108 and Tele-MANAS; never sent to the model |
| Health summary, wellness ideas, report explainer | ✅ | Separate consent; facts and plain-language words only, no diagnosis |
| Symptom guidance and doctor matching | ✅ | Fixed rules; suggests a kind of doctor and who is online |
| Product discovery | ✅ | HNWmart search; never uses health data |
| Wearables: device tokens, readings, alerts | ✅ | Tokens hashed; readings encrypted; urgent alerts point to 112/108 |
| AI log, consents and deletion | ✅ | Text kept only if the member chooses |
| Google Fit, Apple Health, Bluetooth devices | ⏳ | Need partner apps and reviews |

## Modules 01–28
All 469 tracked screens are implemented (`screen-inventory.md`). Items marked ⏳ above need outside accounts or partner integrations.

## Sales partners, QR scanning and design refresh
| Feature | Status |
|---|---|
| Sales partner application, approval, code, link and QR | Working (sample data) |
| Commission on card sales with hold, TDS payout, reversal, ledger | Working; payouts recorded in test mode |
| Partner code at checkout, renewal and upgrade | Working |
| Gift and corporate card sales credited to partners | Not built |
| Camera QR scanning at card desks and kiosks | Working in browsers with camera access; manual entry kept |
| Apple-style design refresh and mobile tab bar | Done across shared components |
