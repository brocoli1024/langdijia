import { beforeAll, afterAll, it, expect, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { DatabaseSync } from "node:sqlite";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import sharp from "sharp";
import {
  createStorage,
  type StorageProvider,
} from "../../src/server/adoption/attachments";
import {
  changePhoto,
  manualModeration,
  uploadPhotos,
  visiblePhotos,
} from "../../src/server/photos";
import { GET } from "../../src/app/api/photos/[id]/route";

const owner = { id: "owner", role: "ADOPTER", shelterId: null };
const staff = { id: "staff", role: "SHELTER_STAFF", shelterId: "home" };
const other = { id: "stranger", role: "SHELTER_STAFF", shelterId: "elsewhere" };
let viewer: typeof staff | typeof owner | null = null;
let db: PrismaClient, directory: string, localStore: StorageProvider;
vi.mock("@/server/db", () => ({
  get db() {
    return db;
  },
}));
vi.mock("@/server/session", () => ({ currentUser: async () => viewer }));
vi.mock("@/server/adoption/attachments", async (original) => ({
  ...(await original<typeof import("../../src/server/adoption/attachments")>()),
  get storage() {
    return localStore;
  },
}));

const clock = new Date("2026-12-10T12:00:00Z");
const pet = {
  id: "pet",
  name: "Buddy",
  shelterId: "home",
  species: "DOG",
  breed: "Mix",
  breedGroup: "Mix",
  sex: "M",
  ageMonths: 18,
  size: "M",
  coatColors: "[]",
  coatPattern: "solid",
  coatLength: "short",
  energy: 2,
  friendliness: 3,
  trainability: 2,
  grooming: 2,
  independence: 3,
  noise: 2,
  neutered: true,
  vaccinated: true,
  microchipped: true,
  description: "Test",
  photoUrls: "[]",
  status: "ADOPTED",
};
beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "pet-album-"));
  const filename = path.join(directory, "db.sqlite"),
    sql = new DatabaseSync(filename);
  try {
    for (const entry of (
      await readdir("prisma/migrations", { withFileTypes: true })
    )
      .filter((e) => e.isDirectory())
      .sort((a, b) => a.name.localeCompare(b.name)))
      sql.exec(
        await readFile(
          path.join("prisma/migrations", entry.name, "migration.sql"),
          "utf8",
        ),
      );
  } finally {
    sql.close();
  }
  db = new PrismaClient({
    datasourceUrl: "file:" + filename.replaceAll("\\", "/"),
  });
  localStore = createStorage({}, path.join(directory, "files"));
  for (const id of ["home", "elsewhere"])
    await db.shelter.create({
      data: {
        id,
        name: id,
        city: "example",
        district: "example",
        contactEmail: "staff@example.test",
        phone: "000",
        description: "test",
      },
    });
  await db.user.create({
    data: {
      ...owner,
      name: "Private Owner Name",
      email: "owner@example.test",
      passwordHash: "sample",
    },
  });
  await db.pet.create({ data: pet });
  await db.adoptionApplication.create({
    data: { id: "app", petId: pet.id, userId: owner.id, status: "APPROVED" },
  });
  await db.adoptionFollowup.create({
    data: { applicationId: "app", handoffAt: clock, dueAt: clock, sequence: 1 },
  });
  await db.adoptionJourney.create({
    data: {
      applicationId: "app",
      petId: pet.id,
      petName: pet.name,
      shelterId: "home",
      handoffAt: clock,
      species: pet.species,
      ageMonths: 18,
      neutered: true,
      vaccinated: true,
      microchipped: true,
    },
  });
});
afterAll(async () => {
  await db?.$disconnect();
  if (directory) await rm(directory, { force: true, recursive: true });
});
function form(file: File, privacy?: string) {
  const f = new FormData();
  f.set("photo", file);
  f.set("takenAt0", "2026-12-10");
  if (privacy) f.set("visibility0", privacy);
  return f;
}
async function file() {
  const bytes = await sharp({
    create: { width: 800, height: 500, channels: 3, background: "tan" },
  })
    .withMetadata({ orientation: 3 })
    .jpeg()
    .toBuffer();
  return new File([new Uint8Array(bytes)], "animal.jpg", {
    type: "image/jpeg",
  });
}
async function read(id: string, actor: typeof viewer, thumb = false) {
  viewer = actor;
  return GET(
    new Request(
      "http://localhost/api/photos/" + id + (thumb ? "?size=thumb" : ""),
    ),
    { params: Promise.resolve({ id }) },
  );
}
it("strips metadata from both renditions, authorizes per image and requires original-shelter review", async () => {
  await uploadPhotos(owner.id, "pet", form(await file()), clock);
  const p = await db.petUpdatePhoto.findFirstOrThrow();
  expect(p.visibility).toBe("SHELTER");
  expect((await read(p.id, other)).status).toBe(404);
  expect((await read(p.id, null, true)).status).toBe(404);
  for (const thumb of [true, false]) {
    const response = await read(p.id, staff, thumb);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    const metadata = await sharp(
      Buffer.from(await response.arrayBuffer()),
    ).metadata();
    expect(metadata.exif).toBeUndefined();
    expect(metadata.format).toBe("webp");
    expect(metadata.width).toBe(thumb ? 420 : 800);
  }
  expect(await changePhoto("outsider", "pet", p.id, "PUBLIC_PENDING")).toBe(
    false,
  );
  expect(await changePhoto(owner.id, "pet", p.id, "PRIVATE")).toBe(true);
  expect((await read(p.id, staff, true)).status).toBe(404);
  expect((await read(p.id, owner)).status).toBe(200);
  expect(await changePhoto(owner.id, "pet", p.id, "PUBLIC")).toBe(false);
  await changePhoto(owner.id, "pet", p.id, "PUBLIC_PENDING");
  expect(await manualModeration.review(other, p.id, "approve", "", true)).toBe(
    false,
  );
  expect(await manualModeration.review(staff, p.id, "reject", "", false)).toBe(
    false,
  );
  expect(
    await manualModeration.review(
      staff,
      p.id,
      "reject",
      "Please crop the sign.",
      false,
    ),
  ).toBe(true);
  expect(
    await db.petUpdatePhoto.findUnique({ where: { id: p.id } }),
  ).toMatchObject({
    visibility: "SHELTER",
    rejectionReason: "Please crop the sign.",
  });
  await changePhoto(owner.id, "pet", p.id, "PUBLIC_PENDING");
  expect(await manualModeration.review(staff, p.id, "approve", "", false)).toBe(
    true,
  );
  expect((await read(p.id, null)).status).toBe(200);
  await changePhoto(owner.id, "pet", p.id, "SHELTER");
  expect((await read(p.id, null)).status).toBe(404);
  await changePhoto(owner.id, "pet", p.id, "DELETE");
  expect(await db.petUpdatePhoto.count({ where: visiblePhotos(owner) })).toBe(
    0,
  );
  expect(await readdir(path.join(directory, "files"))).toHaveLength(0);
});
it("enforces uploader, actual format, maximum size, batch length and per-month quota", async () => {
  const f = await file();
  await expect(
    uploadPhotos("other", "pet", form(f), clock),
  ).rejects.toMatchObject({ code: "access" });
  for (const invalid of [
    new File(["not a jpeg"], "bad.jpg", { type: "image/jpeg" }),
    new File(["<svg/>"], "icon.svg", { type: "image/svg+xml" }),
    new File([new Uint8Array(8 * 1024 * 1024 + 1)], "large.jpg", {
      type: "image/jpeg",
    }),
  ])
    await expect(
      uploadPhotos(owner.id, "pet", form(invalid), clock),
    ).rejects.toThrow();
  const batch = form(f);
  for (let i = 0; i < 5; i++) batch.append("photo", f);
  await expect(
    uploadPhotos(owner.id, "pet", batch, clock),
  ).rejects.toMatchObject({ code: "invalid" });
  await db.petUpdatePhoto.createMany({
    data: Array.from({ length: 20 }, (_, i) => ({
      applicationId: "app",
      storageKey: "q" + i,
      thumbnailKey: "thumb" + i,
      takenAt: clock,
      createdAt: clock,
    })),
  });
  await expect(
    uploadPhotos(owner.id, "pet", form(f), clock),
  ).rejects.toMatchObject({ code: "quota" });
  expect(await readdir(path.join(directory, "files"))).toHaveLength(0);
});

