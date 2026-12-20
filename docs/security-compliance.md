# Security, privacy & compliance

> This is engineering design, not legal advice. The applicable laws include the DPDP Act 2023, the Clinical Establishments Act and state rules, the Telemedicine Practice Guidelines, AERB and PC-PNDT rules, NMC regulations, GST, and the RBI payment-aggregator guidelines. Have them reviewed by qualified counsel before launch.

## Implemented
| Control | Implementation |
|---|---|
| Authentication | bcrypt (cost 10) passwords; JWT in an httpOnly, SameSite=Lax cookie (Secure in production) or a Bearer token; server-side `Session` table so logout and revocation take effect immediately; device session list |
| Authorisation | Global `AuthGuard` (deny by default; `@Public()` opt-out); platform roles; per-org roles via `requireOrgRole`; non-members get 404s |
| Data isolation | Every org query is scoped by `orgId`; booking access is limited to the two parties plus support (support gets no patient data) |
| Patient data | AES-256-GCM (`PHI_ENCRYPTION_KEY`), decrypted only for parties to the booking. Every read writes an `AuditEvent` (`patient_info.read`). Never used in analytics, notifications or socket payloads. Collected only when the resource kind needs it, and only with the requester's acknowledgement. |
| Consent | Registration cannot be submitted without ticking the DPDP consent box (UI gate; **the consent is not yet stored as a consent record** — see gaps). Booking requests require explicit, server-validated acknowledgement of the clinical notices. |
| Audit | Append-only `AuditEvent` for registration, credentials, reviews, listing changes, approvals, contract acceptance, payments, refunds, settlements and disputes; IPs stored as hashes |
| Input validation | Zod on every body; Prisma parameterised queries |
| Rate limiting | 300 req/min per IP globally; 10/min on auth endpoints |
| Headers | `helmet` on the API; CSP-adjacent headers, frame denial and referrer policy on the web app |
| Concurrency & integrity | Row locks on approval; balanced-ledger assertion; idempotency keys for payments; gap-free invoice numbering |
| Clinical safety | Credential gates, governance checklist, hospital bed verification, B2C eligibility, no-guarantee notices (see `product-requirements.md`) |
| Financial | No stored-value wallet; funds held per booking and refunded or settled; regulated payment movement is left to a licensed aggregator |

* **Consent records** — append-only, versioned; required consents cannot be withdrawn in-app.
* **OTP** — codes stored as HMAC, 5-minute expiry, 5 attempts, 3 requests per 10 minutes; sign-in codes only to verified numbers with a uniform response; the sandbox SMS adapter is refused in production.
* **Membership QR** — random 192-bit token, not the card number; partners must be verified and party to an active agreement; they see a masked name only; every check and use is audit-logged.

* **OPD** — patient name, reason, consultation summary and referral reason are encrypted (AES-256-GCM). Only the treating doctor writes clinical notes; the patient, treating doctor and hospital STAFF can read them; support sees "restricted". Every view by anyone other than the patient is audit-logged. The check-in QR token is shown to the patient only, never returned to the hospital, and changes on each reschedule; a scan shows a masked name.

* **Telemedicine** — patient details, notes, chat, shared reports and prescriptions are encrypted. Only the patient and the consultation's doctor can read them; support sees "restricted"; other providers get 404/403; non-patient views are audit-logged. Consent is recorded per consultation; under-18 patients need a guardian; red-flag symptoms are routed to 112/108. Prescriptions follow the Telemedicine Practice Guidelines medicine lists by default, Schedule X/NDPS drugs are blocked, and doctor earnings never depend on prescribing or referrals. The sandbox video adapter is refused for any other `VIDEO_PROVIDER` value.

* **Labs & medical records** — patient details, prescriptions, results and vault notes are encrypted; files are encrypted at rest (AES-256-GCM) and accepted only when their bytes are a real PDF, PNG or JPEG, up to 5 MB, served with `no-store` and `nosniff`. Only the patient and the lab's staff can open a booking; support sees "restricted" and no report; other labs get 404. Every lab or doctor view of a record is written to an access log the member can see. Sharing needs explicit consent (a ConsentRecord), is limited to 90 days and can be revoked. Scans are never done without a checked prescription.

* **Support, privacy & security (Module 28)** — two-factor sign-in with an authenticator app (RFC 6238): the secret is encrypted, a used code can't be replayed, backup codes are hashed and single-use, no session is issued until the second step passes, and turning it on revokes other sessions. Support subjects and messages are encrypted; members see only their own requests; staff views are audited. Grievances follow the E-Commerce Rules timelines (acknowledge in 48 h, resolve in 30 days) and name a Grievance Officer (placeholder until appointed). DPDP rights: a privacy dashboard, a downloadable copy of all data (rate-limited, 7-day link, `no-store`), and account erasure after a 14-day cooling-off period that keeps only legally required payment, tax and clinical records, de-identified.

