"use server";
import { eraseSupplyIdentity } from "@/server/supply-privacy";
import { requireUser } from "@/server/session";
import { db } from "@/server/db";
import { compare } from "bcryptjs";
import { redirect } from "next/navigation";
import { signOut } from "@/auth";
import { clearPrivateFiles } from "@/server/cleanup";
import { allow } from "@/server/rate";
export async function erase(f: FormData) {
  const u = await requireUser(),
    password = String(f.get("password") || "");
  if (
    u.isDemo ||
    !allow("erase:" + u.id, 5) ||
    password.length > 128 ||
    !(await compare(password, u.passwordHash))
  )
    redirect("/me/privacy?error=1");
  const job = await db.$transaction(async (tx) => {
    const files = await tx.applicationAttachment.findMany({
      where: { application: { userId: u.id } },
      select: { storageKey: true },
    });
    const photos = await tx.petUpdatePhoto.findMany({
      where: { application: { userId: u.id } },
      select: { storageKey: true, thumbnailKey: true },
    });
    const notices = await tx.notification.findMany({
      where: { userId: u.id },
      select: { id: true },
    });
    const cleanup = await tx.auditLog.create({
      data: {
        entity: "FileCleanup",
        entityId: crypto.randomUUID(),
        action: "PENDING",
        meta: JSON.stringify({
          uploads: [
            ...files.map((f) => f.storageKey),
            ...photos.flatMap((p) => [p.storageKey, p.thumbnailKey]),
          ],
          notices: notices.map((n) => n.id),
        }),
      },
    });
    await tx.adoptionApplication.deleteMany({ where: { userId: u.id } });
    await tx.swipeEvent.deleteMany({ where: { userId: u.id } });
    await tx.impression.deleteMany({ where: { userId: u.id } });
    await tx.favorite.deleteMany({ where: { userId: u.id } });
    await tx.donation.updateMany({
      where: { userId: u.id },
      data: {
        donorName: null,
        message: null,
        isPublic: false,
        isAnonymous: true,
      },
    });
    await tx.auditLog.deleteMany({
      where: { actorId: u.id, entity: "Activity" },
    });
    await eraseSupplyIdentity(tx, u.id);
    await tx.user.delete({ where: { id: u.id } });
    return cleanup.id;
  });
  await clearPrivateFiles(job).catch(() =>
    console.warn("Private file cleanup queued for retry"),
  );
  await signOut({ redirectTo: "/" });
}
