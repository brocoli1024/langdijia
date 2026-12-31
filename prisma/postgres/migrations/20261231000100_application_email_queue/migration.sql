CREATE TABLE "ApplicationEmailPreference" (
    "userId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "verifiedAt" TIMESTAMP(3),
    "verifiedEmailHash" TEXT,
    "lastNormalEmailAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ApplicationEmailPreference_pkey" PRIMARY KEY ("userId")
);

CREATE TABLE "EmailVerificationChallenge" (
    "userId" TEXT NOT NULL,
    "emailHash" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "sendCount" INTEGER NOT NULL DEFAULT 1,
    "windowStart" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailVerificationChallenge_pkey" PRIMARY KEY ("userId")
);

CREATE INDEX "EmailVerificationChallenge_expiresAt_idx" ON "EmailVerificationChallenge"("expiresAt");

CREATE TABLE "ApplicationEmailJob" (
    "id" TEXT NOT NULL,
    "notificationId" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "state" TEXT NOT NULL DEFAULT 'QUEUED',
    "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "claimedAt" TIMESTAMP(3),
    "claimToken" TEXT,
    "lastError" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ApplicationEmailJob_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ApplicationEmailJob_notificationId_key" ON "ApplicationEmailJob"("notificationId");

CREATE INDEX "ApplicationEmailJob_state_priority_availableAt_createdAt_idx" ON "ApplicationEmailJob"("state", "priority", "availableAt", "createdAt");

CREATE INDEX "ApplicationEmailJob_userId_priority_state_sentAt_idx" ON "ApplicationEmailJob"("userId", "priority", "state", "sentAt");

CREATE INDEX "ApplicationEmailJob_applicationId_idx" ON "ApplicationEmailJob"("applicationId");

ALTER TABLE "ApplicationEmailPreference" ADD CONSTRAINT "ApplicationEmailPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "EmailVerificationChallenge" ADD CONSTRAINT "EmailVerificationChallenge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ApplicationEmailJob" ADD CONSTRAINT "ApplicationEmailJob_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "AdoptionApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ApplicationEmailJob" ADD CONSTRAINT "ApplicationEmailJob_notificationId_fkey" FOREIGN KEY ("notificationId") REFERENCES "Notification"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ApplicationEmailJob" ADD CONSTRAINT "ApplicationEmailJob_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
