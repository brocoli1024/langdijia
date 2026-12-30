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
import { revalidatePath } from "next/cache";
import { mail, notify } from "@/server/adoption/mail";
import { publicShelterFilter } from "@/server/shelter-filter";
import { pledge } from "@/app/volunteer/submit";
import {
  confirmHandoff,
  saveApplication,
  shelterTransitionApplication,
  transitionApplication,
} from "../../src/features/adoption/actions";
import { updatePet } from "../../src/app/shelter/actions";
import {
  acknowledgeFollowup,
  listFollowups,
  remind,
} from "../../src/server/followups";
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

it("enforces bidirectional cross-shelter isolation for applications, attachments, handoffs and follow-ups", async () => {
  const { storage } = await import("../../src/server/adoption/attachments");
  const sharp = (await import("sharp")).default;
  const imgBuf = await sharp({
    create: { width: 4, height: 4, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();

  const staffA = { id: "staff", role: "SHELTER_STAFF", shelterId: "a" };
  const staffB = { id: "outsider", role: "SHELTER_STAFF", shelterId: "b" };
  const adopterB = await client.user.create({
    data: {
      id: "adopter-b",
      role: "ADOPTER",
      email: "adopter-b@example.org",
      name: "Adopter B",
      passwordHash: "demo",
    },
  });

  const savedA = await storage.save(
    new File([new Uint8Array(imgBuf)], "a.png", { type: "image/png" }),
  );
  const savedB = await storage.save(
    new File([new Uint8Array(imgBuf)], "b.png", { type: "image/png" }),
  );

  const duePast = new Date(Date.now() - 2 * 86_400_000);
  const handoffPast = new Date(Date.now() - 10 * 86_400_000);

  for (const [shelterId, petId, appId, attId, saved, applicantId] of [
    ["a", "iso-pet-a", "iso-app-a", "iso-att-a", savedA, "owner"],
    ["b", "iso-pet-b", "iso-app-b", "iso-att-b", savedB, adopterB.id],
  ] as const) {
    await client.pet.create({
      data: {
        id: petId,
        shelterId,
        name: "Iso " + shelterId,
        species: "CAT",
        breed: "Mix",
        breedGroup: "Mix",
        sex: "F",
        ageMonths: 24,
        size: "S",
        coatColors: "[]",
        coatPattern: "solid",
        coatLength: "short",
        energy: 2,
        friendliness: 3,
        trainability: 3,
        grooming: 2,
        independence: 3,
        noise: 2,
        neutered: true,
        vaccinated: true,
        microchipped: true,
        description: "Iso",
        photoUrls: "[]",
        status: "PENDING",
      },
    });
    await client.adoptionApplication.create({
      data: {
        id: appId,
        userId: applicantId,
        petId,
        status: "APPROVED",
      },
    });
    await client.applicationAttachment.create({
      data: {
        id: attId,
        applicationId: appId,
        kind: "HOME_PHOTO",
        ...saved,
      },
    });
    await client.pet.create({
      data: {
        id: "iso-review-pet-" + shelterId,
        shelterId,
        name: "Review " + shelterId,
        species: "DOG",
        breed: "Mix",
        breedGroup: "Mix",
        sex: "M",
        ageMonths: 30,
        size: "M",
        coatColors: "[]",
        coatPattern: "solid",
        coatLength: "short",
        energy: 3,
        friendliness: 4,
        trainability: 4,
        grooming: 2,
        independence: 2,
        noise: 2,
        neutered: true,
        vaccinated: true,
        microchipped: true,
        description: "Iso review",
        photoUrls: "[]",
        status: "AVAILABLE",
      },
    });
    await client.adoptionApplication.create({
      data: {
        id: "iso-review-app-" + shelterId,
        userId: applicantId,
        petId: "iso-review-pet-" + shelterId,
        status: "SUBMITTED",
      },
    });
  }

  const req = new Request("http://localhost/");

  // Cross-shelter attachment reads denied in both directions, same-shelter allowed
  context.actor = staffA;
  expect(
    (await photo(req, { params: Promise.resolve({ id: "iso-att-b" }) })).status,
  ).toBe(404);
  expect(
    (await photo(req, { params: Promise.resolve({ id: "iso-att-a" }) })).status,
  ).toBe(200);

  context.actor = staffB;
  expect(
    (await photo(req, { params: Promise.resolve({ id: "iso-att-a" }) })).status,
  ).toBe(404);
  expect(
    (await photo(req, { params: Promise.resolve({ id: "iso-att-b" }) })).status,
  ).toBe(200);

  // Cross-shelter application transitions denied in both directions, same-shelter allowed
  const moveA = new FormData();
  moveA.set("id", "iso-review-app-a");
  moveA.set("to", "IN_REVIEW");
  const moveB = new FormData();
  moveB.set("id", "iso-review-app-b");
  moveB.set("to", "IN_REVIEW");

  context.actor = staffB;
  await transitionApplication(moveA);
  expect(
    (
      await client.adoptionApplication.findUniqueOrThrow({
        where: { id: "iso-review-app-a" },
      })
    ).status,
  ).toBe("SUBMITTED");
  context.actor = staffA;
  await transitionApplication(moveB);
  expect(
    (
      await client.adoptionApplication.findUniqueOrThrow({
        where: { id: "iso-review-app-b" },
      })
    ).status,
  ).toBe("SUBMITTED");

  context.actor = staffA;
  await transitionApplication(moveA);
  expect(
    (
      await client.adoptionApplication.findUniqueOrThrow({
        where: { id: "iso-review-app-a" },
      })
    ).status,
  ).toBe("IN_REVIEW");
  context.actor = staffB;
  await transitionApplication(moveB);
  expect(
    (
      await client.adoptionApplication.findUniqueOrThrow({
        where: { id: "iso-review-app-b" },
      })
    ).status,
  ).toBe("IN_REVIEW");

  // Cross-shelter handoff denied in both directions, same-shelter succeeds
  const handoffA = new FormData();
  handoffA.set("id", "iso-app-a");
  const handoffB = new FormData();
  handoffB.set("id", "iso-app-b");

  context.actor = staffB;
  await confirmHandoff(handoffA);
  expect(
    (await client.pet.findUniqueOrThrow({ where: { id: "iso-pet-a" } }))
      .status,
  ).toBe("PENDING");
  context.actor = staffA;
  await confirmHandoff(handoffB);
  expect(
    (await client.pet.findUniqueOrThrow({ where: { id: "iso-pet-b" } }))
      .status,
  ).toBe("PENDING");

  context.actor = staffA;
  await confirmHandoff(handoffA);
  expect(
    (await client.pet.findUniqueOrThrow({ where: { id: "iso-pet-a" } }))
      .status,
  ).toBe("ADOPTED");
  context.actor = staffB;
  await confirmHandoff(handoffB);
  expect(
    (await client.pet.findUniqueOrThrow({ where: { id: "iso-pet-b" } }))
      .status,
  ).toBe("ADOPTED");

  // Prepare submitted & unsubmitted follow-ups for both shelters
  const [fA] = await client.adoptionFollowup.findMany({
    where: { applicationId: "iso-app-a", sequence: 1 },
  });
  const [fB] = await client.adoptionFollowup.findMany({
    where: { applicationId: "iso-app-b", sequence: 1 },
  });
  const [fA2] = await client.adoptionFollowup.findMany({
    where: { applicationId: "iso-app-a", sequence: 2 },
  });
  const [fB2] = await client.adoptionFollowup.findMany({
    where: { applicationId: "iso-app-b", sequence: 2 },
  });
  await client.adoptionFollowup.update({
    where: { id: fA.id },
    data: {
      handoffAt: handoffPast,
      dueAt: duePast,
      submittedAt: new Date(),
      wellbeing: "DOING_WELL",
    },
  });
  await client.adoptionFollowup.update({
    where: { id: fB.id },
    data: {
      handoffAt: handoffPast,
      dueAt: duePast,
      submittedAt: new Date(),
      wellbeing: "DOING_WELL",
    },
  });
  await client.adoptionFollowup.updateMany({
    where: { id: { in: [fA2.id, fB2.id] } },
    data: { dueAt: duePast, remindedAt: null, submittedAt: null },
  });

  // Cross-shelter follow-up list, acknowledge and remind denied in both directions
  expect(
    await listFollowups(staffA, { scope: "shelter", applicationId: "iso-app-b" }),
  ).toHaveLength(0);
  expect(
    await listFollowups(staffB, { scope: "shelter", applicationId: "iso-app-a" }),
  ).toHaveLength(0);
  expect((await acknowledgeFollowup(staffA, fB.id)).ok).toBe(false);
  expect((await acknowledgeFollowup(staffB, fA.id)).ok).toBe(false);
  expect((await remind(staffA, fB2.id)).ok).toBe(false);
  expect((await remind(staffB, fA2.id)).ok).toBe(false);

  // Same-shelter follow-up list, acknowledge and remind succeed for both shelters
  expect(
    await listFollowups(staffA, { scope: "shelter", applicationId: "iso-app-a" }),
  ).toHaveLength(3);
  expect(
    await listFollowups(staffB, { scope: "shelter", applicationId: "iso-app-b" }),
  ).toHaveLength(3);
  expect((await acknowledgeFollowup(staffA, fA.id)).ok).toBe(true);
  expect((await acknowledgeFollowup(staffB, fB.id)).ok).toBe(true);
  expect((await remind(staffA, fA2.id)).ok).toBe(true);
  expect((await remind(staffB, fB2.id)).ok).toBe(true);
});

it("appends encoded rehoming application path only for the listing owner on submit, supplement and withdraw", async () => {
  await client.shelter.create({
    data: {
      id: "rehome-notify-shelter",
      name: "會員送養",
      city: "Taipei",
      district: "",
      contactEmail: "",
      phone: "",
      description: "demo",
    },
  });
  await client.user.createMany({
    data: [
      {
        id: "rehome-notify-staff",
        role: "SHELTER_STAFF",
        shelterId: "rehome-notify-shelter",
        email: "rehome-notify-staff@example.org",
        name: "Staff",
        passwordHash: "demo",
      },
      {
        id: "rehome-notify-owner",
        role: "ADOPTER",
        email: "rehome-notify-owner@example.org",
        name: "Rehomer",
        passwordHash: "demo",
      },
      {
        id: "rehome-notify-applicant",
        role: "ADOPTER",
        email: "rehome-notify-applicant@example.org",
        name: "Applicant",
        passwordHash: "demo",
      },
    ],
  });
  await client.pet.create({
    data: {
      id: "rehome-notify-pet",
      shelterId: "rehome-notify-shelter",
      name: "NotifyCat",
      species: "CAT",
      breed: "Mix",
      breedGroup: "Mix",
      sex: "F",
      ageMonths: 24,
      size: "S",
      coatColors: "[]",
      coatPattern: "solid",
      coatLength: "short",
      energy: 2,
      friendliness: 4,
      trainability: 3,
      grooming: 2,
      independence: 4,
      noise: 1,
      neutered: true,
      vaccinated: true,
      microchipped: true,
      description: "Notify test",
      photoUrls: "[]",
      status: "AVAILABLE",
      moderationStatus: "VISIBLE",
    },
  });
  await client.rehome.create({
    data: {
      id: "rehome-notify-listing",
      ownerId: "rehome-notify-owner",
      petId: "rehome-notify-pet",
      status: "PUBLISHED",
      encrypted: "{}",
    },
  });
  const appId = "notify:rehome/app-1";
  const encodedPath = `/rehome/applications/${encodeURIComponent(appId)}`;
  await client.adoptionApplication.create({
    data: {
      id: appId,
      userId: "rehome-notify-applicant",
      petId: "rehome-notify-pet",
      status: "DRAFT",
    },
  });
  await client.applicationAttachment.create({
    data: {
      id: "rehome-notify-home-photo",
      applicationId: appId,
      kind: "HOME_PHOTO",
      storageKey: "rehome-notify-dummy",
      mime: "image/webp",
      size: 100,
    },
  });

  const validAnswers = {
    adult: "1",
    housing: "1",
    updates: "1",
    motivation: "Want to adopt carefully",
    behavior: "Guide with positive reinforcement",
    routine: "Daily feeding and playtime",
    changes: "No major relocation planned",
    ill: "Partner can assist with vet visits",
    adjust: "Quiet room for gradual introduction",
    cost: "Dedicated veterinary emergency fund",
    backup: "Family member lives nearby",
    name: "Applicant",
    age: "1",
    phone: "0912345678",
    email: "rehome-notify-applicant@example.org",
    city: "Taipei",
    district: "Wenshan",
    consent: "1",
    people: "2",
    child: "0",
    elder: "0",
    family: "1",
    allergy: "0",
    homeType: "0",
    rental: "0",
    permission: "1",
    community: "1",
    space: "1",
    outdoor: "0",
    safe: "1",
    rest: "1",
    years: "2",
    pets: "None currently",
    petsCount: "0",
    home: "12",
    alone: "6",
    travel: "Trusted friend will visit twice daily",
    budget: "1",
    reserve: "2",
    budgetAffordable: "1",
    future:
      "Long term indoor care and annual health checks planned for five years",
    pledge0: "1",
    pledge1: "1",
    pledge2: "1",
    pledge3: "1",
    pledge4: "1",
    pledge5: "1",
    pledge6: "1",
    signature: "Applicant",
  };

  const notifyMock = vi.mocked(notify);
  const revalidateMock = vi.mocked(revalidatePath);
  const messagesFor = (recipientId: string) =>
    notifyMock.mock.calls
      .filter((call) => call[1] === recipientId)
      .map((call) => call[3]);

  // 1) New application submitted
  notifyMock.mockClear();
  revalidateMock.mockClear();
  context.actor = {
    id: "rehome-notify-applicant",
    role: "ADOPTER",
    shelterId: null,
  };
  expect(
    await saveApplication("rehome-notify-pet", appId, validAnswers, 8, true),
  ).toBe(true);
  expect(messagesFor("rehome-notify-owner")).toEqual([
    `NotifyCat · SUBMITTED ${encodedPath}`,
  ]);
  expect(messagesFor("rehome-notify-applicant")).toEqual([
    "NotifyCat · SUBMITTED",
  ]);
  expect(messagesFor("rehome-notify-staff")).toEqual(["NotifyCat · SUBMITTED"]);
  expect(revalidateMock).toHaveBeenCalledWith("/me");
  expect(revalidateMock).toHaveBeenCalledWith("/rehome");
  expect(revalidateMock).toHaveBeenCalledWith(
    "/rehome/applications/" + appId,
  );

  // 2) Listing owner moves SUBMITTED -> IN_REVIEW -> NEED_INFO -> only applicant notified without rehome path
  context.actor = {
    id: "rehome-notify-owner",
    role: "ADOPTER",
    shelterId: null,
  };
  notifyMock.mockClear();
  const startReview = new FormData();
  startReview.set("id", appId);
  startReview.set("to", "IN_REVIEW");
  await transitionApplication(startReview);
  expect(messagesFor("rehome-notify-applicant")).toEqual([
    "NotifyCat · IN_REVIEW",
  ]);
  expect(messagesFor("rehome-notify-owner")).toEqual([]);
  expect(messagesFor("rehome-notify-staff")).toEqual([]);

  notifyMock.mockClear();
  const needInfo = new FormData();
  needInfo.set("id", appId);
  needInfo.set("to", "NEED_INFO");
  needInfo.set("note", "Please add routine details");
  await transitionApplication(needInfo);
  expect(messagesFor("rehome-notify-applicant")).toEqual([
    "NotifyCat · NEED_INFO",
  ]);
  expect(messagesFor("rehome-notify-owner")).toEqual([]);
  expect(messagesFor("rehome-notify-staff")).toEqual([]);

  // 3) Applicant sends supplement (NEED_INFO -> IN_REVIEW)
  notifyMock.mockClear();
  revalidateMock.mockClear();
  context.actor = {
    id: "rehome-notify-applicant",
    role: "ADOPTER",
    shelterId: null,
  };
  const supplement = new FormData();
  supplement.set("id", appId);
  supplement.set("to", "IN_REVIEW");
  supplement.set("note", "Updated daily routine");
  await transitionApplication(supplement);
  expect(messagesFor("rehome-notify-owner")).toEqual([
    `NotifyCat · IN_REVIEW ${encodedPath}`,
  ]);
  expect(messagesFor("rehome-notify-applicant")).toEqual([
    "NotifyCat · IN_REVIEW",
  ]);
  expect(messagesFor("rehome-notify-staff")).toEqual(["NotifyCat · IN_REVIEW"]);
  expect(revalidateMock).toHaveBeenCalledWith("/me");
  expect(revalidateMock).toHaveBeenCalledWith("/rehome");
  expect(revalidateMock).toHaveBeenCalledWith(
    "/rehome/applications/" + appId,
  );

  // 4) Applicant withdraws application
  notifyMock.mockClear();
  revalidateMock.mockClear();
  const withdraw = new FormData();
  withdraw.set("id", appId);
  withdraw.set("to", "WITHDRAWN");
  await transitionApplication(withdraw);
  expect(messagesFor("rehome-notify-owner")).toEqual([
    `NotifyCat · WITHDRAWN ${encodedPath}`,
  ]);
  expect(messagesFor("rehome-notify-applicant")).toEqual([
    "NotifyCat · WITHDRAWN",
  ]);
  expect(messagesFor("rehome-notify-staff")).toEqual(["NotifyCat · WITHDRAWN"]);
  expect(revalidateMock).toHaveBeenCalledWith("/me");
  expect(revalidateMock).toHaveBeenCalledWith("/rehome");
  expect(revalidateMock).toHaveBeenCalledWith(
    "/rehome/applications/" + appId,
  );
});

it("filters public shelters and rejects invalid volunteer or foster pledges without writes or notifications", async () => {
  const verifiedAt = new Date("2026-01-01T00:00:00.000Z");
  const disabledAt = new Date("2026-01-02T00:00:00.000Z");
  const baseShelter = {
    city: "Taipei",
    district: "Wenshan",
    contactEmail: "pub@example.org",
    phone: "0000000",
  };
  const basePet = {
    species: "CAT",
    breed: "Mix",
    breedGroup: "Mix",
    sex: "F",
    ageMonths: 24,
    size: "S",
    coatColors: "[]",
    coatPattern: "solid",
    coatLength: "short",
    energy: 2,
    friendliness: 4,
    trainability: 3,
    grooming: 2,
    independence: 4,
    noise: 1,
    neutered: true,
    vaccinated: true,
    microchipped: true,
    description: "Public filter test pet",
    photoUrls: "[]",
  };

  await client.shelter.createMany({
    data: [
      {
        id: "pub-shelter-official",
        ...baseShelter,
        name: "公開合作收容所",
        description: "Official verified shelter",
        verifiedAt,
        disabledAt: null,
      },
      {
        id: "pub-shelter-unverified",
        ...baseShelter,
        name: "未驗證收容所",
        description: "Unverified shelter",
        verifiedAt: null,
        disabledAt: null,
      },
      {
        id: "pub-shelter-disabled",
        ...baseShelter,
        name: "已停用收容所",
        description: "Disabled shelter",
        verifiedAt,
        disabledAt,
      },
      {
        id: "pub-shelter-member-name",
        ...baseShelter,
        name: "會員送養",
        description: "Renamed description only",
        verifiedAt,
        disabledAt: null,
      },
      {
        id: "pub-shelter-member-desc",
        ...baseShelter,
        name: "一般名稱但描述標記",
        description: "會員送養 / Member listing",
        verifiedAt,
        disabledAt: null,
      },
      {
        id: "pub-shelter-rehome-public",
        ...baseShelter,
        name: "已改名民眾送養",
        description: "Renamed verified public rehome",
        verifiedAt,
        disabledAt: null,
      },
      {
        id: "pub-shelter-rehome-rescuer",
        ...baseShelter,
        name: "已改名愛爸愛媽",
        description: "Renamed verified rescuer rehome",
        verifiedAt,
        disabledAt: null,
      },
      {
        id: "pub-shelter-rehome-association",
        ...baseShelter,
        name: "已改名協會送養",
        description: "Renamed verified association rehome",
        verifiedAt,
        disabledAt: null,
      },
    ],
  });

  await client.user.createMany({
    data: [
      {
        id: "pub-shelter-volunteer",
        role: "ADOPTER",
        email: "pub-shelter-volunteer@example.org",
        name: "Volunteer",
        passwordHash: "demo",
      },
      {
        id: "pub-shelter-rehome-owner",
        role: "ADOPTER",
        email: "pub-shelter-rehome-owner@example.org",
        name: "Rehome Owner",
        passwordHash: "demo",
      },
      {
        id: "pub-shelter-official-staff",
        role: "SHELTER_STAFF",
        shelterId: "pub-shelter-official",
        email: "pub-shelter-official-staff@example.org",
        name: "Official Staff",
        passwordHash: "demo",
      },
      {
        id: "pub-shelter-unverified-staff",
        role: "SHELTER_STAFF",
        shelterId: "pub-shelter-unverified",
        email: "pub-shelter-unverified-staff@example.org",
        name: "Unverified Staff",
        passwordHash: "demo",
      },
      {
        id: "pub-shelter-disabled-staff",
        role: "SHELTER_STAFF",
        shelterId: "pub-shelter-disabled",
        email: "pub-shelter-disabled-staff@example.org",
        name: "Disabled Staff",
        passwordHash: "demo",
      },
      {
        id: "pub-shelter-rehome-staff",
        role: "SHELTER_STAFF",
        shelterId: "pub-shelter-rehome-public",
        email: "pub-shelter-rehome-staff@example.org",
        name: "Rehome Staff",
        passwordHash: "demo",
      },
    ],
  });

  // Official shelter keeps showing even when it hosts a non-SHELTER providerType pet without a Rehome row.
  await client.pet.create({
    data: {
      id: "pub-shelter-pet-official-assoc",
      shelterId: "pub-shelter-official",
      name: "OfficialNonRehomePet",
      providerType: "ASSOCIATION",
      ...basePet,
    },
  });

  const rehomeCases = [
    ["public", "PUBLIC", "PERSON", "pub-shelter-rehome-public"],
    ["rescuer", "RESCUER", "RESCUER", "pub-shelter-rehome-rescuer"],
    ["association", "ASSOCIATION", "ASSOCIATION", "pub-shelter-rehome-association"],
  ] as const;

  for (const [slug, rehomeIdentity, providerType, shelterId] of rehomeCases) {
    const petId = "pub-shelter-pet-" + slug;
    await client.pet.create({
      data: {
        id: petId,
        shelterId,
        name: "RehomePet-" + slug,
        providerType,
        ...basePet,
      },
    });
    await client.rehome.create({
      data: {
        id: "pub-shelter-rehome-row-" + slug,
        ownerId: "pub-shelter-rehome-owner",
        petId,
        status: "PUBLISHED",
        encrypted: seal({ rehomeIdentity }),
      },
    });
  }

  const visible = await client.shelter.findMany({
    where: { id: { startsWith: "pub-shelter-" }, ...publicShelterFilter },
    select: { id: true },
  });
  expect(visible.map((s) => s.id)).toEqual(["pub-shelter-official"]);

  const excludedIds = [
    "pub-shelter-unverified",
    "pub-shelter-disabled",
    "pub-shelter-member-name",
    "pub-shelter-member-desc",
    "pub-shelter-rehome-public",
    "pub-shelter-rehome-rescuer",
    "pub-shelter-rehome-association",
    "pub-shelter-missing",
  ];

  const notifyMock = vi.mocked(notify);
  const deliverMock = vi.mocked(mail.deliver);
  notifyMock.mockClear();
  deliverMock.mockClear();

  context.actor = {
    id: "pub-shelter-volunteer",
    role: "ADOPTER",
    shelterId: null,
  };

  for (const shelterId of excludedIds) {
    for (const kind of ["VOLUNTEER", "FOSTER"] as const) {
      const fd = new FormData();
      fd.set("shelterId", shelterId);
      fd.set("kind", kind);
      fd.set("availability", "Weekends");
      fd.set("note", "Test");
      await expect(pledge(fd)).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
    }
  }

  expect(
    await client.volunteerPledge.count({
      where: { userId: "pub-shelter-volunteer" },
    }),
  ).toBe(0);
  expect(notifyMock).not.toHaveBeenCalled();
  expect(deliverMock).not.toHaveBeenCalled();

  for (const kind of ["VOLUNTEER", "FOSTER"] as const) {
    const fd = new FormData();
    fd.set("shelterId", "pub-shelter-official");
    fd.set("kind", kind);
    fd.set("availability", "Weekends");
    fd.set("note", "Happy to help");
    await expect(pledge(fd)).rejects.toThrow(/NEXT_REDIRECT/);
  }

  expect(
    await client.volunteerPledge.count({
      where: {
        userId: "pub-shelter-volunteer",
        shelterId: "pub-shelter-official",
      },
    }),
  ).toBe(2);
  expect(notifyMock).toHaveBeenCalledTimes(2);
  expect(notifyMock).toHaveBeenCalledWith(
    expect.anything(),
    "pub-shelter-official-staff",
    "志工意願 · Volunteer pledge",
    "您有新的志工或中途意願。 A volunteer pledge has arrived.",
  );
  expect(deliverMock).toHaveBeenCalledTimes(2);
});

it("handles review-038 cross-shelter redirects, same-status denial, stale post-supplement guard, and duplicate staff review", async () => {
  const expectRedirect = async (
    run: () => Promise<unknown>,
    target: string,
  ) => {
    let caught: unknown;
    try {
      await run();
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeTruthy();
    const e = caught as { message?: string; digest?: string };
    expect(e.message).toMatch(/NEXT_REDIRECT/);
    expect(e.digest).toContain(`;${target};`);
  };

  for (const [shelterId, petId, appId] of [
    ["a", "r038-pet-a", "r038-app-a"],
    ["b", "r038-pet-b", "r038-app-b"],
  ] as const) {
    await client.pet.create({
      data: {
        id: petId,
        shelterId,
        name: "Original-" + shelterId,
        species: "CAT",
        breed: "Mix",
        breedGroup: "Mix",
        sex: "F",
        ageMonths: 24,
        size: "S",
        coatColors: "[]",
        coatPattern: "solid",
        coatLength: "short",
        energy: 2,
        friendliness: 3,
        trainability: 3,
        grooming: 2,
        independence: 3,
        noise: 2,
        neutered: true,
        vaccinated: true,
        microchipped: true,
        description: "r038",
        photoUrls: "[]",
        status: "AVAILABLE",
      },
    });
    await client.adoptionApplication.create({
      data: {
        id: appId,
        userId: "owner",
        petId,
        status: "SUBMITTED",
      },
    });
  }

  const staffA = { id: "staff", role: "SHELTER_STAFF", shelterId: "a" };
  const staffB = { id: "outsider", role: "SHELTER_STAFF", shelterId: "b" };
  const notifyMock = vi.mocked(notify);
  const deliverMock = vi.mocked(mail.deliver);

  // AC1: cross-shelter updatePet redirects (303) in both directions without mutation or UPDATE audit
  const editA = new FormData();
  editA.set("id", "r038-pet-a");
  editA.set("name", "HijackedA");
  editA.set("status", "HOLD");
  const editB = new FormData();
  editB.set("id", "r038-pet-b");
  editB.set("name", "HijackedB");
  editB.set("status", "HOLD");

  context.actor = staffB;
  await expectRedirect(() => updatePet(editA), "/shelter?notice=pet-forbidden");
  context.actor = staffA;
  await expectRedirect(() => updatePet(editB), "/shelter?notice=pet-forbidden");
  expect(
    (await client.pet.findUniqueOrThrow({ where: { id: "r038-pet-a" } })).name,
  ).toBe("Original-a");
  expect(
    (await client.pet.findUniqueOrThrow({ where: { id: "r038-pet-b" } })).name,
  ).toBe("Original-b");
  expect(
    await client.auditLog.count({
      where: { entity: "Pet", entityId: { in: ["r038-pet-a", "r038-pet-b"] } },
    }),
  ).toBe(0);

  // Same-shelter updatePet succeeds
  editA.set("name", "Updated-a");
  editA.set("status", "AVAILABLE");
  await updatePet(editA);
  expect(
    (await client.pet.findUniqueOrThrow({ where: { id: "r038-pet-a" } })).name,
  ).toBe("Updated-a");
  expect(
    await client.auditLog.count({
      where: { entity: "Pet", entityId: "r038-pet-a", action: "UPDATE" },
    }),
  ).toBe(1);

  // Disabled shelter updatePet redirects without modifying data
  await client.shelter.create({
    data: {
      id: "r038-disabled-shelter",
      name: "Disabled",
      city: "Demo",
      district: "Demo",
      contactEmail: "d@example.org",
      phone: "0000000",
      description: "disabled",
      disabledAt: new Date(),
    },
  });
  await client.pet.create({
    data: {
      id: "r038-pet-disabled",
      shelterId: "r038-disabled-shelter",
      name: "LockedPet",
      species: "CAT",
      breed: "Mix",
      breedGroup: "Mix",
      sex: "F",
      ageMonths: 24,
      size: "S",
      coatColors: "[]",
      coatPattern: "solid",
      coatLength: "short",
      energy: 2,
      friendliness: 3,
      trainability: 3,
      grooming: 2,
      independence: 3,
      noise: 2,
      neutered: true,
      vaccinated: true,
      microchipped: true,
      description: "disabled",
      photoUrls: "[]",
      status: "AVAILABLE",
    },
  });
  context.actor = {
    id: "r038-disabled-staff",
    role: "SHELTER_STAFF",
    shelterId: "r038-disabled-shelter",
  };
  const editDisabled = new FormData();
  editDisabled.set("id", "r038-pet-disabled");
  editDisabled.set("name", "Unlocked");
  editDisabled.set("status", "HOLD");
  await expectRedirect(
    () => updatePet(editDisabled),
    "/shelter?notice=pet-forbidden",
  );
  expect(
    (
      await client.pet.findUniqueOrThrow({
        where: { id: "r038-pet-disabled" },
      })
    ).name,
  ).toBe("LockedPet");

  // AC2: bidirectional cross-shelter shelterTransitionApplication redirects 303 & logs DENIED_TRANSITION
  notifyMock.mockClear();
  deliverMock.mockClear();
  const moveA = new FormData();
  moveA.set("id", "r038-app-a");
  moveA.set("to", "IN_REVIEW");
  moveA.set("returnTo", "detail");
  const moveB = new FormData();
  moveB.set("id", "r038-app-b");
  moveB.set("to", "IN_REVIEW");
  moveB.set("returnTo", "list");

  context.actor = staffB;
  await expectRedirect(
    () => shelterTransitionApplication(moveA),
    "/shelter/applications?notice=application-forbidden",
  );
  context.actor = staffA;
  await expectRedirect(
    () => shelterTransitionApplication(moveB),
    "/shelter/applications?notice=application-forbidden",
  );
  // Missing ID does not leak existence
  const missing = new FormData();
  missing.set("id", "r038-does-not-exist");
  missing.set("to", "IN_REVIEW");
  missing.set("returnTo", "detail");
  await expectRedirect(
    () => shelterTransitionApplication(missing),
    "/shelter/applications?notice=application-forbidden",
  );
  expect(notifyMock).not.toHaveBeenCalled();
  expect(
    await client.auditLog.count({
      where: { entityId: "r038-app-a", actorId: "outsider", action: "DENIED_TRANSITION" },
    }),
  ).toBe(1);
  expect(
    await client.auditLog.count({
      where: { entityId: "r038-app-b", actorId: "staff", action: "DENIED_TRANSITION" },
    }),
  ).toBe(1);

  // AC3: same staff moving SUBMITTED -> IN_REVIEW succeeds once, duplicate/stale redirects without DENIED_TRANSITION or extra notify
  notifyMock.mockClear();
  deliverMock.mockClear();
  context.actor = staffA;
  const appABefore = await client.adoptionApplication.findUniqueOrThrow({
    where: { id: "r038-app-a" },
  });
  const startA = new FormData();
  startA.set("id", "r038-app-a");
  startA.set("to", "IN_REVIEW");
  startA.set("note", "Initial review note");
  startA.set("expectedStatus", appABefore.status);
  startA.set("expectedUpdatedAt", appABefore.updatedAt.toISOString());
  startA.set("returnTo", "detail");
  await shelterTransitionApplication(startA);

  // Resubmit exact stale form with different note -> stale notice, no overwrite, no DENIED_TRANSITION, no extra notify
  startA.set("note", "Overwrite attempt");
  await expectRedirect(
    () => shelterTransitionApplication(startA),
    "/shelter/applications/r038-app-a?notice=application-stale",
  );
  // Resubmit via transitionApplication without expectedStatus -> also no false DENIED_TRANSITION
  const plainDup = new FormData();
  plainDup.set("id", "r038-app-a");
  plainDup.set("to", "IN_REVIEW");
  await transitionApplication(plainDup);

  // Same-status cross-shelter attempt MUST still be denied and audited!
  context.actor = staffB;
  await expectRedirect(
    () => shelterTransitionApplication(plainDup),
    "/shelter/applications?notice=application-forbidden",
  );
  expect(
    await client.auditLog.count({
      where: { entityId: "r038-app-a", actorId: "outsider", action: "DENIED_TRANSITION" },
    }),
  ).toBe(2);
  expect(
    await client.auditLog.count({
      where: { entityId: "r038-app-a", actorId: "staff", action: "DENIED_TRANSITION" },
    }),
  ).toBe(0);
  expect(
    await client.auditLog.count({
      where: { entityId: "r038-app-a", action: "IN_REVIEW" },
    }),
  ).toBe(1);
  expect(notifyMock).toHaveBeenCalledTimes(1);
  expect(deliverMock).toHaveBeenCalledTimes(1);
  const appAAfterStart = await client.adoptionApplication.findUniqueOrThrow({
    where: { id: "r038-app-a" },
  });
  expect(open<string>(appAAfterStart.reviewerNote!)).toBe(
    "Initial review note",
  );

  // Stale IN_REVIEW -> HOME_VISIT button after NEED_INFO -> applicant supplement returns status to IN_REVIEW
  const staleHomeVisit = new FormData();
  staleHomeVisit.set("id", "r038-app-a");
  staleHomeVisit.set("to", "HOME_VISIT");
  staleHomeVisit.set("expectedStatus", appAAfterStart.status);
  staleHomeVisit.set("expectedUpdatedAt", appAAfterStart.updatedAt.toISOString());
  staleHomeVisit.set("returnTo", "detail");

  context.actor = staffA;
  const askInfo = new FormData();
  askInfo.set("id", "r038-app-a");
  askInfo.set("to", "NEED_INFO");
  askInfo.set("note", "Please share window mesh photo");
  askInfo.set("expectedStatus", appAAfterStart.status);
  askInfo.set("expectedUpdatedAt", appAAfterStart.updatedAt.toISOString());
  askInfo.set("returnTo", "detail");
  await shelterTransitionApplication(askInfo);

  context.actor = { id: "owner", role: "ADOPTER", shelterId: null };
  const supplement = new FormData();
  supplement.set("id", "r038-app-a");
  supplement.set("to", "IN_REVIEW");
  supplement.set("note", "Window mesh photo added");
  await transitionApplication(supplement);

  // Ensure updatedAt changed (SQLite ms clock can be identical within same tick)
  const postSupp = await client.adoptionApplication.findUniqueOrThrow({
    where: { id: "r038-app-a" },
  });
  if (postSupp.updatedAt.getTime() === appAAfterStart.updatedAt.getTime()) {
    await client.adoptionApplication.update({
      where: { id: "r038-app-a" },
      data: { updatedAt: new Date(appAAfterStart.updatedAt.getTime() + 1000) },
    });
  }

  notifyMock.mockClear();
  deliverMock.mockClear();
  context.actor = staffA;
  await expectRedirect(
    () => shelterTransitionApplication(staleHomeVisit),
    "/shelter/applications/r038-app-a?notice=application-stale",
  );
  expect(
    (
      await client.adoptionApplication.findUniqueOrThrow({
        where: { id: "r038-app-a" },
      })
    ).status,
  ).toBe("IN_REVIEW");
  expect(
    await client.auditLog.count({
      where: { entityId: "r038-app-a", actorId: "staff", action: "DENIED_TRANSITION" },
    }),
  ).toBe(0);
  expect(notifyMock).not.toHaveBeenCalled();
  expect(deliverMock).not.toHaveBeenCalled();

  // Illegal jump by authorized staff still records DENIED_TRANSITION
  const appBNow = await client.adoptionApplication.findUniqueOrThrow({
    where: { id: "r038-app-b" },
  });
  context.actor = staffB;
  const illegalB = new FormData();
  illegalB.set("id", "r038-app-b");
  illegalB.set("to", "APPROVED");
  illegalB.set("expectedStatus", appBNow.status);
  illegalB.set("expectedUpdatedAt", appBNow.updatedAt.toISOString());
  illegalB.set("returnTo", "detail");
  await expectRedirect(
    () => shelterTransitionApplication(illegalB),
    "/shelter/applications/r038-app-b?notice=application-forbidden",
  );
  expect(
    (
      await client.adoptionApplication.findUniqueOrThrow({
        where: { id: "r038-app-b" },
      })
    ).status,
  ).toBe("SUBMITTED");
  expect(
    await client.auditLog.count({
      where: { entityId: "r038-app-b", actorId: "outsider", action: "DENIED_TRANSITION" },
    }),
  ).toBe(1);

  // Same-shelter positive transition for shelter B works
  context.actor = staffB;
  await shelterTransitionApplication(moveB);
  expect(
    (
      await client.adoptionApplication.findUniqueOrThrow({
        where: { id: "r038-app-b" },
      })
    ).status,
  ).toBe("IN_REVIEW");

  // Concurrent APPROVED failure rolls back pet hold cleanly (status stays AVAILABLE)
  await client.adoptionApplication.create({
    data: {
      id: "r038-app-b-2",
      userId: "owner",
      petId: "r038-pet-b",
      status: "HOME_VISIT",
    },
  });
  await client.adoptionApplication.create({
    data: {
      id: "r038-app-b-approved",
      userId: "owner",
      petId: "r038-pet-b",
      status: "APPROVED",
    },
  });
  const approveConflict = new FormData();
  approveConflict.set("id", "r038-app-b-2");
  approveConflict.set("to", "APPROVED");
  approveConflict.set("returnTo", "detail");
  await expectRedirect(
    () => shelterTransitionApplication(approveConflict),
    "/shelter/applications/r038-app-b-2?notice=application-conflict",
  );
  expect(
    (await client.pet.findUniqueOrThrow({ where: { id: "r038-pet-b" } }))
      .status,
  ).toBe("AVAILABLE");
  expect(
    (
      await client.adoptionApplication.findUniqueOrThrow({
        where: { id: "r038-app-b-2" },
      })
    ).status,
  ).toBe("HOME_VISIT");
});

it("blocks non-applicant reviewers from supplementing NEED_INFO in shared transitionApplication while allowing the applicant, and restricts shelter notices to own keys", async () => {
  const { parseShelterNotice, SHELTER_NOTICE_CODES } =
    await import("../../src/features/shelter/notices");
  for (const protoKey of ["toString", "constructor", "__proto__", "valueOf"]) {
    expect(parseShelterNotice(protoKey)).toBeNull();
  }
  expect(parseShelterNotice("pet-forbidden")).toBe(
    SHELTER_NOTICE_CODES["pet-forbidden"],
  );
  expect(parseShelterNotice("application-stale")).toBe(
    SHELTER_NOTICE_CODES["application-stale"],
  );

  await client.user.createMany({
    data: [
      {
        id: "r038-r2-rehomer",
        role: "ADOPTER",
        email: "r038-r2-rehomer@example.org",
        name: "Rehomer",
        passwordHash: "demo",
      },
      {
        id: "r038-r2-applicant",
        role: "ADOPTER",
        email: "r038-r2-applicant@example.org",
        name: "Applicant",
        passwordHash: "demo",
      },
    ],
  });
  await client.pet.create({
    data: {
      id: "r038-r2-pet",
      shelterId: "a",
      name: "NeedInfoCat",
      species: "CAT",
      breed: "Mix",
      breedGroup: "Mix",
      sex: "F",
      ageMonths: 18,
      size: "S",
      coatColors: "[]",
      coatPattern: "solid",
      coatLength: "short",
      energy: 2,
      friendliness: 4,
      trainability: 3,
      grooming: 2,
      independence: 3,
      noise: 1,
      neutered: true,
      vaccinated: true,
      microchipped: true,
      description: "r038-r2",
      photoUrls: "[]",
      status: "AVAILABLE",
    },
  });
  await client.rehome.create({
    data: {
      id: "r038-r2-rehome",
      ownerId: "r038-r2-rehomer",
      petId: "r038-r2-pet",
      status: "PUBLISHED",
      encrypted: seal({}),
    },
  });
  await client.adoptionApplication.create({
    data: {
      id: "r038-r2-app",
      userId: "r038-r2-applicant",
      petId: "r038-r2-pet",
      status: "NEED_INFO",
      answers: seal({ answers: { name: "Applicant" } }),
    },
  });

  const notifyMock = vi.mocked(notify);
  const deliverMock = vi.mocked(mail.deliver);
  notifyMock.mockClear();
  deliverMock.mockClear();

  const supplement = new FormData();
  supplement.set("id", "r038-r2-app");
  supplement.set("to", "IN_REVIEW");
  supplement.set("note", "Forged supplement");

  for (const actor of [
    { id: "staff", role: "SHELTER_STAFF", shelterId: "a" },
    { id: "outsider", role: "SHELTER_STAFF", shelterId: "b" },
    { id: "r038-r2-rehomer", role: "ADOPTER", shelterId: null },
  ] as const) {
    context.actor = actor;
    await transitionApplication(supplement);
  }

  const unchanged = await client.adoptionApplication.findUniqueOrThrow({
    where: { id: "r038-r2-app" },
  });
  expect(unchanged.status).toBe("NEED_INFO");
  expect(open<{ supplement?: string }>(unchanged.answers).supplement).toBeUndefined();
  expect(notifyMock).not.toHaveBeenCalled();
  expect(deliverMock).not.toHaveBeenCalled();
  for (const actorId of ["staff", "outsider", "r038-r2-rehomer"]) {
    expect(
      await client.auditLog.count({
        where: {
          entityId: "r038-r2-app",
          actorId,
          action: "DENIED_TRANSITION",
        },
      }),
    ).toBe(1);
  }

  // Real applicant can supplement via shared transitionApplication even with stale hints
  context.actor = {
    id: "r038-r2-applicant",
    role: "ADOPTER",
    shelterId: null,
  };
  supplement.set("note", "Real applicant supplement");
  supplement.set("expectedStatus", "SUBMITTED");
  supplement.set("expectedUpdatedAt", "2020-01-01T00:00:00.000Z");
  await transitionApplication(supplement);

  const updated = await client.adoptionApplication.findUniqueOrThrow({
    where: { id: "r038-r2-app" },
  });
  expect(updated.status).toBe("IN_REVIEW");
  expect(open<{ supplement?: string }>(updated.answers).supplement).toBe(
    "Real applicant supplement",
  );
  expect(
    await client.auditLog.count({
      where: {
        entityId: "r038-r2-app",
        actorId: "r038-r2-applicant",
        action: "IN_REVIEW",
      },
    }),
  ).toBe(1);
  expect(notifyMock).toHaveBeenCalled();
});
