# MEDIPAX — Database impact

All changes are **additive** Prisma migrations. No existing table or column is renamed or dropped. Money is stored in integer paise. IDs stay `cuid` to match the rest of HNW (the spec suggests UUIDs; cuids are equally unique and avoid mixing two ID styles).

## Changes to existing enums (additive values)
| Enum | Added value | Why |
|---|---|---|
| OrgType | PHARMACY | Pharmacies are organisations, reusing onboarding, staff, verification and suspension |
| CredentialType | DRUG_LICENCE_RETAIL (Form 20/21), DRUG_LICENCE_SCHEDULE_X (Form 20F, recorded but online sale of Schedule X stays blocked), PHARMACIST_REGISTRATION, GST_REGISTRATION | Licence and pharmacist checks with expiry |
| StaffRole | PHARMACIST, PHARMACY_ASSISTANT | Only a verified PHARMACIST can approve prescriptions |
| ConsentPurpose | PRESCRIPTION_SHARING | Member consents to share a prescription with the chosen pharmacy |
| BenefitCategory | (existing PHARMACY reused) | Pharmacy discounts stay switched off until a partner agreement exists |

## New tables
| Domain | Tables | Key rules |
|---|---|---|
| Catalogue | `Medicine` (name, generic name, brand, strength, dosage form, manufacturer, schedule NONE/OTC/H/H1/X/G, rxRequired, category, status), `MedicineIngredient`, `MedicineCategory` | Shared master, admin-managed; separate from pharmacy stock |
| Pharmacy | `PharmacyProfile` (orgId, service PIN codes, delivery modes, opening hours, bank details encrypted, sales enabled), `PharmacyProduct` (orgId, medicineId, selling price, MRP, active) | Selling price ≤ MRP; unique per pharmacy and medicine |
| Inventory | `InventoryBatch` (productId, batch no., expiry, purchase price, qty on hand, qty reserved, recalled), `StockMovement` (RECEIPT, SALE, RETURN, ADJUSTMENT, RECALL, EXPIRY with user and reason) | Reserved ≤ on hand; expired/recalled batches never allocated; every change is a movement |
| Prescriptions | `PharmacyPrescription` (member, source UPLOAD or HNW_ERX, file or e-prescription link, encrypted notes, status PENDING/APPROVED/REJECTED/EXPIRED, validUntil), `PrescriptionReview` (pharmacist professionalId, decision, reason, matched items) | Approval requires a verified pharmacist of that pharmacy; every view logged |
| Cart & orders | `Cart`, `CartItem`, `PharmacyOrder` (parent: member, address snapshot, totals, payment status), `PharmacySuborder` (one per pharmacy: status, delivery mode, invoice, commission), `PharmacyOrderItem` (batch allocations, price snapshot), `OrderStatusEvent` | Stock reserved inside the checkout transaction with row locks; reservations expire after 15 minutes if unpaid |
| Payments | `PharmacyPayment`, `PharmacyRefund` (idempotency keys), `CommissionRule` (scope: pharmacy, category or default; bps), `PharmacySettlement` | All money moves also post balanced ledger transactions with orgId |
| Delivery | `DeliveryPartner` (user, verified, available), `DeliveryJob` (suborder, mode MEDIPAX/PHARMACY, pickup code, OTP hash, status), `DeliveryLocation` (points while in transit, deleted 30 days after delivery), `DeliveryProof` | One tracking model for both delivery modes |

## Why not reuse Payment/Invoice/Settlement directly
Those tables require a marketplace `bookingId`. Making that column nullable would change existing behaviour and queries, so pharmacy orders get their own payment, refund and settlement tables. They post to the **same** ledger accounts, so finance reports and reconciliation stay in one place. `Invoice` gets an optional `pharmacySuborderId` in an additive migration so tax invoices share one numbering series.

## Data protection
* Prescription files use the existing encrypted storage; notes and bank details are encrypted with the existing key.
* Pharmacies only see prescriptions and orders addressed to them; riders see first name, masked phone and the delivery address only while the job is active.
* Location points are deleted 30 days after delivery.
