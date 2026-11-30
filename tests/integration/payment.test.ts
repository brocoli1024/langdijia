import { beforeAll, afterAll, it, expect } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
const dir = mkdtempSync(path.join(tmpdir(), "pawmatch-payment-"));
const url = "file:" + path.join(dir, "test.db").replaceAll("\\", "/");
writeFileSync(path.join(dir, "test.db"), "");
let api: typeof import("@/server/payment");
let db: typeof import("@/server/db").db;
beforeAll(async () => {
  process.env.DATABASE_URL = url;
  process.env.MOCK_PAYMENT_KEY = randomUUID();
  execFileSync(
    process.execPath,
    ["node_modules/prisma/build/index.js", "migrate", "deploy"],
    { env: process.env, stdio: "pipe" },
  );
  ({ db } = await import("@/server/db"));
  api = await import("@/server/payment");
  await db.shelter.create({
    data: {
      id: "s",
      name: "Test",
      city: "北",
      district: "東",
      contactEmail: "s@example.invalid",
      phone: "",
      description: "",
      isDemo: true,
    },
  });
}, 60000);
afterAll(async () => {
  await db?.$disconnect();
  rmSync(dir, { recursive: true, force: true });
});
it("authenticates callback and allocates a three-times-retried receipt only once", async () => {
  const providerRef = randomUUID(),
    body = JSON.stringify({ providerRef, outcome: "PAID" });
  expect(api.mockPayment.verify(body, api.mockPayment.signature(body))).toBe(
    true,
  );
  expect(
    api.mockPayment.verify(body + " ", api.mockPayment.signature(body)),
  ).toBe(false);
  await db.donation.create({
    data: { amount: 100, type: "GENERAL", providerRef },
  });
  for (let i = 0; i < 3; i++)
    await api.settle({ providerRef, outcome: "PAID" });
  expect(await db.donationAllocation.count()).toBe(1);
  expect((await db.donationAllocation.findFirstOrThrow()).amount).toBe(100);
});

it("allocates general support by animals still in care", async () => {
  const shelter = await db.shelter.findUniqueOrThrow({ where: { id: "s" } });
  await db.shelter.create({ data: { ...shelter, id: "historic" } });
  const pet = {
    name: "test",
    species: "CAT",
    breed: "Mix",
    breedGroup: "Mix",
    sex: "F",
    ageMonths: 12,
    size: "S",
    coatColors: "[]",
    coatPattern: "solid",
    coatLength: "short",
    energy: 2,
    friendliness: 2,
    trainability: 2,
    grooming: 2,
    independence: 2,
    noise: 2,
    neutered: true,
    vaccinated: true,
    microchipped: true,
    description: "test",
    photoUrls: "[]",
  };
  await db.pet.createMany({
    data: [
      { ...pet, shelterId: "s", status: "HOLD" },
      { ...pet, shelterId: "historic", status: "ADOPTED" },
    ],
  });
  const providerRef = randomUUID(),
    d = await db.donation.create({
      data: { type: "GENERAL", amount: 300, providerRef },
    });
  await api.settle({ providerRef, outcome: "PAID" });
  expect(
    await db.donationAllocation.findMany({
      where: { donationId: d.id },
      select: { shelterId: true, amount: true },
    }),
  ).toEqual([{ shelterId: "s", amount: 300 }]);
});
it("retries committed private file cleanups without retaining private keys in the audit trail", async () => {
  const { clearPrivateFiles } = await import("@/server/cleanup");
  const task = await db.auditLog.create({
    data: {
      entity: "FileCleanup",
      entityId: randomUUID(),
      action: "PENDING",
      meta: JSON.stringify({
        uploads: [randomUUID() + ".webp"],
        notices: ["absent-" + randomUUID()],
      }),
    },
  });
  expect(await clearPrivateFiles(task.id)).toBe(1);
  expect(await clearPrivateFiles(task.id)).toBe(0);
  expect(
    await db.auditLog.findUnique({
      where: { id: task.id },
      select: { action: true, meta: true },
    }),
  ).toEqual({ action: "DONE", meta: "{}" });
});
