"use server";
import { startFollowups } from "@/server/followups";
import { writableAttempt, latestAttempt } from "@/server/application-attempt";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/server/db";
import { requireUser } from "@/server/session";
import { seal, open } from "@/server/adoption/private-data";
import { clearPrivateFiles } from "@/server/cleanup";
import { storage, isInvalidImageError } from "@/server/adoption/attachments";
import { mail, notify } from "@/server/adoption/mail";
import { scoreApplication } from "@/lib/adoption/scoring";
import { canReview, allowedTransition } from "@/lib/adoption/state";
import { evidence, type Answers } from "@/features/forms/fields";
import {
  adoptionSchema,
  deriveApplicationPets,
  draftSchema,
  clean,
} from "@/features/forms/validation";
const ident = z.string().min(1).max(160);
export async function saveApplication(
  petId: string,
  expected: string | undefined,
  input: Answers,
  step: number,
  submit = false,
) {
  const user = await requireUser();
  if (
    !ident.safeParse(petId).success ||
    !z.number().int().min(0).max(8).safeParse(step).success ||
    typeof submit !== "boolean"
  )
    return false;
  const parsed = (submit ? adoptionSchema : draftSchema).safeParse(
    input && typeof input === "object" ? clean(input) : null,
  );
  if (!parsed.success) return false;
  const answers = parsed.data as Answers;

  const alerts = await db.$transaction(async (tx) => {
    const pet = await tx.pet.findFirst({
      where: {
        id: petId,
        status: "AVAILABLE",
        moderationStatus: "VISIBLE",
        shelter: { disabledAt: null },
      },
    });
    if (!pet) return null;
    const listing = await tx.rehome.findUnique({ where: { petId } });
    if (
      listing &&
      (listing.ownerId === user.id || listing.status !== "PUBLISHED")
    )
      return null;
    const last = await tx.adoptionApplication.findFirst({
      where: { userId: user.id, petId },
      orderBy: latestAttempt,
      select: { id: true, status: true },
    });
    const id = await writableAttempt(tx, user.id, petId, last);
    if (!id || id !== expected) return null;
    const draft = await tx.adoptionApplication.upsert({
      where: { id },
      update: {},
      create: { id, userId: user.id, petId },
    });
    if (
      draft.userId !== user.id ||
      draft.petId !== petId ||
      draft.status !== "DRAFT"
    )
      return null;
    const now = new Date();
    const locked = await tx.adoptionApplication.updateMany({
      where: { id, userId: user.id, status: "DRAFT" },
      data: { updatedAt: now },
    });
    if (!locked.count) return null;
    if (submit) {
      const homePhotos = await tx.applicationAttachment.count({
        where: {
          applicationId: id,
          kind: "HOME_PHOTO",
          application: {
            id,
            userId: user.id,
            petId,
            status: "DRAFT",
          },
        },
      });
      if (homePhotos < 1) return null;
    }
    let previousPets: string | undefined;
    if (draft.answers) {
      try {
        previousPets = open<{ answers?: Answers }>(draft.answers).answers?.pets;
      } catch {
        previousPets = undefined;
      }
    }
    const derivedAnswers = deriveApplicationPets(answers, previousPets, {
      preserveLegacyWhenNoCount: !submit,
    }) as Answers;
    const score = submit ? scoreApplication(evidence(derivedAnswers), pet) : null;
    const saved = await tx.adoptionApplication.updateMany({
      where: { id, userId: user.id, status: "DRAFT" },
      data: {
        answers: seal({
          answers: derivedAnswers,
          step,
          consentVersion: submit ? "1" : null,
          consentAt: submit ? now.toISOString() : null,
        }),
        ...(score
          ? {
              status: "SUBMITTED",
              suitabilityScore: score.total,
              scoreBreakdown: JSON.stringify(score.breakdown),
              flags: JSON.stringify({ hard: score.hard, soft: score.soft }),
              submittedAt: now,
            }
          : {}),
      },
    });
    if (!saved.count) return null;
    if (!submit) return [];
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "SUBMITTED",
        entity: "application",
        entityId: id,
      },
    });
    const staff = await tx.user.findMany({
      where: { role: "SHELTER_STAFF", shelterId: pet.shelterId },
      select: { id: true },
    });
    const rehomePath = `/rehome/applications/${encodeURIComponent(id)}`;
    return Promise.all(
      [user, ...staff, ...(listing ? [{ id: listing.ownerId }] : [])].map((u) =>
        notify(
          tx,
          u.id,
          "領養申請 · Adoption application",
          listing && u.id === listing.ownerId && u.id !== user.id
            ? `${pet.name} · SUBMITTED ${rehomePath}`
            : pet.name + " · SUBMITTED",
        ),
      ),
    );
  });
  if (!alerts) return false;
  await Promise.all(alerts.map((n) => mail.deliver(n.id)));
  if (submit) {
    revalidatePath("/me");
    revalidatePath("/me/applications");
    revalidatePath("/shelter");
    revalidatePath("/shelter/applications");
    revalidatePath("/admin");
    revalidatePath("/rehome");
    if (expected) revalidatePath("/rehome/applications/" + expected);
  }
  return true;
}
export async function transitionApplication(data: FormData) {
  const u = await requireUser();
  const id = ident.parse(data.get("id"));
  const to = z.string().max(20).parse(data.get("to"));
  const note = z
    .string()
    .trim()
    .max(1500)
    .parse(data.get("note") ?? "");
  const reason = z
    .enum(["ENVIRONMENT", "CARE", "OTHER", ""])
    .parse(data.get("reason") ?? "");
  const result = await db.$transaction(async (tx) => {
    const a = await tx.adoptionApplication.findUnique({
      where: { id },
      include: { pet: true },
    });
    if (!a) return [];
    const listing = await tx.rehome.findUnique({ where: { petId: a.petId } });
    const staff =
      canReview(u, a.pet.shelterId) ||
      (u.role === "ADOPTER" &&
        listing?.status === "PUBLISHED" &&
        listing.ownerId === u.id &&
        a.userId !== u.id);
    const owner = a.userId === u.id;
    const actor =
      to === "WITHDRAWN" || a.status === "NEED_INFO" ? "owner" : "staff";
    if (
      !(actor === "owner" ? owner : staff) ||
      !allowedTransition(a.status, to, actor) ||
      (to === "REJECTED" && (!reason || !note)) ||
      (["NEED_INFO", "IN_REVIEW"].includes(to) &&
        a.status === "NEED_INFO" &&
        !note) ||
      (to === "NEED_INFO" && !note)
    ) {
      await tx.auditLog.create({
        data: {
          actorId: u.id,
          action: "DENIED_TRANSITION",
          entity: "application",
          entityId: id,
          meta: JSON.stringify({ to }),
        },
      });
      return [];
    }
    if (to === "APPROVED") {
      if (
        await tx.adoptionApplication.findFirst({
          where: { petId: a.petId, status: "APPROVED" },
        })
      )
        return [];
      const held = await tx.pet.updateMany({
        where: { id: a.petId, status: "AVAILABLE" },
        data: { status: "PENDING" },
      });
      if (!held.count) return [];
    }
    const saved = await tx.adoptionApplication.updateMany({
      where: { id, status: a.status },
      data: {
        status: to,
        ...(staff
          ? { reviewerId: u.id, ...(note ? { reviewerNote: seal(note) } : {}) }
          : {}),
        ...(actor === "owner" && to === "IN_REVIEW"
          ? { answers: seal({ ...open<object>(a.answers), supplement: note }) }
          : {}),
        ...(to === "REJECTED" ? { decisionReason: reason } : {}),
        ...(["REJECTED", "APPROVED", "WITHDRAWN"].includes(to)
          ? { decidedAt: new Date() }
          : {}),
      },
    });
    if (!saved.count) throw Error("Concurrent change");
    await tx.auditLog.create({
      data: { actorId: u.id, action: to, entity: "application", entityId: id },
    });
    const ids = new Set<string>();
    if (a.userId) ids.add(a.userId);
    if (actor === "owner") {
      if (listing) ids.add(listing.ownerId);
      const staffList = await tx.user.findMany({
        where: { role: "SHELTER_STAFF", shelterId: a.pet.shelterId },
        select: { id: true },
      });
      staffList.forEach((s) => ids.add(s.id));
    }
    const rehomePath = `/rehome/applications/${encodeURIComponent(id)}`;
    const notifications = await Promise.all(
      [...ids].map((userId) =>
        notify(
          tx,
          userId,
          "領養進度 · Application update",
          actor === "owner" &&
            listing &&
            userId === listing.ownerId &&
            userId !== a.userId
            ? `${a.pet.name} · ${to} ${rehomePath}`
            : a.pet.name + " · " + to,
        ),
      ),
    );
    if (to === "APPROVED") {
      const others = await tx.adoptionApplication.findMany({
        where: {
          petId: a.petId,
          id: { not: id },
          status: { in: ["SUBMITTED", "IN_REVIEW", "NEED_INFO", "HOME_VISIT"] },
        },
      });
      for (const other of others)
        if (other.userId)
          notifications.push(
            await notify(
              tx,
              other.userId,
              "毛孩正在準備回家 · Pending adoption",
              "歡迎從配對頁認識其他毛孩。 Meet other companions at /match.",
            ),
          );
    }
    return notifications;
  });
  await Promise.all(result.map((n) => mail.deliver(n.id)));
  revalidatePath("/me");
  revalidatePath("/me/applications");
  revalidatePath("/shelter");
  revalidatePath("/shelter/applications");
  revalidatePath("/shelter/applications/" + id);
  revalidatePath("/admin");
  revalidatePath("/rehome");
  revalidatePath("/rehome/applications/" + id);
}
export async function confirmHandoff(fd: FormData) {
  const u = await requireUser();
  const id = ident.parse(fd.get("id"));
  await db.$transaction(async (tx) => {
    const a = await tx.adoptionApplication.findUnique({
      where: { id },
      include: { pet: true },
    });
    if (!a || a.status !== "APPROVED") return;
    const listing = await tx.rehome.findUnique({ where: { petId: a.petId } });
    if (listing) return;
    if (!canReview(u, a.pet.shelterId)) return;
    const changed = await tx.pet.updateMany({
      where: { id: a.petId, status: "PENDING" },
      data: { status: "ADOPTED" },
    });
    if (changed.count) {
      const handoff = await tx.auditLog.create({
        data: {
          actorId: u.id,
          action: "HANDOFF",
          entity: "application",
          entityId: id,
        },
      });
      if (a.userId) await startFollowups(tx, id, handoff.createdAt);
    }
  });
  revalidatePath("/shelter");
  revalidatePath("/shelter/applications/" + id);
  revalidatePath("/rehome");
  revalidatePath("/rehome/applications/" + id);
}
export type AttachPhotoError =
  "INVALID_IMAGE" | "STORAGE_FAILED" | "DRAFT_UNAVAILABLE" | "LIMIT_REACHED";

