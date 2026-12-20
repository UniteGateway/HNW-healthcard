-- AlterEnum
ALTER TYPE "RecordSource" ADD VALUE 'HNW_HOSPITAL';

-- CreateTable
CREATE TABLE "Admission" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "hospitalOrgId" TEXT NOT NULL,
    "bookingId" TEXT,
    "source" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'REQUESTED',
    "patientCipher" TEXT NOT NULL,
    "plannedFor" TIMESTAMP(3) NOT NULL,
    "instructionsCipher" TEXT,
    "estimatePaise" INTEGER,
    "ward" TEXT,
    "admittingProfessionalId" TEXT,
    "checklist" JSONB NOT NULL DEFAULT '[]',
    "paymentMode" TEXT NOT NULL DEFAULT 'SELF_PAY',
    "policyId" TEXT,
    "claimId" TEXT,
    "insurance" JSONB NOT NULL DEFAULT '{}',
    "dischargeCipher" TEXT,
    "signingProfessionalId" TEXT,
    "medicalRecordId" TEXT,
    "billFinalisedAt" TIMESTAMP(3),
    "declineReason" TEXT,
    "cancelReason" TEXT,
    "cancelledBy" TEXT,
    "admittedAt" TIMESTAMP(3),
    "dischargedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Admission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdmissionBillItem" (
    "id" TEXT NOT NULL,
    "admissionId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitPaise" INTEGER NOT NULL,
    "taxBps" INTEGER NOT NULL DEFAULT 0,
    "addedById" TEXT NOT NULL,
    "voidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdmissionBillItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdmissionPayment" (
    "id" TEXT NOT NULL,
    "admissionId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "reference" TEXT,
    "recordedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdmissionPayment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Admission_code_key" ON "Admission"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Admission_bookingId_key" ON "Admission"("bookingId");

-- CreateIndex
CREATE INDEX "Admission_hospitalOrgId_status_idx" ON "Admission"("hospitalOrgId", "status");

-- CreateIndex
CREATE INDEX "Admission_userId_idx" ON "Admission"("userId");

-- CreateIndex
CREATE INDEX "AdmissionBillItem_admissionId_idx" ON "AdmissionBillItem"("admissionId");

-- CreateIndex
CREATE INDEX "AdmissionPayment_admissionId_idx" ON "AdmissionPayment"("admissionId");

-- AddForeignKey
ALTER TABLE "AdmissionBillItem" ADD CONSTRAINT "AdmissionBillItem_admissionId_fkey" FOREIGN KEY ("admissionId") REFERENCES "Admission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdmissionPayment" ADD CONSTRAINT "AdmissionPayment_admissionId_fkey" FOREIGN KEY ("admissionId") REFERENCES "Admission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