* **Member account (Modules 02–04)** — passkeys (WebAuthn) store only a public key, require user verification and use single-use challenges; a passkey counts as both sign-in factors. Password recovery by a 30-minute email link or a mobile code signs out every device and answers the same for unknown emails. Identity verification never accepts a full Aadhaar number (Aadhaar Act, 2016) and stores only the last four characters of any document. Addresses are encrypted; the admin card queue sees only city and PIN code. Adults are added to a family only after the manager confirms their agreement. A lost or stolen card's QR stops working at once. Deactivation signs out everywhere, stops the member's and family cards at partners and mutes all but security notices; deletion remains the separate 14-day process. Recommendations come only from the member's own account, say why they appear, and are never paid placements or medical advice.

### Super admin console (Module 26)
* One permission matrix in `packages/validation/src/admin.ts` is enforced on every `/admin/*` route and drives the menu.
* Role changes: super administrators only; not self; at least one super administrator always remains (advisory lock against simultaneous demotions); administrator roles require two-factor sign-in on the target; the account is signed out and notified.
* Account disable, enable and sign-out require a written reason and are audited; staff can be disabled only by a super administrator.
* Admin views of a member are audited (`admin.member.viewed`) and never include health records, clinical notes, results or patient details. Phone numbers are masked.
* Fraud signals never act on an account automatically; each review is recorded with a note.

## Gaps before production
* Real SMS and email providers for sign-in codes, verification and recovery (sandbox adapters today), and a licensed identity verification partner.
* Passkey challenges are held in memory; move them to Redis before running several API servers, and set `WEBAUTHN_RP_ID` to the live domain.
* Key management: move `PHI_ENCRYPTION_KEY` to KMS; build a key rotation and re-encryption job.
* Cloud object storage (the encrypted storage adapter currently writes to local disk) and malware scanning of uploads.
* Retention schedules, a scheduled nightly deletion job, a named Grievance Officer, and a breach-notification runbook.
* CSRF tokens for cookie-authenticated writes (currently mitigated by SameSite=Lax and JSON-only bodies).
* WAF, a central log pipeline with alerting, a backup/restore drill, and a penetration test.
* Redis-backed distributed rate limiting for multi-instance deployments.

## Public website
* Enquiry contact details and messages are encrypted at rest; staff see names only until opening an enquiry, which is audited. Enquiries are deleted after 365 days.
* Enquiry forms need explicit consent, have a honeypot field, and are limited to 5 submissions a minute per address. Messages that sound like emergencies show 112 / 108.
* Public network listings show verified partners only and never personal contact details of professionals.
* Website text is rendered as plain text (no HTML), so admin-entered content can't inject scripts.

## Practice tools
* Staff role changes run under a per-organisation advisory lock with the actor's role re-read inside it; self-changes are refused and the last owner can't be removed.
* The patient-access log lists booking references only, and only the organisation's own staff and HNW staff; patient-info reads are logged against the reader's side of the booking.
* Test orders are encrypted, can only be issued by the treating doctor with valid credentials, and name no lab, so they can't steer patients. Doctor analytics carry no prescribing, referral or test-order counts.

## Pharmacy
* Pharmacies go live only with a verified retail drug licence (Form 20/21), GST registration and a registered pharmacist (State Pharmacy Council) linked to their own account; lapsed documents stop new orders.
* Schedule H/H1/X need a prescription; Schedule X is never sold online. Only the registered pharmacist can approve, with an attestation; every decision is audited. The Schedule H1 register is kept automatically, visible to pharmacy admins only, and each view is logged.
* Prescriptions, delivery details, hand-over codes and pharmacist questions are encrypted. A pharmacy can open a prescription file only for an order that uses it (logged in its patient access log); HNW support sees order progress only.
* Members consent to share a prescription with the chosen pharmacy at checkout. Sale of medicines can be paused platform-wide by an HNW admin.
* Needs legal confirmation before launch: e-pharmacy rules in force at the time, prescription retention periods, and whether uploaded prescriptions from outside doctors need extra checks in each state.

## HNWmart
* Sellers go live only with verified business and GST registration; food and nutrition listings also need a verified FSSAI licence. Lapsed documents hide the seller's products.
* Every listing is checked for health claims (cure, treat, prevent disease, guaranteed results, weight-loss promises, "no side effects", replacing medicines) and for prohibited products (medicines, tobacco, alcohol, vapes). HNW can take a product down, which removes it from carts and blocks republishing until restored; every takedown is audited and the seller is told why.
* Delivery details are encrypted; a seller sees them only for its own orders, and HNW staff see city and order progress only. Seller order views are audited.
* Coupons publish who funds them, minimum order, end date and usage limits. Subscribe & save never charges automatically. Product recommendations use only HNWmart activity, never health records.
* GST TCS (section 52) and income-tax TDS (section 194-O) are withheld at settlement into separate liability accounts. Rates (0.5% and 0.1%) and filing must be confirmed by a chartered accountant before launch.
* Legal review before launch: Consumer Protection (E-Commerce) Rules 2020 seller disclosures, FSSAI labelling and e-commerce guidelines for food sellers, and return/refund policy wording.

