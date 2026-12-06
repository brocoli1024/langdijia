-- CreateTable
CREATE TABLE "SupplyNeed" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shelterId" TEXT NOT NULL,
    "item" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "specification" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL CHECK(typeof("quantity") = 'integer' AND "quantity" > 0),
    "purpose" TEXT NOT NULL,
    "deadline" DATETIME NOT NULL,
    "delivery" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','PUBLISHED','CLOSED')),
    "version" INTEGER NOT NULL DEFAULT 0 CHECK("version" >= 0),
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SupplyNeed_shelterId_fkey" FOREIGN KEY ("shelterId") REFERENCES "Shelter" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SupplyPledge" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "needId" TEXT NOT NULL,
    "userId" TEXT,
    "requestKey" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "publicName" BOOLEAN NOT NULL DEFAULT false,
    "contactCipher" TEXT NOT NULL,
    "delivery" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL CHECK(typeof("quantity") = 'integer' AND "quantity" > 0),
    "status" TEXT NOT NULL DEFAULT 'RESERVED' CHECK(status IN ('RESERVED','SHIPPED','RECEIVED','CANCELLED')),
    "reason" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SupplyPledge_needId_fkey" FOREIGN KEY ("needId") REFERENCES "SupplyNeed" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "SupplyPledge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "SupplyNeed_shelterId_status_idx" ON "SupplyNeed"("shelterId", "status");

-- CreateIndex
CREATE INDEX "SupplyNeed_status_deadline_idx" ON "SupplyNeed"("status", "deadline");

-- CreateIndex
CREATE INDEX "SupplyPledge_needId_status_idx" ON "SupplyPledge"("needId", "status");

-- CreateIndex
CREATE INDEX "SupplyPledge_userId_status_idx" ON "SupplyPledge"("userId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "SupplyPledge_userId_requestKey_key" ON "SupplyPledge"("userId", "requestKey");

