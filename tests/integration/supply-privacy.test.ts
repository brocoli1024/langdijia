import { expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { seal } from "@/server/adoption/private-data";
import {
  eraseSupplyIdentity,
  exportSupplyPledges,
} from "@/server/supply-privacy";

it("preserves legacy receipts, scopes exports and anonymizes supply records without losing shipped quantities", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "ldj-upgrade-"));
  const filename = path.join(dir, "trial.db");
  const db = new PrismaClient({
    datasourceUrl: "file:" + filename.replaceAll("\\", "/"),
  });
  try {
    const sql = new DatabaseSync(filename);
    try {
      for (const name of (await readdir("prisma/migrations"))
        .filter((n) => /^\d/.test(n))
        .sort()) {
        if (name === "202612060001_followup_reminders")
          sql.exec(
            "INSERT INTO Donation(id,amount,type,providerRef,receiptNo,status) VALUES ('legacy',375,'GENERAL','ref','PM-test','PAID')",
          );
        sql.exec(
          await readFile(
            path.join("prisma/migrations", name, "migration.sql"),
            "utf8",
          ),
        );
      }
    } finally {
      sql.close();
    }
    expect(
      await db.donation.findUnique({ where: { id: "legacy" } }),
    ).toMatchObject({ amount: 375, receiptNo: "PM-test", status: "PAID" });
    const shelter = await db.shelter.create({
      data: {
        name: "Test",
        city: "City",
        district: "Area",
        contactEmail: "test@example.invalid",
        phone: "000",
        description: "Test",
      },
    });
    for (const id of ["owner", "other"])
      await db.user.create({
        data: {
          id,
          name: id,
          email: id + "@example.invalid",
          passwordHash: "unused",
        },
      });
    const need = await db.supplyNeed.create({
      data: {
        shelterId: shelter.id,
        item: "Food",
        category: "FOOD",
        specification: "1 kg",
        unit: "bag",
        quantity: 10,
        purpose: "Meals",
        deadline: new Date(),
        delivery: "Arrange pickup",
      },
    });
    for (const status of ["RESERVED", "SHIPPED", "RECEIVED"])
      await db.supplyPledge.create({
        data: {
          needId: need.id,
          userId: "owner",
          requestKey: status,
          company: "Sample",
          publicName: true,
          contactCipher: seal("private"),
          delivery: "Arrange pickup",
          quantity: 1,
          status,
        },
      });
    expect(await exportSupplyPledges(db, "other")).toEqual([]);
    const rows = await exportSupplyPledges(db, "owner");
    expect(rows).toHaveLength(3);
    expect(rows[0].contact).toBe("private");
    expect(rows[0]).not.toHaveProperty("contactCipher");
    await db.$transaction(async (tx) => {
      await eraseSupplyIdentity(tx, "owner");
      await tx.user.delete({ where: { id: "owner" } });
    });
    const kept = await db.supplyPledge.findMany();
    expect(kept.map((p) => p.status).sort()).toEqual([
      "CANCELLED",
      "RECEIVED",
      "SHIPPED",
    ]);
    for (const row of kept)
      expect(row).toMatchObject({
        userId: null,
        company: "",
        publicName: false,
        contactCipher: "",
        quantity: 1,
      });
  } finally {
    await db.$disconnect();
    await rm(dir, { recursive: true, force: true });
  }
});