export type AttachPhotoResult =
  | { ok: true; attachment: { id: string; kind: string } }
  | { ok: false; error: AttachPhotoError };

export async function attachPhoto(
  petId: string,
  expected: string | undefined,
  fd: FormData,
): Promise<AttachPhotoResult> {
  const u = await requireUser();
  const kind = z
    .enum(["HOME_PHOTO", "LANDLORD_CONSENT"])
    .safeParse(fd.get("kind"));
  const file = fd.get("file");
  if (!(file instanceof File) || !kind.success)
    return { ok: false, error: "INVALID_IMAGE" };
  const expectedId = ident.safeParse(expected);
  const parsedPetId = ident.safeParse(petId);
  if (!expectedId.success || !parsedPetId.success)
    return { ok: false, error: "DRAFT_UNAVAILABLE" };
  const a = await db.adoptionApplication.findFirst({
    where: {
      id: expectedId.data,
      petId: parsedPetId.data,
      userId: u.id,
      status: "DRAFT",
    },
    select: {
      id: true,
      _count: { select: { attachments: true } },
    },
  });
  if (!a) return { ok: false, error: "DRAFT_UNAVAILABLE" };
  if (a._count.attachments >= 6) return { ok: false, error: "LIMIT_REACHED" };
  let saved;
  try {
    saved = await storage.save(file);
  } catch (err) {
    return {
      ok: false,
      error: isInvalidImageError(err) ? "INVALID_IMAGE" : "STORAGE_FAILED",
    };
  }
  try {
    const result = await db.$transaction(
      async (tx): Promise<AttachPhotoResult> => {
        const current = await tx.adoptionApplication.findFirst({
          where: { id: a.id, userId: u.id, status: "DRAFT" },
          select: { _count: { select: { attachments: true } } },
        });
        if (!current) return { ok: false, error: "DRAFT_UNAVAILABLE" };
        if (current._count.attachments >= 6)
          return { ok: false, error: "LIMIT_REACHED" };
        const attachment = await tx.applicationAttachment.create({
          select: { id: true, kind: true },
          data: { applicationId: a.id, kind: kind.data, ...saved },
        });
        return { ok: true, attachment };
      },
    );
    if (!result.ok) await storage.remove(saved.storageKey).catch(() => {});
    return result;
  } catch {
    await storage.remove(saved.storageKey).catch(() => {});
    return { ok: false, error: "STORAGE_FAILED" };
  }
}

