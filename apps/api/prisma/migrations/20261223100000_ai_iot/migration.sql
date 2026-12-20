-- CreateTable
CREATE TABLE "AiSettings" (
    "userId" TEXT NOT NULL,
    "useHealthData" BOOLEAN NOT NULL DEFAULT false,
    "useFinanceProfile" BOOLEAN NOT NULL DEFAULT false,
    "keepHistory" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiSettings_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "AiInteraction" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "feature" TEXT NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'GENERAL',
    "provider" TEXT NOT NULL,
    "model" TEXT,
    "contentCipher" TEXT,
    "dataUsed" TEXT[],
    "safetyFlags" TEXT[],
    "blocked" BOOLEAN NOT NULL DEFAULT false,
    "latencyMs" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiInteraction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IotDevice" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "tokenHint" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "lastSeenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "IotDevice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IotReading" (
    "id" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "valuesCipher" TEXT NOT NULL,
    "flag" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'DEVICE',
    "takenAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IotReading_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HealthAlert" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "readingId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "level" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "advice" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "note" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HealthAlert_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiInteraction_userId_createdAt_idx" ON "AiInteraction"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "IotDevice_tokenHash_key" ON "IotDevice"("tokenHash");

-- CreateIndex
CREATE INDEX "IotDevice_userId_idx" ON "IotDevice"("userId");

-- CreateIndex
CREATE INDEX "IotReading_userId_takenAt_idx" ON "IotReading"("userId", "takenAt");

-- CreateIndex
CREATE INDEX "IotReading_deviceId_createdAt_idx" ON "IotReading"("deviceId", "createdAt");

-- CreateIndex
CREATE INDEX "HealthAlert_userId_status_idx" ON "HealthAlert"("userId", "status");

-- AddForeignKey
ALTER TABLE "IotReading" ADD CONSTRAINT "IotReading_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "IotDevice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HealthAlert" ADD CONSTRAINT "HealthAlert_readingId_fkey" FOREIGN KEY ("readingId") REFERENCES "IotReading"("id") ON DELETE CASCADE ON UPDATE CASCADE;