it("restricts REHOMER photo visibility strictly to the matching published member listing owner", async () => {
  const rehomer = { id: "rehomer-user", role: "ADOPTER", shelterId: null };
  const adopter = { id: "adopter-user", role: "ADOPTER", shelterId: null };
  const bystander = { id: "bystander-user", role: "ADOPTER", shelterId: null };
  for (const u of [rehomer, adopter, bystander])
    await db.user.create({
      data: {
        ...u,
        name: u.id,
        email: u.id + "@example.test",
        passwordHash: "sample",
      },
    });

  // Shelter-only pet must reject switching to REHOMER
  const shelterPhoto = await db.petUpdatePhoto.create({
    data: {
      applicationId: "app",
      storageKey: "shelter-only-main",
      thumbnailKey: "shelter-only-thumb",
      takenAt: clock,
      visibility: "SHELTER",
      createdAt: clock,
    },
  });
  expect(await changePhoto(owner.id, "pet", shelterPhoto.id, "REHOMER")).toBe(
    false,
  );
  await expect(
    uploadPhotos(owner.id, "pet", form(await file(), "REHOMER"), clock),
  ).rejects.toMatchObject({ code: "invalid" });

  // Create a published member rehoming handoff case
  await db.pet.create({
    data: { ...pet, id: "rehome-pet", name: "Mochi", shelterId: "home" },
  });
  await db.rehome.create({
    data: {
      id: "rehome-listing",
      ownerId: rehomer.id,
      petId: "rehome-pet",
      encrypted: "{}",
      status: "PUBLISHED",
    },
  });
  await db.adoptionApplication.create({
    data: {
      id: "rehome-app",
      petId: "rehome-pet",
      userId: adopter.id,
      status: "APPROVED",
    },
  });
  await db.adoptionFollowup.create({
    data: {
      applicationId: "rehome-app",
      handoffAt: clock,
      dueAt: clock,
      sequence: 1,
    },
  });
  await db.adoptionJourney.create({
    data: {
      applicationId: "rehome-app",
      petId: "rehome-pet",
      petName: "Mochi",
      shelterId: "home",
      handoffAt: clock,
      species: pet.species,
      ageMonths: 18,
      neutered: true,
      vaccinated: true,
      microchipped: true,
    },
  });

  // Clear earlier quota rows from previous test so upload succeeds
  await db.petUpdatePhoto.deleteMany({
    where: { storageKey: { startsWith: "q" } },
  });

  // Member rehoming handoff rejects SHELTER and PUBLIC_PENDING uploads
  for (const disallowed of ["SHELTER", "PUBLIC_PENDING"])
    await expect(
      uploadPhotos(
        adopter.id,
        "rehome-pet",
        form(await file(), disallowed),
        clock,
      ),
    ).rejects.toMatchObject({ code: "invalid" });

  // Omitted visibility defaults to PRIVATE on member rehoming handoff
  await uploadPhotos(adopter.id, "rehome-pet", form(await file()), clock);
  const defaultPhoto = await db.petUpdatePhoto.findFirstOrThrow({
    where: { applicationId: "rehome-app" },
  });
  expect(defaultPhoto.visibility).toBe("PRIVATE");
  expect((await read(defaultPhoto.id, rehomer)).status).toBe(404);
  expect((await read(defaultPhoto.id, adopter)).status).toBe(200);

  // Explicit PRIVATE upload stays hidden from the rehoming member
  await uploadPhotos(
    adopter.id,
    "rehome-pet",
    form(await file(), "PRIVATE"),
    clock,
  );
  const privatePhoto = await db.petUpdatePhoto.findFirstOrThrow({
    where: { applicationId: "rehome-app", id: { not: defaultPhoto.id } },
  });
  expect(privatePhoto.visibility).toBe("PRIVATE");
  expect((await read(privatePhoto.id, rehomer)).status).toBe(404);
  expect((await read(privatePhoto.id, adopter)).status).toBe(200);

  // Explicit REHOMER upload exposes only to adopter & matching rehomer
  await uploadPhotos(
    adopter.id,
    "rehome-pet",
    form(await file(), "REHOMER"),
    clock,
  );
  const sharedPhoto = await db.petUpdatePhoto.findFirstOrThrow({
    where: {
      applicationId: "rehome-app",
      id: { notIn: [defaultPhoto.id, privatePhoto.id] },
    },
  });
  expect(sharedPhoto.visibility).toBe("REHOMER");
  expect((await read(sharedPhoto.id, rehomer)).status).toBe(200);
  expect((await read(sharedPhoto.id, rehomer, true)).status).toBe(200);
  expect((await read(sharedPhoto.id, adopter)).status).toBe(200);
  expect((await read(sharedPhoto.id, bystander)).status).toBe(404);
  expect((await read(sharedPhoto.id, staff)).status).toBe(404);
  expect((await read(sharedPhoto.id, other)).status).toBe(404);
  expect((await read(sharedPhoto.id, null)).status).toBe(404);

  // Shelter moderation must not touch REHOMER photos
  expect(
    await manualModeration.review(staff, sharedPhoto.id, "suitability", "", true),
  ).toBe(false);

  // Switching to SHELTER or PUBLIC_PENDING is rejected on member rehoming handoff
  expect(
    await changePhoto(adopter.id, "rehome-pet", defaultPhoto.id, "SHELTER"),
  ).toBe(false);
  expect(
    await changePhoto(
      adopter.id,
      "rehome-pet",
      defaultPhoto.id,
      "PUBLIC_PENDING",
    ),
  ).toBe(false);

  // Legacy SHELTER row is never exposed to the rehoming member
  await db.petUpdatePhoto.update({
    where: { id: defaultPhoto.id },
    data: { visibility: "SHELTER" },
  });
  expect((await read(defaultPhoto.id, rehomer)).status).toBe(404);
  expect((await read(defaultPhoto.id, adopter)).status).toBe(200);

  // Legacy PUBLIC row can still be withdrawn back to PRIVATE (and clears review metadata)
  await db.petUpdatePhoto.update({
    where: { id: privatePhoto.id },
    data: { visibility: "PUBLIC", reviewedAt: clock },
  });
  expect((await read(privatePhoto.id, null)).status).toBe(200);
  expect(
    await changePhoto(adopter.id, "rehome-pet", privatePhoto.id, "PRIVATE"),
  ).toBe(true);
  expect(
    await db.petUpdatePhoto.findUnique({ where: { id: privatePhoto.id } }),
  ).toMatchObject({ visibility: "PRIVATE", reviewedAt: null });
  expect((await read(privatePhoto.id, null)).status).toBe(404);
  expect((await read(privatePhoto.id, rehomer)).status).toBe(404);

  // Explicit REHOMER share toggle still works and withdrawing back to PRIVATE immediately revokes rehomer access
  expect(
    await changePhoto(adopter.id, "rehome-pet", defaultPhoto.id, "REHOMER"),
  ).toBe(true);
  expect((await read(defaultPhoto.id, rehomer)).status).toBe(200);
  expect(
    await changePhoto(adopter.id, "rehome-pet", defaultPhoto.id, "PRIVATE"),
  ).toBe(true);
  expect((await read(defaultPhoto.id, rehomer)).status).toBe(404);

  // DELETE still works on member rehoming handoff
  expect(
    await changePhoto(adopter.id, "rehome-pet", sharedPhoto.id, "DELETE"),
  ).toBe(true);
  expect(
    await db.petUpdatePhoto.count({
      where: { ...visiblePhotos(adopter), id: sharedPhoto.id },
    }),
  ).toBe(0);
});
