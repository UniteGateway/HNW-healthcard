-- CreateEnum
CREATE TYPE "BloodGroup" AS ENUM ('A_POS', 'A_NEG', 'B_POS', 'B_NEG', 'AB_POS', 'AB_NEG', 'O_POS', 'O_NEG');

-- CreateEnum
CREATE TYPE "BloodComponent" AS ENUM ('WHOLE_BLOOD', 'PRBC', 'FFP', 'PLATELETS', 'CRYO');

-- CreateEnum
CREATE TYPE "BloodUnitStatus" AS ENUM ('QUARANTINE', 'AVAILABLE', 'RESERVED', 'ISSUED', 'DISCARDED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "BloodRequestStatus" AS ENUM ('SUBMITTED', 'ACCEPTED', 'ISSUED', 'DECLINED', 'CANCELLED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "BloodAppointmentStatus" AS ENUM ('BOOKED', 'CANCELLED', 'DONATED', 'DEFERRED', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "DonationKind" AS ENUM ('WHOLE_BLOOD', 'APHERESIS');

-- CreateEnum
CREATE TYPE "DonationTestStatus" AS ENUM ('PENDING', 'CLEAR', 'REACTIVE');

-- CreateEnum
CREATE TYPE "BloodDriveStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'CANCELLED', 'COMPLETED');

-- AlterEnum
ALTER TYPE "CredentialType" ADD VALUE 'BLOOD_CENTRE_LICENCE';

-- AlterEnum
ALTER TYPE "OrgType" ADD VALUE 'BLOOD_BANK';

-- CreateTable
CREATE TABLE "BloodBankProfile" (
    "orgId" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'PRIVATE',
    "open24x7" BOOLEAN NOT NULL DEFAULT false,
    "hours" TEXT,
    "helpline" TEXT,
    "componentSeparation" BOOLEAN NOT NULL DEFAULT true,
    "apheresis" BOOLEAN NOT NULL DEFAULT false,
    "slotMinutes" INTEGER NOT NULL DEFAULT 30,
    "donorsPerSlot" INTEGER NOT NULL DEFAULT 4,
    "openHour" INTEGER NOT NULL DEFAULT 9,
    "closeHour" INTEGER NOT NULL DEFAULT 17,
    "processingChargesPaise" JSONB NOT NULL DEFAULT '{}',
    "stockUpdatedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BloodBankProfile_pkey" PRIMARY KEY ("orgId")
);

-- CreateTable
CREATE TABLE "BloodDonor" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "donorCode" TEXT NOT NULL,
    "bloodGroup" "BloodGroup",
    "groupConfirmedAt" TIMESTAMP(3),
    "weightKg" INTEGER NOT NULL,
    "city" TEXT NOT NULL,
    "availableForAlerts" BOOLEAN NOT NULL DEFAULT true,
    "consentAt" TIMESTAMP(3) NOT NULL,
    "screenedAt" TIMESTAMP(3),
    "screeningOutcome" TEXT,
    "screeningUntil" TIMESTAMP(3),
    "screeningCipher" TEXT,
    "deferredUntil" TIMESTAMP(3),
    "deferredPermanently" BOOLEAN NOT NULL DEFAULT false,
    "deferralCipher" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BloodDonor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BloodDrive" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "venue" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "organiser" TEXT,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "capacity" INTEGER NOT NULL,
    "campApprovalRef" TEXT NOT NULL,
    "status" "BloodDriveStatus" NOT NULL DEFAULT 'DRAFT',
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BloodDrive_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BloodAppointment" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "donorId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "driveId" TEXT,
    "requestId" TEXT,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "kind" "DonationKind" NOT NULL DEFAULT 'WHOLE_BLOOD',
    "status" "BloodAppointmentStatus" NOT NULL DEFAULT 'BOOKED',
    "cancelledAt" TIMESTAMP(3),
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BloodAppointment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BloodDonation" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "donorId" TEXT NOT NULL,
    "appointmentId" TEXT,
    "driveId" TEXT,
    "bagNumber" TEXT NOT NULL,
    "kind" "DonationKind" NOT NULL DEFAULT 'WHOLE_BLOOD',
    "volumeMl" INTEGER NOT NULL,
    "donatedAt" TIMESTAMP(3) NOT NULL,
    "testStatus" "DonationTestStatus" NOT NULL DEFAULT 'PENDING',
    "testedAt" TIMESTAMP(3),
    "testsCipher" TEXT,
    "testedByUserId" TEXT,
    "confirmedGroup" "BloodGroup",
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BloodDonation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BloodUnit" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "donationId" TEXT,
    "unitNumber" TEXT NOT NULL,
    "bloodGroup" "BloodGroup",
    "component" "BloodComponent" NOT NULL,
    "volumeMl" INTEGER NOT NULL,
    "collectedAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "status" "BloodUnitStatus" NOT NULL DEFAULT 'QUARANTINE',
    "requestId" TEXT,
    "reservedAt" TIMESTAMP(3),
    "issuedAt" TIMESTAMP(3),
    "discardedAt" TIMESTAMP(3),
    "discardReason" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BloodUnit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BloodRequest" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "requesterId" TEXT NOT NULL,
    "hospitalOrgId" TEXT,
    "orgId" TEXT NOT NULL,
    "patientCipher" TEXT NOT NULL,
    "patientInitials" TEXT NOT NULL,
    "bloodGroup" "BloodGroup" NOT NULL,
    "component" "BloodComponent" NOT NULL,
    "units" INTEGER NOT NULL,
    "unitsReserved" INTEGER NOT NULL DEFAULT 0,
    "city" TEXT NOT NULL,
    "neededBy" TIMESTAMP(3) NOT NULL,
    "urgency" TEXT NOT NULL DEFAULT 'ROUTINE',
    "askDonors" BOOLEAN NOT NULL DEFAULT false,
    "donorsAlerted" INTEGER NOT NULL DEFAULT 0,
    "status" "BloodRequestStatus" NOT NULL DEFAULT 'SUBMITTED',
    "decisionNote" TEXT,
    "acceptedAt" TIMESTAMP(3),
    "issuedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BloodRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BloodDonorResponse" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "donorId" TEXT NOT NULL,
    "willing" BOOLEAN NOT NULL,
    "alertedAt" TIMESTAMP(3),
    "respondedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BloodDonorResponse_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BloodDonor_userId_key" ON "BloodDonor"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "BloodDonor_donorCode_key" ON "BloodDonor"("donorCode");

-- CreateIndex
CREATE INDEX "BloodDonor_city_bloodGroup_idx" ON "BloodDonor"("city", "bloodGroup");

-- CreateIndex
CREATE INDEX "BloodDrive_status_startsAt_idx" ON "BloodDrive"("status", "startsAt");

-- CreateIndex
CREATE UNIQUE INDEX "BloodAppointment_code_key" ON "BloodAppointment"("code");

-- CreateIndex
CREATE INDEX "BloodAppointment_orgId_startsAt_idx" ON "BloodAppointment"("orgId", "startsAt");

-- CreateIndex
CREATE INDEX "BloodAppointment_donorId_status_idx" ON "BloodAppointment"("donorId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "BloodDonation_appointmentId_key" ON "BloodDonation"("appointmentId");

-- CreateIndex
CREATE INDEX "BloodDonation_orgId_testStatus_idx" ON "BloodDonation"("orgId", "testStatus");

-- CreateIndex
CREATE UNIQUE INDEX "BloodDonation_orgId_bagNumber_key" ON "BloodDonation"("orgId", "bagNumber");

-- CreateIndex
CREATE INDEX "BloodUnit_orgId_status_bloodGroup_component_expiresAt_idx" ON "BloodUnit"("orgId", "status", "bloodGroup", "component", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "BloodUnit_orgId_unitNumber_key" ON "BloodUnit"("orgId", "unitNumber");

-- CreateIndex
CREATE UNIQUE INDEX "BloodRequest_code_key" ON "BloodRequest"("code");

-- CreateIndex
CREATE INDEX "BloodRequest_orgId_status_idx" ON "BloodRequest"("orgId", "status");

-- CreateIndex
CREATE INDEX "BloodRequest_requesterId_status_idx" ON "BloodRequest"("requesterId", "status");

-- CreateIndex
CREATE INDEX "BloodRequest_city_status_bloodGroup_idx" ON "BloodRequest"("city", "status", "bloodGroup");

-- CreateIndex
CREATE UNIQUE INDEX "BloodDonorResponse_requestId_donorId_key" ON "BloodDonorResponse"("requestId", "donorId");

-- AddForeignKey
ALTER TABLE "BloodBankProfile" ADD CONSTRAINT "BloodBankProfile_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BloodDonor" ADD CONSTRAINT "BloodDonor_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BloodDrive" ADD CONSTRAINT "BloodDrive_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BloodAppointment" ADD CONSTRAINT "BloodAppointment_donorId_fkey" FOREIGN KEY ("donorId") REFERENCES "BloodDonor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BloodAppointment" ADD CONSTRAINT "BloodAppointment_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BloodAppointment" ADD CONSTRAINT "BloodAppointment_driveId_fkey" FOREIGN KEY ("driveId") REFERENCES "BloodDrive"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BloodAppointment" ADD CONSTRAINT "BloodAppointment_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "BloodRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BloodDonation" ADD CONSTRAINT "BloodDonation_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BloodDonation" ADD CONSTRAINT "BloodDonation_donorId_fkey" FOREIGN KEY ("donorId") REFERENCES "BloodDonor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BloodDonation" ADD CONSTRAINT "BloodDonation_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "BloodAppointment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BloodDonation" ADD CONSTRAINT "BloodDonation_driveId_fkey" FOREIGN KEY ("driveId") REFERENCES "BloodDrive"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BloodUnit" ADD CONSTRAINT "BloodUnit_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BloodUnit" ADD CONSTRAINT "BloodUnit_donationId_fkey" FOREIGN KEY ("donationId") REFERENCES "BloodDonation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BloodUnit" ADD CONSTRAINT "BloodUnit_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "BloodRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BloodRequest" ADD CONSTRAINT "BloodRequest_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BloodRequest" ADD CONSTRAINT "BloodRequest_hospitalOrgId_fkey" FOREIGN KEY ("hospitalOrgId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BloodRequest" ADD CONSTRAINT "BloodRequest_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BloodDonorResponse" ADD CONSTRAINT "BloodDonorResponse_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "BloodRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BloodDonorResponse" ADD CONSTRAINT "BloodDonorResponse_donorId_fkey" FOREIGN KEY ("donorId") REFERENCES "BloodDonor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

