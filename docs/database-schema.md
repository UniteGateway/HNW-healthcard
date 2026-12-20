# Database schema

Source of truth: `apps/api/prisma/schema.prisma`; migrations in `apps/api/prisma/migrations`.

## Identity & organisations
| Model | Purpose |
|---|---|
| `User` | Person. `platformRole`: MEMBER, SUPPORT_AGENT, PLATFORM_ADMIN, SUPER_ADMIN. bcrypt password hash. |
| `Session` | One row per login; JWT carries `sid`. Revoking a session invalidates its token immediately. |
| `Organization` | Provider or requester: HOSPITAL, DIAGNOSTIC_LAB, EQUIPMENT_OWNER, STAFFING_AGENCY, DOCTOR_PRACTICE, HNW. Has `verificationStatus`, GSTIN, location, `platformFeeBps`, and an aggregate rating. |
| `OrgMembership` | User ↔ org with role OWNER / ADMIN / STAFF / VIEWER (multi-org membership supported). |
| `Professional` | Clinician or allied professional belonging to an org; role, specialty, registration and verification status. |
| `Credential` | Licence, registration or accreditation, attached to an org, a professional or a resource. Has a status, expiry and reviewer. |

## Supply
| Model | Purpose |
|---|---|
| `Resource` | A listing: kind, vertical, capacity, attributes JSON (bed type, equipment class, OT class…), B2C flag, advance %, cancellation policy JSON, census, rating. |
| `PricingPlan` | Unit (HOUR, DAY, MONTH, PROCEDURE), rate in paise, minimum units, procedure name, GST rate. |
| `AvailabilityWindow` | OPEN or BLOCKED period, with an optional capacity override. |
| `CensusUpdate` | History of reported vacant beds. |

## Transactions
| Model | Purpose |
|---|---|
| `Booking` | Requester (org or member), provider org, resource, period, quantity, money snapshot, status, urgency, bed verification timestamps, cancellation data. |
| `BookingEvent` | Append-only timeline of every transition. |
| `BookingChecklistItem` | Compliance item: SYSTEM, REQUESTER or PROVIDER party; satisfied, reference, who and when. |
| `BookingPatientInfo` | Encrypted patient payload (AES-256-GCM ciphertext, IV, tag). |
| `Contract` | Generated agreement body JSON, SHA-256 hash, and each party's acceptance. |
| `Payment`, `Refund` | Gateway records with idempotency keys. |
| `Invoice`, `InvoiceLine` | RECEIPT, TAX_INVOICE, COMMISSION_INVOICE, CREDIT_NOTE; CGST/SGST/IGST split; SAC codes. |
| `Counter` | Gap-free numbering per series and financial year (`HNW/INV/2026-27/000001`). |
| `LedgerTransaction`, `LedgerEntry` | Double-entry ledger; every transaction balances (enforced in `LedgerService.post`). |
| `Settlement` | Gross, commission, GST on commission, net, status, payout reference. |
| `Rating`, `Dispute` | Post-completion quality; disputes hold settlement. |

## Platform
`AuditEvent` (actor, action, entity, org, metadata, hashed IP) and `Notification` (in-app).

## Ledger accounts
`ASSET:GATEWAY_CLEARING`, `LIABILITY:CUSTOMER_FUNDS_HELD`, `LIABILITY:PROVIDER_PAYABLE`, `LIABILITY:GST_OUTPUT_ON_COMMISSION`, `REVENUE:PLATFORM_COMMISSION`.

| Event | Debit | Credit |
|---|---|---|
| Collection | Gateway clearing | Customer funds held |
| Refund | Customer funds held | Gateway clearing |
| Settlement | Customer funds held | Provider payable (net) + commission revenue + GST output |
| Payout | Provider payable | Gateway clearing |

HNW never holds a member wallet balance. Funds held belong to a specific booking and are either refunded or settled.

