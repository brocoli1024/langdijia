import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { DatabaseSync } from "node:sqlite";
import { mkdir, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import path from "node:path";
import {
  carePlan,
  monthAnniversary,
  photoMonths,
} from "../../src/server/journey-plan";
import { startFollowups } from "../../src/server/followups";
import {
  ensureOwnerJourney,
  setCareTask,
  runCareReminders,
  runPhotoReminders,
  completePhotoTask,
  photoPeriod,
} from "../../src/server/journeys";
import { mail } from "../../src/server/adoption/mail";

let client: PrismaClient, dir: string;
vi.mock("@/server/db", () => ({
  get db() {
    return client;
  },
}));
vi.mock("@/server/adoption/mail", async (original) => ({
  ...(await original<typeof import("../../src/server/adoption/mail")>()),
  mail: { deliver: vi.fn(async () => {}) },
}));
const start = new Date("2024-01-30T16:30:00Z"); // Jan 31 in Taipei
const day = 86400000;
const snapshot = {
  species: "CAT",
  ageMonths: 7,
  vaccinated: false,
  neutered: false,
  microchipped: false,
};

beforeAll(async () => {
  const root = path.resolve(".data");
  await mkdir(root, { recursive: true });
  dir = await mkdtemp(path.join(root, "journey-test-"));
  const file = path.join(dir, "journey.db"),
    sqlite = new DatabaseSync(file);
  try {
    const migrations = (
      await readdir("prisma/migrations", { withFileTypes: true })
    )
      .filter((e) => e.isDirectory())
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const migration of migrations)
      sqlite.exec(
        await readFile(
          path.join("prisma/migrations", migration.name, "migration.sql"),
          "utf8",
        ),
      );
  } finally {
    sqlite.close();
  }
  client = new PrismaClient({
    datasourceUrl: "file:" + file.replaceAll("\\", "/"),
  });
  await client.shelter.create({
    data: {
      id: "home",
      name: "Example",
      city: "City",
      district: "District",
      contactEmail: "example@example.org",
      phone: "0000",
      description: "Sample",
    },
  });
  await client.user.create({
    data: {
      id: "owner",
      name: "Owner",
      passwordHash: "unused",
      email: "owner@example.org",
    },
  });
  await client.pet.create({
    data: {
      ...snapshot,
      id: "pet",
      name: "貓咪",
      shelterId: "home",
      breed: "mix",
      breedGroup: "mix",
      sex: "F",
      size: "S",
      coatColors: "[]",
      coatPattern: "solid",
      coatLength: "short",
      energy: 3,
      friendliness: 3,
      trainability: 3,
      grooming: 3,
      independence: 3,
      noise: 1,
      description: "Demo",
      photoUrls: "[]",
      status: "ADOPTED",
    },
  });
  await client.adoptionApplication.create({
    data: { id: "app", petId: "pet", userId: "owner", status: "APPROVED" },
  });
  await client.$transaction((tx) => startFollowups(tx, "app", start));
  await client.$transaction((tx) =>
    startFollowups(tx, "app", new Date(+start + day)),
  );
});
afterAll(async () => {
  await client?.$disconnect();
  if (dir) await rm(dir, { recursive: true, force: true });
});

it("preserves the Taipei anniversary and clamps end-of-month across leap years", () => {
  expect(monthAnniversary(start, 1).toISOString()).toBe(
    "2024-02-28T16:30:00.000Z",
  );
  expect(monthAnniversary(start, 3).toISOString()).toBe(
    "2024-04-29T16:30:00.000Z",
  );
  expect(monthAnniversary(monthAnniversary(start, 1), 12).toISOString()).toBe(
    "2025-02-27T16:30:00.000Z",
  );
  expect(photoMonths).toEqual([1, 2, 3, 6, 9, 12]);
  expect(photoPeriod(start, monthAnniversary(start, 1))).toBe(1);
  expect(photoPeriod(start, start, 12)).toBeUndefined();
  expect(photoPeriod(start, monthAnniversary(start, 15))).toBeUndefined();
});

