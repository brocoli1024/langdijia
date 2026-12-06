import type { Prisma } from "@prisma/client";
import { open } from "./adoption/private-data";
import { notify } from "./adoption/mail";

export async function exportSupplyPledges(
  db: Pick<Prisma.TransactionClient, "supplyPledge">,
  userId: string,
) {
  const rows = await db.supplyPledge.findMany({
    where: { userId },
    select: {
      id: true,
      needId: true,
      need: { select: { item: true, unit: true, shelterId: true } },
      company: true,
      publicName: true,
      contactCipher: true,
      delivery: true,
      quantity: true,
      status: true,
      reason: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  return rows.map(({ contactCipher, ...row }) => ({
    ...row,
    contact: contactCipher ? open<string>(contactCipher) : null,
  }));
}

// Called inside the account deletion transaction. Goods already in transit
// remain available for receipt, but the shelter no longer sees contact details.
export async function eraseSupplyIdentity(
  tx: Prisma.TransactionClient,
  userId: string,
) {
  const pending = await tx.supplyPledge.findMany({
    where: { userId, status: "RESERVED" },
    select: {
      id: true,
      need: { select: { id: true, item: true, shelterId: true } },
    },
  });
  for (const { id, need } of pending) {
    await tx.supplyNeed.update({
      where: { id: need.id },
      data: { version: { increment: 1 } },
    });
    await tx.supplyPledge.update({
      where: { id, userId, status: "RESERVED" },
      data: { status: "CANCELLED" },
    });
    await tx.auditLog.create({
      data: {
        entity: "SupplyPledge",
        entityId: id,
        action: "CANCELLED_ON_ERASURE",
      },
    });
    const staff = await tx.user.findMany({
      where: { shelterId: need.shelterId, role: "SHELTER_STAFF" },
      select: { id: true },
    });
    for (const member of staff)
      await notify(
        tx,
        member.id,
        "物資認購已取消 / Pledge cancelled",
        need.item,
      );
  }
  await tx.supplyPledge.updateMany({
    where: { userId },
    data: { company: "", publicName: false, contactCipher: "", reason: null },
  });
}
