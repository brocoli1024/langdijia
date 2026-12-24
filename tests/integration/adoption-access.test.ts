import { beforeAll, afterAll, expect, it, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { mkdir, mkdtemp, readFile, readdir, rm } from "node:fs/promises";

import path from "node:path";
const context = vi.hoisted(() => ({
  actor: null as { id: string; role: string; shelterId: string | null } | null,
}));
let client: PrismaClient, dir: string;
vi.mock("@/server/db", () => ({
  get db() {
    return client;
  },
}));
vi.mock("@/server/session", () => ({
  currentUser: async () => context.actor,
  requireUser: async () => {
    if (!context.actor) throw Error("Unauthorized");
    return context.actor;
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/adoption/mail", () => ({
  mail: { deliver: vi.fn() },
  notify: vi.fn(async () => ({ id: "notice" })),
}));
import { transitionApplication } from "../../src/features/adoption/actions";
import { GET as photo } from "../../src/app/api/adoption/attachments/[id]/route";
import { GET as share } from "../../src/app/api/match/[id]/share/route";
import { open, seal } from "../../src/server/adoption/private-data";
beforeAll(async () => {
  const parent = path.resolve(".data");
  await mkdir(parent, { recursive: true });
  dir = await mkdtemp(path.join(parent, "test-adoption-"));
  client = new PrismaClient({
    datasourceUrl:
      "file:" + path.join(dir, "isolated.db").replaceAll("\\", "/"),
  });
  const migrations = await readdir("prisma/migrations", {
    withFileTypes: true,
  });
  for (const dir of migrations
    .filter((entry) => entry.isDirectory())
    .sort((a, b) => a.name.localeCompare(b.name))) {
    const sql = await readFile(
      path.join("prisma/migrations", dir.name, "migration.sql"),
      "utf8",
    );
    for (const statement of sql
      .split(";")
      .map((x) => x.trim())
      .filter(Boolean))
      await client.$executeRawUnsafe(statement);
  }
  for (const id of ["a", "b"])
    await client.shelter.create({
      data: {
        id,
        name: id,
        city: "Demo",
        district: "Demo",
        contactEmail: "s@example.org",
        phone: "0000000",
        description: "demo",
      },
    });
  for (const [id, role, shelterId] of [
    ["owner", "ADOPTER", null],
    ["staff", "SHELTER_STAFF", "a"],
    ["outsider", "SHELTER_STAFF", "b"],
  ] as const)
    await client.user.create({
      data: {
        id,
        role,
        shelterId,
        email: id + "@example.org",
        name: id,
        passwordHash: "demo",
      },
    });
  await client.pet.create({
    data: {
      id: "pet",
      shelterId: "a",
      name: "Cat",
      species: "CAT",
      breed: "Mix",
      breedGroup: "Mix",
      sex: "F",
      ageMonths: 36,
      size: "S",
      coatColors: "[]",
      coatPattern: "solid",
      coatLength: "short",
      energy: 2,
      friendliness: 4,
      trainability: 3,
      grooming: 2,
      independence: 5,
      noise: 1,
      neutered: true,
      vaccinated: true,
      microchipped: true,
      description: "Demo",
      photoUrls: "[]",
    },
  });
  await client.adoptionApplication.create({
    data: {
      id: "application",
      userId: "owner",
      petId: "pet",
      status: "SUBMITTED",
    },
  });
  await client.applicationAttachment.create({
    data: {
      id: "attachment",
      applicationId: "application",
      kind: "HOME_PHOTO",
      storageKey: "dummy",
      mime: "image/webp",
      size: 100,
    },
  });
  const profile = await client.lifestyleProfile.create({
    data: { userId: "owner", answers: "{}" },
  });
  await client.matchResult.create({
    data: {
      id: "match",
      userId: "owner",
      lifestyleProfileId: profile.id,
      provider: "rules",
      results: JSON.stringify({ rankings: [{ petId: "pet", fitScore: 80 }] }),
    },
  });
});
afterAll(async () => {
  await client?.$disconnect();
  if (dir) await rm(dir, { force: true, recursive: true });
});
it("rejects unauthorized attachment and result reads, withholds identities from owner share card", async () => {
  const req = new Request("http://localhost/");
  context.actor = null;
  expect(
    (await photo(req, { params: Promise.resolve({ id: "attachment" }) }))
      .status,
  ).toBe(401);
  expect(
    (await share(req, { params: Promise.resolve({ id: "match" }) })).status,
  ).toBe(401);
  context.actor = { id: "outsider", role: "SHELTER_STAFF", shelterId: "b" };
  expect(
    (await photo(req, { params: Promise.resolve({ id: "attachment" }) }))
      .status,
  ).toBe(404);
  expect(
    (await share(req, { params: Promise.resolve({ id: "match" }) })).status,
  ).toBe(404);
  context.actor = { id: "owner", role: "ADOPTER", shelterId: null };
  const svg = await share(req, { params: Promise.resolve({ id: "match" }) });
  expect(svg.status).toBe(200);
  expect(await svg.text()).not.toContain("owner");
});
it("logs refused cross-shelter changes and permits the assigned shelter to begin review", async () => {
  const form = new FormData();
  form.set("id", "application");
  form.set("to", "IN_REVIEW");
  context.actor = { id: "outsider", role: "SHELTER_STAFF", shelterId: "b" };
  await transitionApplication(form);
  expect(
    (
      await client.adoptionApplication.findUniqueOrThrow({
        where: { id: "application" },
      })
    ).status,
  ).toBe("SUBMITTED");
  expect(
    await client.auditLog.count({
      where: { actorId: "outsider", action: "DENIED_TRANSITION" },
    }),
  ).toBe(1);
  context.actor = { id: "staff", role: "SHELTER_STAFF", shelterId: "a" };
  await transitionApplication(form);
  expect(
    (
      await client.adoptionApplication.findUniqueOrThrow({
        where: { id: "application" },
      })
    ).status,
  ).toBe("IN_REVIEW");
});
it("encrypts free text with a fresh nonce and detects tampering", () => {
  const text = "secret telephone";
  const sealed = seal(text);
  expect(sealed).not.toContain(text);
  expect(seal(text)).not.toBe(sealed);
  expect(open(sealed)).toBe(text);
  const parts = sealed.split(".");
  parts[1] = (parts[1][0] === "A" ? "B" : "A") + parts[1].slice(1);
  expect(() => open(parts.join("."))).toThrow();
});

it("exports the owner’s decrypted application and volunteer details", async () => {
  const { GET } = await import("../../src/app/me/privacy/export/route");
  context.actor = { id: "owner", role: "ADOPTER", shelterId: null };
  await client.adoptionApplication.update({
    where: { id: "application" },
    data: {
      answers: seal({ answers: { phone: "555-0101" } }),
      reviewerNote: seal("internal note"),
    },
  });
  await client.volunteerPledge.create({
    data: {
      userId: "owner",
      shelterId: "a",
      kind: "FOSTER",
      availability: seal("Weekends"),
      note: seal("Quiet home"),
    },
  });
  const response = await GET();
  const data = await response.json();
  expect(data.applications[0].answers.answers.phone).toBe("555-0101");
  expect(data.pledges[0].availability).toBe("Weekends");
  expect(data.pledges[0].note).toBe("Quiet home");
  expect(data.applications[0]).not.toHaveProperty("reviewerNote");
  expect(response.headers.get("Cache-Control")).toContain("no-store");
});
it("anonymizes closed records and removes the private photo after 180 days", async () => {
  const { purgeExpiredApplications } =
    await import("../../src/server/adoption/purge");
  const { storage } = await import("../../src/server/adoption/attachments");
  const sharp = (await import("sharp")).default;
  const b = await sharp({
    create: { width: 2, height: 2, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  const saved = await storage.save(
    new File([new Uint8Array(b)], "proof.png", { type: "image/png" }),
  );
  await client.adoptionApplication.create({
    data: {
      id: "expired",
      userId: "owner",
      petId: "pet",
      status: "WITHDRAWN",
      decidedAt: new Date("2025-01-01"),
      answers: seal({ phone: "555" }),
    },
  });
  await client.applicationAttachment.create({
    data: { applicationId: "expired", kind: "HOME_PHOTO", ...saved },
  });
  await purgeExpiredApplications(client, new Date("2026-01-01"));
  await purgeExpiredApplications(client, new Date("2026-01-01"));
  const expired = await client.adoptionApplication.findUniqueOrThrow({
    where: { id: "expired" },
    include: { attachments: true },
  });
  expect(expired.userId).toBeNull();
  expect(expired.answers).toBe("{}");
  expect(expired.attachments).toHaveLength(0);
  await expect(storage.read(saved.storageKey)).rejects.toThrow();
  expect(
    (
      await client.adoptionApplication.findUniqueOrThrow({
        where: { id: "application" },
      })
    ).userId,
  ).toBe("owner");
});
it("creates pets only for their staff member’s shelter and rejects adopters or incomplete input", async () => {
  const { createShelterPet } =
    await import("../../src/features/shelter/create-pet");
  const f = new FormData();
  for (const [k, v] of Object.entries({
    shelterId: "b",
    name: "Pip",
    species: "CAT",
    breed: "Mix",
    breedGroup: "Mix",
    size: "S",
    sex: "U",
    ageMonths: "18",
    coat: "灰色",
    coatPattern: "虎斑",
    coatLength: "短毛",
    description: "Quiet",
    energy: "1",
    friendliness: "4",
    trainability: "3",
    grooming: "2",
    independence: "5",
    noise: "1",
    fundGoal: "5000",
  }))
    f.set(k, v);
  const actor = { id: "staff", role: "SHELTER_STAFF", shelterId: "a" };
  expect(
    await createShelterPet(client, { ...actor, role: "ADOPTER" }, f),
  ).toBeNull();
  expect(
    await createShelterPet(client, { ...actor, shelterId: null }, f),
  ).toBeNull();
  f.set("providerType", "INVALID");
  expect(await createShelterPet(client, actor, f)).toBeNull();
  f.set("providerType", "FOSTER");
  const id = await createShelterPet(client, actor, f);
  expect(id).toBeTruthy();
  const pet = await client.pet.findUniqueOrThrow({ where: { id: id! } });
  expect(pet.providerType).toBe("FOSTER");
  expect(pet.shelterId).toBe("a");
  expect(JSON.parse(pet.photoUrls)).toEqual([
    "/api/pet-art/" + id + "/0",
    "/api/pet-art/" + id + "/1",
  ]);
  const { GET } = await import("../../src/app/api/pet-art/[id]/[view]/route");
  const response = await GET(new Request("http://localhost/"), {
    params: Promise.resolve({ id: id!, view: "0" }),
  });
  expect(response.headers.get("Content-Type")).toBe("image/svg+xml");
  expect(await response.text()).toContain("<svg");
  expect(
    await client.auditLog.count({
      where: { entityId: id!, actorId: actor.id, action: "CREATE" },
    }),
  ).toBe(1);
  f.set("energy", "99");
  expect(await createShelterPet(client, actor, f)).toBeNull();
});

it("keeps member media private until an independent admin publishes once", async () => {
  const { review, submit } = await import("@/app/rehome/actions");
  const { GET } = await import("@/app/api/rehoming/[id]/route");
  const sharp = (await import("sharp")).default;
  context.actor = { id: "owner", role: "ADOPTER", shelterId: null };
  const f = new FormData();
  for (const [k, v] of Object.entries({
    rehomeIdentity: "PUBLIC",
    name: "Test cat",
    species: "CAT",
    chip: "known",
    chipNumber: "123456789",
    address: "Private address",
    city: "Taipei",
    phone: "00000000",
    visit: "weekends",
    reason: "moving",
    intro: "Friendly",
    consent: "on",
  }))
    f.set(k, v);
  const image = await sharp({
    create: { width: 12, height: 12, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  f.set(
    "photos",
    new File([new Uint8Array(image)], "cat.png", { type: "image/png" }),
  );
  await expect(submit("", f)).rejects.toThrow(/NEXT_REDIRECT/);
  const row = await client.rehome.findFirstOrThrow({
    include: { media: true },
  });
  expect(row.petId).toBeNull();
  expect(row.encrypted).not.toContain("Private address");
  const get = () =>
    GET(new Request("http://localhost/"), {
      params: Promise.resolve({ id: row.media[0].id }),
    });
  expect((await get()).status).toBe(200);
  const decision = new FormData();
  decision.set("id", row.id);
  decision.set("decision", "approve");
  await expect(review(decision)).rejects.toThrow();
  context.actor = null;
  expect((await get()).status).toBe(404);
  await client.user.create({
    data: {
      id: "reviewer",
      role: "ADMIN",
      email: "reviewer@example.org",
      name: "Review",
      passwordHash: "demo",
    },
  });
  context.actor = { id: "reviewer", role: "ADMIN", shelterId: null };
  await review(decision);
  await review(decision);
  expect(await client.pet.count({ where: { name: "Test cat" } })).toBe(1);
  context.actor = null;
  expect((await get()).status).toBe(200);
  const rejected = await client.rehome.create({
    data: { ownerId: "owner", encrypted: row.encrypted },
  });
  context.actor = { id: "reviewer", role: "ADMIN", shelterId: null };
  decision.set("id", rejected.id);
  decision.set("decision", "reject");
  decision.set("note", "Please clarify");
  await review(decision);
  expect(
    await client.rehome.findUnique({ where: { id: rejected.id } }),
  ).toMatchObject({ status: "REJECTED", petId: null });
  const pet = await client.pet.findFirstOrThrow({
    where: { name: "Test cat" },
  });
  expect(pet.providerType).toBe("PERSON");
  const applicant = await client.user.create({
    data: {
      name: "Applicant",
      email: "applicant@example.org",
      role: "ADOPTER",
      passwordHash: "demo",
    },
  });
  const application = await client.adoptionApplication.create({
    data: { petId: pet.id, userId: applicant.id, status: "SUBMITTED" },
  });
  const step = new FormData();
  step.set("id", application.id);
  step.set("to", "IN_REVIEW");
  context.actor = { id: applicant.id, role: "ADOPTER", shelterId: null };
  await transitionApplication(step);
  expect(
    (
      await client.adoptionApplication.findUniqueOrThrow({
        where: { id: application.id },
      })
    ).status,
  ).toBe("SUBMITTED");
  context.actor = { id: "owner", role: "ADOPTER", shelterId: null };
  await transitionApplication(step);
  expect(
    (
      await client.adoptionApplication.findUniqueOrThrow({
        where: { id: application.id },
      })
    ).status,
  ).toBe("IN_REVIEW");
});
