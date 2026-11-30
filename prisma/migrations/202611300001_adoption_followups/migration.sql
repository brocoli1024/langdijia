-- Add follow-ups without modifying existing applications, pets or audit events.
CREATE TABLE "AdoptionFollowup" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "applicationId" TEXT NOT NULL,
  "sequence" INTEGER NOT NULL CHECK ("sequence" > 0),
  "handoffAt" DATETIME NOT NULL,
  "dueAt" DATETIME NOT NULL,
  "openApplicationId" TEXT,
  "submittedAt" DATETIME,
  "remindedAt" DATETIME,
  "wellbeing" TEXT,
  "noteEncrypted" TEXT,
  "acknowledgedAt" DATETIME,
  "acknowledgedById" TEXT,
  CONSTRAINT "Followup_open_state" CHECK (
    ("submittedAt" IS NULL AND "openApplicationId" IS NOT NULL AND "openApplicationId" = "applicationId")
    OR ("submittedAt" IS NOT NULL AND "openApplicationId" IS NULL)
  ),
  CONSTRAINT "AdoptionFollowup_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "AdoptionApplication" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AdoptionFollowup_acknowledgedById_fkey" FOREIGN KEY ("acknowledgedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AdoptionFollowup_openApplicationId_key" ON "AdoptionFollowup"("openApplicationId");
CREATE UNIQUE INDEX "AdoptionFollowup_applicationId_sequence_key" ON "AdoptionFollowup"("applicationId", "sequence");
CREATE INDEX "AdoptionFollowup_submittedAt_remindedAt_dueAt_idx" ON "AdoptionFollowup"("submittedAt", "remindedAt", "dueAt");

-- Support SQLite timestamps written as UNIX milliseconds by Prisma or SQL timestamps by SQLite.
WITH handoffs AS (
  SELECT a."id" AS app, MIN(CASE WHEN typeof(l."createdAt") IN ('integer','real')
    THEN CAST(l."createdAt" AS INTEGER)
    ELSE CAST(ROUND((julianday(l."createdAt") - 2440587.5) * 86400000) AS INTEGER) END) AS firstAt
  FROM "AuditLog" l JOIN "AdoptionApplication" a ON a."id"=l."entityId"
  JOIN "Pet" p ON p."id"=a."petId"
  WHERE l."action"='HANDOFF' AND l."entity"='application' AND a."userId" IS NOT NULL AND a."status"='APPROVED' AND p."status"='ADOPTED'
  GROUP BY a."id"
)
INSERT INTO "AdoptionFollowup" ("id","applicationId","sequence","handoffAt","dueAt","openApplicationId")
SELECT 'followup-' || lower(hex(randomblob(16))), app, 1, firstAt, firstAt + 604800000, app FROM handoffs WHERE firstAt IS NOT NULL;