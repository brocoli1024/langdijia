-- Non-destructive migration for platform operations (ops-011) - PostgreSQL

-- User suspension & token invalidation
ALTER TABLE "User" ADD COLUMN "suspendedAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "suspendedReason" TEXT;
ALTER TABLE "User" ADD COLUMN "suspendedById" TEXT;
ALTER TABLE "User" ADD COLUMN "tokenVersion" INTEGER NOT NULL DEFAULT 0;

-- Shelter disable / restore
ALTER TABLE "Shelter" ADD COLUMN "disabledAt" TIMESTAMP(3);
ALTER TABLE "Shelter" ADD COLUMN "disabledReason" TEXT;
ALTER TABLE "Shelter" ADD COLUMN "disabledById" TEXT;

-- Pet independent moderation status
ALTER TABLE "Pet" ADD COLUMN "moderationStatus" TEXT NOT NULL DEFAULT 'VISIBLE';
ALTER TABLE "Pet" ADD COLUMN "moderationReason" TEXT;
ALTER TABLE "Pet" ADD COLUMN "moderatedAt" TIMESTAMP(3);
ALTER TABLE "Pet" ADD COLUMN "moderatedById" TEXT;

CREATE INDEX "Pet_moderationStatus_status_idx" ON "Pet"("moderationStatus", "status");

-- Content reports
CREATE TABLE "ContentReport" (
    "id" TEXT NOT NULL,
    "reporterId" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetPetId" TEXT,
    "targetUserId" TEXT,
    "category" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "resolutionNote" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContentReport_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ContentReport_status_createdAt_idx" ON "ContentReport"("status", "createdAt");
CREATE INDEX "ContentReport_reporterId_targetType_status_idx" ON "ContentReport"("reporterId", "targetType", "status");
CREATE INDEX "ContentReport_targetPetId_idx" ON "ContentReport"("targetPetId");
CREATE INDEX "ContentReport_targetUserId_idx" ON "ContentReport"("targetUserId");

ALTER TABLE "ContentReport" ADD CONSTRAINT "ContentReport_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentReport" ADD CONSTRAINT "ContentReport_targetPetId_fkey" FOREIGN KEY ("targetPetId") REFERENCES "Pet"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentReport" ADD CONSTRAINT "ContentReport_targetUserId_fkey" FOREIGN KEY ("targetUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentReport" ADD CONSTRAINT "ContentReport_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Platform announcements & maintenance notices
CREATE TABLE "PlatformAnnouncement" (
    "id" TEXT NOT NULL,
    "titleZh" TEXT NOT NULL,
    "titleEn" TEXT NOT NULL,
    "bodyZh" TEXT NOT NULL,
    "bodyEn" TEXT NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'INFO',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "unpublishedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformAnnouncement_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PlatformAnnouncement_active_publishedAt_idx" ON "PlatformAnnouncement"("active", "publishedAt");

ALTER TABLE "PlatformAnnouncement" ADD CONSTRAINT "PlatformAnnouncement_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
