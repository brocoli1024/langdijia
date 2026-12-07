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
    if (
      !(await tx.user.count({
        where: { id: u.id, passwordHash: u.passwordHash },
      }))
    )
      return "1";
    const listings = await tx.rehome.findMany({
      where: { ownerId: u.id },
      select: {
        status: true,
        pet: { select: { id: true, status: true, shelterId: true } },
      },
    });
    if (
      listings.some(
        (r) =>
          r.status === "PENDING" ||
          (r.status === "PUBLISHED" && r.pet?.status !== "ADOPTED"),
      )
    )
      return "active-listing";
    if (
      await tx.adoptionApplication.count({
        where: { userId: u.id, status: "APPROVED", pet: { status: "PENDING" } },
      })
    )
      return "handoff";
    for (const r of listings) {
      if (!r.pet) continue;
      await tx.pet.update({
        where: { id: r.pet.id },
        data: {
          description: "",
          photoUrls: JSON.stringify(["/art/companions.svg"]),
        },
      });
      await tx.shelter.update({
        where: { id: r.pet.shelterId },
        data: { name: "會員送養" },
      });
    }
    await tx.rehome.deleteMany({ where: { ownerId: u.id } });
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
    const owned = { application: { userId: u.id } };
    await tx.applicationAttachment.deleteMany({ where: owned });
    await tx.petUpdatePhoto.deleteMany({ where: owned });
    await tx.helpRequest.deleteMany({ where: owned });
    await tx.adoptionFollowup.updateMany({
      where: owned,
      data: { dietEncrypted: null, healthEncrypted: null, noteEncrypted: null },
    });
    const archived = await tx.adoptionApplication.findMany({
      where: { userId: u.id, journey: { isNot: null } },
      select: { id: true },
    });
    await tx.auditLog.updateMany({
      where: {
        entity: "application",
        entityId: { in: archived.map((a) => a.id) },
      },
      data: { actorId: null, meta: "{}" },
    });
    await tx.adoptionApplication.updateMany({
      where: { userId: u.id, journey: { isNot: null } },
      data: {
        userId: null,
        answers: "{}",
        reviewerNote: null,
        decisionReason: null,
        scoreBreakdown: "{}",
        flags: "[]",
        suitabilityScore: 0,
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
  if (job === "1" || job === "active-listing" || job === "handoff")
    redirect("/me/privacy?error=" + job);
  await clearPrivateFiles(job).catch(() =>
    console.warn("Private file cleanup queued for retry"),
  );
  await signOut({ redirectTo: "/" });
}
