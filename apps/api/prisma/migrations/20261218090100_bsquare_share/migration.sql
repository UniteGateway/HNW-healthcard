-- CreateTable
CREATE TABLE "BsqShare" (
    "id" TEXT NOT NULL,
    "childId" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "viewCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BsqShare_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BsqShare_codeHash_key" ON "BsqShare"("codeHash");

-- CreateIndex
CREATE INDEX "BsqShare_childId_idx" ON "BsqShare"("childId");

-- AddForeignKey
ALTER TABLE "BsqShare" ADD CONSTRAINT "BsqShare_childId_fkey" FOREIGN KEY ("childId") REFERENCES "BsqChild"("id") ON DELETE CASCADE ON UPDATE CASCADE;

