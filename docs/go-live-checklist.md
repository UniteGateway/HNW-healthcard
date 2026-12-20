# Go-live checklist

HNW runs today with **test-mode stand-ins** for every outside service, so nothing real is charged, sent or stored outside the server. Each stand-in sits behind an adapter: going live means writing a real adapter for the provider you choose, setting its environment variable, and adding the provider's keys to the secrets manager. No screen or workflow changes.

Every adapter refuses to start in an unsafe way. An unknown provider name gives an "unconfigured" adapter that fails loudly instead of pretending to work. The test-mode SMS adapter is refused when `NODE_ENV=production`.

## 1. Outside services you choose

| # | Service | Setting today | Used for | To go live | Options (recommendation in bold) |
|---|---|---|---|---|---|
| 1 | Payment gateway | `PAYMENT_GATEWAY=sandbox` | Memberships, OPD-free bookings, teleconsults, lab tests, pharmacy orders, marketplace advances; refunds; partner payouts (pharmacies are paid after hand-over; HNWmart sellers after the return window, split per seller) | Merchant agreement and KYC; adapter implementing `charge`, `refund`, `payout` (`apps/api/src/finance/payment-gateway.ts`); webhook secret; settlement bank account | **Razorpay** (Route for payouts), Cashfree, PayU |
| 2 | SMS | `SMS_PROVIDER=sandbox` | Sign-in and verification codes, account recovery, reminders | DLT registration (TRAI) of sender ID and templates; adapter for `send` (`apps/api/src/account/sms-gateway.ts`) | **MSG91**, Gupshup, Twilio |
| 3 | Email | `EMAIL_PROVIDER=sandbox` | Email verification and password-reset links (shown on screen in test mode), receipts, notices, data-export ready | Verified sending domain (SPF, DKIM, DMARC); adapter for `send` (`apps/api/src/member/email-gateway.ts`) | **Amazon SES (Mumbai)**, SendGrid, Postmark |
| 4 | Video calls | `VIDEO_PROVIDER=sandbox` (built-in browser-to-browser WebRTC, signalled through the HNW server) | Telemedicine audio and video | Add a TURN relay so calls connect through strict mobile networks: set `WEBRTC_ICE_SERVERS` (JSON list of STUN/TURN servers) and `NEXT_PUBLIC_WS_URL` if the website and API are on different domains. Or write an adapter for a hosted provider (`apps/api/src/tele/video-provider.ts`) | **Twilio or Metered TURN** with the built-in calls; 100ms, Agora for hosted rooms |
| 5 | File storage | `STORAGE_PROVIDER=local`, `STORAGE_DIR` | Lab reports, medical records, data exports | Private bucket in India with versioning; adapter for `put`, `get`, `delete` (`apps/api/src/storage/storage.service.ts`). Files stay encrypted by HNW before upload | **Amazon S3 (Mumbai)**, GCS Mumbai, Azure India |
| 6 | Malware scanning | none | Every uploaded file | Scan before a file is accepted | ClamAV container, or the storage provider's scanner |
| 7 | Hosting and database | local containers | Everything | Managed PostgreSQL with point-in-time recovery, two API instances, TLS, backups, monitoring | **AWS Mumbai** (RDS + ECS/Fargate) |
| 8 | Redis | not used | Live updates across several API servers; shared rate limits | Managed Redis; enable the socket.io Redis adapter | ElastiCache, Upstash |
| 9 | Maps (optional) | none | Map views of hospitals and labs | API key restricted to your domains | Google Maps, MapmyIndia, Mapbox |
| 10 | Courier and card printing | test-mode tracking; an admin moves each request | Printed and replacement membership cards | Print vendor and courier accounts; release full addresses only to them; tracking webhook | Shiprocket, Delhivery |
| 11 | Identity verification | `KYC_PROVIDER=sandbox` in the demo (instant decision; numbers ending 0000 are refused); unset sends every request to the admin Identity reviews queue | Optional identity check for partners that need it | Licensed partner adapter in `apps/api/src/member/kyc-provider.ts`; only the last four characters are ever stored. The sandbox is refused in production unless `HNW_DEMO_MODE=true` | **DigiLocker**, a CKYC-registered partner |
| 14 | AI assistant | `AI_PROVIDER` unset (test mode: fixed help texts) | AI assistant and money basics chat (summaries, symptom guidance, report explainer and doctor matching use fixed rules and need no model) | `AI_PROVIDER=claude`, an Anthropic API key in the secrets manager as `ANTHROPIC_API_KEY`, optional `AI_MODEL`. Emergency words never reach the model; answers are filtered for diagnoses, doses and investment instructions. Review the data-processing terms and where requests are processed before sending any member text | **Claude** (Anthropic API) |
| 16 | Sales partner payouts | payouts recorded with a TEST reference | Commission payouts to agents and marketing partners | Payout provider (e.g. Razorpay Payouts) with the same `PAYMENT_GATEWAY` adapter; a CA to confirm TDS (s.194H) and GST on commission; legal review of the partner agreement and code of conduct | Razorpay Payouts / Cashfree Payouts |
| 15 | Connected health devices | test device tokens (`POST /api/iot/readings` with `x-device-token`) | Wearables and home devices (BP, SpO₂, glucose, temperature, weight) | Device partner or a phone app that forwards readings with the member's device token; Google Fit / Apple Health links need their own app reviews | Devices with CDSCO registration |
| 13 | Kiosk devices and scanners | readings typed in; card number or scanner text typed in | Health kiosks | Approve connected BP monitors, oximeters, glucometers and scales; Bluetooth or USB link; camera QR scanning | Devices with Indian medical-device registration (CDSCO) |
| 12 | Passkeys | `WEBAUTHN_RP_ID=localhost`, `WEB_ORIGIN` | Biometric sign-in | Set `WEBAUTHN_RP_ID` to the live domain (e.g. `hnw.one`) and `WEB_ORIGIN` to its https address; Redis for challenges with several API servers | — |