## Membership, consent and OTP
* **MembershipPlan** — tier (unique), price, GST rate, duration, family seats, status ACTIVE / PROPOSED / RETIRED, `priceApproved`.
* **PartnerAgreement** — reference, partner org (nullable = not signed), category, cities, term, status DRAFT / ACTIVE / SUSPENDED / EXPIRED, settlement terms.
* **PlanBenefit** — per plan: limit and period (YEAR / MONTH / TERM), cities, family eligibility, `selfProvided` or an agreement.
* **Membership** — card number (Luhn, unique), random `verifyToken` for the QR, holder, city, status PENDING_PAYMENT / PAID / ACTIVE / EXPIRED, term dates.
* **MembershipOrder** — NEW / RENEWAL / UPGRADE, base, credit, GST, total, payment link, idempotency key.
* **BenefitUsage** — membership, benefit, provider org, recorded by, time.
* **ConsentRecord** — append-only: purpose, granted, version, source, time.
* **OtpChallenge** — HMAC of the code, purpose, expiry, attempts.

Ledger accounts added: `REVENUE:MEMBERSHIP_FEES`, `LIABILITY:GST_OUTPUT_ON_MEMBERSHIP`.

## Hospitals & OPD
* **Department**: a hospital's specialty (unique per hospital), with location and phone. **DepartmentDoctor** links verified professionals to it.
* **OpdSession**: one doctor's clinic block, with fee, slot length and capacity per slot; OPEN or CANCELLED. **OpdSlot**: a bookable time with `capacity`, `booked` and `memberFree` (reserved for members with an OPD benefit at that hospital).
* **Appointment**: unique `code`; `patientCipher` (encrypted name and reason); status BOOKED → CHECKED_IN → IN_CONSULTATION → COMPLETED, or CANCELLED / NO_SHOW; optional `benefitUsageId` (one to one with BenefitUsage); rotating `checkInToken`; `idempotencyKey` unique per user; reschedule count and timestamps.
* **ConsultationSummary**: one per appointment, encrypted, with an optional follow-up date. **Referral**: to a specialty with urgency (ROUTINE / SOON / URGENT) and an encrypted reason.

## Telemedicine
* **TeleProvider**: one per verified professional; payee organisation, specialty, fee, offered modes (VIDEO / AUDIO / CHAT), second-opinion flag, live status (ONLINE / BUSY / SCHEDULED / OFFLINE), `nextOnlineAt`, `lastSeenAt` heartbeat, telemedicine-training declaration, rating.
* **TeleConsult**: unique `code`; kind INSTANT / SCHEDULED / FOLLOW_UP / SECOND_OPINION; status WAITING → IN_CALL → NOTES_PENDING → COMPLETED, or CANCELLED / EXPIRED / DECLINED; `patientCipher` and `notesCipher` (encrypted); fee, gateway charge and refund fields; optional `benefitUsageId` (one to one); `followUpOf` self-relation and `followUpBy`; `videoRoomId`; `consentAt`; `idempotencyKey` unique per user.
* **TeleMessage** (encrypted chat), **TeleShare** (encrypted report text shared with the doctor, revocable), **TeleFeedback** (one per consultation).
* **Prescription**: one per consultation, code `HNW-RX-…`, encrypted body with the doctor's registration snapshot, validity 30 days.

## Labs & medical records
* **LabTest**: per lab, unique `code`; category, imaging modality, sample type, `requiresPrescription` (always true for MRI/CT/X-ray/mammography), home collection, fasting, preparation, turnaround, price, optional `benefitCode`, and `parameters` (JSON reference ranges).
* **LabSlot**: kind HOME_COLLECTION / LAB_VISIT / IMAGING, `capacity`, `booked`, `memberFree`, `freeBooked`; unique per lab, kind and start.
* **LabBooking**: unique `code`; status BOOKED → COLLECTED → PROCESSING → REPORT_READY, or CANCELLED / NO_SHOW; `rxStatus` NOT_REQUIRED / PENDING / VERIFIED / REJECTED; `patientCipher`, `rxCipher` (encrypted); fee, gateway, refund and `settledAt`; optional `benefitUsageId` (one to one); `idempotencyKey` unique per user. **LabBookingItem** (price snapshot), **LabBookingEvent** (tracking timeline).
* **LabReport**: one per booking; `resultsCipher` (encrypted values, impression, verifier) and optional signed file.
* **StoredFile**: encrypted blob reference (`storageKey`), name, MIME type, size and SHA-256.
* **MedicalRecord**: the member's vault; kind, source (UPLOAD / HNW_LAB / HNW_TELE), encrypted notes, optional file, soft delete.
* **RecordShare** → **RecordShareItem**: records shared with one doctor until an expiry or revocation, each backed by a ConsentRecord. **RecordAccess**: every view by a lab or doctor.