## Referral & cashback
* Single level only: members are rewarded for people they invite directly, never for people those people invite. Joining is free and rewards are paid from HNW's campaign budget, never from the referred person's payment — this keeps the programme clear of the Prize Chits and Money Circulation Schemes (Banning) Act, 1978.
* A referral counts only after the referred person buys a paid membership. Self-referral and a shared mobile number are rejected; more than 10 sign-ups on one code in 24 hours are held for a person to check, and the fraud monitor flags bursts and payout accounts shared between members.
* Every campaign publishes its budget, cap per member, dates and full terms; a campaign can't launch without them, and live terms can't be changed. When the budget is used up, rewards stop and the page says so. Referral-unlock campaigns reserve each member's cap when they join, so a promised reward can't run out.
* Rewards are held until refunds and returns are no longer possible and reversed if they happen. The balance is withdrawal-only to the member's own bank account or UPI ID (needs a verified mobile) — not a stored-value wallet or prepaid instrument under RBI rules.
* Payout destinations are encrypted; members and staff see a masked label, and the full destination is shown to an administrator only on request and logged.
* Before real payouts: TDS on rewards (section 194R, or 194-H if treated as commission) and GST must be confirmed by a chartered accountant, and campaign wording reviewed under the Consumer Protection Act 2019 and the CCPA guidelines on misleading advertisements.

## Corporate memberships and gifts
* Employers see only that a card was activated and when it ends. They never see health records, appointments, prescriptions or results; usage reports are totals only and hide any group or month with fewer than 5 people, so no employee can be singled out (DPDP purpose limitation). The employee acknowledges this before activating, and opening the HR report is logged.
* Activation and gift codes are random, shown once, and stored only as a SHA-256 hash with the last 4 characters; re-issuing, recalling, redeeming or expiry invalidates them. Unknown, used and expired codes return the same answer, and checks are rate-limited, so codes can't be guessed or probed.
* Gift recipients' phone numbers are encrypted and shown masked. A company must have verified business and GST registration before it can buy.
* Vouchers are prepaid memberships for a fixed plan, not stored value: they can't be spent on anything else, transferred for cash or topped up. Money is held as a liability until activation and recognised as revenue on activation or expiry; GST timing and SAC 999799 need a chartered accountant's confirmation.

## BSquare children's health and schools
* Children's data is processed only with a parent or guardian's consent per purpose (profile, growth tracking, school screening, school notices, expert sharing), recorded with the wording version and withdrawable at any time (DPDP Act section 9 approach: verifiable parental consent, no tracking, profiling or targeted advertising of children).
* No disease prediction, risk scores or automated diagnosis. Percentiles are shown only when a professional entered them; milestone checklists have no score.
* Schools never see an individual child's results: attendance and totals only, with any group under 5 children hidden; each report view is logged. Invitations are tied to a one-way fingerprint of the guardian's mobile; only the last four digits are stored in clear.
* Screenings are recorded only by verified clinicians of the camp's provider, only for children marked present with screening consent; screening details are encrypted and released to parents. Other professionals need a parent's one-time share code (48 hours), and every access appears on the child's privacy page.
* Safeguarding concerns are encrypted and visible only to the school's admins and HNW administrators; sexual-abuse concerns can't be closed without a recorded referral to police or the SJPU (POCSO Act). Every page points to 112 and Childline 1098.
* Sellers, advertisers, insurers and financial partners never receive children's data.

## Blood bank
* Only centres with a verified blood centre licence (Form 28C/28E, Drugs and Cosmetics Rules) and bio-medical waste authorisation are listed or can accept requests; an expired licence hides the centre automatically.
* Blood is never sold through HNW (NBTC guidelines): centres show processing charges paid at the centre, no payment passes through HNW, and families are never asked for replacement donors. Donation is voluntary and unpaid; badges carry no money or discounts.
* Patient details on requests are encrypted and shown only to the requester and the blood centre; each view by the centre is logged, and support staff see neither patients nor the donors who offered to help. Donor alerts are anonymous.
* Donor screening answers and test results are encrypted. Results are visible only to the testing centre's staff (never support or HNW admins) and each view is logged. A reactive result discards the units, defers the donor and sends only a confidential "please contact the centre" notice.
* Donor registration records a BLOOD_DONOR consent; donors can switch off alerts at any time.

