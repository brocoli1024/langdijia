import { beforeAll, afterAll, it, expect, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
let db: PrismaClient, dir: string;
const ctx = vi.hoisted(() => ({
  actor: null as string | null,
  anon: "ea4e1be8-3d5a-4a63-84d6-67a3aee98bda",
}));
vi.mock("@/server/db", () => ({
  get db() {
    return db;
  },
}));
vi.mock("@/server/session", () => ({
  currentUser: async () => (ctx.actor ? { id: ctx.actor } : null),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: ctx.anon }), set: vi.fn() }),
}));
import { POST as swipe, DELETE as undo } from "@/app/api/swipes/route";
import { POST as favorite } from "@/app/api/favorites/route";
import { POST as prefs, GET as view } from "@/app/api/me/preferences/route";
import { DELETE as clear } from "@/app/api/me/swipes/route";
import { mergeAnonymous } from "@/server/merge";
import { discover } from "@/server/discovery";
const req = (path: string, data?: unknown, origin = "http://localhost") =>
  new Request("http://localhost" + path, {
    method: data ? "POST" : "DELETE",
    headers: { origin, "Content-Type": "application/json" },
    body: data ? JSON.stringify(data) : undefined,
  });
const event = (id: string) => ({
  petId: id,
  action: "LIKE",
  dwellMs: 300,
  clientEventId: crypto.randomUUID(),
});
beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "pm-swipes-"));
  db = new PrismaClient({
    datasourceUrl: "file:" + path.join(dir, "test.db").replaceAll("\\", "/"),
  });
  const sql = await readFile(
    "prisma/migrations/202611270001_init/migration.sql",
    "utf8",
  );
  const options = await readFile(
    "prisma/migrations/202612030001_options/migration.sql",
    "utf8",
  );
  const provider = await readFile(
    "prisma/migrations/202612040001_provider/migration.sql",
    "utf8",
  );
  const platform = await readFile(
    "prisma/migrations/20261219000100_platform/migration.sql",
    "utf8",
  );
  for (const s of (sql + ";" + options + ";" + provider + ";" + platform)
    .replace(/--[^\r\n]*/g, "")
    .split(";")
    .map((v) => v.trim())
    .filter(Boolean))
    await db.$executeRawUnsafe(s);
  await db.user.createMany({
    data: ["a", "b"].map((id) => ({
      id,
      email: id + "@example.com",
      name: id,
      passwordHash: "test",
    })),
  });
  await db.shelter.create({
    data: {
      id: "home",
      name: "Demo",
      city: "台北市",
      district: "文山區",
      contactEmail: "home@example.com",
      phone: "demo",
      description: "demo",
    },
  });
  await db.pet.createMany({
    data: Array.from({ length: 5 }, (_, i) => ({
      id: "p" + i,
      shelterId: "home",
      name: "貓" + i,
      species: "CAT",
      breed: "米克斯",
      breedGroup: "家貓",
      sex: "F",
      ageMonths: 15,
      size: "S",
      coatColors: '["橘色"]',
      coatPattern: "虎斑",
      coatLength: "短毛",
      energy: 2,
      friendliness: 3,
      trainability: 2,
      grooming: 2,
      independence: 4,
      noise: 2,
      neutered: true,
      vaccinated: true,
      microchipped: true,
      description: "demo",
      photoUrls: '["/pets/pet-001-0.svg"]',
    })),
  });
});
afterAll(async () => {
  await db?.$disconnect();
  if (dir) await rm(dir, { force: true, recursive: true });
});
it("isolates guest writes, deduplicates retries, merges once and honors personalization pauses", async () => {
  expect((await view()).status).toBe(401);
  expect((await clear(req("/api/me/swipes"))).status).toBe(401);
  const e = event("p0");
  expect(
    (await swipe(req("/api/swipes", e, "https://invalid.example"))).status,
  ).toBe(403);
  const initial = await swipe(req("/api/swipes", e));
  expect(initial.status).toBe(201);
  const { id } = await initial.json();
  expect((await swipe(req("/api/swipes", e))).status).toBe(200);
  expect(await db.swipeEvent.count()).toBe(1);
  expect(
    (await favorite(req("/api/favorites", { petId: "p0", save: true }))).status,
  ).toBe(200);
  ctx.actor = "b";
  expect((await undo(req("/api/swipes?id=" + id))).status).toBe(409);
  await mergeAnonymous("a", ctx.anon);
  await mergeAnonymous("a", ctx.anon);
  expect(await db.favorite.count({ where: { userId: "a" } })).toBe(1);
  ctx.actor = "a";
  const data = async () => await (await view()).json();
  expect((await data()).swipeCount).toBe(1);
  const before = (await data()).weights;
  await prefs(
    req("/api/me/preferences", { action: "personalization", enabled: false }),
  );
  await swipe(req("/api/swipes", event("p1")));
  expect((await data()).weights).toBe(before);
  expect((await data()).swipeCount).toBe(1);
  const off = await discover({ userId: "a" }, { count: 3 });
  expect(off.every((c) => c.source === "ranked")).toBe(true);
  expect(off.map((c) => c.id)).not.toContain("p0");
  await prefs(
    req("/api/me/preferences", { action: "personalization", enabled: true }),
  );
  const newer = await swipe(req("/api/swipes", event("p2")));
  expect((await data()).swipeCount).toBe(2);
  expect(
    (await undo(req("/api/swipes?id=" + (await newer.json()).id))).status,
  ).toBe(200);
  expect((await data()).swipeCount).toBe(1);
  await prefs(req("/api/me/preferences", { action: "reset" }));
  expect((await data()).swipeCount).toBe(0);
  expect(await db.swipeEvent.count()).toBe(3);
  await clear(req("/api/me/swipes"));
  expect(await db.swipeEvent.count()).toBe(0);
  expect(await db.favorite.count()).toBe(1);
});
