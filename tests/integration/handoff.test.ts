import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { DatabaseSync } from "node:sqlite";
import { mkdir, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import path from "node:path";

const context = vi.hoisted(() => ({
  actor: null as { id: string; role: string; shelterId: string | null } | null,
}));
let db: PrismaClient;
let dir: string;

vi.mock("@/server/db", () => ({
  get db() {
    return db;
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
vi.mock("@/server/adoption/mail", async (original) => {
  const actual =
    await original<typeof import("../../src/server/adoption/mail")>();
  return { ...actual, mail: { deliver: vi.fn(async () => {}) } };
});

import {
  formatTaipeiDateTime,
  taipeiLocalToUtcIso,
  utcIsoToTaipeiLocal,
} from "../../src/lib/handoff";
import {
  confirmMemberHandoff,
  readHandoffPlan,
  scheduleHandoff,
  sendHandoffMessage,
} from "../../src/server/handoff";
import { confirmHandoff } from "../../src/features/adoption/actions";
import { visiblePhotos } from "../../src/server/photos";

const rehomer = { id: "rehomer", role: "ADOPTER", shelterId: null };
const adopter = { id: "adopter", role: "ADOPTER", shelterId: null };
const outsider = { id: "outsider", role: "ADOPTER", shelterId: null };
const staff = { id: "staff", role: "SHELTER_STAFF", shelterId: "member-s" };
const admin = { id: "admin", role: "ADMIN", shelterId: null };

const baseNow = new Date("2026-12-29T02:00:00.000Z"); // 2026-12-29 10:00 Taipei

beforeAll(async () => {
  await mkdir(".data", { recursive: true });
  dir = await mkdtemp(path.resolve(".data", "test-handoff-"));
  const filename = path.join(dir, "isolated.db");
  const sql = new DatabaseSync(filename);
  try {
    for (const entry of (
      await readdir("prisma/migrations", { withFileTypes: true })
    )
      .filter((e) => e.isDirectory())
      .sort((a, b) => a.name.localeCompare(b.name))) {
      sql.exec(
        await readFile(
          path.join("prisma/migrations", entry.name, "migration.sql"),
          "utf8",
        ),
      );
    }
  } finally {
    sql.close();
  }
  db = new PrismaClient({
    datasourceUrl: "file:" + filename.replaceAll("\\", "/"),
  });

  await db.shelter.create({
    data: {
      id: "member-s",
      name: "會員送養",
      city: "Taipei",
      district: "",
      contactEmail: "",
      phone: "",
      description: "demo",
    },
  });
  for (const u of [rehomer, adopter, outsider, staff, admin]) {
    await db.user.create({
      data: {
        ...u,
        name: u.id,
        email: u.id + "@example.test",
        passwordHash: "demo",
      },
    });
  }
  await db.pet.create({
    data: {
      id: "pet-h",
      shelterId: "member-s",
      name: "Koko",
      species: "CAT",
      breed: "Mix",
      breedGroup: "Mix",
      sex: "F",
      ageMonths: 14,
      size: "S",
      coatColors: "[]",
      coatPattern: "solid",
      coatLength: "short",
      energy: 2,
      friendliness: 4,
      trainability: 3,
      grooming: 2,
      independence: 3,
      noise: 2,
      neutered: true,
      vaccinated: true,
      microchipped: true,
      description: "Sweet cat",
      photoUrls: "[]",
      status: "PENDING",
    },
  });
  await db.rehome.create({
    data: {
      id: "listing-h",
      ownerId: rehomer.id,
      petId: "pet-h",
      encrypted: "{}",
      status: "PUBLISHED",
    },
  });
  await db.adoptionApplication.create({
    data: {
      id: "app-h",
      userId: adopter.id,
      petId: "pet-h",
      status: "APPROVED",
    },
  });

  // Also add an unapproved case and an unpublished listing to check guards
  await db.pet.create({
    data: {
      id: "pet-unpub",
      shelterId: "member-s",
      name: "Hidden",
      species: "DOG",
      breed: "Mix",
      breedGroup: "Mix",
      sex: "M",
      ageMonths: 24,
      size: "M",
      coatColors: "[]",
      coatPattern: "solid",
      coatLength: "short",
      energy: 3,
      friendliness: 3,
      trainability: 3,
      grooming: 2,
      independence: 3,
      noise: 2,
      neutered: true,
      vaccinated: true,
      microchipped: true,
      description: "Hidden",
      photoUrls: "[]",
      status: "PENDING",
    },
  });
  await db.rehome.create({
    data: {
      id: "listing-unpub",
      ownerId: rehomer.id,
      petId: "pet-unpub",
      encrypted: "{}",
      status: "PENDING",
    },
  });
  await db.adoptionApplication.create({
    data: {
      id: "app-unpub",
      userId: adopter.id,
      petId: "pet-unpub",
      status: "APPROVED",
    },
  });
});

afterAll(async () => {
  await db?.$disconnect();
  if (dir) await rm(dir, { recursive: true, force: true });
});

it("converts Taipei local input accurately to UTC ISO and back", () => {
  expect(taipeiLocalToUtcIso("2026-12-30T01:30")).toBe(
    "2026-12-29T17:30:00.000Z",
  );
  expect(utcIsoToTaipeiLocal("2026-12-29T17:30:00.000Z")).toBe(
    "2026-12-30T01:30",
  );
  expect(taipeiLocalToUtcIso("2026-02-31T10:00")).toBeNull();
  expect(taipeiLocalToUtcIso("not-a-date")).toBeNull();
  expect(formatTaipeiDateTime("2026-12-29T17:30:00.000Z", true)).toContain(
    "2026",
  );
});

it("encrypts messages and location, enforces participant roles, optimistic concurrency, rescheduling, time gating, single handoff and followups", async () => {
  // Third parties, shelter staff, admin and unpublished listings are blocked
  for (const unauthorized of [outsider, staff, admin]) {
    expect(
      (await sendHandoffMessage(unauthorized, "app-h", "hello", 0, baseNow))
        .ok,
    ).toBe(false);
    expect(
      (
        await scheduleHandoff(
          unauthorized,
          "app-h",
          "2026-12-29T18:00",
          "Station",
          0,
          baseNow,
        )
      ).ok,
    ).toBe(false);
    expect((await confirmMemberHandoff(unauthorized, "app-h", 0, baseNow)).ok).toBe(
      false,
    );
  }
  expect(
    await sendHandoffMessage(rehomer, "app-unpub", "nope", 0, baseNow),
  ).toEqual({ ok: false, reason: "unavailable" });

  // Original single-party confirmHandoff cannot bypass member rehoming handoff
  const bypassForm = new FormData();
  bypassForm.set("id", "app-h");
  for (const actor of [rehomer, staff, admin, adopter]) {
    context.actor = actor;
    await confirmHandoff(bypassForm);
  }
  expect(
    (await db.pet.findUniqueOrThrow({ where: { id: "pet-h" } })).status,
  ).toBe("PENDING");
  expect(
    await db.auditLog.count({
      where: { action: "HANDOFF", entityId: "app-h" },
    }),
  ).toBe(0);

  // Confirming without a schedule is rejected
  expect(
    await confirmMemberHandoff(rehomer, "app-h", 0, baseNow),
  ).toEqual({ ok: false, reason: "no_schedule" });

  // Both parties exchange encrypted messages
  const secretMsg = "Secret meeting clue 9981";
  const m1 = await sendHandoffMessage(adopter, "app-h", secretMsg, 0, baseNow);
  expect(m1).toMatchObject({ ok: true, revision: 1 });

  // Stale revision rejected
  expect(
    await sendHandoffMessage(rehomer, "app-h", "stale write", 0, baseNow),
  ).toEqual({ ok: false, reason: "stale" });

  // Adopter cannot set or edit the schedule
  expect(
    await scheduleHandoff(
      adopter,
      "app-h",
      "2026-12-29T12:00",
      "Adopter spot",
      1,
      baseNow,
    ),
  ).toEqual({ ok: false, reason: "unauthorized" });

  // Rehomer schedules a future Taipei time (12:00 Taipei = 04:00 UTC)
  const secretLocation = "Private Park Gate 7B";
  const s1 = await scheduleHandoff(
    rehomer,
    "app-h",
    "2026-12-29T12:00",
    secretLocation,
    1,
    baseNow,
  );
  expect(s1).toMatchObject({ ok: true, revision: 2 });

  const afterSchedule = await db.adoptionApplication.findUniqueOrThrow({
    where: { id: "app-h" },
  });
  expect(afterSchedule.handoffPlan).toBeTruthy();
  expect(afterSchedule.handoffPlan).not.toContain(secretMsg);
  expect(afterSchedule.handoffPlan).not.toContain(secretLocation);

  // Notifications must not leak raw message body or location
  const noticesBefore = await db.notification.findMany({
    where: { userId: { in: [rehomer.id, adopter.id] } },
  });
  expect(noticesBefore.length).toBeGreaterThanOrEqual(2);
  for (const n of noticesBefore) {
    expect(n.message).not.toContain(secretMsg);
    expect(n.message).not.toContain(secretLocation);
  }

  // Before scheduled time -> cannot confirm
  const tooEarly = new Date("2026-12-29T03:59:00.000Z");
  expect(await confirmMemberHandoff(rehomer, "app-h", 2, tooEarly)).toEqual({
    ok: false,
    reason: "too_early",
  });

  // At scheduled time -> rehomer confirms first (does NOT complete yet)
  const atTime = new Date("2026-12-29T04:00:00.000Z");
  const c1 = await confirmMemberHandoff(rehomer, "app-h", 2, atTime);
  expect(c1).toMatchObject({ ok: true, completed: false, revision: 3 });
  expect(
    (await db.pet.findUniqueOrThrow({ where: { id: "pet-h" } })).status,
  ).toBe("PENDING");
  expect(
    await db.adoptionFollowup.count({ where: { applicationId: "app-h" } }),
  ).toBe(0);

  // Duplicate confirmation by the same party is rejected
  expect(await confirmMemberHandoff(rehomer, "app-h", 3, atTime)).toEqual({
    ok: false,
    reason: "already_confirmed",
  });

  // Rescheduling clears both confirmations
  const s2 = await scheduleHandoff(
    rehomer,
    "app-h",
    "2026-12-29T13:00",
    "Updated Gate 8",
    3,
    atTime,
  );
  expect(s2).toMatchObject({ ok: true, revision: 4 });
  const clearedRow = await db.adoptionApplication.findUniqueOrThrow({
    where: { id: "app-h" },
  });
  expect(readHandoffPlan(clearedRow.handoffPlan).confirmations).toEqual({
    rehomerConfirmedAt: null,
    adopterConfirmedAt: null,
  });

  // New time (13:00 Taipei = 05:00 UTC): both confirm independently
  const newTime = new Date("2026-12-29T05:00:00.000Z");
  expect(await confirmMemberHandoff(adopter, "app-h", 4, newTime)).toMatchObject(
    { ok: true, completed: false, revision: 5 },
  );
  // Stale concurrent confirm rejected
  expect(await confirmMemberHandoff(rehomer, "app-h", 4, newTime)).toEqual({
    ok: false,
    reason: "stale",
  });
  // Second party confirms -> atomic ADOPTED, single HANDOFF audit, single startFollowups
  const done = await confirmMemberHandoff(rehomer, "app-h", 5, newTime);
  expect(done).toMatchObject({ ok: true, completed: true, revision: 6 });

  expect(
    (await db.pet.findUniqueOrThrow({ where: { id: "pet-h" } })).status,
  ).toBe("ADOPTED");
  expect(
    await db.auditLog.count({
      where: { action: "HANDOFF", entityId: "app-h" },
    }),
  ).toBe(1);
  expect(
    await db.adoptionFollowup.count({ where: { applicationId: "app-h" } }),
  ).toBe(3);
  expect(
    await db.adoptionJourney.count({ where: { applicationId: "app-h" } }),
  ).toBe(1);

  // Completed cases reject further messages, reschedules or repeat confirms
  expect(
    await sendHandoffMessage(adopter, "app-h", "after close", 6, newTime),
  ).toEqual({ ok: false, reason: "unavailable" });
  expect(
    await scheduleHandoff(
      rehomer,
      "app-h",
      "2026-12-30T10:00",
      "Again",
      6,
      newTime,
    ),
  ).toEqual({ ok: false, reason: "unavailable" });
  expect(await confirmMemberHandoff(rehomer, "app-h", 6, newTime)).toEqual({
    ok: false,
    reason: "unavailable",
  });

  // Verify photo authorization: REHOMER visible only to matching rehomer & adopter
  await db.petUpdatePhoto.createMany({
    data: [
      {
        id: "p-private",
        applicationId: "app-h",
        storageKey: "k-priv",
        thumbnailKey: "t-priv",
        takenAt: newTime,
        visibility: "PRIVATE",
      },
      {
        id: "p-shelter",
        applicationId: "app-h",
        storageKey: "k-sh",
        thumbnailKey: "t-sh",
        takenAt: newTime,
        visibility: "SHELTER",
      },
      {
        id: "p-rehome",
        applicationId: "app-h",
        storageKey: "k-rh",
        thumbnailKey: "t-rh",
        takenAt: newTime,
        visibility: "REHOMER",
      },
    ],
  });

  const rehomerVisible = await db.petUpdatePhoto.findMany({
    where: visiblePhotos(rehomer),
    select: { id: true },
  });
  expect(rehomerVisible.map((p) => p.id)).toEqual(["p-rehome"]);

  const outsiderVisible = await db.petUpdatePhoto.findMany({
    where: visiblePhotos(outsider),
    select: { id: true },
  });
  expect(outsiderVisible).toEqual([]);

  const adopterVisible = await db.petUpdatePhoto.findMany({
    where: visiblePhotos(adopter),
    select: { id: true },
  });
  expect(adopterVisible.map((p) => p.id).sort()).toEqual([
    "p-private",
    "p-rehome",
    "p-shelter",
  ]);
});
