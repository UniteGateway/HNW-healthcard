-- CreateEnum
CREATE TYPE "VoucherStatus" AS ENUM ('AVAILABLE', 'ASSIGNED', 'REDEEMED', 'REVOKED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "VoucherPurpose" AS ENUM ('EMPLOYEE', 'GIFT');

-- CreateEnum
CREATE TYPE "CorporateEmployeeStatus" AS ENUM ('ACTIVE', 'LEFT');

-- AlterEnum
ALTER TYPE "OrgType" ADD VALUE 'CORPORATE';

-- AlterTable
ALTER TABLE "Membership" ADD COLUMN     "sponsorName" TEXT;

-- CreateTable
CREATE TABLE "CorporateEmployee" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "employeeCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "workEmail" TEXT NOT NULL,
    "department" TEXT,
    "status" "CorporateEmployeeStatus" NOT NULL DEFAULT 'ACTIVE',
    "leftAt" TIMESTAMP(3),
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CorporateEmployee_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VoucherOrder" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "buyerOrgId" TEXT,
    "buyerUserId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitPaise" INTEGER NOT NULL,
    "discountBps" INTEGER NOT NULL DEFAULT 0,
    "discountPaise" INTEGER NOT NULL DEFAULT 0,
    "basePaise" INTEGER NOT NULL,
    "gstRateBps" INTEGER NOT NULL,
    "gstPaise" INTEGER NOT NULL,
    "totalPaise" INTEGER NOT NULL,
    "buyerGstin" TEXT,
    "poNumber" TEXT,
    "invoiceNumber" TEXT,
    "status" "PaymentStatus" NOT NULL DEFAULT 'CREATED',
    "gateway" TEXT,
    "gatewayRef" TEXT,
    "failureReason" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "paidAt" TIMESTAMP(3),
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VoucherOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MembershipVoucher" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "orgId" TEXT,
    "purchaserUserId" TEXT,
    "planId" TEXT NOT NULL,
    "purpose" "VoucherPurpose" NOT NULL,
    "status" "VoucherStatus" NOT NULL DEFAULT 'AVAILABLE',
    "basePaise" INTEGER NOT NULL,
    "codeHash" TEXT,
    "codeLast4" TEXT,
    "codeIssuedAt" TIMESTAMP(3),
    "employeeId" TEXT,
    "recipientName" TEXT,
    "recipientPhoneCipher" TEXT,
    "recipientMasked" TEXT,
    "message" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "redeemedById" TEXT,
    "redeemedAt" TIMESTAMP(3),
    "membershipId" TEXT,
    "sponsorAcknowledgedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "revokeReason" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MembershipVoucher_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CorporateEmployee_orgId_employeeCode_key" ON "CorporateEmployee"("orgId", "employeeCode");

-- CreateIndex
CREATE UNIQUE INDEX "CorporateEmployee_orgId_workEmail_key" ON "CorporateEmployee"("orgId", "workEmail");

-- CreateIndex
CREATE UNIQUE INDEX "VoucherOrder_code_key" ON "VoucherOrder"("code");

-- CreateIndex
CREATE UNIQUE INDEX "VoucherOrder_invoiceNumber_key" ON "VoucherOrder"("invoiceNumber");

-- CreateIndex
CREATE UNIQUE INDEX "VoucherOrder_idempotencyKey_key" ON "VoucherOrder"("idempotencyKey");

-- CreateIndex
CREATE INDEX "VoucherOrder_buyerOrgId_idx" ON "VoucherOrder"("buyerOrgId");

-- CreateIndex
CREATE INDEX "VoucherOrder_buyerUserId_idx" ON "VoucherOrder"("buyerUserId");

-- CreateIndex
CREATE UNIQUE INDEX "MembershipVoucher_reference_key" ON "MembershipVoucher"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "MembershipVoucher_codeHash_key" ON "MembershipVoucher"("codeHash");

-- CreateIndex
CREATE UNIQUE INDEX "MembershipVoucher_membershipId_key" ON "MembershipVoucher"("membershipId");

-- CreateIndex
CREATE INDEX "MembershipVoucher_orgId_status_idx" ON "MembershipVoucher"("orgId", "status");

-- CreateIndex
CREATE INDEX "MembershipVoucher_purchaserUserId_idx" ON "MembershipVoucher"("purchaserUserId");

-- CreateIndex
CREATE INDEX "MembershipVoucher_employeeId_idx" ON "MembershipVoucher"("employeeId");

-- AddForeignKey
ALTER TABLE "CorporateEmployee" ADD CONSTRAINT "CorporateEmployee_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoucherOrder" ADD CONSTRAINT "VoucherOrder_buyerOrgId_fkey" FOREIGN KEY ("buyerOrgId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoucherOrder" ADD CONSTRAINT "VoucherOrder_buyerUserId_fkey" FOREIGN KEY ("buyerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoucherOrder" ADD CONSTRAINT "VoucherOrder_planId_fkey" FOREIGN KEY ("planId") REFERENCES "MembershipPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipVoucher" ADD CONSTRAINT "MembershipVoucher_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "VoucherOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipVoucher" ADD CONSTRAINT "MembershipVoucher_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipVoucher" ADD CONSTRAINT "MembershipVoucher_purchaserUserId_fkey" FOREIGN KEY ("purchaserUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipVoucher" ADD CONSTRAINT "MembershipVoucher_planId_fkey" FOREIGN KEY ("planId") REFERENCES "MembershipPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipVoucher" ADD CONSTRAINT "MembershipVoucher_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "CorporateEmployee"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipVoucher" ADD CONSTRAINT "MembershipVoucher_redeemedById_fkey" FOREIGN KEY ("redeemedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipVoucher" ADD CONSTRAINT "MembershipVoucher_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "Membership"("id") ON DELETE SET NULL ON UPDATE CASCADE;

