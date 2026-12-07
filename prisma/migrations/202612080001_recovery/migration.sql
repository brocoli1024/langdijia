CREATE TABLE "RecoveryCode" (
 "userId" TEXT NOT NULL, "kind" TEXT NOT NULL, "digest" TEXT NOT NULL, "expiresAt" DATETIME,
 PRIMARY KEY ("userId","kind"),
 FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
