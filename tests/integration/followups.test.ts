import { beforeAll, afterAll, expect, it, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { DatabaseSync } from "node:sqlite";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import path from "node:path";

const clock = new Date("2026-03-01T08:30:00Z");
const day = (n: number) => new Date(clock.getTime() + n * 86400000);
const actor = (
  id: string,
  role = "ADOPTER",
  shelterId: string | null = null,
) => ({ id, role, shelterId });
const owner = actor("owner"),
  secondOwner = actor("another");
const reviewer = actor("staff", "SHELTER_STAFF", "home");
const elsewhere = actor("elsewhere", "SHELTER_STAFF", "foreign");
let db: PrismaClient;
let directory: string;
let filename: string;
let sessionActor = reviewer;
vi.mock("@/server/db", () => ({
  get db() {
    return db;
  },
}));
vi.mock("@/server/session", () => ({ requireUser: async () => sessionActor }));
vi.mock("@/server/adoption/mail", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../src/server/adoption/mail")>();
  return { ...actual, mail: { deliver: vi.fn(async () => {}) } };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
import { confirmHandoff } from "../../src/features/adoption/actions";
import {
  listFollowups,
  submitFollowup,
  acknowledgeFollowup,
  remind,
  runFollowupReminders,
} from "../../src/server/followups";

async function applyMigration(folder: string) {
  const sql = await readFile(
    path.join("prisma/migrations", folder, "migration.sql"),
    "utf8",
  );
  const connection = new DatabaseSync(filename);
  try {
    connection.exec(sql);
  } finally {
    connection.close();
  }
}
async function application(
  id: string,
  status: string,
  petStatus: string,
  userId: string | null = owner.id,
) {
  await db.pet.create({
    data: {
      id: "pet-" + id,
      name: id,
      shelterId: "home",
      species: "CAT",
      breed: "Mix",
      breedGroup: "Mix",
      sex: "F",
      ageMonths: 48,
      size: "S",
      coatColors: "[]",
      coatPattern: "solid",
      coatLength: "short",
      energy: 2,
      friendliness: 4,
      trainability: 3,
      grooming: 2,
      independence: 4,
      noise: 2,
      neutered: true,
      vaccinated: true,
      microchipped: true,
      description: "Test companion",
      photoUrls: "[]",
      status: petStatus,
    },
  });
  return db.adoptionApplication.create({
    data: { id, userId, petId: "pet-" + id, status },
  });
}
async function log(id: string, at: Date, action = "HANDOFF") {
  await db.auditLog.create({
    data: {
      entity: "application",
      entityId: id,
      actorId: reviewer.id,
      action,
      createdAt: at,
    },
  });
}
beforeAll(async () => {
  await mkdir(".data", { recursive: true });
  directory = await mkdtemp(path.resolve(".data", "followup-check-"));
  filename = path.join(directory, "test.db");
  await applyMigration("202611270001_init");
  await applyMigration("202612030001_options");
  await applyMigration("202612050001_rehome");
  await applyMigration("202612040001_provider");
  await applyMigration("20261219000100_platform");
  await applyMigration("20261229000100_handoff");
  db = new PrismaClient({
    datasourceUrl: "file:" + filename.replaceAll("\\", "/"),
  });
  for (const id of ["home", "foreign"])
    await db.shelter.create({
      data: {
        id,
        name: id,
        city: "Demo",
        district: "Demo",
        contactEmail: "test@example.org",
        phone: "0000000",
        description: "test",
      },
    });
  for (const user of [owner, secondOwner, reviewer, elsewhere])
    await db.user.create({
      data: {
        ...user,
        name: user.id,
        email: user.id + "@example.org",
        passwordHash: "unused",
      },
    });
  await application("legacy", "APPROVED", "ADOPTED");
  await log("legacy", clock);
  await log("legacy", day(1));
  await application("never-handed", "APPROVED", "PENDING");
  await log("never-handed", clock, "APPROVED");
  await application("manual-status", "APPROVED", "ADOPTED");
  await application("rejected", "REJECTED", "ADOPTED");
  await log("rejected", clock);
  await application("anonymous", "APPROVED", "ADOPTED", null);
  await log("anonymous", clock);
  await applyMigration("202611300001_adoption_followups");
  await applyMigration("202612010001_aftercare");
  await applyMigration("202612010002_journey_backfill");
  await db.adoptionFollowup.updateMany({
    where: { sequence: 3 },
    data: { remindedAt: clock },
  });
  await applyMigration("202612060001_followup_reminders");
});
afterAll(async () => {
  await db?.$disconnect();
  if (directory) await rm(directory, { recursive: true, force: true });
});
const rows = (applicationId: string) =>
  db.adoptionFollowup.findMany({
    where: { applicationId },
    orderBy: { sequence: "asc" },
  });

it("migrates the earliest historical confirmed handoff; approval or a manual pet status alone never triggers tracking", async () => {
  const existing = await rows("legacy");
  expect(existing).toHaveLength(3);
  expect(existing[0]).toMatchObject({
    sequence: 1,
    handoffAt: clock,
    dueAt: day(7),
    submittedAt: null,
  });
  for (const id of ["never-handed", "manual-status", "rejected", "anonymous"])
    expect(await rows(id)).toHaveLength(0);
});
it("starts tracking inside confirmed home-shelter handoff exactly once", async () => {
  const app = await application("new-handoff", "APPROVED", "PENDING");
  const form = new FormData();
  form.set("id", app.id);
  sessionActor = elsewhere;
  await confirmHandoff(form);
  expect(await rows(app.id)).toHaveLength(0);
  sessionActor = reviewer;
  await confirmHandoff(form);
  await confirmHandoff(form);
  const records = await rows(app.id);
  expect(records).toHaveLength(3);
  expect(records[0].dueAt.getTime() - records[0].handoffAt.getTime()).toBe(
    7 * 86400000,
  );
  expect(
    await db.auditLog.count({ where: { action: "HANDOFF", entityId: app.id } }),
  ).toBe(1);
  await db.adoptionApplication.delete({ where: { id: app.id } });
});
it("blocks legacy single-party confirmHandoff for member rehoming applications", async () => {
  const app = await application("member-guarded", "APPROVED", "PENDING");
  await db.rehome.create({
    data: {
      id: "rehome-guarded",
      ownerId: secondOwner.id,
      petId: "pet-member-guarded",
      encrypted: "{}",
      status: "PUBLISHED",
    },
  });
  const form = new FormData();
  form.set("id", app.id);
  for (const candidate of [secondOwner, reviewer, owner]) {
    sessionActor = candidate;
    await confirmHandoff(form);
    expect(await rows(app.id)).toHaveLength(0);
    expect(
      (
        await db.pet.findUniqueOrThrow({
          where: { id: "pet-member-guarded" },
        })
      ).status,
    ).toBe("PENDING");
  }
  await db.rehome.delete({ where: { id: "rehome-guarded" } });
  await db.adoptionApplication.delete({ where: { id: app.id } });
  await db.pet.delete({ where: { id: "pet-member-guarded" } });
});
it("enforces ownership, protects notes, deduplicates reminders and keeps three appointments anchored to handoff", async () => {
  const [first] = await rows("legacy");
  expect(
    await listFollowups(secondOwner, {
      scope: "owner",
      applicationId: "legacy",
    }),
  ).toHaveLength(0);
  expect(
    await listFollowups(elsewhere, {
      scope: "shelter",
      applicationId: "legacy",
    }),
  ).toHaveLength(0);
  const request = {
    wellbeing: "NEEDS_SUPPORT" as const,
    note: "Please call about the adjustment period.",
  };
  for (const u of [secondOwner, reviewer, elsewhere])
    expect((await submitFollowup(u, first.id, request, day(7))).ok).toBe(false);
  expect((await submitFollowup(owner, first.id, request, day(6))).ok).toBe(
    false,
  );
  expect((await acknowledgeFollowup(reviewer, first.id, day(6))).ok).toBe(
    false,
  );
  expect(await runFollowupReminders(day(6))).toBe(0);
  const { mail } = await import("../../src/server/adoption/mail");
  const callsBeforeReminder = vi.mocked(mail.deliver).mock.calls.length;
  const workers = await Promise.all([
    runFollowupReminders(day(7)),
    runFollowupReminders(day(7)),
  ]);
  expect(workers.reduce((sum, count) => sum + count, 0)).toBe(1);
  expect(await runFollowupReminders(day(8))).toBe(0);
  expect(await db.notification.count({ where: { userId: owner.id } })).toBe(1);
  const reminderNotice = await db.notification.findFirstOrThrow({
    where: { userId: owner.id },
  });
  expect(
    vi.mocked(mail.deliver).mock.calls.slice(callsBeforeReminder),
  ).toEqual([
    [
      reminderNotice.id,
      {
        kind: "followup_reminder",
        followupId: first.id,
        petName: "legacy",
        sequence: 1,
        dueAt: day(7),
      },
    ],
  ]);
  const callsBeforeSubmit = vi.mocked(mail.deliver).mock.calls.length;
  expect((await submitFollowup(owner, first.id, request, day(8))).ok).toBe(
    true,
  );
  const staffNotice = await db.notification.findFirstOrThrow({
    where: { userId: reviewer.id },
  });
  expect(vi.mocked(mail.deliver).mock.calls.slice(callsBeforeSubmit)).toEqual([
    [staffNotice.id],
  ]);
  expect(
    await submitFollowup(
      owner,
      first.id,
      { wellbeing: "DOING_WELL", note: "replay" },
      day(9),
    ),
  ).toEqual({ ok: false, reason: "submitted" });
  const [completed, second] = await rows("legacy");
  expect(completed.wellbeing).toBe("NEEDS_SUPPORT");
  expect(completed.noteEncrypted).toBeTruthy();
  expect(completed.noteEncrypted).not.toContain(request.note);
  expect(second.dueAt).toEqual(day(31));
  expect(
    (
      await listFollowups(reviewer, {
        scope: "shelter",
        applicationId: "legacy",
      })
    ).find((row) => row.id === first.id)?.note,
  ).toBe(request.note);
  expect(await db.notification.count({ where: { userId: reviewer.id } })).toBe(
    1,
  );
  expect(await db.notification.count({ where: { userId: elsewhere.id } })).toBe(
    0,
  );
  for (const u of [owner, elsewhere])
    expect((await acknowledgeFollowup(u, first.id, day(9))).ok).toBe(false);
  expect((await acknowledgeFollowup(reviewer, first.id, day(9))).ok).toBe(true);
  await acknowledgeFollowup(reviewer, first.id, day(10));
  expect((await rows("legacy"))[0].acknowledgedAt).toEqual(day(9));
  expect(
    await db.auditLog.count({
      where: { entityId: first.id, action: "FOLLOWUP_ACKNOWLEDGED" },
    }),
  ).toBe(1);
  expect(
    (
      await submitFollowup(
        owner,
        second.id,
        { wellbeing: "DOING_WELL", note: "" },
        day(31),
      )
    ).ok,
  ).toBe(true);
  const third = (await rows("legacy"))[2];
  expect(third.dueAt).toEqual(day(92));
  expect(
    (
      await submitFollowup(
        owner,
        third.id,
        { wellbeing: "SETTLING_IN", note: "Settled" },
        day(124),
      )
    ).ok,
  ).toBe(true);
  const all = await rows("legacy");
  expect(all.map((row) => row.sequence)).toEqual([1, 2, 3]);

  expect(all.filter((row) => !row.submittedAt)).toHaveLength(0);
});

it("keeps requests and replies between the adopter and original shelter", async () => {
  const { createHelp, respondHelp, helpItems } =
    await import("../../src/server/journey-help");
  expect(await createHelp(secondOwner, "legacy", "Someone else")).toBe(false);
  expect(await createHelp(owner, "legacy", "Can we discuss settling in?")).toBe(
    true,
  );
  const items = await helpItems(owner, "legacy");
  expect(items.length).toBeGreaterThan(0);
  const id = items.find((x) => x.body === "Can we discuss settling in?")!.id;
  expect(await helpItems(elsewhere)).toEqual([]);
  expect(await helpItems(secondOwner, "legacy")).toEqual([]);
  expect(await respondHelp(elsewhere, id, "Forbidden", true)).toBe(false);
  expect(await respondHelp(reviewer, id, "We can arrange a call.", true)).toBe(
    true,
  );
  expect(
    (await helpItems(owner, "legacy")).find((x) => x.id === id),
  ).toMatchObject({
    reply: "We can arrange a call.",
    closed: expect.any(Date),
  });
});

it("preserves legacy history and serializes manual and scheduled reminders", async () => {
  const [first, second, third] = await rows("legacy");
  expect(
    await db.followupReminder.findFirst({ where: { followupId: third.id } }),
  ).toMatchObject({ source: "legacy", sentAt: clock, actorId: null });
  expect((await remind(reviewer, first.id, day(11))).ok).toBe(false);
  await db.adoptionFollowup.update({
    where: { id: second.id },
    data: { submittedAt: null },
  });
  for (const user of [owner, elsewhere, { ...reviewer, id: owner.id }])
    expect((await remind(user, second.id, day(31))).ok).toBe(false);
  expect((await remind(reviewer, second.id, day(30))).ok).toBe(false);
  const { mail } = await import("../../src/server/adoption/mail");
  vi.mocked(mail.deliver).mockRejectedValueOnce(new Error("offline"));
  const [manual, automatic] = await Promise.all([
    remind(reviewer, second.id, day(31)),
    runFollowupReminders(day(31)),
  ]);
  expect(Number(manual.ok) + automatic).toBe(1);
  expect((await remind(reviewer, second.id, new Date(+day(32) - 1))).ok).toBe(
    false,
  );
  const callsBeforeManual = vi.mocked(mail.deliver).mock.calls.length;
  expect((await remind(reviewer, second.id, day(32))).ok).toBe(true);
  const manualCalls = vi
    .mocked(mail.deliver)
    .mock.calls.slice(callsBeforeManual);
  expect(manualCalls).toHaveLength(1);
  expect(manualCalls[0][1]).toEqual({
    kind: "followup_reminder",
    followupId: second.id,
    petName: "legacy",
    sequence: 2,
    dueAt: second.dueAt,
  });
  expect(
    await db.notification.findUnique({ where: { id: manualCalls[0][0] } }),
  ).toMatchObject({ userId: owner.id });
  expect(
    await db.followupReminder.count({ where: { followupId: second.id } }),
  ).toBe(2);
  expect(
    await db.notification.count({
      where: { message: { contains: second.id }, userId: owner.id },
    }),
  ).toBe(2);
  await db.adoptionApplication.update({
    where: { id: "legacy" },
    data: { userId: null },
  });
  expect((await remind(reviewer, second.id, day(33))).ok).toBe(false);
});

it("starts each scheduled cooldown at its own transaction time", async () => {
  const { mail } = await import("../../src/server/adoption/mail");
  await db.adoptionApplication.update({
    where: { id: "legacy" },
    data: { userId: owner.id },
  });
  await db.adoptionFollowup.updateMany({
    where: { applicationId: "legacy", sequence: { lte: 2 } },
    data: { submittedAt: null, remindedAt: null },
  });
  const later = new Date(+day(60) + 3600000);
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(day(60));
    vi.mocked(mail.deliver).mockImplementationOnce(async () => {
      vi.setSystemTime(later);
    });
    expect(await runFollowupReminders()).toBe(2);
    const history = await db.followupReminder.findMany({
      where: { sentAt: { gte: day(60) } },
      orderBy: { sentAt: "asc" },
    });
    expect(history.map((r) => r.sentAt)).toEqual([day(60), later]);
    expect((await remind(reviewer, history[1].followupId, day(61))).ok).toBe(
      false,
    );
  } finally {
    vi.useRealTimers();
  }
});
it("scopes monthly reports to the journey even when the pet is now at another shelter", async () => {
  const { getReport } = await import("@/server/followup-report");
  const dueAt = new Date("2098-11-05T00:00Z");
  try {
    for (const shelterId of ["home", "foreign"]) {
      const id = "report-" + shelterId;
      await application(id, "APPROVED", "ADOPTED");
      await db.adoptionJourney.create({
        data: {
          applicationId: id,
          petId: "pet-" + id,
          shelterId,
          petName: id,
          handoffAt: clock,
          species: "CAT",
          ageMonths: 48,
          neutered: true,
          vaccinated: true,
          microchipped: true,
        },
      });
      await db.adoptionFollowup.create({
        data: { applicationId: id, sequence: 1, handoffAt: clock, dueAt },
      });
    }
    for (const actor of [reviewer, elsewhere]) {
      const report = await getReport(
        actor,
        {
          month: "2098-11",
          shelterId: actor === reviewer ? "foreign" : "home",
        },
        dueAt,
      );
      expect(report.rows.map((r) => r.applicationId)).toEqual([
        "report-" + actor.shelterId,
      ]);
      expect(report.totals.overdue).toBe(1);
    }
  } finally {
    await db.adoptionApplication.deleteMany({
      where: { id: { in: ["report-home", "report-foreign"] } },
    });
    await db.pet.deleteMany({
      where: { id: { in: ["pet-report-home", "pet-report-foreign"] } },
    });
  }
});
