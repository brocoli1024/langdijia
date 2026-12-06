import { db } from "../src/server/db";
import { runPhotoReminders } from "../src/server/journeys";
import { startFollowups } from "../src/server/followups";

async function setup() {
  const example = await db.user.findUniqueOrThrow({
    where: { id: "demo-adopter" },
  });
  const samplePet = await db.pet.findUniqueOrThrow({
    where: { id: "pet-216" },
  });
  const now = new Date();
  const handoff = new Date(now.getTime() - 32 * 86400000);
  await db.$transaction(async (tx) => {
    const owner = await tx.user.create({
      data: {
        name: "Album Private Name",
        nickname: "Moss",
        email: "album-owner@example.test",
        passwordHash: example.passwordHash,
        isDemo: true,
      },
    });
    await tx.pet.create({
      data: {
        ...samplePet,
        id: "e2e-album-pet",
        name: "相簿驗收毛孩",
        status: "ADOPTED",
      },
    });
    const app = await tx.adoptionApplication.create({
      data: { userId: owner.id, petId: "e2e-album-pet", status: "APPROVED" },
    });
    await tx.auditLog.create({
      data: {
        action: "HANDOFF",
        entity: "application",
        actorId: "demo-staff",
        entityId: app.id,
        createdAt: handoff,
      },
    });
    const first = await startFollowups(tx, app.id, handoff);
    const sentAt = new Date(now.getTime() - 2 * 86400000);
    await tx.adoptionFollowup.update({
      where: { id: first.id },
      data: {
        remindedAt: sentAt,
        reminders: { create: { source: "scheduled", sentAt } },
      },
    });
  });
  await runPhotoReminders(now);
}
setup()
  .finally(() => db.$disconnect())
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
