CREATE TABLE "ShelterGrant" (
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "shelterId" TEXT NOT NULL REFERENCES "Shelter"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  PRIMARY KEY ("userId", "shelterId")
);
CREATE INDEX "ShelterGrant_shelterId_idx" ON "ShelterGrant"("shelterId");
