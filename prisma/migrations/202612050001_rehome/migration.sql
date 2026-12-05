CREATE TABLE "MemberBasic" ("userId" TEXT PRIMARY KEY NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,"encrypted" TEXT NOT NULL);
CREATE TABLE "Rehome" ("id" TEXT PRIMARY KEY NOT NULL,"ownerId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,"encrypted" TEXT NOT NULL,"status" TEXT NOT NULL DEFAULT 'PENDING',"note" TEXT NOT NULL DEFAULT '',"createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,"reviewedAt" DATETIME,"reviewerId" TEXT,"petId" TEXT REFERENCES "Pet"("id") ON DELETE SET NULL ON UPDATE CASCADE);
CREATE UNIQUE INDEX "Rehome_petId_key" ON "Rehome"("petId");
CREATE INDEX "Rehome_ownerId_createdAt_idx" ON "Rehome"("ownerId","createdAt");
CREATE INDEX "Rehome_status_createdAt_idx" ON "Rehome"("status","createdAt");
CREATE TABLE "RehomeMedia" ("id" TEXT PRIMARY KEY NOT NULL,"listingId" TEXT NOT NULL REFERENCES "Rehome"("id") ON DELETE CASCADE ON UPDATE CASCADE,"mime" TEXT NOT NULL,"bytes" BLOB NOT NULL,"position" INTEGER NOT NULL);
CREATE UNIQUE INDEX "RehomeMedia_listingId_position_key" ON "RehomeMedia"("listingId","position");