## 2. Secrets to create (never commit them)

| Variable | What it is | Notes |
|---|---|---|
| `JWT_SECRET` | Signs sign-in sessions and hashes codes | At least 32 random bytes |
| `PHI_ENCRYPTION_KEY` | Encrypts patient data and files (AES-256-GCM) | 32 bytes, base64. Keep in a key manager (AWS KMS). **Losing it makes stored health data unreadable**; plan rotation before launch |
| Provider keys | One set per service above | In the secrets manager, read at start-up |

## 3. Business settings to confirm

| Setting | Where | Current value |
|---|---|---|
| Platform fee | Per provider organisation; default in `packages/validation` | 10% plus 18% GST on the fee |
| HNW GSTIN and state | `HNW_GSTIN`, `HNW_STATE` | empty, Maharashtra |
| Membership prices | Admin → Membership plans | Marked "Indicative" until approved |
| Elite tier | Admin → Membership plans | Proposed; only a super administrator can launch it |
| Partner agreements | Admin → Agreements | Benefits stay off until an agreement is signed and active |
| Pharmacy commission | Admin → Pharmacies (default and per pharmacy) | 8% plus 18% GST on the commission |
| Pharmacy delivery fee | Admin → Pharmacies → settings | Free (₹0, no threshold) |
| Online medicine sales | Admin → Pharmacies → settings | On; can be paused platform-wide |
| HNWmart commission | Admin → HNWmart sellers (default and per seller) | 10% plus 18% GST on the commission |
| HNWmart delivery fee | Admin → HNWmart sellers → settings | Free (₹0 per seller parcel, no threshold) |
| GST TCS and TDS on sellers | Admin → HNWmart sellers → settings | 0.5% TCS and 0.1% TDS (194-O); confirm with a chartered accountant |
| HNWmart settlement | Admin → HNWmart sellers → "Settle due orders" | Manual button; schedule it daily once payouts are connected |
| Reward campaigns | Admin → Campaigns | Sample campaigns only; end them and create real ones with approved budgets and terms |
| Reward release | Admin → Rewards → "Process due rewards" | Manual button (also runs when a member opens Rewards); schedule it daily |
| Reward withdrawals | Admin → Rewards → Withdrawals | Sent through the payout adapter; connect Razorpay payouts first |
| Blood unit and request expiry | Admin → Blood banks → "Run expiry sweep" | Runs on read and by button; schedule it hourly |
| Blood centre processing charges | Each centre's Licensing & profile page | Sample values; must stay within the state's NBTC limits |
| BSquare invitation codes and school notices | SMS and email providers | In-app only until a provider is connected |
| Grievance officer | `docs/security-compliance.md`, Help centre | Placeholder name and email; must be a real, named person |

