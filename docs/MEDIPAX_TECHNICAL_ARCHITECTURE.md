# MEDIPAX — Technical architecture

```
apps/web (Next.js)                     apps/api (NestJS)                          PostgreSQL
 /pharmacy/*          member  ─┐        pharmacy/catalogue.module   ── Medicine, Category
 /partner/[org]/pharmacy  ─────┼──/api──pharmacy/inventory.module   ── Product, Batch, StockMovement
 /delivery/*          rider   ─┤        pharmacy/prescription.module ── Prescription, Review  ── StoredFile (encrypted)
 /admin/pharmacies    admin   ─┘        pharmacy/order.module        ── Cart, Order, Suborder ── LedgerService (existing)
                                        pharmacy/delivery.module     ── DeliveryJob, Location
                                        existing: auth, consent, records, finance, notifications, realtime, audit
packages/validation: medicine schedules, price/stock rules, order splitting, commission, delivery state machines (pure, unit-tested)
```

## Key flows
**Checkout**
1. Validate the address PIN code against each pharmacy's service area.
2. Load offers. Exclude pharmacies that are unverified, suspended, have an expired licence or have sales switched off.
3. Check stock and prescriptions. Rx items need an APPROVED prescription from that pharmacy that is still valid. Schedule X is never sold.
4. In one transaction, lock the candidate batches (`SELECT … FOR UPDATE`). Allocate earliest-expiry-first (FEFO), skipping expired or recalled stock, and increase `qtyReserved`.
5. Create the parent order and one suborder per pharmacy, with snapshot prices.
6. Take payment through the existing test-mode adapter, using an idempotency key.
7. On success, move the reservation into the sale: decrease on-hand stock, record a SALE movement, and post the ledger entries. These are gateway clearing → customer funds held, then commission and provider payable when the suborder is delivered.
8. Notify each pharmacy through its org socket room.

**Prescription review**
- The pharmacist opens the prescription; the view is logged.
- They match each item to a medicine and approve or reject it, giving a reason.
- The member is notified. An approval is valid only for that pharmacy, until the prescription's validity date.

**Delivery**
- The suborder becomes READY.
- With pharmacy delivery, the pharmacy assigns its own staff.
- With MEDIPAX delivery, the job is offered to available, verified riders nearby. The first to accept gets it, under a row lock.
- At pickup, the pharmacy reads a code from the rider's screen.
- While in transit, the rider sends location points.
- To deliver, the rider enters the customer's 4-digit OTP, which is stored hashed. The rider can also add a photo or note as proof.
- The suborder becomes DELIVERED, and the settlement becomes payable after the return window.

## Ranking
Offers are sorted by:
1. stock available for the whole quantity;
2. distance (PIN-code centroid until a maps provider is chosen);
3. price;
4. fulfilment rate over the last 30 days.

Sponsored placement, if added later, is labelled.

## Non-functional
- **Search:** Postgres full-text search on name, brand, generic name and ingredients. A Meilisearch adapter can be added later behind the same interface.
- **Redis:** not required for the pilot. It is recommended later for socket fan-out, rate limits and reservation expiry jobs, as already planned.
- **Observability:** every state change writes to `AuditEvent` and `OrderStatusEvent`.
- **Testing:** domain unit tests; API tests for tenant isolation, reservations under concurrency, pharmacist-only approval, expired and recalled stock and ledger balance; E2E checks for the member, pharmacy, rider and admin journeys.