it("adapts seven stages to age, species, vaccination, neuter and microchip status", () => {
  const youngCat = carePlan(snapshot, start),
    olderDog = carePlan(
      {
        species: "DOG",
        ageMonths: 102,
        neutered: true,
        microchipped: true,
        vaccinated: true,
      },
      start,
    );
  expect([...new Set(youngCat.map((t) => t.milestone))]).toEqual([
    "day1",
    "day3",
    "week1",
    "month1",
    "month3",
    "month6",
    "year1",
  ]);
  for (const key of [
    "safe-place",
    "food",
    "vaccines",
    "toilet",
    "groom",
    "chip",
    "neuter",
    "wellness",
  ])
    expect(youngCat.find((t) => t.key === key)?.zh).not.toEqual(
      olderDog.find((t) => t.key === key)?.zh,
    );
});
it("creates each report on its handoff anniversary, saves owner progress and freezes the original pet details", async () => {
  const rows = await client.adoptionFollowup.findMany({
    where: { applicationId: "app" },
    orderBy: { sequence: "asc" },
  });
  expect(rows.map((r) => r.dueAt)).toEqual([
    new Date(+start + 7 * day),
    monthAnniversary(start, 1),
    monthAnniversary(start, 3),
  ]);
  await client.pet.update({
    where: { id: "pet" },
    data: { name: "Later name", vaccinated: true },
  });
  expect(await ensureOwnerJourney("app", "foreign")).toBeNull();
  const mine = await ensureOwnerJourney("app", "owner");
  expect(mine).toMatchObject({
    petName: "貓咪",
    handoffAt: start,
    vaccinated: false,
  });
  const item = mine!.tasks.find((t) => t.key === "safe-place")!;
  expect(await setCareTask("foreign", item.id, true)).toBe(false);
  expect(await setCareTask("owner", item.id, true)).toBe(true);
  expect(
    (await ensureOwnerJourney("app", "owner"))?.tasks.find(
      (t) => t.id === item.id,
    )?.completedAt,
  ).toBeInstanceOf(Date);
  const photo = mine!.tasks.find((t) => t.kind === "PHOTO")!;
  expect(await setCareTask("owner", photo.id, true)).toBe(false);
});
it("sends one reminder per care stage and at most two invitations per outstanding album period", async () => {
  expect(await runCareReminders(new Date(+start + day))).toBe(1);
  expect(await runCareReminders(new Date(+start + day))).toBe(0);
  expect(
    await client.notification.count({
      where: { userId: "owner", message: { contains: "/me/adopted/pet" } },
    }),
  ).toBe(1);
  const due = monthAnniversary(start, 1);
  expect(await runPhotoReminders(new Date(+due - 1))).toBe(0);
  const counts = await Promise.all([
    runPhotoReminders(due),
    runPhotoReminders(due),
  ]);
  expect(counts[0] + counts[1]).toBe(1);
  expect(await runPhotoReminders(new Date(+due + 6 * day))).toBe(0);
  expect(await runPhotoReminders(new Date(+due + 7 * day))).toBe(1);
  expect(await runPhotoReminders(new Date(+due + 13 * day))).toBe(0);
  expect(
    await client.$transaction((tx) =>
      completePhotoTask(tx, "app", "foreign", 1, due),
    ),
  ).toBe(false);
  const second = monthAnniversary(start, 2);
  expect(
    await client.$transaction((tx) =>
      completePhotoTask(tx, "app", "owner", null, second),
    ),
  ).toBe(true);
  expect(await runPhotoReminders(second)).toBe(0);
  expect(
    await client.journeyTask.count({
      where: { kind: "PHOTO", reminderCount: 2 },
    }),
  ).toBe(1);
  expect(mail.deliver).toHaveBeenCalledTimes(3);
});
