-- AlterTable
ALTER TABLE "MembershipOrder" ADD COLUMN     "agentId" TEXT;

-- CreateTable
CREATE TABLE "SalesAgent" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "businessName" TEXT,
    "gstin" TEXT,
    "panLast4" TEXT NOT NULL,
    "panCipher" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "channel" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "commissionBps" INTEGER,
    "payoutCipher" TEXT,
    "payoutHint" TEXT,
    "reviewNote" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "codeAcceptedAt" TIMESTAMP(3) NOT NULL,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalesAgent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentCommission" (
    "id" TEXT NOT NULL,
    "agentId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "orderCode" TEXT NOT NULL,
    "orderKind" TEXT NOT NULL,
    "tier" TEXT NOT NULL,
    "buyerInitials" TEXT NOT NULL,
    "basePaise" INTEGER NOT NULL,
    "rateBps" INTEGER NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'HELD',
    "releaseAt" TIMESTAMP(3) NOT NULL,
    "payoutId" TEXT,
    "reversedReason" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentCommission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentPayout" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "agentId" TEXT NOT NULL,
    "grossPaise" INTEGER NOT NULL,
    "tdsPaise" INTEGER NOT NULL,
    "netPaise" INTEGER NOT NULL,
    "method" TEXT NOT NULL,
    "reference" TEXT,
    "createdById" TEXT NOT NULL,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentPayout_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SalesAgent_userId_key" ON "SalesAgent"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "SalesAgent_code_key" ON "SalesAgent"("code");

-- CreateIndex
CREATE INDEX "SalesAgent_status_idx" ON "SalesAgent"("status");

-- CreateIndex
CREATE UNIQUE INDEX "AgentCommission_orderId_key" ON "AgentCommission"("orderId");

-- CreateIndex
CREATE INDEX "AgentCommission_agentId_status_idx" ON "AgentCommission"("agentId", "status");

-- CreateIndex
CREATE INDEX "AgentCommission_status_releaseAt_idx" ON "AgentCommission"("status", "releaseAt");

-- CreateIndex
CREATE UNIQUE INDEX "AgentPayout_code_key" ON "AgentPayout"("code");

-- CreateIndex
CREATE INDEX "AgentPayout_agentId_idx" ON "AgentPayout"("agentId");

-- CreateIndex
CREATE INDEX "MembershipOrder_agentId_idx" ON "MembershipOrder"("agentId");

-- AddForeignKey
ALTER TABLE "AgentCommission" ADD CONSTRAINT "AgentCommission_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "SalesAgent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentCommission" ADD CONSTRAINT "AgentCommission_payoutId_fkey" FOREIGN KEY ("payoutId") REFERENCES "AgentPayout"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentPayout" ADD CONSTRAINT "AgentPayout_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "SalesAgent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

