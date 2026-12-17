-- CreateEnum
CREATE TYPE "TeleStatus" AS ENUM ('ONLINE', 'BUSY', 'SCHEDULED', 'OFFLINE');

-- CreateEnum
CREATE TYPE "TeleMode" AS ENUM ('VIDEO', 'AUDIO', 'CHAT');

-- CreateEnum
CREATE TYPE "TeleKind" AS ENUM ('INSTANT', 'SCHEDULED', 'FOLLOW_UP', 'SECOND_OPINION');

-- CreateEnum
CREATE TYPE "TeleConsultStatus" AS ENUM ('WAITING', 'IN_CALL', 'NOTES_PENDING', 'COMPLETED', 'CANCELLED', 'EXPIRED', 'DECLINED');

-- CreateTable
CREATE TABLE "TeleProvider" (
    "id" TEXT NOT NULL,
    "professionalId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "specialty" TEXT NOT NULL,
    "feePaise" INTEGER NOT NULL,
    "modes" "TeleMode"[] DEFAULT ARRAY['VIDEO', 'AUDIO', 'CHAT']::"TeleMode"[],
    "acceptsSecondOpinion" BOOLEAN NOT NULL DEFAULT false,
    "status" "TeleStatus" NOT NULL DEFAULT 'OFFLINE',
    "nextOnlineAt" TIMESTAMP(3),
    "lastSeenAt" TIMESTAMP(3),
    "trainingDeclaredAt" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "ratingAvg" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "ratingCount" INTEGER NOT NULL DEFAULT 0,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TeleProvider_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeleConsult" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "kind" "TeleKind" NOT NULL,
    "mode" "TeleMode" NOT NULL,
    "status" "TeleConsultStatus" NOT NULL DEFAULT 'WAITING',
    "patientCipher" TEXT NOT NULL,
    "scheduledFor" TIMESTAMP(3),
    "queuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "closedReason" TEXT,
    "followUpOfId" TEXT,
    "followUpBy" TIMESTAMP(3),
    "feePaise" INTEGER NOT NULL DEFAULT 0,
    "gateway" TEXT,
    "gatewayRef" TEXT,
    "paidAt" TIMESTAMP(3),
    "refundRef" TEXT,
    "refundedAt" TIMESTAMP(3),
    "benefitUsageId" TEXT,
    "notesCipher" TEXT,
    "notesAt" TIMESTAMP(3),
    "videoRoomId" TEXT,
    "consentAt" TIMESTAMP(3) NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeleConsult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeleMessage" (
    "id" TEXT NOT NULL,
    "consultId" TEXT NOT NULL,
    "senderUserId" TEXT NOT NULL,
    "fromDoctor" BOOLEAN NOT NULL,
    "bodyCipher" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeleMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeleShare" (
    "id" TEXT NOT NULL,
    "consultId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "contentCipher" TEXT NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeleShare_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Prescription" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "consultId" TEXT NOT NULL,
    "cipher" TEXT NOT NULL,
    "itemCount" INTEGER NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "validUntil" TIMESTAMP(3) NOT NULL,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Prescription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeleFeedback" (
    "id" TEXT NOT NULL,
    "consultId" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeleFeedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TeleProvider_professionalId_key" ON "TeleProvider"("professionalId");

-- CreateIndex
CREATE INDEX "TeleProvider_status_idx" ON "TeleProvider"("status");

-- CreateIndex
CREATE INDEX "TeleProvider_specialty_idx" ON "TeleProvider"("specialty");

-- CreateIndex
CREATE UNIQUE INDEX "TeleConsult_code_key" ON "TeleConsult"("code");

-- CreateIndex
CREATE UNIQUE INDEX "TeleConsult_benefitUsageId_key" ON "TeleConsult"("benefitUsageId");

-- CreateIndex
CREATE INDEX "TeleConsult_providerId_status_idx" ON "TeleConsult"("providerId", "status");

-- CreateIndex
CREATE INDEX "TeleConsult_userId_status_idx" ON "TeleConsult"("userId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "TeleConsult_userId_idempotencyKey_key" ON "TeleConsult"("userId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "TeleMessage_consultId_createdAt_idx" ON "TeleMessage"("consultId", "createdAt");

-- CreateIndex
CREATE INDEX "TeleShare_consultId_idx" ON "TeleShare"("consultId");

-- CreateIndex
CREATE UNIQUE INDEX "Prescription_code_key" ON "Prescription"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Prescription_consultId_key" ON "Prescription"("consultId");

-- CreateIndex
CREATE UNIQUE INDEX "TeleFeedback_consultId_key" ON "TeleFeedback"("consultId");

-- AddForeignKey
ALTER TABLE "TeleProvider" ADD CONSTRAINT "TeleProvider_professionalId_fkey" FOREIGN KEY ("professionalId") REFERENCES "Professional"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeleProvider" ADD CONSTRAINT "TeleProvider_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeleConsult" ADD CONSTRAINT "TeleConsult_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeleConsult" ADD CONSTRAINT "TeleConsult_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "TeleProvider"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeleConsult" ADD CONSTRAINT "TeleConsult_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeleConsult" ADD CONSTRAINT "TeleConsult_followUpOfId_fkey" FOREIGN KEY ("followUpOfId") REFERENCES "TeleConsult"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeleConsult" ADD CONSTRAINT "TeleConsult_benefitUsageId_fkey" FOREIGN KEY ("benefitUsageId") REFERENCES "BenefitUsage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeleMessage" ADD CONSTRAINT "TeleMessage_consultId_fkey" FOREIGN KEY ("consultId") REFERENCES "TeleConsult"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeleShare" ADD CONSTRAINT "TeleShare_consultId_fkey" FOREIGN KEY ("consultId") REFERENCES "TeleConsult"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prescription" ADD CONSTRAINT "Prescription_consultId_fkey" FOREIGN KEY ("consultId") REFERENCES "TeleConsult"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeleFeedback" ADD CONSTRAINT "TeleFeedback_consultId_fkey" FOREIGN KEY ("consultId") REFERENCES "TeleConsult"("id") ON DELETE CASCADE ON UPDATE CASCADE;