export async function changeAttachment(id: string, fd: FormData | null) {
  const u = await requireUser();
  if (!ident.safeParse(id).success) return false;
  const where = { id, application: { userId: u.id, status: "DRAFT" } };
  const target = await db.applicationAttachment.findFirst({
    where,
    select: { applicationId: true },
  });
  if (!target) return false;
  const file = fd?.get("file");
  if (fd !== null && !(file instanceof File)) return false;
  const saved = file instanceof File ? await storage.save(file) : null;
  let job: string;
  try {
    job = await db.$transaction(async (tx) => {
      const locked = await tx.adoptionApplication.updateMany({
        where: {
          id: target.applicationId,
          userId: u.id,
          status: "DRAFT",
        },
        data: { updatedAt: new Date() },
      });
      if (!locked.count) throw new Error("Draft unavailable");
      const old = await tx.applicationAttachment.findFirstOrThrow({ where });
      if (saved)
        await tx.applicationAttachment.update({ where: { id }, data: saved });
      else await tx.applicationAttachment.delete({ where: { id } });
      return (
        await tx.auditLog.create({
          data: {
            entity: "FileCleanup",
            entityId: id,
            action: "PENDING",
            meta: JSON.stringify({ uploads: [old.storageKey], notices: [] }),
          },
        })
      ).id;
    });
  } catch {
    if (saved) await storage.remove(saved.storageKey);
    return false;
  }
  await clearPrivateFiles(job).catch(() =>
    console.warn("Attachment cleanup pending"),
  );
  return true;
}
