CREATE TABLE "FollowupReminder" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "followupId" TEXT NOT NULL REFERENCES "AdoptionFollowup"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "source" TEXT NOT NULL,
  "sentAt" DATETIME NOT NULL,
  "actorId" TEXT REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "FollowupReminder_followupId_sentAt_idx" ON "FollowupReminder"("followupId","sentAt");
INSERT INTO "FollowupReminder" ("id","followupId","source","sentAt")
SELECT 'legacy-' || "id", "id", 'legacy', "remindedAt" FROM "AdoptionFollowup" WHERE "remindedAt" IS NOT NULL;
