import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "./db";
import { storage } from "./adoption/attachments";
import { clearPrivateFiles } from "./cleanup";
import { completePhotoTask } from "./journeys";

export type PhotoActor = { id: string; role: string; shelterId: string | null };
export const sharedStates = ["SHELTER", "PUBLIC_PENDING", "PUBLIC"];
export const requestedVisibility = z.enum([
  "PRIVATE",
  "SHELTER",
  "REHOMER",
  "PUBLIC_PENDING",
]);
const metadata = z.object({
  takenAt: z.iso.date(),
  caption: z.string().trim().max(500),
  visibility: requestedVisibility.optional(),
});
const owned = (ownerId: string, petId: string) => ({
  userId: ownerId,
  petId,
  followups: { some: { sequence: 1 } },
  journey: { isNot: null },
});
export function isMemberRehomeHandoff(
  app: {
    status: string;
    pet: {
      status: string;
      listing: { ownerId: string; status: string } | null;
    };
  },
  ownerId: string,
): boolean {
  return Boolean(
    app.status === "APPROVED" &&
      app.pet.status === "ADOPTED" &&
      app.pet.listing?.status === "PUBLISHED" &&
      app.pet.listing.ownerId !== ownerId,
  );
}
export function ownerAlbum(ownerId: string, petId: string) {
  return db.adoptionApplication.findFirst({
    where: owned(ownerId, petId),
    select: {
      id: true,
      status: true,
      journey: { select: { petName: true } },
      pet: {
        select: {
          status: true,
          listing: { select: { ownerId: true, status: true } },
        },
      },
    },
  });
}
export function visiblePhotos(
  user: PhotoActor | null,
): Prisma.PetUpdatePhotoWhereInput {
  const alternatives: Prisma.PetUpdatePhotoWhereInput[] = [
    { visibility: "PUBLIC", reviewedAt: { not: null } },
  ];
  if (user) alternatives.push({ application: { userId: user.id } });
  if (user?.role === "ADOPTER")
    alternatives.push({
      visibility: "REHOMER",
      application: {
        status: "APPROVED",
        userId: { not: user.id },
        pet: {
          status: "ADOPTED",
          listing: { is: { ownerId: user.id, status: "PUBLISHED" } },
        },
      },
    });
  if (user?.role === "SHELTER_STAFF" && user.shelterId)
    alternatives.push({
      visibility: { in: sharedStates },
      application: { journey: { shelterId: user.shelterId } },
    });
  return { deletedAt: null, OR: alternatives };
}
export class AlbumError extends Error {
  constructor(
    readonly code: string,
    readonly status = 400,
  ) {
    super(code);
  }
}
export function monthStart(now: Date) {
  const local = new Date(now.getTime() + 8 * 3_600_000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1, -8));
}
export function taipeiDay(now: Date) {
  return new Date(now.getTime() + 8 * 3_600_000).toISOString().slice(0, 10);
}
export async function uploadPhotos(
  ownerId: string,
  petId: string,
  form: FormData,
  now = new Date(),
) {
  const app = await ownerAlbum(ownerId, petId);
  if (!app) throw new AlbumError("access", 404);
  const isRehome = isMemberRehomeHandoff(app, ownerId);
  const files = form.getAll("photo");
  const report = String(form.get("followup") || "");
  const month = Number(form.get("month") || 0);
  if (
    files.length < 1 ||
    files.length > (report ? 1 : 5) ||
    (month && ![1, 2, 3, 6, 9, 12].includes(month)) ||
    !Number.isInteger(month)
  )
    throw new AlbumError("invalid");
  const entries = files.map((file, i) => {
    const fields = metadata.safeParse({
      takenAt: form.get("takenAt" + i),
      caption: form.get("caption" + i) || "",
      visibility: form.get("visibility" + i) ?? undefined,
    });
    const visibility = fields.success
      ? (fields.data.visibility ?? (isRehome ? "PRIVATE" : "SHELTER"))
      : null;
    if (
      !(file instanceof File) ||
      !file.size ||
      file.size > 8 * 1024 * 1024 ||
      !fields.success ||
      !visibility ||
      fields.data.takenAt > taipeiDay(now) ||
      (isRehome
        ? visibility !== "PRIVATE" && visibility !== "REHOMER"
        : visibility === "REHOMER")
    )
      throw new AlbumError("invalid");
    return {
      file,
      takenAt: new Date(fields.data.takenAt + "T00:00:00.000Z"),
      caption: fields.data.caption,
      visibility,
    };
  });
  const keys: string[] = [];
  const rows: Prisma.PetUpdatePhotoCreateManyInput[] = [];
  try {
    for (const entry of entries) {
      const main = await storage.save(entry.file, "album");
      keys.push(main.storageKey);
      const thumb = await storage.save(entry.file, "thumbnail");
      keys.push(thumb.storageKey);
      rows.push({
        applicationId: app.id,
        storageKey: main.storageKey,
        thumbnailKey: thumb.storageKey,
        caption: entry.caption,
        takenAt: entry.takenAt,
        visibility: entry.visibility,
        followupId: report || null,
        createdAt: now,
      });
    }
    await db.$transaction(
      async (tx) => {
        if (
          !(await tx.adoptionApplication.count({
            where: { id: app.id, ...owned(ownerId, petId) },
          }))
        )
          throw new AlbumError("access", 404);
        if (
          report &&
          (!(await tx.adoptionFollowup.count({
            where: { id: report, applicationId: app.id },
          })) ||
            (await tx.petUpdatePhoto.count({
              where: { followupId: report, deletedAt: null },
            })))
        )
          throw new AlbumError("report");
        const count = await tx.petUpdatePhoto.count({
          where: {
            application: { userId: ownerId },
            createdAt: { gte: monthStart(now) },
          },
        });
        if (count + rows.length > 20) throw new AlbumError("quota", 429);
        await tx.petUpdatePhoto.createMany({ data: rows });
        await completePhotoTask(tx, app.id, ownerId, month || undefined, now);
      },
      { isolationLevel: "Serializable" },
    );
  } catch (error) {
    await Promise.allSettled(keys.map((key) => storage.remove(key)));
    throw error;
  }
}
export async function changePhoto(
  ownerId: string,
  petId: string,
  id: string,
  value: string,
) {
  const where = { id, deletedAt: null, application: owned(ownerId, petId) };
  if (value !== "DELETE") {
    const visibility = requestedVisibility.safeParse(value);
    if (!visibility.success) return false;
    const result = await db.$transaction(
      async (tx) => {
        const app = await tx.adoptionApplication.findFirst({
          where: owned(ownerId, petId),
          select: {
            id: true,
            status: true,
            pet: {
              select: {
                status: true,
                listing: { select: { ownerId: true, status: true } },
              },
            },
          },
        });
        if (!app) return { count: 0 };
        const isRehome = isMemberRehomeHandoff(app, ownerId);
        if (
          isRehome
            ? visibility.data !== "PRIVATE" && visibility.data !== "REHOMER"
            : visibility.data === "REHOMER"
        )
          return { count: 0 };
        return tx.petUpdatePhoto.updateMany({
          where: { id, deletedAt: null, applicationId: app.id },
          data: {
            visibility: visibility.data,
            rejectionReason: null,
            promoSuitable: false,
            reviewedAt: null,
            reviewedById: null,
          },
        });
      },
      { isolationLevel: "Serializable" },
    );
    return result.count === 1;
  }
  const job = await db.$transaction(async (tx) => {
    const photo = await tx.petUpdatePhoto.findFirst({ where });
    if (!photo) return null;
    await tx.petUpdatePhoto.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        visibility: "PRIVATE",
        caption: "",
        rejectionReason: null,
        promoSuitable: false,
        followupId: null,
      },
    });
    return tx.auditLog.create({
      data: {
        entity: "FileCleanup",
        entityId: id,
        action: "PENDING",
        meta: JSON.stringify({
          uploads: [photo.storageKey, photo.thumbnailKey],
          notices: [],
        }),
      },
      select: { id: true },
    });
  });
  if (job)
    await clearPrivateFiles(job.id).catch(() =>
      console.warn("Album cleanup queued for retry"),
    );
  return Boolean(job);
}
export interface ModerationProvider {
  review(
    actor: PhotoActor,
    id: string,
    decision: string,
    reason: string,
    suitable: boolean,
  ): Promise<boolean>;
}
export const manualModeration: ModerationProvider = {
  async review(actor, id, decision, reason, suitable) {
    if (
      actor.role !== "SHELTER_STAFF" ||
      !actor.shelterId ||
      !["approve", "reject", "suitability"].includes(decision)
    )
      return false;
    const note = reason.trim();
    if (decision === "reject" && (!note || note.length > 500)) return false;
    const where = {
      id,
      deletedAt: null,
      application: { journey: { shelterId: actor.shelterId } },
    };
    if (decision === "suitability")
      return (
        (
          await db.petUpdatePhoto.updateMany({
            where: { ...where, visibility: { in: sharedStates } },
            data: { promoSuitable: suitable },
          })
        ).count === 1
      );
    return (
      (
        await db.petUpdatePhoto.updateMany({
          where: { ...where, visibility: "PUBLIC_PENDING" },
          data: {
            visibility: decision === "approve" ? "PUBLIC" : "SHELTER",
            rejectionReason: decision === "reject" ? note : null,
            promoSuitable: suitable,
            reviewedAt: new Date(),
            reviewedById: actor.id,
          },
        })
      ).count === 1
    );
  },
};
