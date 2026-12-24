"use server";
import sharp from "sharp";
import { redirect, notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/server/db";
import { admin } from "@/server/staff";
import { requireUser } from "@/server/session";
import { seal, open } from "@/server/adoption/private-data";
import { listing, mediaUrl, type Data } from "@/lib/rehoming";
import { providerTypes } from "@/lib/provider";
import { allow } from "@/server/rate";
export async function submit(_: string, f: FormData) {
  const u = await requireUser();
  if (u.role !== "ADOPTER" || (process.env.RENDER === "true" && u.isDemo))
    notFound();
  const parsed = listing.safeParse(Object.fromEntries(f));
  if (!parsed.success || f.get("consent") !== "on")
    return "請確認送養人身分、必填資料、電話、月齡與晶片號碼，再重新選取檔案。|Check sender identity, required fields, phone, age and chip number, then select files again.";
  const a = parsed.data;
  if (a.chip !== "known") a.chipNumber = "";
  const photos = f.getAll("photos"),
    video = f.get("video");
  if (!allow("rehome:" + u.id, 10)) return "請稍後再試。|Try again later.";
  const media: {
    position: number;
    mime: string;
    bytes: Uint8Array<ArrayBuffer>;
  }[] = [];
  try {
    if (!photos.length || photos.length > 5) throw Error();
    for (const file of photos) {
      if (!(file instanceof File) || file.size > 4194304) throw Error();
      const img = sharp(await file.arrayBuffer(), {
        limitInputPixels: 25000000,
      });
      if (
        !["jpeg", "png", "webp"].includes((await img.metadata()).format || "")
      )
        throw Error();
      media.push({
        position: media.length,
        mime: "image/webp",
        bytes: new Uint8Array(
          await img
            .rotate()
            .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
            .webp()
            .toBuffer(),
        ),
      });
    }
    if (video instanceof File && video.size) {
      if (video.size > 16777216 || video.type !== "video/mp4") throw Error();
      const b = Buffer.from(await video.arrayBuffer());
      if (
        b.toString("ascii", 4, 8) !== "ftyp" ||
        !b.includes(Buffer.from("moov")) ||
        !b.includes(Buffer.from("mdat"))
      )
        throw Error();
      media.push({ position: 5, mime: "video/mp4", bytes: new Uint8Array(b) });
    }
  } catch {
    return "請重新選取 1–5 張 JPG、PNG 或 WebP 照片與選填的 MP4，並確認大小限制。|Reselect 1–5 JPG, PNG or WebP photos and optional MP4 within the size limits.";
  }
  await db.rehome.create({
    data: { ownerId: u.id, encrypted: seal(a), media: { create: media } },
  });
  revalidatePath("/rehome");
  redirect("/rehome");
}
export async function review(f: FormData) {
  const u = await admin(),
    id = String(f.get("id")),
    decision = f.get("decision"),
    note = String(f.get("note") || "").trim();
  if (
    !["approve", "reject"].includes(String(decision)) ||
    note.length > 500 ||
    (decision === "reject" && !note)
  )
    redirect("/admin/rehoming?error=1");
  await db.$transaction(async (tx) => {
    const row = await tx.rehome.findUnique({
      where: { id },
      include: {
        owner: { select: { suspendedAt: true } },
        media: {
          select: { id: true, mime: true },
          orderBy: { position: "asc" },
        },
      },
    });
    if (!row || row.ownerId === u.id || row.status !== "PENDING") return;
    if (decision === "approve" && row.owner.suspendedAt) return;
    const approve = decision === "approve";
    const changed = await tx.rehome.updateMany({
      where: { id, status: "PENDING" },
      data: {
        status: approve ? "PUBLISHED" : "REJECTED",
        reviewerId: u.id,
        reviewedAt: new Date(),
        note,
      },
    });
    if (!changed.count) return;
    await tx.auditLog.create({
      data: {
        actorId: u.id,
        entity: "Rehome",
        entityId: id,
        action: approve ? "PUBLISH" : "REJECT",
        meta: "{}",
      },
    });
    if (!approve) return;
    const a = open<Data>(row.encrypted);
    const shelter = await tx.shelter.create({
      data: {
        name: "會員送養",
        city: a.city,
        district: "",
        contactEmail: "",
        phone: "",
        description: "會員送養 / Member listing",
      },
    });
    const validProviderTypes = new Set<string>(providerTypes);
    const providerByIdentity: Record<string, (typeof providerTypes)[number]> = {
      PUBLIC: "PERSON",
      RESCUER: "RESCUER",
      ASSOCIATION: "ASSOCIATION",
    };
    const mappedProvider =
      a.rehomeIdentity && Object.hasOwn(providerByIdentity, a.rehomeIdentity)
        ? providerByIdentity[a.rehomeIdentity]
        : undefined;
    const legacyProvider =
      a.provider && validProviderTypes.has(a.provider) ? a.provider : undefined;
    const providerType = mappedProvider ?? legacyProvider ?? "UNKNOWN";
    const pet = await tx.pet.create({
      data: {
        shelterId: shelter.id,
        name: a.name,
        providerType,
        species: a.species,
        breed: a.breed || "未提供",
        breedGroup: a.breed || "UNKNOWN",
        sex: a.sex || "U",
        size: a.size || "U",
        ageMonths: a.months ? Number(a.months) : -1,
        coatColors: JSON.stringify(a.color ? [a.color] : []),
        coatPattern: "",
        coatLength: "",
        energy: 3,
        friendliness: 3,
        independence: 3,
        trainability: 3,
        grooming: 3,
        noise: 3,
        neutered: a.fixed === "yes",
        vaccinated: false,
        microchipped: a.chip !== "none",
        specialNeeds: ["care", "treatment"].includes(a.health),
        description: a.intro,
        photoUrls: JSON.stringify(
          row.media
            .filter((m) => m.mime === "image/webp")
            .map((m) => mediaUrl(m.id)),
        ),
      },
    });
    await tx.rehome.update({ where: { id }, data: { petId: pet.id } });
  });
  revalidatePath("/admin/rehoming");
  revalidatePath("/rehome");
  revalidatePath("/discover");
}
export async function withdraw(f: FormData) {
  const u = await requireUser();
  if (u.role !== "ADOPTER") notFound();
  await db.$transaction(async (tx) => {
    const row = await tx.rehome.findFirst({
      where: {
        id: String(f.get("id")),
        ownerId: u.id,
        status: { in: ["PENDING", "PUBLISHED"] },
      },
    });
    if (!row) return;
    if (row.petId) {
      const changed = await tx.pet.updateMany({
        where: {
          id: row.petId,
          status: "AVAILABLE",
          applications: {
            none: {
              status: {
                in: [
                  "SUBMITTED",
                  "IN_REVIEW",
                  "NEED_INFO",
                  "HOME_VISIT",
                  "APPROVED",
                ],
              },
            },
          },
        },
        data: { status: "HOLD" },
      });
      if (!changed.count) return;
    }
    await tx.rehome.update({
      where: { id: row.id },
      data: { status: "WITHDRAWN" },
    });
  });
  revalidatePath("/rehome");
}