## Wellness and community
* Wellness tools are for adults; readiness answers, fitness numbers, nutrition answers, mood notes and PHQ-4 self-checks are encrypted and visible only to the member. Nothing is shared with employers, insurers or financial partners, and none of it is used for recommendations or advertising.
* The self-check is a screening aid, not a diagnosis. A self-harm answer always shows Tele-MANAS 14416 and 112, whatever the score.
* Wearable data is read only after the member ticks consent for the chosen data types (recorded as a WEARABLE_DATA consent); disconnecting can delete everything imported. Only a clearly labelled test device works until real integrations are approved.
* Community posts and replies can't contain phone numbers or emails, or buy or sell medicines; cure claims carry a reminder and enter the moderation queue. Anonymous posts show a stable nickname and never the author's name or ID. Three reports, or one self-harm report, hide a post until a moderator decides; removals notify the author with the reason.
* Safety reports are encrypted, seen only by support and admins (each list view is logged), can be anonymous with no link to the account, and child-safety reports can't be closed without a recorded referral to Childline 1098, the police or the Child Welfare Committee.
* Adoption pages give information and links to CARA, Childline and district units only; HNW never matches children or passes on their details.
* Account deletion removes wellness logs, devices, group memberships and volunteer sign-ups, and marks the person's posts and replies removed.

## Health kiosks
* Kiosk screening is a check, not a diagnosis; every result says so, and an urgent reading must have emergency advice recorded before the visit can finish. Suggestions name a kind of doctor, never a particular doctor or hospital, and operator earnings never depend on them.
* A visit needs the member's spoken consent (stored as a KIOSK_SCREENING consent record) and confirmation they are 18 or older; children are screened only through BSquare.
* Readings are encrypted. The kiosk sees them only during the visit and for 12 hours after, and each view is logged; after that only the member can see them. HNW admin and support never see readings.
* Readings can only come from a registered device that passed today's check and is within calibration.
* Membership buyers' phone numbers are masked to the operator; activation codes are shown once and stored only as a hash.
* Account deletion removes kiosk readings and suggestions and replaces the name on past visits.

## Wealth & finance
* HNW is a marketplace, not a lender, insurer, distributor or adviser, and never holds member money. Only partners with a verified RBI, IRDAI, SEBI or AMFI registration can publish, and every product is reviewed before it goes live; wording that promises guaranteed or risk-free returns is refused.
* Members share details with one partner at a time, with a recorded consent (FINANCE_SHARE) that withdrawing revokes. Applicant details, profiles, leads and adviser topics are encrypted; PAN is shown masked and only the last four Aadhaar digits are ever collected.
* Medical records are never shared with financial partners. For insurance, a short health declaration goes to the chosen insurer only if the member ticks the box; for medical loans only the hospital name and estimate.
* Partner views of applications and documents are written to the audit log; support staff see names only. Callback contact details are wiped when a lead closes or expires after 30 days.
* Account deletion removes the financial profile, goals, leads and self-added policies, and cancels open adviser sessions; records partners must keep by law stay with them.


## AI & IoT
* AI supports members and their doctors; it never diagnoses, prescribes or gives personal financial advice. Every answer carries that notice, and a filter removes any sentence that states a diagnosis, a medicine dose, a guaranteed return or an instruction to buy or sell an investment.
* A safety check runs before any model call: emergency and self-harm words are answered with 112/108 and Tele-MANAS (14416) and are never sent to the model.
* Health records, device readings and the financial profile are used only after the member switches each consent on; all three are off by default and can be switched off at any time. Product discovery never uses health data.
* The live model is off unless `AI_PROVIDER=claude` and a key are set; otherwise fixed test-mode texts are used. Summaries, symptom guidance, report explanations and doctor matching are fixed, reviewable rules, not model output.
* The AI log records what each feature used; question and answer text is kept (encrypted) only if the member chooses, and the member can delete it.
* Device tokens are shown once and stored only as a hash; a revoked device is refused at once. Readings are encrypted, flagged against adult screening ranges and never shown to HNW staff or partners. An urgent alert tells the member to call 112/108; dismissing one needs a reason.

## Sales partners
- Single-level commission only: income comes from a partner's own card sales, never from recruiting (no joining fee, no downline). Own-code purchases are refused.
- PAN is encrypted (only the last 4 characters are shown); bank or UPI details are encrypted and changing them sends a security notice. Admins see a masked hint only.
- Partners see buyers by initials; no contact details, health or membership data.
- Commission is held through the refund window and can be reversed; payouts deduct TDS under s.194H and post to the ledger.
- Account deletion suspends the partner and removes payout details; PAN and payout history are kept for tax records.
- Camera QR scanning runs in the browser; video frames are not uploaded. Every card check is audit-logged as before.