## Member account (Modules 02–04)
* **User** gains `emailVerifiedAt`, `language`, `dateOfBirth`, `sex`, `prefs` (JSON: notifications, accessibility, quick actions, dismissed suggestions) and `deactivatedAt`.
* **FamilyMember**: name, relation, date of birth, sex, optional phone, `consentAt` for adults, `removedAt`. **FamilyCard**: unique `cardNumber` and `verifyToken`, ACTIVE / REVOKED, tied to the membership. **BenefitUsage.familyCardId** records which family card used a shared benefit.
* **Address**: `linesCipher` (encrypted street lines and landmark), city, state, PIN, `isDefault`.
* **CardDelivery**: code HNW-CD-, FIRST / REPLACEMENT with reason, status REQUESTED → PRINTED → DISPATCHED → DELIVERED (or RETURNED / CANCELLED), encrypted address snapshot, courier, tracking number, `events` history.
* **EmailToken**: hashed single-use token for VERIFY_EMAIL (24 h) or RESET_PASSWORD (30 min). **Passkey**: credential ID, public key, signature counter, transports, name. **SavedService**: unique per member, kind and item. **IdentityCheck**: document type, last 4 characters only, name on document, status, provider.

## Super admin
* **FraudReview**: a staff review of a fraud signal (fingerprint, rule, subject, outcome, note, reviewer). A review covers evidence up to its time; newer activity reopens the signal.

## Support & privacy
* **SupportTicket**: unique `code` (HNW-SR-/CH-/GR-); kind TICKET / CHAT / GRIEVANCE; category; `subjectCipher` (encrypted); optional reference; status OPEN → IN_PROGRESS ⇄ AWAITING_MEMBER → RESOLVED → CLOSED; `respondBy`, `resolveBy`, `firstResponseAt`, `resolvedAt`, `closedAt`; optional assignee; rating once. **SupportMessage**: `bodyCipher`, `fromStaff`, `system`.
* **DataExport**: a stored, encrypted JSON file for one member; status READY / EXPIRED; expires after 7 days.
* **DeletionRequest**: REQUESTED → COMPLETED or CANCELLED; `scheduledFor` 14 days after the request.
* **User** two-factor fields: `totpCipher` (encrypted secret), `totpEnabledAt`, `totpLastStep` (stops a code being reused), `totpBackupHashes` (hashed single-use codes); `deletedAt` for anonymised accounts.

## Public website
* **SiteContent**: kind ARTICLE / STORY / EVENT / JOB; unique `slug` (kept once published); title, summary, plain-text body, image key, category, city; event fields `startsAt`, `endsAt`, `location`, `capacity`; job fields `employment`, `department`; `illustrative` and `consentRef` for stories; status DRAFT → PUBLISHED → ARCHIVED; `publishedAt`; `isDemo`.
* **Enquiry**: unique `code` (HNW-EN-…); kind CONTACT / CORPORATE / EVENT / CAREERS / GIFTING; topic, city, organisation, employee band; optional `contentId` (event or job); `contactCipher` (encrypted name, email, phone, message, link); `emailHash` (duplicate check); status NEW → IN_PROGRESS → CLOSED; assignee, note, `closedAt`. Deleted after 365 days.

## Doctor test orders
`TestOrder`: code (unique, `HNW-TO-`), userId, professionalId, orgId, teleConsultId or appointmentId, `cipher` (encrypted patient name, tests, clinical reason, instructions), itemCount, imaging flag, urgency, status (ISSUED, CANCELLED), cancelReason, issuedAt, validUntil (30 days), isDemo.

