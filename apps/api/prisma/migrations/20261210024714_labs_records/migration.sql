-- CreateEnum
CREATE TYPE "LabCategory" AS ENUM ('PATHOLOGY', 'IMAGING', 'CARDIAC', 'PACKAGE');

-- CreateEnum
CREATE TYPE "SampleType" AS ENUM ('BLOOD', 'URINE', 'STOOL', 'SWAB', 'NONE');

-- CreateEnum
CREATE TYPE "ImagingModality" AS ENUM ('MRI', 'CT', 'XRAY', 'ULTRASOUND', 'MAMMOGRAPHY');

-- CreateEnum
CREATE TYPE "LabSlotKind" AS ENUM ('HOME_COLLECTION', 'LAB_VISIT', 'IMAGING');

-- CreateEnum
CREATE TYPE "LabBookingStatus" AS ENUM ('BOOKED', 'COLLECTED', 'PROCESSING', 'REPORT_READY', 'CANCELLED', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "RxStatus" AS ENUM ('NOT_REQUIRED', 'PENDING', 'VERIFIED', 'REJECTED');

-- CreateEnum
CREATE TYPE "RecordKind" AS ENUM ('LAB_REPORT', 'IMAGING', 'PRESCRIPTION', 'DISCHARGE_SUMMARY', 'CONSULTATION', 'VACCINATION', 'OTHER');

-- CreateEnum
CREATE TYPE "RecordSource" AS ENUM ('UPLOAD', 'HNW_LAB', 'HNW_TELE');

-- CreateTable
CREATE TABLE "LabTest" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "LabCategory" NOT NULL,
    "modality" "ImagingModality",
    "sampleType" "SampleType" NOT NULL,
    "requiresPrescription" BOOLEAN NOT NULL DEFAULT false,
    "homeCollection" BOOLEAN NOT NULL DEFAULT false,
    "fastingHours" INTEGER NOT NULL DEFAULT 0,
    "preparation" TEXT,
    "turnaroundHours" INTEGER NOT NULL,
    "pricePaise" INTEGER NOT NULL,
    "benefitCode" TEXT,
    "parameters" JSONB NOT NULL DEFAULT '[]',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LabTest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LabSlot" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "kind" "LabSlotKind" NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "capacity" INTEGER NOT NULL,
    "booked" INTEGER NOT NULL DEFAULT 0,
    "memberFree" INTEGER NOT NULL DEFAULT 0,
    "freeBooked" INTEGER NOT NULL DEFAULT 0,
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LabSlot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LabBooking" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "slotId" TEXT NOT NULL,
    "kind" "LabSlotKind" NOT NULL,
    "freePlace" BOOLEAN NOT NULL DEFAULT false,
    "status" "LabBookingStatus" NOT NULL DEFAULT 'BOOKED',
    "rxStatus" "RxStatus" NOT NULL DEFAULT 'NOT_REQUIRED',
    "rxNote" TEXT,
    "rxCipher" TEXT,
    "patientCipher" TEXT NOT NULL,
    "totalPaise" INTEGER NOT NULL,
    "feePaise" INTEGER NOT NULL,
    "gateway" TEXT,
    "gatewayRef" TEXT,
    "paidAt" TIMESTAMP(3),
    "refundedAt" TIMESTAMP(3),
    "refundRef" TEXT,
    "settledAt" TIMESTAMP(3),
    "benefitUsageId" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "collectedAt" TIMESTAMP(3),
    "reportAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,
    "consentAt" TIMESTAMP(3) NOT NULL,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LabBooking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LabBookingItem" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "testId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "pricePaise" INTEGER NOT NULL,

    CONSTRAINT "LabBookingItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LabBookingEvent" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "note" TEXT,
    "actorUserId" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LabBookingEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LabReport" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "resultsCipher" TEXT NOT NULL,
    "fileId" TEXT,
    "releasedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "releasedById" TEXT NOT NULL,

    CONSTRAINT "LabReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoredFile" (
    "id" TEXT NOT NULL,
    "ownerUserId" TEXT,
    "orgId" TEXT,
    "storageKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoredFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MedicalRecord" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "RecordKind" NOT NULL,
    "source" "RecordSource" NOT NULL,
    "title" TEXT NOT NULL,
    "recordDate" TIMESTAMP(3) NOT NULL,
    "provider" TEXT,
    "notesCipher" TEXT,
    "fileId" TEXT,
    "labBookingId" TEXT,
    "deletedAt" TIMESTAMP(3),
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MedicalRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecordShare" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "professionalId" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecordShare_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecordShareItem" (
    "shareId" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,

    CONSTRAINT "RecordShareItem_pkey" PRIMARY KEY ("shareId","recordId")
);

-- CreateTable
CREATE TABLE "RecordAccess" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "shareId" TEXT,
    "viewerUserId" TEXT NOT NULL,
    "viewerName" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecordAccess_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LabTest_category_active_idx" ON "LabTest"("category", "active");

-- CreateIndex
CREATE UNIQUE INDEX "LabTest_orgId_code_key" ON "LabTest"("orgId", "code");

-- CreateIndex
CREATE INDEX "LabSlot_orgId_startsAt_idx" ON "LabSlot"("orgId", "startsAt");

-- CreateIndex
CREATE UNIQUE INDEX "LabSlot_orgId_kind_startsAt_key" ON "LabSlot"("orgId", "kind", "startsAt");

-- CreateIndex
CREATE UNIQUE INDEX "LabBooking_code_key" ON "LabBooking"("code");

-- CreateIndex
CREATE UNIQUE INDEX "LabBooking_benefitUsageId_key" ON "LabBooking"("benefitUsageId");

-- CreateIndex
CREATE INDEX "LabBooking_orgId_status_idx" ON "LabBooking"("orgId", "status");

-- CreateIndex
CREATE INDEX "LabBooking_userId_createdAt_idx" ON "LabBooking"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "LabBooking_userId_idempotencyKey_key" ON "LabBooking"("userId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "LabBookingEvent_bookingId_at_idx" ON "LabBookingEvent"("bookingId", "at");

-- CreateIndex
CREATE UNIQUE INDEX "LabReport_bookingId_key" ON "LabReport"("bookingId");

-- CreateIndex
CREATE UNIQUE INDEX "LabReport_fileId_key" ON "LabReport"("fileId");

-- CreateIndex
CREATE UNIQUE INDEX "StoredFile_storageKey_key" ON "StoredFile"("storageKey");

-- CreateIndex
CREATE UNIQUE INDEX "MedicalRecord_fileId_key" ON "MedicalRecord"("fileId");

-- CreateIndex
CREATE UNIQUE INDEX "MedicalRecord_labBookingId_key" ON "MedicalRecord"("labBookingId");

-- CreateIndex
CREATE INDEX "MedicalRecord_userId_recordDate_idx" ON "MedicalRecord"("userId", "recordDate");

-- CreateIndex
CREATE INDEX "RecordShare_professionalId_expiresAt_idx" ON "RecordShare"("professionalId", "expiresAt");

-- CreateIndex
CREATE INDEX "RecordShare_userId_createdAt_idx" ON "RecordShare"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "RecordAccess_recordId_at_idx" ON "RecordAccess"("recordId", "at");

-- AddForeignKey
ALTER TABLE "LabTest" ADD CONSTRAINT "LabTest_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabSlot" ADD CONSTRAINT "LabSlot_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabBooking" ADD CONSTRAINT "LabBooking_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabBooking" ADD CONSTRAINT "LabBooking_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabBooking" ADD CONSTRAINT "LabBooking_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "LabSlot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabBooking" ADD CONSTRAINT "LabBooking_benefitUsageId_fkey" FOREIGN KEY ("benefitUsageId") REFERENCES "BenefitUsage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabBookingItem" ADD CONSTRAINT "LabBookingItem_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "LabBooking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabBookingItem" ADD CONSTRAINT "LabBookingItem_testId_fkey" FOREIGN KEY ("testId") REFERENCES "LabTest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabBookingEvent" ADD CONSTRAINT "LabBookingEvent_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "LabBooking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabReport" ADD CONSTRAINT "LabReport_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "LabBooking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabReport" ADD CONSTRAINT "LabReport_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "StoredFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoredFile" ADD CONSTRAINT "StoredFile_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MedicalRecord" ADD CONSTRAINT "MedicalRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MedicalRecord" ADD CONSTRAINT "MedicalRecord_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "StoredFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MedicalRecord" ADD CONSTRAINT "MedicalRecord_labBookingId_fkey" FOREIGN KEY ("labBookingId") REFERENCES "LabBooking"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecordShare" ADD CONSTRAINT "RecordShare_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecordShare" ADD CONSTRAINT "RecordShare_professionalId_fkey" FOREIGN KEY ("professionalId") REFERENCES "Professional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecordShareItem" ADD CONSTRAINT "RecordShareItem_shareId_fkey" FOREIGN KEY ("shareId") REFERENCES "RecordShare"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecordShareItem" ADD CONSTRAINT "RecordShareItem_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "MedicalRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecordAccess" ADD CONSTRAINT "RecordAccess_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "MedicalRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecordAccess" ADD CONSTRAINT "RecordAccess_shareId_fkey" FOREIGN KEY ("shareId") REFERENCES "RecordShare"("id") ON DELETE SET NULL ON UPDATE CASCADE;
