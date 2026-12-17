-- AlterEnum
ALTER TYPE "OrgType" ADD VALUE 'KIOSK_OPERATOR';

-- AlterEnum
ALTER TYPE "VoucherPurpose" ADD VALUE 'KIOSK';

-- CreateTable
CREATE TABLE "Kiosk" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "addressLine" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "pincode" TEXT NOT NULL,
    "hours" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reviewNote" TEXT,
    "approvedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Kiosk_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KioskDevice" (
    "id" TEXT NOT NULL,
    "kioskId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "make" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "serialNumber" TEXT NOT NULL,
    "calibratedAt" TIMESTAMP(3) NOT NULL,
    "calibrationDueAt" TIMESTAMP(3) NOT NULL,
    "certificateRef" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KioskDevice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KioskDeviceCheck" (
    "id" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "checkedById" TEXT NOT NULL,
    "result" TEXT NOT NULL,
    "note" TEXT,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KioskDeviceCheck_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KioskSession" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "kioskId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "holderMasked" TEXT NOT NULL,
    "operatorUserId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "consentAt" TIMESTAMP(3) NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "feePaise" INTEGER NOT NULL DEFAULT 0,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "KioskSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KioskMeasurement" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "valuesCipher" TEXT NOT NULL,
    "flag" TEXT NOT NULL,
    "takenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KioskMeasurement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KioskReferral" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "specialty" TEXT NOT NULL,
    "urgency" TEXT NOT NULL,
    "noteCipher" TEXT,
    "reasons" TEXT[],
    "status" TEXT NOT NULL DEFAULT 'SUGGESTED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KioskReferral_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KioskSale" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "kioskId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "operatorUserId" TEXT NOT NULL,
    "voucherOrderId" TEXT NOT NULL,
    "voucherId" TEXT NOT NULL,
    "tier" TEXT NOT NULL,
    "buyerName" TEXT NOT NULL,
    "buyerPhoneCipher" TEXT NOT NULL,
    "buyerMasked" TEXT NOT NULL,
    "basePaise" INTEGER NOT NULL,
    "totalPaise" INTEGER NOT NULL,
    "commissionPaise" INTEGER NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KioskSale_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KioskTicket" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "kioskId" TEXT NOT NULL,
    "deviceId" TEXT,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "resolution" TEXT,
    "raisedById" TEXT NOT NULL,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KioskTicket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KioskPayout" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "grossPaise" INTEGER NOT NULL,
    "tdsPaise" INTEGER NOT NULL,
    "netPaise" INTEGER NOT NULL,
    "reference" TEXT,
    "createdById" TEXT NOT NULL,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KioskPayout_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Kiosk_code_key" ON "Kiosk"("code");

-- CreateIndex
CREATE INDEX "Kiosk_orgId_idx" ON "Kiosk"("orgId");

-- CreateIndex
CREATE INDEX "Kiosk_status_idx" ON "Kiosk"("status");

-- CreateIndex
CREATE UNIQUE INDEX "KioskDevice_kioskId_serialNumber_key" ON "KioskDevice"("kioskId", "serialNumber");

-- CreateIndex
CREATE INDEX "KioskDeviceCheck_deviceId_checkedAt_idx" ON "KioskDeviceCheck"("deviceId", "checkedAt");

-- CreateIndex
CREATE UNIQUE INDEX "KioskSession_code_key" ON "KioskSession"("code");

-- CreateIndex
CREATE INDEX "KioskSession_kioskId_startedAt_idx" ON "KioskSession"("kioskId", "startedAt");

-- CreateIndex
CREATE INDEX "KioskSession_userId_startedAt_idx" ON "KioskSession"("userId", "startedAt");

-- CreateIndex
CREATE INDEX "KioskMeasurement_userId_takenAt_idx" ON "KioskMeasurement"("userId", "takenAt");

-- CreateIndex
CREATE INDEX "KioskMeasurement_sessionId_idx" ON "KioskMeasurement"("sessionId");

-- CreateIndex
CREATE UNIQUE INDEX "KioskReferral_sessionId_key" ON "KioskReferral"("sessionId");

-- CreateIndex
CREATE INDEX "KioskReferral_userId_idx" ON "KioskReferral"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "KioskSale_code_key" ON "KioskSale"("code");

-- CreateIndex
CREATE UNIQUE INDEX "KioskSale_voucherOrderId_key" ON "KioskSale"("voucherOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "KioskSale_voucherId_key" ON "KioskSale"("voucherId");

-- CreateIndex
CREATE UNIQUE INDEX "KioskSale_idempotencyKey_key" ON "KioskSale"("idempotencyKey");

-- CreateIndex
CREATE INDEX "KioskSale_orgId_createdAt_idx" ON "KioskSale"("orgId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "KioskTicket_code_key" ON "KioskTicket"("code");

-- CreateIndex
CREATE INDEX "KioskTicket_kioskId_status_idx" ON "KioskTicket"("kioskId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "KioskPayout_code_key" ON "KioskPayout"("code");

-- CreateIndex
CREATE INDEX "KioskPayout_orgId_createdAt_idx" ON "KioskPayout"("orgId", "createdAt");

-- AddForeignKey
ALTER TABLE "Kiosk" ADD CONSTRAINT "Kiosk_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KioskDevice" ADD CONSTRAINT "KioskDevice_kioskId_fkey" FOREIGN KEY ("kioskId") REFERENCES "Kiosk"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KioskDeviceCheck" ADD CONSTRAINT "KioskDeviceCheck_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "KioskDevice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KioskSession" ADD CONSTRAINT "KioskSession_kioskId_fkey" FOREIGN KEY ("kioskId") REFERENCES "Kiosk"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KioskMeasurement" ADD CONSTRAINT "KioskMeasurement_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "KioskSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KioskMeasurement" ADD CONSTRAINT "KioskMeasurement_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "KioskDevice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KioskReferral" ADD CONSTRAINT "KioskReferral_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "KioskSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KioskSale" ADD CONSTRAINT "KioskSale_kioskId_fkey" FOREIGN KEY ("kioskId") REFERENCES "Kiosk"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KioskTicket" ADD CONSTRAINT "KioskTicket_kioskId_fkey" FOREIGN KEY ("kioskId") REFERENCES "Kiosk"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KioskTicket" ADD CONSTRAINT "KioskTicket_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "KioskDevice"("id") ON DELETE SET NULL ON UPDATE CASCADE;