## 4. Legal and compliance before launch

- Lawyer review of terms of use, privacy notice, consent wording, provider terms and the service agreement template.
- DPDP Act: name a Data Protection Officer or contact, confirm retention periods, and test the export and deletion flows.
- Chartered accountant review of GST handling and invoices, and of TDS on referral rewards and cashback (section 194R).
- Chartered accountant review of GST timing on membership vouchers (sale vs activation) and SAC 999799 on corporate invoices; set `HNW_GSTIN` and `HNW_STATE` so invoices show HNW's real registration.
- Confirm or replace the indicative corporate volume discounts (5% from 10 cards, 10% from 50, 15% from 200) and decide the refund policy for unused vouchers (not built yet).
- Once an email or SMS provider is chosen, send activation and gift codes by email or SMS instead of only showing them to copy.
- Lawyer review of referral and cashback campaign terms (single level, HNW-funded, capped) under consumer-protection and anti-money-circulation rules.
- Lawyer review of the blood bank flows against NBTC guidelines and the Drugs and Cosmetics Rules; confirm each centre's processing charges against state limits; optionally link stock with the national e-RaktKosh network.
- Once an SMS provider is chosen, send donor alerts and blood request updates by SMS as well as in the app.
- Lawyer review of BSquare against the DPDP rules for children's data (verifiable parental consent), the POCSO Act reporting duty and state school-health guidelines; appoint a named safeguarding officer at HNW.
- Clinical review of the wellness content (readiness questions, plans, meal ideas) and of the mental-health self-check and crisis flow; train moderators on the self-harm protocol and name a community safety lead.
- Approve each wearable integration (Health Connect, Apple Health, Fitbit, Garmin) before switching it on; sign travel and hotel partner agreements before any offer is bookable.
- Register HNW (or its implementing partner) with Form CSR-1 before taking CSR funds.
- Lawyer review of the wealth marketplace against RBI digital lending directions (key fact statement, cooling-off, no pass-through of funds), IRDAI rules for insurance web aggregators or corporate agents, and SEBI rules for advisers and distributors; decide which licence or registration HNW itself needs before charging partners.
- Sign agreements with each financial partner (data protection, grievance handling, record keeping) before switching their products on; replace the sample partners.
- Keep the proposed ₹1 crore HNWmart insurance benefit off until a licensed insurer approves the product, terms, pricing and distribution.
- Clinical review of the kiosk screening ranges, advice wording and urgent-reading protocol; written operator training; confirm the kiosk visit fee, sale commission and TDS (section 194H) with a chartered accountant; operator agreements covering device calibration and data handling.
- Signed agreements with every hospital, lab and doctor whose benefits are shown.
- Security: penetration test, backup-restore drill, incident response runbook.

## 5. Things never to do in production

- Never leave `HNW_DEMO_MODE=true` or `SEED_DEMO_DATA=true` set once real members can sign up: demo mode shows verification codes on screen.
- Run `pnpm db:seed` (it creates fictional sample data).
- Leave any provider on `sandbox`.
- Share one `PHI_ENCRYPTION_KEY` between test and production.
