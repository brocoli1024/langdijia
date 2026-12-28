-- Non-destructive migration for member rehoming handoff coordination (adopt-023) - PostgreSQL
ALTER TABLE "AdoptionApplication" ADD COLUMN "handoffPlan" TEXT;
ALTER TABLE "AdoptionApplication" ADD COLUMN "handoffRevision" INTEGER NOT NULL DEFAULT 0;
