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
