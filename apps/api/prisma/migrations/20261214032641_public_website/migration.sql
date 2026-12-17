-- CreateEnum
CREATE TYPE "ContentKind" AS ENUM ('ARTICLE', 'STORY', 'EVENT', 'JOB');

-- CreateEnum
CREATE TYPE "ContentStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "EnquiryKind" AS ENUM ('CONTACT', 'CORPORATE', 'EVENT', 'CAREERS', 'GIFTING');

-- CreateEnum
CREATE TYPE "EnquiryStatus" AS ENUM ('NEW', 'IN_PROGRESS', 'CLOSED');

-- CreateTable
CREATE TABLE "SiteContent" (
    "id" TEXT NOT NULL,
    "kind" "ContentKind" NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "category" TEXT,
    "city" TEXT,
    "image" TEXT,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "location" TEXT,
    "capacity" INTEGER,
    "employment" TEXT,
    "department" TEXT,
    "illustrative" BOOLEAN NOT NULL DEFAULT false,
    "consentRef" TEXT,
    "status" "ContentStatus" NOT NULL DEFAULT 'DRAFT',
    "publishedAt" TIMESTAMP(3),
    "authorId" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SiteContent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Enquiry" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "kind" "EnquiryKind" NOT NULL,
    "topic" TEXT,
    "city" TEXT,
    "organisation" TEXT,
    "employees" TEXT,
    "contentId" TEXT,
    "contactCipher" TEXT NOT NULL,
    "emailHash" TEXT NOT NULL,
    "status" "EnquiryStatus" NOT NULL DEFAULT 'NEW',
    "assigneeId" TEXT,
    "note" TEXT,
    "closedAt" TIMESTAMP(3),
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Enquiry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SiteContent_slug_key" ON "SiteContent"("slug");

-- CreateIndex
CREATE INDEX "SiteContent_kind_status_publishedAt_idx" ON "SiteContent"("kind", "status", "publishedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Enquiry_code_key" ON "Enquiry"("code");

-- CreateIndex
CREATE INDEX "Enquiry_kind_status_createdAt_idx" ON "Enquiry"("kind", "status", "createdAt");

-- CreateIndex
CREATE INDEX "Enquiry_contentId_emailHash_idx" ON "Enquiry"("contentId", "emailHash");

-- AddForeignKey
ALTER TABLE "Enquiry" ADD CONSTRAINT "Enquiry_contentId_fkey" FOREIGN KEY ("contentId") REFERENCES "SiteContent"("id") ON DELETE SET NULL ON UPDATE CASCADE;
