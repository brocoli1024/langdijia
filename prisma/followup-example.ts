import type { Prisma } from "@prisma/client";
import { startFollowups } from "../src/server/followups";

export async function seedFollowupExample(tx: Prisma.TransactionClient) {
  const id = "demo-followup-application",
    petId = "pet-216",
    userId = "demo-adopter";
  if (await tx.adoptionApplication.findUnique({ where: { id } })) return;
  const pet = await tx.pet.findFirst({
    where: {
      id: petId,
      isDemo: true,
      status: "AVAILABLE",
      shelterId: "shelter-1",
      applications: { none: {} },
      donations: { none: {} },
    },
  });
  if (
    !pet ||
    !(await tx.user.findFirst({ where: { id: userId, isDemo: true } }))
  )
    return;
  const at = new Date(Date.now() - 8 * 86400000);
  await tx.pet.update({ where: { id: petId }, data: { status: "ADOPTED" } });
  await tx.adoptionApplication.create({
    data: {
      id,
      userId,
      petId,
      status: "APPROVED",
      submittedAt: at,
      decidedAt: at,
      createdAt: at,
      updatedAt: at,
    },
  });
  await tx.auditLog.create({
    data: {
      actorId: "demo-staff",
      action: "HANDOFF",
      entity: "application",
      entityId: id,
      createdAt: at,
    },
  });
  await startFollowups(tx, id, at);
}
