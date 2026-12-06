import { it, expect } from "vitest";
import { deadline } from "@/server/supply-needs";
it("includes the entire final Taipei day", () =>
  expect(deadline("2030-12-31").toISOString()).toBe(
    "2030-12-31T16:00:00.000Z",
  ));
import { vi, afterAll, beforeAll } from "vitest";
import { PrismaClient } from "@prisma/client";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  saveNeed,
  closeNeed,
  staffNeeds,
  publicNeeds,
  totals,
} from "@/server/supply-needs";
import { reserve, transition } from "@/server/supply-pledges";
const dir = mkdtempSync(join(tmpdir(), "supply-")),
  file = join(dir, "test.db");
const db = new PrismaClient({
  datasourceUrl: "file:" + file.replaceAll("\\", "/"),
});
vi.mock("@/server/db", () => ({
  get db() {
    return db;
  },
}));
const staff = { id: "home" },
  other = { id: "away" },
  a = { id: "a" },
  b = { id: "b" };
beforeAll(async () => {
  const sql = new DatabaseSync(file);
  try {
    for (const m of readdirSync("prisma/migrations")
      .filter((m) => /^\d/.test(m))
      .sort())
      sql.exec(
        readFileSync("prisma/migrations/" + m + "/migration.sql", "utf8"),
      );
  } finally {
    sql.close();
  }
  for (const { id } of [staff, other])
    await db.shelter.create({
      data: {
        id,
        name: id,
        city: id,
        district: id,
        contactEmail: "demo@example.org",
        phone: "000",
        description: id,
      },
    });
  for (const { id } of [staff, other, a, b]) {
    const member = id.length === 1;
    await db.user.create({
      data: {
        id,
        name: id,
        email: id + "@example.org",
        passwordHash: "unused",
        role: member ? "ADOPTER" : "SHELTER_STAFF",
        shelterId: member ? null : id,
      },
    });
  }
});
afterAll(async () => {
  await db.$disconnect();
  rmSync(dir, { recursive: true, force: true });
});
const input = {
  item: "food",
  category: "FOOD",
  specification: "dry",
  unit: "bag",
  quantity: 1,
  purpose: "care",
  deadline: "2099-01-01",
  delivery: "desk",
  status: "PUBLISHED",
};
it("isolates organizations and validates quantities", async () => {
  for (const quantity of [0, 1.5])
    await expect(saveNeed(staff, { ...input, quantity })).rejects.toThrow();
  const n = await saveNeed(staff, { ...input, status: "DRAFT" });
  expect(await publicNeeds(undefined, undefined, n.id)).toEqual([]);
  expect(await staffNeeds(other)).toEqual([]);
  await expect(
    saveNeed(other, { ...input, id: n.id, version: n.version }),
  ).rejects.toThrow();
  await expect(saveNeed(a, input)).rejects.toThrow();
});
it("serializes the last unit, retries safely, releases cancellations and receives once after closure", async () => {
  const n = await saveNeed(staff, input);
  const payload = {
    needId: n.id,
    requestKey: crypto.randomUUID(),
    company: "private",
    contact: "secret@example.org",
    quantity: 1,
    confirmed: true,
  };
  const results = await Promise.allSettled([
    reserve(a, payload),
    reserve(b, payload),
  ]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  const owner = results[0].status === "fulfilled" ? a : b;
  const p = await reserve(owner, payload);
  expect(p.contactCipher).not.toContain(payload.contact);
  expect(p.publicName).toBe(false);
  expect(await db.notification.count()).toBe(2);
  await expect(transition(staff, p.id, "CANCELLED")).rejects.toThrow();
  await transition(owner, p.id, "CANCELLED");
  expect(
    totals((await staffNeeds(staff)).find((x) => x.id === n.id)!).available,
  ).toBe(true);
  const next = await reserve(a, {
    ...payload,
    requestKey: crypto.randomUUID(),
  });
  await closeNeed(staff, n.id);
  await transition(a, next.id, "SHIPPED");
  await expect(transition(a, next.id, "CANCELLED")).rejects.toThrow();
  await expect(transition(other, next.id, "RECEIVED")).rejects.toThrow();
  await transition(staff, next.id, "RECEIVED");
  await expect(transition(staff, next.id, "RECEIVED")).rejects.toThrow();
});
