# Integrations

| Integration | Status | Notes |
|---|---|---|
| Payment gateway | **Sandbox only** (`PAYMENT_GATEWAY=sandbox`) | `PaymentGateway` interface: `charge`, `refund`, `payout`. `UnconfiguredGateway` throws for any non-sandbox value so a misconfiguration can't take real money. A Razorpay/Cashfree adapter needs a merchant agreement and keys — **requires the owner's approval (paid external service)**. |
| Video calls (telemedicine) | **Sandbox only** (`VIDEO_PROVIDER=sandbox`) | `VideoProvider` interface issues room tokens. `UnconfiguredVideoProvider` throws for any other value. A real provider (for example Twilio, 100ms or Agora) is a paid service — **requires the owner's approval**. Audio and chat consultations work without it. |
| Real-time | Built-in socket.io | Single-node. Use the Redis adapter when scaling out (Redis not provisioned yet). |
| File storage (lab reports, medical records) | **Encrypted local disk** (`STORAGE_PROVIDER=local`, `STORAGE_DIR`) | `BlobStore` interface: `put`, `get`, `delete`. Files are encrypted before storage. Any other value uses `UnconfiguredBlobStore`, which refuses uploads. Swap in S3 (Mumbai) or similar — **requires the owner's approval (paid service)**; add malware scanning. |
| Object storage for credential scans | Planned | `Credential.documentRef` stores the reference; add pre-signed S3/GCS upload with malware scan. |
| Registry checks (NMC/State councils, NABH/NABL, AERB) | Manual | Admins verify against public registers; automate where official APIs exist. |
| Email / SMS / WhatsApp notifications | Planned | In-app notifications only today. |
| Maps / geocoding | Not used | Distance search uses stored lat/lng and the browser's geolocation; no third-party key needed. |
| GST e-invoicing (IRN) | Planned | Invoice numbering and tax split are ready; IRN generation requires a GSP. |
