-- CreateEnum
CREATE TYPE "TestOrderStatus" AS ENUM ('ISSUED', 'CANCELLED');

-- CreateTable
CREATE TABLE "TestOrder" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "professionalId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "teleConsultId" TEXT,
    "appointmentId" TEXT,
    "cipher" TEXT NOT NULL,
    "itemCount" INTEGER NOT NULL,
    "imaging" BOOLEAN NOT NULL DEFAULT false,
    "urgency" TEXT NOT NULL DEFAULT 'ROUTINE',
    "status" "TestOrderStatus" NOT NULL DEFAULT 'ISSUED',
    "cancelReason" TEXT,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "validUntil" TIMESTAMP(3) NOT NULL,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "TestOrder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TestOrder_code_key" ON "TestOrder"("code");

-- CreateIndex
CREATE INDEX "TestOrder_userId_idx" ON "TestOrder"("userId");

-- CreateIndex
CREATE INDEX "TestOrder_professionalId_idx" ON "TestOrder"("professionalId");

-- CreateIndex
CREATE INDEX "TestOrder_teleConsultId_idx" ON "TestOrder"("teleConsultId");

-- CreateIndex
CREATE INDEX "TestOrder_appointmentId_idx" ON "TestOrder"("appointmentId");

-- AddForeignKey
ALTER TABLE "TestOrder" ADD CONSTRAINT "TestOrder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TestOrder" ADD CONSTRAINT "TestOrder_professionalId_fkey" FOREIGN KEY ("professionalId") REFERENCES "Professional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TestOrder" ADD CONSTRAINT "TestOrder_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
