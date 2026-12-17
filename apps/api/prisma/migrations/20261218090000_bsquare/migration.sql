-- CreateEnum
CREATE TYPE "ChildConsentPurpose" AS ENUM ('PROFILE', 'GROWTH_TRACKING', 'SCHOOL_SCREENING', 'SCHOOL_COMMUNICATIONS', 'EXPERT_SHARING');

-- CreateEnum
CREATE TYPE "ChildScreeningKind" AS ENUM ('GROWTH', 'VISION', 'HEARING', 'DENTAL', 'GENERAL');

-- CreateEnum
CREATE TYPE "ChildScreeningOutcome" AS ENUM ('NO_CONCERN', 'FOLLOW_UP_ADVISED', 'REFER_TO_SPECIALIST');

-- CreateEnum
CREATE TYPE "GrowthSource" AS ENUM ('PARENT', 'PROFESSIONAL', 'SCHOOL_CAMP');

-- CreateEnum
CREATE TYPE "SchoolEnrolmentStatus" AS ENUM ('INVITED', 'LINKED', 'DECLINED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "SchoolCampStatus" AS ENUM ('REQUESTED', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'DECLINED');

-- CreateEnum
CREATE TYPE "CampAttendanceStatus" AS ENUM ('PRESENT', 'ABSENT', 'EXCUSED');

-- CreateEnum
CREATE TYPE "SafeguardingCategory" AS ENUM ('PHYSICAL', 'EMOTIONAL', 'SEXUAL', 'NEGLECT', 'BULLYING', 'ONLINE', 'STAFF_CONDUCT', 'OTHER');

-- CreateEnum
CREATE TYPE "SafeguardingStatus" AS ENUM ('OPEN', 'ACKNOWLEDGED', 'REFERRED', 'CLOSED');

-- AlterEnum
ALTER TYPE "CredentialType" ADD VALUE 'SCHOOL_RECOGNITION';

-- AlterEnum
ALTER TYPE "OrgType" ADD VALUE 'SCHOOL';

-- CreateTable
CREATE TABLE "BsqChild" (
    "id" TEXT NOT NULL,
    "guardianUserId" TEXT NOT NULL,
    "familyMemberId" TEXT NOT NULL,
    "cardNumber" TEXT NOT NULL,
    "qrToken" TEXT NOT NULL,
    "relationship" TEXT NOT NULL,
    "closedAt" TIMESTAMP(3),
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BsqChild_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BsqConsent" (
    "id" TEXT NOT NULL,
    "childId" TEXT NOT NULL,
    "purpose" "ChildConsentPurpose" NOT NULL,
    "version" TEXT NOT NULL,
    "grantedByUserId" TEXT NOT NULL,
    "relationship" TEXT NOT NULL,
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "withdrawnAt" TIMESTAMP(3),

    CONSTRAINT "BsqConsent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BsqGrowth" (
    "id" TEXT NOT NULL,
    "childId" TEXT NOT NULL,
    "measuredOn" TIMESTAMP(3) NOT NULL,
    "heightCm" DOUBLE PRECISION,
    "weightKg" DOUBLE PRECISION,
    "headCm" DOUBLE PRECISION,
    "source" "GrowthSource" NOT NULL,
    "recordedByUserId" TEXT NOT NULL,
    "orgId" TEXT,
    "screeningId" TEXT,
    "heightPercentile" DOUBLE PRECISION,
    "weightPercentile" DOUBLE PRECISION,
    "bmiPercentile" DOUBLE PRECISION,
    "percentileNote" TEXT,
    "percentileById" TEXT,
    "percentileAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BsqGrowth_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BsqScreening" (
    "id" TEXT NOT NULL,
    "childId" TEXT NOT NULL,
    "campId" TEXT,
    "orgId" TEXT NOT NULL,
    "professionalId" TEXT,
    "kind" "ChildScreeningKind" NOT NULL,
    "outcome" "ChildScreeningOutcome" NOT NULL,
    "detailsEnc" TEXT NOT NULL,
    "recordedByUserId" TEXT NOT NULL,
    "releasedAt" TIMESTAMP(3),
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BsqScreening_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BsqChecklist" (
    "id" TEXT NOT NULL,
    "childId" TEXT NOT NULL,
    "band" TEXT NOT NULL,
    "answers" JSONB NOT NULL,
    "completedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BsqChecklist_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BsqWellnessLog" (
    "id" TEXT NOT NULL,
    "childId" TEXT NOT NULL,
    "loggedOn" DATE NOT NULL,
    "sleepHours" DOUBLE PRECISION,
    "activeMinutes" INTEGER,
    "screenMinutes" INTEGER,
    "fruitVegServings" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BsqWellnessLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SchoolProfile" (
    "orgId" TEXT NOT NULL,
    "board" TEXT NOT NULL DEFAULT 'STATE',
    "udiseCode" TEXT,
    "principalName" TEXT NOT NULL DEFAULT '',
    "safeguardingLeadName" TEXT NOT NULL DEFAULT '',
    "safeguardingLeadPhone" TEXT NOT NULL DEFAULT '',
    "studentCount" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SchoolProfile_pkey" PRIMARY KEY ("orgId")
);

-- CreateTable
CREATE TABLE "SchoolEnrolment" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "studentRef" TEXT NOT NULL,
    "studentName" TEXT NOT NULL,
    "classSection" TEXT NOT NULL,
    "guardianPhoneHash" TEXT NOT NULL,
    "guardianPhoneLast4" TEXT NOT NULL,
    "inviteCode" TEXT NOT NULL,
    "inviteExpiresAt" TIMESTAMP(3) NOT NULL,
    "status" "SchoolEnrolmentStatus" NOT NULL DEFAULT 'INVITED',
    "childId" TEXT,
    "linkedAt" TIMESTAMP(3),
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SchoolEnrolment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SchoolCamp" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "schoolOrgId" TEXT NOT NULL,
    "providerOrgId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "kinds" "ChildScreeningKind"[],
    "classes" TEXT[],
    "notes" TEXT,
    "status" "SchoolCampStatus" NOT NULL DEFAULT 'REQUESTED',
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "completedAt" TIMESTAMP(3),
    "createdByUserId" TEXT NOT NULL,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SchoolCamp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BsqCampAttendance" (
    "id" TEXT NOT NULL,
    "campId" TEXT NOT NULL,
    "enrolmentId" TEXT NOT NULL,
    "status" "CampAttendanceStatus" NOT NULL,
    "markedByUserId" TEXT NOT NULL,
    "markedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BsqCampAttendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SchoolNotice" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'GENERAL',
    "eventOn" TIMESTAMP(3),
    "classes" TEXT[],
    "createdByUserId" TEXT NOT NULL,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SchoolNotice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SafeguardingConcern" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "orgId" TEXT,
    "reporterUserId" TEXT NOT NULL,
    "category" "SafeguardingCategory" NOT NULL,
    "detailsEnc" TEXT NOT NULL,
    "historyEnc" TEXT NOT NULL,
    "immediateDanger" BOOLEAN NOT NULL DEFAULT false,
    "status" "SafeguardingStatus" NOT NULL DEFAULT 'OPEN',
    "referredTo" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SafeguardingConcern_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BsqChild_familyMemberId_key" ON "BsqChild"("familyMemberId");

-- CreateIndex
CREATE UNIQUE INDEX "BsqChild_cardNumber_key" ON "BsqChild"("cardNumber");

-- CreateIndex
CREATE UNIQUE INDEX "BsqChild_qrToken_key" ON "BsqChild"("qrToken");

-- CreateIndex
CREATE INDEX "BsqChild_guardianUserId_idx" ON "BsqChild"("guardianUserId");

-- CreateIndex
CREATE INDEX "BsqConsent_childId_purpose_idx" ON "BsqConsent"("childId", "purpose");

-- CreateIndex
CREATE INDEX "BsqGrowth_childId_measuredOn_idx" ON "BsqGrowth"("childId", "measuredOn");

-- CreateIndex
CREATE INDEX "BsqScreening_childId_idx" ON "BsqScreening"("childId");

-- CreateIndex
CREATE INDEX "BsqScreening_orgId_idx" ON "BsqScreening"("orgId");

-- CreateIndex
CREATE UNIQUE INDEX "BsqScreening_campId_childId_kind_key" ON "BsqScreening"("campId", "childId", "kind");

-- CreateIndex
CREATE INDEX "BsqChecklist_childId_idx" ON "BsqChecklist"("childId");

-- CreateIndex
CREATE UNIQUE INDEX "BsqWellnessLog_childId_loggedOn_key" ON "BsqWellnessLog"("childId", "loggedOn");

-- CreateIndex
CREATE UNIQUE INDEX "SchoolEnrolment_inviteCode_key" ON "SchoolEnrolment"("inviteCode");

-- CreateIndex
CREATE INDEX "SchoolEnrolment_childId_idx" ON "SchoolEnrolment"("childId");

-- CreateIndex
CREATE UNIQUE INDEX "SchoolEnrolment_orgId_studentRef_key" ON "SchoolEnrolment"("orgId", "studentRef");

-- CreateIndex
CREATE UNIQUE INDEX "SchoolCamp_code_key" ON "SchoolCamp"("code");

-- CreateIndex
CREATE INDEX "SchoolCamp_schoolOrgId_date_idx" ON "SchoolCamp"("schoolOrgId", "date");

-- CreateIndex
CREATE INDEX "SchoolCamp_providerOrgId_status_idx" ON "SchoolCamp"("providerOrgId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "BsqCampAttendance_campId_enrolmentId_key" ON "BsqCampAttendance"("campId", "enrolmentId");

-- CreateIndex
CREATE INDEX "SchoolNotice_orgId_createdAt_idx" ON "SchoolNotice"("orgId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "SafeguardingConcern_code_key" ON "SafeguardingConcern"("code");

-- CreateIndex
CREATE INDEX "SafeguardingConcern_orgId_status_idx" ON "SafeguardingConcern"("orgId", "status");

-- CreateIndex
CREATE INDEX "SafeguardingConcern_status_idx" ON "SafeguardingConcern"("status");

-- AddForeignKey
ALTER TABLE "BsqChild" ADD CONSTRAINT "BsqChild_guardianUserId_fkey" FOREIGN KEY ("guardianUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BsqChild" ADD CONSTRAINT "BsqChild_familyMemberId_fkey" FOREIGN KEY ("familyMemberId") REFERENCES "FamilyMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BsqConsent" ADD CONSTRAINT "BsqConsent_childId_fkey" FOREIGN KEY ("childId") REFERENCES "BsqChild"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BsqGrowth" ADD CONSTRAINT "BsqGrowth_childId_fkey" FOREIGN KEY ("childId") REFERENCES "BsqChild"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BsqScreening" ADD CONSTRAINT "BsqScreening_childId_fkey" FOREIGN KEY ("childId") REFERENCES "BsqChild"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BsqScreening" ADD CONSTRAINT "BsqScreening_campId_fkey" FOREIGN KEY ("campId") REFERENCES "SchoolCamp"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BsqScreening" ADD CONSTRAINT "BsqScreening_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BsqChecklist" ADD CONSTRAINT "BsqChecklist_childId_fkey" FOREIGN KEY ("childId") REFERENCES "BsqChild"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BsqWellnessLog" ADD CONSTRAINT "BsqWellnessLog_childId_fkey" FOREIGN KEY ("childId") REFERENCES "BsqChild"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolProfile" ADD CONSTRAINT "SchoolProfile_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolEnrolment" ADD CONSTRAINT "SchoolEnrolment_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolEnrolment" ADD CONSTRAINT "SchoolEnrolment_childId_fkey" FOREIGN KEY ("childId") REFERENCES "BsqChild"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolCamp" ADD CONSTRAINT "SchoolCamp_schoolOrgId_fkey" FOREIGN KEY ("schoolOrgId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolCamp" ADD CONSTRAINT "SchoolCamp_providerOrgId_fkey" FOREIGN KEY ("providerOrgId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BsqCampAttendance" ADD CONSTRAINT "BsqCampAttendance_campId_fkey" FOREIGN KEY ("campId") REFERENCES "SchoolCamp"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BsqCampAttendance" ADD CONSTRAINT "BsqCampAttendance_enrolmentId_fkey" FOREIGN KEY ("enrolmentId") REFERENCES "SchoolEnrolment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolNotice" ADD CONSTRAINT "SchoolNotice_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SafeguardingConcern" ADD CONSTRAINT "SafeguardingConcern_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

