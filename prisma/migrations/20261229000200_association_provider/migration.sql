ALTER TABLE "Pet" RENAME COLUMN "providerType" TO "providerType_old";

ALTER TABLE "Pet" ADD COLUMN "providerType" TEXT NOT NULL DEFAULT 'UNKNOWN'
  CHECK ("providerType" IN ('UNKNOWN','PERSON','SHELTER','FOSTER','RESCUER','ASSOCIATION'));

UPDATE "Pet" SET "providerType" = "providerType_old";

ALTER TABLE "Pet" DROP COLUMN "providerType_old";
