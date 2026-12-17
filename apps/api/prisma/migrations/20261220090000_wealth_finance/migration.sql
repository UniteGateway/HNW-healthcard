-- AlterEnum
ALTER TYPE "CredentialType" ADD VALUE 'FINANCIAL_REGULATOR_LICENCE';

-- AlterEnum
ALTER TYPE "OrgType" ADD VALUE 'FINANCIAL_PARTNER';

-- CreateTable
CREATE TABLE "FinancePartnerProfile" (
    "orgId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "regulator" TEXT NOT NULL,
    "registrationNo" TEXT NOT NULL,
    "grievanceOfficer" TEXT NOT NULL,
    "grievanceEmail" TEXT NOT NULL,
    "grievancePhone" TEXT NOT NULL,
    "website" TEXT,
    "about" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinancePartnerProfile_pkey" PRIMARY KEY ("orgId")
);

-- CreateTable
CREATE TABLE "FinancialProduct" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "subtype" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "details" JSONB NOT NULL,
    "minRateBps" INTEGER,
    "maxRateBps" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "reviewNote" TEXT,
    "submittedAt" TIMESTAMP(3),
    "liveAt" TIMESTAMP(3),
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinancialProduct_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceProfile" (
    "userId" TEXT NOT NULL,
    "cipher" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinanceProfile_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "FinanceApplication" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SUBMITTED',
    "cipher" TEXT NOT NULL,
    "healthCipher" TEXT,
    "amountPaise" DOUBLE PRECISION,
    "tenureMonths" INTEGER,
    "offer" JSONB,
    "completion" JSONB,
    "history" JSONB NOT NULL DEFAULT '[]',
    "offerExpiresAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinanceApplication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceDocument" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "fileId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'UPLOADED',
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceLead" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "cipher" TEXT NOT NULL,
    "note" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinanceLead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InsurancePolicy" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "orgId" TEXT,
    "applicationId" TEXT,
    "source" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "cipher" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InsurancePolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InsuranceClaim" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "policyId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'INTIMATED',
    "cipher" TEXT NOT NULL,
    "claimedPaise" DOUBLE PRECISION NOT NULL,
    "approvedPaise" DOUBLE PRECISION,
    "history" JSONB NOT NULL DEFAULT '[]',
    "clockFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InsuranceClaim_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavingsGoal" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "targetPaise" DOUBLE PRECISION NOT NULL,
    "savedPaise" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "targetDate" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SavingsGoal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdvisorBooking" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'REQUESTED',
    "cipher" TEXT NOT NULL,
    "preferredDate" TIMESTAMP(3) NOT NULL,
    "preferredSlot" TEXT NOT NULL,
    "scheduledAt" TIMESTAMP(3),
    "note" TEXT,
    "history" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdvisorBooking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceEvent" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "amountPaise" DOUBLE PRECISION NOT NULL,
    "reference" TEXT NOT NULL,
    "applicationId" TEXT,
    "policyId" TEXT,
    "claimId" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FinancialProduct_code_key" ON "FinancialProduct"("code");

-- CreateIndex
CREATE INDEX "FinancialProduct_status_category_idx" ON "FinancialProduct"("status", "category");

-- CreateIndex
CREATE INDEX "FinancialProduct_orgId_idx" ON "FinancialProduct"("orgId");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceApplication_code_key" ON "FinanceApplication"("code");

-- CreateIndex
CREATE INDEX "FinanceApplication_userId_createdAt_idx" ON "FinanceApplication"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "FinanceApplication_orgId_status_idx" ON "FinanceApplication"("orgId", "status");

-- CreateIndex
CREATE INDEX "FinanceDocument_applicationId_idx" ON "FinanceDocument"("applicationId");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceLead_code_key" ON "FinanceLead"("code");

-- CreateIndex
CREATE INDEX "FinanceLead_orgId_status_idx" ON "FinanceLead"("orgId", "status");

-- CreateIndex
CREATE INDEX "FinanceLead_userId_idx" ON "FinanceLead"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "InsurancePolicy_applicationId_key" ON "InsurancePolicy"("applicationId");

-- CreateIndex
CREATE INDEX "InsurancePolicy_userId_idx" ON "InsurancePolicy"("userId");

-- CreateIndex
CREATE INDEX "InsurancePolicy_orgId_idx" ON "InsurancePolicy"("orgId");

-- CreateIndex
CREATE UNIQUE INDEX "InsuranceClaim_code_key" ON "InsuranceClaim"("code");

-- CreateIndex
CREATE INDEX "InsuranceClaim_orgId_status_idx" ON "InsuranceClaim"("orgId", "status");

-- CreateIndex
CREATE INDEX "InsuranceClaim_userId_idx" ON "InsuranceClaim"("userId");

-- CreateIndex
CREATE INDEX "SavingsGoal_userId_idx" ON "SavingsGoal"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "AdvisorBooking_code_key" ON "AdvisorBooking"("code");

-- CreateIndex
CREATE INDEX "AdvisorBooking_orgId_status_idx" ON "AdvisorBooking"("orgId", "status");

-- CreateIndex
CREATE INDEX "AdvisorBooking_userId_idx" ON "AdvisorBooking"("userId");

-- CreateIndex
CREATE INDEX "FinanceEvent_userId_at_idx" ON "FinanceEvent"("userId", "at");

-- CreateIndex
CREATE INDEX "FinanceEvent_orgId_at_idx" ON "FinanceEvent"("orgId", "at");

-- AddForeignKey
ALTER TABLE "FinancePartnerProfile" ADD CONSTRAINT "FinancePartnerProfile_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialProduct" ADD CONSTRAINT "FinancialProduct_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceApplication" ADD CONSTRAINT "FinanceApplication_productId_fkey" FOREIGN KEY ("productId") REFERENCES "FinancialProduct"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceDocument" ADD CONSTRAINT "FinanceDocument_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "FinanceApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InsuranceClaim" ADD CONSTRAINT "InsuranceClaim_policyId_fkey" FOREIGN KEY ("policyId") REFERENCES "InsurancePolicy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

