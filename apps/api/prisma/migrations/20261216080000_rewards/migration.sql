-- AlterTable
ALTER TABLE "User" ADD COLUMN     "referralCode" TEXT;

-- CreateTable
CREATE TABLE "RewardCampaign" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "summary" TEXT NOT NULL,
    "termsText" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "budgetPaise" INTEGER NOT NULL,
    "committedPaise" INTEGER NOT NULL DEFAULT 0,
    "perMemberCapPaise" INTEGER NOT NULL,
    "referrerBonusPaise" INTEGER,
    "refereeBonusPaise" INTEGER,
    "cashbackBps" INTEGER,
    "requiredReferrals" INTEGER,
    "windowDays" INTEGER,
    "holdDays" INTEGER NOT NULL DEFAULT 14,
    "category" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT,
    "launchedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RewardCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RewardReferral" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "referrerId" TEXT NOT NULL,
    "refereeId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'JOINED',
    "reason" TEXT,
    "membershipOrderId" TEXT,
    "qualifiedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "reviewNote" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RewardReferral_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RewardEnrollment" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "reservedPaise" INTEGER NOT NULL,
    "deadline" TIMESTAMP(3) NOT NULL,
    "metAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RewardEnrollment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RewardEntry" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "campaignId" TEXT,
    "enrollmentId" TEXT,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "amountPaise" INTEGER NOT NULL,
    "sourceKey" TEXT,
    "description" TEXT NOT NULL,
    "calculation" JSONB NOT NULL DEFAULT '{}',
    "referralId" TEXT,
    "martOrderId" TEXT,
    "releaseAt" TIMESTAMP(3),
    "releasedAt" TIMESTAMP(3),
    "reversedAt" TIMESTAMP(3),
    "reverseReason" TEXT,
    "createdById" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RewardEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RewardPayout" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "method" TEXT NOT NULL,
    "detailsCipher" TEXT NOT NULL,
    "maskedTo" TEXT NOT NULL,
    "accountHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'REQUESTED',
    "riskNote" TEXT,
    "gateway" TEXT,
    "gatewayRef" TEXT,
    "decidedById" TEXT,
    "decisionNote" TEXT,
    "decidedAt" TIMESTAMP(3),
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RewardPayout_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RewardDispute" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "reference" TEXT,
    "details" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "resolutionNote" TEXT,
    "adjustmentEntryId" TEXT,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RewardDispute_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RewardCampaign_code_key" ON "RewardCampaign"("code");

-- CreateIndex
CREATE INDEX "RewardCampaign_status_kind_idx" ON "RewardCampaign"("status", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "RewardReferral_refereeId_key" ON "RewardReferral"("refereeId");

-- CreateIndex
CREATE INDEX "RewardReferral_referrerId_createdAt_idx" ON "RewardReferral"("referrerId", "createdAt");

-- CreateIndex
CREATE INDEX "RewardReferral_status_idx" ON "RewardReferral"("status");

-- CreateIndex
CREATE INDEX "RewardEnrollment_status_deadline_idx" ON "RewardEnrollment"("status", "deadline");

-- CreateIndex
CREATE UNIQUE INDEX "RewardEnrollment_campaignId_userId_key" ON "RewardEnrollment"("campaignId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "RewardEntry_code_key" ON "RewardEntry"("code");

-- CreateIndex
CREATE UNIQUE INDEX "RewardEntry_sourceKey_key" ON "RewardEntry"("sourceKey");

-- CreateIndex
CREATE INDEX "RewardEntry_userId_status_idx" ON "RewardEntry"("userId", "status");

-- CreateIndex
CREATE INDEX "RewardEntry_status_releaseAt_idx" ON "RewardEntry"("status", "releaseAt");

-- CreateIndex
CREATE UNIQUE INDEX "RewardPayout_code_key" ON "RewardPayout"("code");

-- CreateIndex
CREATE INDEX "RewardPayout_userId_status_idx" ON "RewardPayout"("userId", "status");

-- CreateIndex
CREATE INDEX "RewardPayout_accountHash_idx" ON "RewardPayout"("accountHash");

-- CreateIndex
CREATE UNIQUE INDEX "RewardDispute_code_key" ON "RewardDispute"("code");

-- CreateIndex
CREATE INDEX "RewardDispute_userId_idx" ON "RewardDispute"("userId");

-- CreateIndex
CREATE INDEX "RewardDispute_status_idx" ON "RewardDispute"("status");

-- CreateIndex
CREATE UNIQUE INDEX "User_referralCode_key" ON "User"("referralCode");

-- AddForeignKey
ALTER TABLE "RewardEnrollment" ADD CONSTRAINT "RewardEnrollment_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "RewardCampaign"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RewardEntry" ADD CONSTRAINT "RewardEntry_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "RewardCampaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RewardEntry" ADD CONSTRAINT "RewardEntry_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "RewardEnrollment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

