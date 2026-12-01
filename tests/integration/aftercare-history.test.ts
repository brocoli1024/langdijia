import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, expect, test } from "vitest";
import { PrismaClient } from "@prisma/client";
import {
  saveQuestion,
  forgetQuestion,
  privateHistory,
} from "../../src/lib/aftercare/history";
let db: PrismaClient, dir: string;
beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "aftercare-private-"));
  const filename = path.join(dir, "history.db");
  const sql = new DatabaseSync(filename);
  sql.exec(
    'CREATE TABLE "AftercareQuestion" ("id" TEXT PRIMARY KEY,"userId" TEXT NOT NULL,"question" TEXT NOT NULL,"outcome" TEXT NOT NULL,"createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)',
  );
  sql.close();
  db = new PrismaClient({
    datasourceUrl: "file:" + filename.replaceAll("\\", "/"),
  });
});
afterAll(async () => {
  await db?.$disconnect();
  if (dir) await rm(dir, { recursive: true, force: true });
});
test("scope questions and deletion to the signed-in owner, encrypt raw data", async () => {
  await saveQuestion(db, "owner", "confidential question", {
    kind: "uncertain",
  });
  const [item] = await privateHistory(db, "owner");
  expect(item.question).toBe("confidential question");
  expect(item.result).toEqual({ kind: "uncertain" });
  expect(
    (await db.aftercareQuestion.findFirstOrThrow()).question,
  ).not.toContain("confidential");
  expect(await privateHistory(db, "someone")).toEqual([]);
  expect((await forgetQuestion(db, "someone", item.id)).count).toBe(0);
  expect((await forgetQuestion(db, "owner", item.id)).count).toBe(1);
  expect(await privateHistory(db, "owner")).toEqual([]);
});
