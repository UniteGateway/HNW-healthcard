# Workflows

## Provider onboarding
Register org (DRAFT) → upload mandatory licences → OWNER submits (PENDING) → HNW admin verifies each credential against the issuing register → approves org (VERIFIED; blocked while any mandatory licence is unverified) → provider creates listing (DRAFT) → adds listing documents, availability and pricing → submits (PENDING_REVIEW) → admin approves (ACTIVE; blocked unless org, listing documents and professional are all compliance-ready). Admins can suspend at any time; expired credentials automatically fail checks.

## Booking lifecycle
```
REQUESTED ──approve──▶ CONTRACT_PENDING ──both sign──▶ PAYMENT_PENDING ──advance paid──▶ CONFIRMED
   │                         │                              │                (bed pool) ▶ AWAITING_ADMISSION_CONFIRMATION ──hospital re-verifies + confirms──▶ CONFIRMED
   ├─reject──▶ REJECTED      └──────── cancel / expire ─────┴──▶ CANCELLED / EXPIRED
CONFIRMED ──start (≤24 h before)──▶ IN_PROGRESS ──complete──▶ COMPLETED ──settle──▶ SETTLED
```
* **Request:** the requester picks a window, sees a live quote and eligibility notices, enters patient details if needed (encrypted), and must acknowledge the notices. Compliance checklist items are generated from the resource kind, the requester type and the urgency.
* **Approve:** provider ADMIN. Locks the resource row, re-evaluates SYSTEM checks (licences, professional credentials, bed verification), and requires every REQUESTER and PROVIDER attestation. Checks that open windows cover the period, that it doesn't overlap a blocked window, and that capacity minus holds ≥ quantity. Then generates the service agreement.
* **Agreement:** eight sections (scope, parties' responsibilities, clinical governance, fees, cancellation, liability, data protection, no guarantee of emergency availability) plus the attestations. Hashed (SHA-256); both parties accept.
* **Payment:** advance % after both signatures. The balance is due before settlement, and settlement is blocked while a balance is unpaid. Idempotency keys prevent duplicate charges; a failed payment leaves the status unchanged.
* **Completion:** issues a GST tax invoice from the provider. A receipt is issued for each payment.
* **Settlement:** admin action. Commission = gross × fee bps, plus 18% GST on the commission. Net goes to the provider payout, and a commission invoice is issued. Blocked while a dispute is open.
* **Expiry:** REQUESTED after 48 h, and CONTRACT_PENDING or PAYMENT_PENDING after 24 h, expire and release capacity. An advance that was already paid is refunded.

## Hospital bed admission (B2B transfer or B2C)
Hospital STAFF updates the census → requester asks for a bed (EMERGENCY allowed, with an explicit no-guarantee notice and 112/108 guidance) → hospital **verifies a physical bed** (valid 2 h) → approve → agreement → advance → AWAITING_ADMISSION_CONFIRMATION → hospital re-verifies if stale and **confirms admission** → CONFIRMED.

## Hospital OPD appointment
1. The member searches hospitals by city and specialty and picks an open slot. Member-reserved slots need a live OPD benefit backed by an active agreement with that hospital.
2. Booking takes the slot's capacity in one conditional update and, if a benefit is used, records a benefit use while the card is locked. The member gets a check-in QR.
3. The member may reschedule twice, at least 2 hours ahead, within the same department; each time the QR changes. Cancelling 2 or more hours ahead returns the benefit; later, it stays used.
4. The front desk scans the QR (or checks in from the queue) between 60 minutes before and 30 minutes after the slot. After 30 minutes it can mark a no-show.
5. The treating doctor calls the patient in, writes the encrypted summary and, if needed, a specialist referral. The member sees both in the app.
6. If the hospital cancels a session, every booking is cancelled, benefits are returned and patients are notified.

## Telemedicine consultation
1. The member picks a doctor by live status, specialty and mode; Offline doctors can't be requested, and red-flag symptoms are refused with 112/108 guidance unless the member confirms it is not an emergency.
2. The request records consent, encrypts patient details (a guardian is required under 18), charges the fee through the payment adapter or uses a teleconsultation benefit, and joins the doctor's queue (at most 10 waiting).
3. Unserved requests close automatically: instant after 30 minutes, scheduled 30 minutes after their time, second opinions after 48 hours. Cancelled, expired and declined requests are refunded and any benefit returned.
4. The doctor starts one call at a time (status becomes Busy), can chat and read reports the member shared, ends the call, and writes notes; saving the notes completes the consultation and settles the fee to the doctor's organisation.
5. An e-prescription can be issued during the consultation or up to 24 hours after. List O medicines are allowed in any mode, List A only by video or on follow-up, List B only on follow-up after an in-person visit; Schedule X and narcotic drugs are blocked; second opinions carry no prescription.
6. If the doctor sets a follow-up date, the member can book one free follow-up with the same doctor until 3 days after that date. The member can rate the consultation once.

## Cancellation & refunds
Requester cancellation: refund = paid × tier % by hours before start (per-listing policy: Flexible, Moderate or Strict). Provider cancellation: 100% refund, which counts against the provider's cancellation rate. Refunds post reversing ledger entries and issue a credit note.

## Disputes
Either party opens a dispute (reason, description, claimed amount) → settlement is put ON_HOLD → an admin takes ownership → resolves with NO_REFUND, REFUND_PARTIAL or REFUND_FULL (refund via the gateway and ledger, plus a credit note) → hold released → both parties notified. A refund after payout is refused; recovering it from the provider is handled outside the platform for now.

## Ratings
Only the requester can rate, after COMPLETED or SETTLED, on five dimensions. The provider ADMIN can post a public response (a later response replaces the earlier one). Org and resource averages are updated.

## Membership purchase and use
Registration (consent recorded) → mobile OTP verification → membership selection → checkout (idempotent order) → sandbox payment (ledger posted) → card activation → digital card with QR → partner scans QR → card verified (masked name, live benefits for that partner) → benefit use recorded (row lock, limit check, audit, member notified).

Renewal opens 30 days before expiry and extends from the current end date. An upgrade credits the unused part of the current term.

## Benefit availability
A benefit is shown to a member only if HNW provides it itself, or an ACTIVE agreement is in force today and covers the member's city. Agreements without a signed, verified partner cannot be activated.

## Diagnostics booking
1. The member chooses tests at a verified lab. Scans (MRI, CT, X-ray, mammography) need a prescription: an HNW e-prescription code or a prescription in the member's vault. Scans can't be mixed with other tests or done at home.
2. They pick a visit type and slot, enter patient details (a guardian under 18; an address for home collection), read the preparation, consent, and pay through the payment adapter or use a free-test benefit that a signed agreement supports.
3. The lab checks the prescription. Rejecting it cancels the booking, refunds in full and returns the benefit.
4. The lab marks the sample collected (or scan done) within 2 hours of the slot, moves it to processing, enters results against reference ranges, names the verifier and may attach a signed file.
5. Releasing the report notifies the member, saves a record to their vault and settles the payment (10% fee plus GST on the fee) to the lab.
6. The member views results, trends and history, and may share records with a doctor for up to 90 days; every view is logged in their consent history.

## Support request and grievance
Member raises a request, chat or grievance → deadlines are set by kind → an agent assigns it and replies (first response recorded) → the member may reply, which reopens a resolved request → the agent resolves with a note → the member closes it or it stays resolved, and may rate it once. Grievances must be acknowledged within 48 hours and resolved within 30 days; overdue items are flagged.

## Data export and account deletion
Export: member asks → a JSON file of everything held is generated, encrypted at rest → downloadable for 7 days. Deletion: member types DELETE → 14 days to cancel → when due, an administrator processes it (nightly job in production) → vault, shares, sessions and optional consents removed, account anonymised; payment, tax and clinical records kept without the name.

## Two-factor sign-in
Member scans a QR code → confirms a code → receives 8 backup codes, other devices signed out. At sign-in, password or mobile code → challenge (no session) → authenticator or backup code → session.

## Account set-up and family cards
Sign up → splash → language → walkthrough → your details → address (encrypted) → family (adults confirm agreement) → notifications → home. With Gold or Platinum: Family cards → issue a card per seat → the family member shows its QR → the partner sees a masked name and only family benefits, counted against the main plan's limits.

## Printed card
Request (choose an address) → Requested → Printed → With the courier (tracking number) → Delivered; the member is notified at each step. After delivery: replacement for lost, stolen, damaged or a name change (3 a year); lost or stolen blocks the old QR at once.

## Recovery and passkeys
Forgot password → email link (30 min) or mobile code → new password → every device signed out. Settings → Passkeys → add with fingerprint, face or screen lock → "Sign in with a passkey" on the sign-in page, no password needed.

## Admin account actions
Find the account in Members → open it (audited) → Disable, Enable or Sign out everywhere with a written reason → the member is signed out and, when disabled, their cards stop working. Role changes are made by a super administrator from the same page or Staff & permissions.

## Fraud review
A rule crosses its threshold → the signal appears under Fraud monitoring → a staff member checks it and records an outcome with a note → it moves to Reviewed until newer activity reopens it. Signals never block an account by themselves.

## Deactivation
Settings → Deactivate → open items listed must be finished → password → signed out everywhere, cards stop working, only security notices → signing in again reactivates.

## Website enquiry
Visitor fills a form and agrees to the privacy notice → reference HNW-EN-… shown → support agent opens it from Website enquiries (audited), takes it, replies by email and closes it with a note → deleted after a year. Event registrations reserve a seat; jobs collect a CV link.

## Website content
Admin writes a draft → publishes → it appears on the site at a fixed address → unpublish or archive at any time. Events can't be published after they start.

## Doctor test order
Consultation (tele or OPD) → treating doctor orders tests within 7 days (scans need a reason) → member notified → member books any lab with the HNW-TO code → lab sees the order details → order valid 30 days, cancellable by the doctor.

## Hospital staff
Owner or admin adds an existing HNW user by email with a role → role changes and removals are audited and notified → at least one owner always remains.

## Pharmacy order
Search → add from one pharmacy → (prescription medicines) attach an HNW e-prescription or an uploaded prescription and consent → test-mode payment; stock reserved FEFO → pharmacist approves (or declines: full refund, stock back) → pharmacy accepts → packs → assigns its delivery person or marks ready for pickup; member gets a 4-digit code → hand-over with the code → ledger pays the pharmacy net of commission and GST. Member can cancel until packed; returns within 7 days.

## Pharmacy onboarding
Any licensed pharmacy registers from the partner portal → uploads drug licence and GST → adds its pharmacist (linked to their HNW account) with council registration → HNW verifies → pharmacy adds medicines from the master catalogue, sets prices and receives stock by batch.

## HNWmart order
Browse or search → add items from one or more sellers (optionally subscribe & save) → apply one coupon → choose an address → one test-mode payment → stock reserved and one order per seller created in a single transaction (any failure refunds) → seller accepts → packs → ships with courier and tracking number → delivered (seller confirms from the courier record, or the member confirms receipt) → return window → HNW settles: ledger pays the seller net of commission, GST on commission, TCS and TDS. Member can cancel free until shipped; returns follow the product's window, and approved returns refund the member and reduce the seller's payout.

## HNWmart seller onboarding
Register as an HNWmart seller from the partner portal → upload business registration and GST (and FSSAI for food) → HNW verifies → set store profile, dispatch time and shipping states → add products (claims checked) with photos and stock → create coupons → fulfil orders → payouts after the return window.

## Corporate membership
Company registers and is verified (business and GST registration) → HR adds employees → buys cards (quote, test-mode payment, GST invoice; vouchers AVAILABLE) → assigns one to an employee (code shown once) or gifts one → employee signs up, enters the code, acknowledges what the employer sees and activates → ACTIVE membership showing the sponsor; the company sees totals only. An employee marked as left frees an unused card. Unused vouchers expire after 12 months (admin button or page load today).

## Gift membership
Member with a verified mobile buys up to 5 gifts → sends one with a message (recipient phone encrypted) → recipient redeems the code → membership active. The sender can issue a new code or take a gift back before it's used.

## Referral reward
Member opens Rewards (code created) → shares the invite link → friend signs up with the code (JOINED; HELD if the code had a burst) → friend buys a paid membership → referral QUALIFIED and, while a referral campaign has budget, bonuses for both are added as PENDING → after the hold (14 days by default) the reward is released to AVAILABLE and booked in the ledger → member withdraws to UPI or bank → administrator sends it through the payout adapter (or rejects it with a reason, returning the amount).

## Cashback
HNWmart order delivered during a cashback campaign → cashback worked out on eligible items after coupons and refunds, limited by the member's cap and the budget → PENDING until the order's return window ends (waits while a return is open) → released, reduced or reversed to match returns. Referral-unlock: member joins (cap reserved) → orders in the window earn cashback that stays PENDING → if enough friends qualify by the deadline the target is MET and cashback releases; otherwise it is reversed and the reservation returns to the budget.

## BSquare school screening
School registers and is verified → adds students with a guardian's mobile → parent with that mobile links the child and consents to screening → school requests a camp from a verified provider in its city → provider accepts → on the day the school marks attendance (present only with consent) → a verified clinician records each check as a draft → release sends results to parents and adds camp measurements to growth → the school sees totals only.

## BSquare expert sharing
Parent consents to expert sharing → creates a one-time code → a verified professional opens it within 48 hours → the parent is notified and sees the access on the privacy page; the code can be cancelled at any time.

## Blood request
Member (or hospital staff) finds compatible stock → sends a request with requisition details (encrypted), optionally alerting nearby donors → centre accepts (compatible units reserved, same group and earliest expiry first) or declines with a reason → family brings the signed form and sample → centre cross-matches and marks ISSUED. Requests can be cancelled (units released) and expire a day after their needed-by time.

## Blood donation
Member registers as a donor (consent) → answers screening questions (guidance, valid 30 days) → books a centre slot or a drive → centre checks the donor on the day and records DONATED (bag in quarantine), DEFERRED or NO_SHOW (walk-ins are added from the Donors page) → centre records grouping and infection tests → clear: units AVAILABLE and the donor's group confirmed; reactive: units discarded, donor deferred and asked privately to contact the centre.

## Wellness assessment
Member answers the readiness questions → any "yes" keeps the plan light and points to a doctor → height and weight give BMI (Asian cut-offs) → a weekly plan builds towards 150 active minutes → workouts, weigh-ins and sleep feed the dashboard and challenges.

## Community post and moderation
Member writes a post → contact details and selling are blocked, crisis words show help → post goes live → three reports (or one self-harm report) hide it → a moderator keeps or removes it with a note → the author is told the reason.

## Event ticket
Member registers for a published event → the same per-event lock and capacity as website sign-ups → a ticket with a QR code → cancelling before the start frees the place.

## Health kiosk visit
Operator does the morning device checks → scans the member's card, reads the consent aloud and confirms they're an adult → takes readings on checked devices → reviews the results with the member (screening, not diagnosis) → suggests a kind of doctor if something is outside range (urgent readings need emergency advice recorded) → finishes the visit → the member gets the readings and suggestion in the app and can mark it as seen or not needed; the kiosk loses access after 12 hours.

## Kiosk membership sale
Operator reads the plan and price → buyer pays by card or UPI through the gateway → HNW issues a one-time activation code → buyer activates it under Membership → Redeem a gift membership → the operator's commission is posted to the ledger and paid out with TDS.

## Loan or card application
Member checks indicative eligibility → applies to one partner with consent → uploads documents → partner reviews documents and KYC (verify, ask for more, or reject) → partner offers within its published rate range, with fees and a key fact statement (valid 7 days) or declines with a reason → member accepts or declines → partner records the disbursal or card issue with a reference → the member sees it in Transactions, with a 3-day cooling-off for loans.

## Insurance proposal and claim
Member picks a sum insured and optionally shares a health declaration with the insurer → insurer verifies, quotes and issues the policy → the policy appears in the vault with renewal reminders → the member reports a claim → the insurer asks for documents, reviews and decides (flagged after 30 days) → a settled claim appears in Transactions.

## Financial product review
Partner drafts a product with its disclosures → submits it → HNW checks the partner's verification and licences and the disclosures → approves (live), sends back or pauses with a note → editing a live product sends it back for review.
