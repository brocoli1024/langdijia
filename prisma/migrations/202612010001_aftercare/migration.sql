-- CreateTable
CREATE TABLE "AdoptionJourney" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "applicationId" TEXT NOT NULL,
    "petId" TEXT NOT NULL,
    "shelterId" TEXT NOT NULL,
    "petName" TEXT NOT NULL,
    "handoffAt" DATETIME NOT NULL,
    "species" TEXT NOT NULL,
    "ageMonths" INTEGER NOT NULL,
    "neutered" BOOLEAN NOT NULL,
    "vaccinated" BOOLEAN NOT NULL,
    "microchipped" BOOLEAN NOT NULL,
    CONSTRAINT "AdoptionJourney_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "AdoptionApplication" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AdoptionJourney_petId_fkey" FOREIGN KEY ("petId") REFERENCES "Pet" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "JourneyTask" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "journeyId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "milestone" TEXT NOT NULL,
    "dueAt" DATETIME NOT NULL,
    "completedAt" DATETIME,
    "reminderCount" INTEGER NOT NULL DEFAULT 0,
    "lastRemindedAt" DATETIME,
    CONSTRAINT "JourneyTask_journeyId_fkey" FOREIGN KEY ("journeyId") REFERENCES "AdoptionJourney" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PetUpdatePhoto" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "applicationId" TEXT NOT NULL,
    "followupId" TEXT,
    "storageKey" TEXT NOT NULL,
    "thumbnailKey" TEXT NOT NULL,
    "takenAt" DATETIME NOT NULL,
    "caption" TEXT NOT NULL DEFAULT '',
    "visibility" TEXT NOT NULL DEFAULT 'SHELTER',
    "rejectionReason" TEXT,
    "promoSuitable" BOOLEAN NOT NULL DEFAULT false,
    "reviewedAt" DATETIME,
    "reviewedById" TEXT,
    "deletedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PetUpdatePhoto_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "AdoptionApplication" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "FaqItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "species" TEXT NOT NULL,
    "questionZh" TEXT NOT NULL,
    "questionEn" TEXT NOT NULL,
    "answerZh" TEXT NOT NULL,
    "answerEn" TEXT NOT NULL,
    "keywords" TEXT NOT NULL,
    "sourceSlug" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "AftercareQuestion" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AftercareQuestion_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "HelpRequest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "applicationId" TEXT NOT NULL,
    "followupId" TEXT,
    "bodyEncrypted" TEXT NOT NULL,
    "replyEncrypted" TEXT,
    "closedAt" DATETIME,
    "repliedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HelpRequest_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "AdoptionApplication" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_AdoptionFollowup" (
    "dietEncrypted" TEXT,
    "healthEncrypted" TEXT,
    "id" TEXT NOT NULL PRIMARY KEY,
    "applicationId" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "handoffAt" DATETIME NOT NULL,
    "dueAt" DATETIME NOT NULL,
    "submittedAt" DATETIME,
    "remindedAt" DATETIME,
    "wellbeing" TEXT,
    "noteEncrypted" TEXT,
    "acknowledgedAt" DATETIME,
    "acknowledgedById" TEXT,
    CONSTRAINT "AdoptionFollowup_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "AdoptionApplication" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AdoptionFollowup_acknowledgedById_fkey" FOREIGN KEY ("acknowledgedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_AdoptionFollowup" ("acknowledgedAt", "acknowledgedById", "applicationId", "dueAt", "handoffAt", "id", "noteEncrypted", "remindedAt", "sequence", "submittedAt", "wellbeing") SELECT "acknowledgedAt", "acknowledgedById", "applicationId", "dueAt", "handoffAt", "id", "noteEncrypted", "remindedAt", "sequence", "submittedAt", "wellbeing" FROM "AdoptionFollowup";
DROP TABLE "AdoptionFollowup";
ALTER TABLE "new_AdoptionFollowup" RENAME TO "AdoptionFollowup";
CREATE INDEX "AdoptionFollowup_submittedAt_remindedAt_dueAt_idx" ON "AdoptionFollowup"("submittedAt", "remindedAt", "dueAt");
CREATE UNIQUE INDEX "AdoptionFollowup_applicationId_sequence_key" ON "AdoptionFollowup"("applicationId", "sequence");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "AdoptionJourney_applicationId_key" ON "AdoptionJourney"("applicationId");

-- CreateIndex
CREATE INDEX "AdoptionJourney_petId_idx" ON "AdoptionJourney"("petId");

-- CreateIndex
CREATE INDEX "AdoptionJourney_shelterId_idx" ON "AdoptionJourney"("shelterId");

-- CreateIndex
CREATE INDEX "JourneyTask_kind_completedAt_dueAt_idx" ON "JourneyTask"("kind", "completedAt", "dueAt");

-- CreateIndex
CREATE UNIQUE INDEX "JourneyTask_journeyId_key_key" ON "JourneyTask"("journeyId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "PetUpdatePhoto_storageKey_key" ON "PetUpdatePhoto"("storageKey");

-- CreateIndex
CREATE UNIQUE INDEX "PetUpdatePhoto_thumbnailKey_key" ON "PetUpdatePhoto"("thumbnailKey");

-- CreateIndex
CREATE INDEX "PetUpdatePhoto_followupId_idx" ON "PetUpdatePhoto"("followupId");

-- CreateIndex
CREATE INDEX "PetUpdatePhoto_applicationId_createdAt_idx" ON "PetUpdatePhoto"("applicationId", "createdAt");

-- CreateIndex
CREATE INDEX "PetUpdatePhoto_visibility_deletedAt_createdAt_idx" ON "PetUpdatePhoto"("visibility", "deletedAt", "createdAt");

-- CreateIndex
CREATE INDEX "FaqItem_species_idx" ON "FaqItem"("species");

-- CreateIndex
CREATE INDEX "AftercareQuestion_userId_createdAt_idx" ON "AftercareQuestion"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "HelpRequest_followupId_key" ON "HelpRequest"("followupId");

-- CreateIndex
CREATE INDEX "HelpRequest_applicationId_createdAt_idx" ON "HelpRequest"("applicationId", "createdAt");