## Pharmacy
Migration `pharmacy`. **Medicine** (master catalogue; unique name + strength + form; drug schedule OTC/G/H/H1/X; MRP), **PharmacyProfile** (per pharmacy: delivery, pickup, service PIN codes, hours, estimate), **PharmacyProduct** (a pharmacy's price for a medicine, ≤ MRP), **StockBatch** (batch number, expiry, quantity, recall) and **StockMovement** (receive, sale, release, adjust, recall, return), **PharmacyDiscount**, **PharmacyRx** (encrypted prescription details; file or link to an HNW e-prescription), **CartItem**, **PharmacyOrder** (encrypted delivery details and hand-over code, money totals, commission snapshot, prescription-check status), **PharmacyOrderItem** (reserved batches), **PharmacyOrderEvent**, **PharmacyReturn**, **PharmacistQuery** (encrypted question and answer), **RefillReminder** and **PlatformSetting** (pharmacy settings as JSON). Ledger kinds: PHARMACY_COLLECTED, PHARMACY_REFUNDED, PHARMACY_SETTLED, PHARMACY_RETURN_REFUNDED.

## HNWmart
Migrations `mart` and `mart_item_shares`. **SellerProfile** (tagline, about, dispatch days, ships to all India or listed states, return address), **MartProduct** (unique slug; store and category; food flag; highlights and attributes; MRP and price; GST rate and HSN; return days; subscribe discount; stock; shelf life; photo; active; HNW takedown; rating and sold counts), **MartStockMove**, **MartCartItem** (unique per member and product; subscribe flag), **MartWishlist**, **MartCoupon** (no organisation = HNW-funded; limits and dates) and **MartCouponUse**, **MartCheckout** (one payment; unique per member and idempotency key), **MartOrder** (one per seller; encrypted delivery details; goods, seller and HNW coupon shares, shipping, total, refunded; commission, TCS and TDS rates snapshotted; courier and tracking; timestamps; settle-after and settled), **MartOrderItem** (per-item coupon shares, GST rate, return days, returned quantity), **MartOrderEvent**, **MartReturn**, **MartReview** (one per order item; seller reply; hidden by HNW) and **MartSubscription** (reminder schedule; active, paused or cancelled). Ledger kinds: MART_COLLECTED, MART_REFUNDED, MART_RETURN_REFUNDED, MART_SETTLED; new accounts GST TCS payable, TDS (194-O) payable and platform promotion expense.

## Referral & cashback
Migration `rewards`. **User.referralCode** (unique, created on first use). **RewardCampaign** (kind, status, summary, full terms, dates, budget and committed amount, cap per member, referrer/referee bonus, cashback rate, referrals needed and window, hold days, optional HNWmart category). **RewardReferral** (one per referred member; JOINED, QUALIFIED, HELD or REJECTED; the membership order that qualified it; admin review). **RewardEnrollment** (member in a referral-unlock campaign; reserved cap; deadline; ACTIVE, MET or EXPIRED). **RewardEntry** (PENDING, AVAILABLE or REVERSED; unique source key so nothing is granted twice; calculation JSON; release date). **RewardPayout** (UPI or bank; encrypted destination; masked label; destination hash for duplicate detection; REQUESTED, PAID or REJECTED). **RewardDispute**. Ledger kinds REWARD_RELEASED, REWARD_PAYOUT, REWARD_ADJUSTMENT; new accounts reward expense and member rewards payable.

## Corporate memberships and gifts
Migration `corporate`. Organisation type **CORPORATE**. **CorporateEmployee** (unique per company by employee ID and by work email; department; ACTIVE or LEFT). **VoucherOrder** (company or member buyer; plan, quantity, unit price, discount, GST, total; idempotency key; GST invoice number; PENDING, PAID or FAILED). **MembershipVoucher** (reference; code hash and last 4 only; EMPLOYEE or GIFT; AVAILABLE, ASSIGNED, GIFTED, REDEEMED, EXPIRED or REVOKED; employee or encrypted and masked recipient phone; message; expiry; the membership it became). **Membership.sponsorName**. Ledger kinds VOUCHER_SALE, VOUCHER_REDEEMED, VOUCHER_EXPIRED; new accounts unredeemed membership vouchers (liability) and expired-voucher revenue.

## BSquare and schools
Migrations `bsquare` and `bsquare_share`. Organisation type **SCHOOL**; credential **SCHOOL_RECOGNITION**. **BsqChild** (one per family member; guardian; card number; rotating QR token; relationship; closed time). **BsqConsent** (purpose, wording version, granted and withdrawn times). **BsqGrowth** (date, height, weight, head circumference; source PARENT, PROFESSIONAL or SCHOOL_CAMP; percentiles only with the professional who entered them). **BsqScreening** (camp, child and kind unique; outcome; encrypted details; released time). **BsqChecklist** (age band and answers). **BsqWellnessLog** (one per child per day). **BsqShare** (hashed code, expiry, revoked time, view count). **SchoolProfile** (board, UDISE+ code, principal, safeguarding lead). **SchoolEnrolment** (student ID, name, class; guardian phone fingerprint and last four digits; invitation code and expiry; INVITED, LINKED, DECLINED or WITHDRAWN; linked child). **SchoolCamp** (code; school and provider; date; kinds; classes; REQUESTED, CONFIRMED, COMPLETED, CANCELLED or DECLINED). **BsqCampAttendance** (camp and enrolment unique; PRESENT, ABSENT or EXCUSED). **SchoolNotice** (kind, date, classes). **SafeguardingConcern** (code; category; immediate danger; encrypted details and history; OPEN, ACKNOWLEDGED, REFERRED or CLOSED; referred to).

## Blood bank
Migration `blood_bank`. Organisation type **BLOOD_BANK**; credential **BLOOD_CENTRE_LICENCE**. **BloodBankProfile** (category, 24×7, hours, helpline, component separation, apheresis, slot length and donors per slot, donation hours, processing charges JSON, stock updated time). **BloodDonor** (one per user; donor code; declared and confirmed group; weight; city; alerts opt-in; consent time; encrypted screening and deferral; deferred until or permanently). **BloodDrive** (venue, city, organiser, times, capacity, camp approval reference; DRAFT, PUBLISHED, CANCELLED, COMPLETED). **BloodAppointment** (code; centre or drive; optional request; whole blood or apheresis; BOOKED, CANCELLED, DONATED, DEFERRED, NO_SHOW). **BloodDonation** (one per appointment; bag number unique per centre; volume; test status PENDING, CLEAR or REACTIVE; encrypted results; confirmed group). **BloodUnit** (unit number unique per centre; group; component; volume; collected and expiry times; QUARANTINE, AVAILABLE, RESERVED, ISSUED, DISCARDED, EXPIRED; reserving request). **BloodRequest** (code; requester and optional hospital; encrypted patient details and initials; group, component, units and units reserved; needed by; urgency; donor alerts; status and decision note). **BloodDonorResponse** (unique per request and donor; willing; alerted and responded times).

## Wellness and community
Migration `wellness_community`. **WellnessProfile** (one per member: height, activity level, goal, diet; encrypted readiness, fitness and nutrition answers; readiness CLEARED or DOCTOR_FIRST; weight goal). **BodyMeasurement** (date, weight, waist; one per day). **WorkoutLog** (date, type, minutes, intensity, steps; source MANUAL or a device). **SleepLog** (night, hours, quality, bedtime; unique per night and source). **MoodEntry** (MOOD or PHQ4; score and band; crisis flag; encrypted answers and notes). **MindfulSession**. **WearableLink** (provider, scopes, status, last sync). **WellnessChallenge** and **ChallengeParticipant** (badges only). **LifestyleOffer** and **OfferInterest** (sample offers; interest only). **CommunityGroup**, **GroupMember**, **CommunityPost** (code; anonymous alias; VISIBLE, HIDDEN or REMOVED; cure-claim flag; counters; moderation note), **CommunityComment**, **PostReaction**, **PostReport** (one per member per post). **EventTicket** (code; links a member to a published website event and its registration). **VolunteerOpportunity** and **VolunteerSignup** (clinical roles PENDING_VERIFICATION until a verified registration exists). **SafetyReport** (code; optional reporter; category; encrypted details; status history).

## Wealth & finance
Migration `wealth_finance`. Organisation type **FINANCIAL_PARTNER**; credential **FINANCIAL_REGULATOR_LICENCE**. **FinancePartnerProfile** (kind, regulator, registration number, grievance officer and contacts). **FinancialProduct** (code; category and subtype; details JSON with disclosures; published rate range; DRAFT, PENDING_REVIEW, LIVE, PAUSED or REJECTED; review note). **FinanceProfile** (one per member; encrypted). **FinanceApplication** (code; member, partner and product; status; encrypted applicant details and, for insurance only when shared, an encrypted health declaration; amount and tenure; offer; completion; history; offer expiry). **FinanceDocument** (kind; stored file; UPLOADED, ACCEPTED or REJECTED). **FinanceLead** (code; encrypted contact, wiped when closed; 30-day expiry). **InsurancePolicy** (source HNW or EXTERNAL; kind; encrypted details; period). **InsuranceClaim** (code; policy; type; claimed and approved amounts; encrypted details; history; decision clock). **SavingsGoal**, **AdvisorBooking** (encrypted topic and contact) and **FinanceEvent** (disbursals, premiums, claim payments and card issue as reported by partners).

## Health kiosks
Migration `health_kiosks`. Organisation type **KIOSK_OPERATOR**; voucher purpose **KIOSK**. **Kiosk** (code; address; PENDING, ACTIVE, SUSPENDED or CLOSED; review note). **KioskDevice** (type; make, model and serial, unique per kiosk; calibration dates and certificate; ACTIVE, OUT_OF_SERVICE or RETIRED) and **KioskDeviceCheck** (PASS or FAIL, note, who and when). **KioskSession** (code; member; masked holder name; consent time; fee; OPEN, COMPLETED or CANCELLED). **KioskMeasurement** (type; encrypted values; flag NORMAL, ATTENTION or URGENT; device). **KioskReferral** (one per visit; specialty; urgency; reasons; encrypted note; SUGGESTED, BOOKED or DISMISSED). **KioskSale** (code; idempotency key; plan; buyer name and masked phone; total and commission; voucher). **KioskTicket** (code; category; device; OPEN, IN_PROGRESS or RESOLVED; resolution). **KioskPayout** (gross, TDS and net; reference). Operator rates live in PlatformSetting `kiosk.fees`; fees, commission and payouts are posted to the double-entry ledger.

## Hospital stays, legal documents, identity and AI & IoT
Migrations `hospital_stays`, `tele_share_records`, `legal_documents` and `ai_iot` (all additive). **Admission** (member and hospital; status from request to discharge; encrypted patient details; bed verification; payment mode and insurance details; pre-authorisation; encrypted discharge summary by a verified doctor), **AdmissionBillItem** and **AdmissionPayment**. **LegalDocument** (slug, version, body, published time) and **LegalAcceptance**. **IdentityCheck** (document type, last four characters only, SUBMITTED, VERIFIED or REJECTED, review note). **AiSettings** (one per member; health data, financial profile and history consents, all off by default), **AiInteraction** (feature, mode, provider, model, encrypted question and answer only if history is kept, data used, safety flags, blocked). **IotDevice** (kind, label, sha256 hash of the token and its last characters, ACTIVE or REVOKED), **IotReading** (type, encrypted values, flag, source DEVICE or MANUAL, time taken), **HealthAlert** (reading, level, advice, OPEN, ACKNOWLEDGED or DISMISSED, note). None of the AI or device tables feed analytics; account deletion removes them.

## Sales partners
- `SalesAgent` — one per user: code, kind (INDIVIDUAL/BUSINESS), display and business name, GSTIN, `panCipher` + `panLast4`, city, channel, status (PENDING/ACTIVE/SUSPENDED/REJECTED), optional agreed `commissionBps`, `payoutCipher` + `payoutHint`, review fields.
- `AgentCommission` — one per paid membership order (`orderId` unique): order code and kind, tier, buyer initials, base, rate, amount, status (HELD/APPROVED/PAID/REVERSED), `releaseAt`, payout link, reversal reason.
- `AgentPayout` — code, gross, TDS, net, method, reference, created by.
- `MembershipOrder.agentId` — partner credited for the sale.
