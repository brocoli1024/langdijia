import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { PrismaClient } from "@prisma/client";
import { mkdir, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import path from "node:path";
import {
  enqueueApplicationEmailJob,
  processApplicationEmailQueue,
} from "../../src/server/adoption/application-email-queue";
import {
  APPLICATION_EMAIL_NORMAL_INTERVAL_MS,
} from "../../src/server/adoption/application-email";
import {
  confirmApplicationEmailVerificationCode,
  disableApplicationEmails,
  EMAIL_VERIFICATION_COOLDOWN_MS,
  EMAIL_VERIFICATION_WINDOW_MS,
  getEmailPreferenceState,
  requestApplicationEmailVerificationCode,
} from "../../src/server/adoption/email-preference";
import {
  createFollowupEmailLimiter,
  GAS_MIN_START_INTERVAL_MS,
  type GasEmailWarning,
} from "../../src/server/adoption/followup-email";
import {
  APPLICATION_EMAIL_QUEUE_INTERVAL_MS,
  FOLLOWUP_SCAN_INTERVAL_MS,
  startFollowupScheduler,
} from "../../src/server/followup-scheduler";

let client: PrismaClient;
let dir: string;

const FAKE_GAS_URL =
  "https://script.google.com/macros/s/AKfycb_queueTest_046/exec";
const FAKE_SECRET =
  "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const GOOGLE_ECHO_URL =
  "https://script.googleusercontent.com/macros/echo?user_content_key=q-token&lib=q-lib";
const SITE_URL = "https://adopt-shelter.tw";

const readyConfig = {
  status: "ready" as const,
  webAppUrl: FAKE_GAS_URL,
  sharedSecret: FAKE_SECRET,
  siteOrigin: SITE_URL,
};

interface SentRecord {
  notificationId: string;
  to: string;
  subject: string;
  text: string;
  html?: string;
}

function makeGasFetch(
  sent: SentRecord[],
  options?: { failStatus?: number },
) {
  return vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input);
    if (url === FAKE_GAS_URL) {
      if (options?.failStatus) {
        return new Response("err", { status: options.failStatus });
      }
      const envelope = JSON.parse(String(init?.body)) as { payload: string };
      sent.push(JSON.parse(envelope.payload) as SentRecord);
      return new Response(null, {
        status: 302,
        headers: { Location: GOOGLE_ECHO_URL },
      });
    }
    if (url === GOOGLE_ECHO_URL) {
      const latest = sent[sent.length - 1];
      return new Response(
        JSON.stringify({ ok: true, id: latest?.notificationId ?? "ok" }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    throw new Error(`Unexpected URL: ${url}`);
  });
}

async function seedApp(params: {
  id: string;
  userId: string;
  petId: string;
  status: string;
  submittedAt?: Date | null;
}) {
  return client.adoptionApplication.create({
    data: {
      id: params.id,
      userId: params.userId,
      petId: params.petId,
      status: params.status,
      submittedAt: params.submittedAt ?? null,
      answers: "{}",
    },
  });
}

async function seedNotice(id: string, userId: string) {
  return client.notification.create({
    data: { id, userId, title: "領養進度", message: "status update" },
  });
}

beforeAll(async () => {
  const parent = path.resolve(".data");
  await mkdir(parent, { recursive: true });
  dir = await mkdtemp(path.join(parent, "test-mail-queue-046-"));
  client = new PrismaClient({
    datasourceUrl:
      "file:" + path.join(dir, "isolated.db").replaceAll("\\", "/"),
  });
  const migrations = await readdir("prisma/migrations", {
    withFileTypes: true,
  });
  for (const entry of migrations
    .filter((e) => e.isDirectory())
    .sort((a, b) => a.name.localeCompare(b.name))) {
    const sql = await readFile(
      path.join("prisma/migrations", entry.name, "migration.sql"),
      "utf8",
    );
    for (const statement of sql
      .split(";")
      .map((x) => x.trim())
      .filter(Boolean)) {
      await client.$executeRawUnsafe(statement);
    }
  }

  await client.shelter.create({
    data: {
      id: "sh-q",
      name: "Queue Shelter",
      city: "Taipei",
      district: "Daan",
      contactEmail: "s@care-home.tw",
      phone: "0000000",
      description: "test",
    },
  });
  await client.pet.createMany({
    data: ["pet-q1", "pet-q2", "pet-q3"].map((id, idx) => ({
      id,
      shelterId: "sh-q",
      name: ["橘子", "豆漿", "芋圓"][idx],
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
      independence: 4,
      noise: 1,
      neutered: true,
      vaccinated: true,
      microchipped: true,
      description: "test",
      photoUrls: "[]",
      status: "AVAILABLE",
    })),
  });
  await client.user.createMany({
    data: [
      {
        id: "u-q1",
        email: "queue-user1@care-home.tw",
        name: "王一",
        nickname: "阿一",
        locale: "zh-TW",
        passwordHash: "x",
      },
      {
        id: "u-q2",
        email: "queue-user2@care-home.tw",
        name: "Alice Lin",
        nickname: null,
        locale: "en",
        passwordHash: "x",
      },
      {
        id: "u-demo",
        email: "demo@care-home.tw",
        name: "Demo",
        isDemo: true,
        passwordHash: "x",
      },
      {
        id: "u-susp",
        email: "susp@care-home.tw",
        name: "Susp",
        suspendedAt: new Date("2026-01-01T00:00:00Z"),
        passwordHash: "x",
      },
      {
        id: "u-example",
        email: "someone@example.com",
        name: "Ex",
        passwordHash: "x",
      },
      {
        id: "u-rate-optout",
        email: "optout-limit@care-home.tw",
        name: "OptOut Limit",
        locale: "zh-TW",
        passwordHash: "x",
      },
      {
        id: "u-rate-verify",
        email: "verify-limit@care-home.tw",
        name: "Verify Limit",
        locale: "zh-TW",
        passwordHash: "x",
      },
      {
        id: "u-email-change",
        email: "old-addr@care-home.tw",
        name: "Email Change",
        locale: "zh-TW",
        passwordHash: "x",
      },
      {
        id: "u-legacy-default",
        email: "legacy-default@care-home.tw",
        name: "Legacy Default",
        locale: "zh-TW",
        passwordHash: "x",
      },
    ],
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

afterAll(async () => {
  await client.$disconnect();
  await rm(dir, { recursive: true, force: true });
});

describe("AC1 durable application email queue", () => {
  it("stores only IDs/status (zero PII), spaces normal emails >= 10 minutes, prioritizes urgent emails without blocking, and resumes after restart", async () => {
    const sent: SentRecord[] = [];
    const fetchMock = makeGasFetch(sent);
    const limiter = createFollowupEmailLimiter({ minIntervalMs: 0 });
    const warnings: GasEmailWarning[] = [];
    let clock = Date.parse("2026-04-01T02:00:00Z");

    await seedApp({
      id: "app-q1",
      userId: "u-q1",
      petId: "pet-q1",
      status: "IN_REVIEW",
      submittedAt: new Date("2026-03-31T17:00:00Z"), // 2026-04-01 Taipei
    });
    await seedApp({
      id: "app-q2",
      userId: "u-q1",
      petId: "pet-q2",
      status: "HOME_VISIT",
      submittedAt: null,
    });
    await seedApp({
      id: "app-q3",
      userId: "u-q1",
      petId: "pet-q3",
      status: "NEED_INFO",
    });

    await seedNotice("n-q1", "u-q1");
    await seedNotice("n-q2", "u-q1");
    await seedNotice("n-q3", "u-q1");

    const j1 = await enqueueApplicationEmailJob(
      client,
      {
        notificationId: "n-q1",
        applicationId: "app-q1",
        userId: "u-q1",
        status: "IN_REVIEW",
      },
      clock,
    );
    expect(j1.queued).toBe(true);
    expect(j1.priority).toBe(0);

    // Queue row contains IDs/status only, no email/name/body PII
    const storedRow = await client.applicationEmailJob.findUniqueOrThrow({
      where: { notificationId: "n-q1" },
    });
    const serializedRow = JSON.stringify(storedRow);
    expect(serializedRow).not.toContain("queue-user1@care-home.tw");
    expect(serializedRow).not.toContain("橘子");
    expect(serializedRow).not.toContain("阿一");

    // 1. First normal email sends immediately
    const r1 = await processApplicationEmailQueue(client, {
      config: readyConfig,
      now: () => clock,
      fetchImpl: fetchMock,
      limiter,
      onWarn: (w) => warnings.push(w),
    });
    expect(r1.sent).toBe(1);
    expect(sent).toHaveLength(1);
    expect(sent[0].notificationId).toBe("n-q1");
    expect(sent[0].text).toContain("阿一 您好，");
    expect(sent[0].text).toContain("2026-04-01");
    expect(sent[0].html).toBeUndefined();

    // 2. Second normal email 2 minutes later is deferred (queued, NOT sent)
    clock += 2 * 60 * 1000;
    const j2 = await enqueueApplicationEmailJob(
      client,
      {
        notificationId: "n-q2",
        applicationId: "app-q2",
        userId: "u-q1",
        status: "HOME_VISIT",
      },
      clock,
    );
    expect(j2.queued).toBe(true);

    const r2 = await processApplicationEmailQueue(client, {
      config: readyConfig,
      now: () => clock,
      fetchImpl: fetchMock,
      limiter,
      onWarn: (w) => warnings.push(w),
    });
    expect(r2.sent).toBe(0);
    expect(sent).toHaveLength(1);

    // 3. Urgent email (NEED_INFO) enqueued at +3 min sends IMMEDIATELY and does NOT wait for j2
    clock += 60 * 1000;
    await enqueueApplicationEmailJob(
      client,
      {
        notificationId: "n-q3",
        applicationId: "app-q3",
        userId: "u-q1",
        status: "NEED_INFO",
      },
      clock,
    );
    const r3 = await processApplicationEmailQueue(client, {
      config: readyConfig,
      now: () => clock,
      fetchImpl: fetchMock,
      limiter,
      onWarn: (w) => warnings.push(w),
    });
    expect(r3.sent).toBe(1);
    expect(sent).toHaveLength(2);
    expect(sent[1].notificationId).toBe("n-q3");

    // 4. Advance past 10 minutes from j1 -> simulated restart flush delivers j2 with neutral date fallback
    clock = Date.parse("2026-04-01T02:00:00Z") + APPLICATION_EMAIL_NORMAL_INTERVAL_MS;
    const r4 = await processApplicationEmailQueue(client, {
      config: readyConfig,
      now: () => clock,
      fetchImpl: fetchMock,
      limiter,
      onWarn: (w) => warnings.push(w),
    });
    expect(r4.sent).toBe(1);
    expect(sent).toHaveLength(3);
    expect(sent[2].notificationId).toBe("n-q2");
    expect(sent[2].text).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  it("enforces default 3-second global GAS start interval while keeping urgent priority and per-user 10-minute spacing", async () => {
    await client.user.createMany({
      data: [
        {
          id: "u-gap-1",
          email: "gap1@care-home.tw",
          name: "Gap One",
          locale: "zh-TW",
          passwordHash: "x",
        },
        {
          id: "u-gap-2",
          email: "gap2@care-home.tw",
          name: "Gap Two",
          locale: "en",
          passwordHash: "x",
        },
      ],
    });
    await seedApp({
      id: "app-gap-1",
      userId: "u-gap-1",
      petId: "pet-q1",
      status: "IN_REVIEW",
    });
    await seedApp({
      id: "app-gap-2",
      userId: "u-gap-1",
      petId: "pet-q2",
      status: "HOME_VISIT",
    });
    await seedApp({
      id: "app-gap-3",
      userId: "u-gap-2",
      petId: "pet-q3",
      status: "NEED_INFO",
    });
    await seedNotice("n-gap-1", "u-gap-1");
    await seedNotice("n-gap-2", "u-gap-1");
    await seedNotice("n-gap-3", "u-gap-2");

    const baseNow = Date.parse("2026-04-06T02:00:00Z");
    let clock = baseNow;
    const sleeps: number[] = [];
    const startTimes: number[] = [];
    const sent: SentRecord[] = [];
    const defaultGapLimiter = createFollowupEmailLimiter({
      now: () => clock,
      sleep: async (ms) => {
        sleeps.push(ms);
        clock += ms;
      },
    });
    expect(defaultGapLimiter.minIntervalMs).toBe(3_000);
    expect(GAS_MIN_START_INTERVAL_MS).toBe(3_000);

    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url === FAKE_GAS_URL) {
        startTimes.push(clock);
        const envelope = JSON.parse(String(init?.body)) as { payload: string };
        sent.push(JSON.parse(envelope.payload) as SentRecord);
        return new Response(null, {
          status: 302,
          headers: { Location: GOOGLE_ECHO_URL },
        });
      }
      if (url === GOOGLE_ECHO_URL) {
        const latest = sent[sent.length - 1];
        return new Response(
          JSON.stringify({ ok: true, id: latest?.notificationId ?? "ok" }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    await enqueueApplicationEmailJob(
      client,
      {
        notificationId: "n-gap-1",
        applicationId: "app-gap-1",
        userId: "u-gap-1",
        status: "IN_REVIEW",
      },
      baseNow,
    );
    await enqueueApplicationEmailJob(
      client,
      {
        notificationId: "n-gap-2",
        applicationId: "app-gap-2",
        userId: "u-gap-1",
        status: "HOME_VISIT",
      },
      baseNow,
    );
    await enqueueApplicationEmailJob(
      client,
      {
        notificationId: "n-gap-3",
        applicationId: "app-gap-3",
        userId: "u-gap-2",
        status: "NEED_INFO",
      },
      baseNow,
    );

    const summary = await processApplicationEmailQueue(client, {
      config: readyConfig,
      now: () => clock,
      fetchImpl: fetchMock,
      limiter: defaultGapLimiter,
      onWarn: () => {},
    });

    expect(summary.sent).toBe(2);
    expect(summary.deferred).toBe(1);
    expect(sent.map((item) => item.notificationId)).toEqual([
      "n-gap-3",
      "n-gap-1",
    ]);
    expect(startTimes).toEqual([baseNow, baseNow + 3_000]);
    expect(sleeps).toEqual([3_000]);
    const deferredJob = await client.applicationEmailJob.findUniqueOrThrow({
      where: { notificationId: "n-gap-2" },
    });
    expect(deferredJob.state).toBe("QUEUED");
  });

  it("prevents concurrent double-send of two normal jobs for the same user, cancels stale/mismatched jobs, and never resends UNCONFIRMED", async () => {
    const sent: SentRecord[] = [];
    const fetchMock = makeGasFetch(sent);
    const limiter = createFollowupEmailLimiter({ minIntervalMs: 0 });
    const nowMs = Date.parse("2026-04-02T02:00:00Z");

    await seedApp({ id: "app-c1", userId: "u-q2", petId: "pet-q1", status: "IN_REVIEW" });
    await seedApp({ id: "app-c2", userId: "u-q2", petId: "pet-q2", status: "HOME_VISIT" });
    await seedApp({ id: "app-stale", userId: "u-q2", petId: "pet-q3", status: "WITHDRAWN" });
    await seedNotice("n-c1", "u-q2");
    await seedNotice("n-c2", "u-q2");
    await seedNotice("n-stale", "u-q2");

    await enqueueApplicationEmailJob(client, {
      notificationId: "n-c1",
      applicationId: "app-c1",
      userId: "u-q2",
      status: "IN_REVIEW",
    }, nowMs);
    await enqueueApplicationEmailJob(client, {
      notificationId: "n-c2",
      applicationId: "app-c2",
      userId: "u-q2",
      status: "HOME_VISIT",
    }, nowMs);
    await enqueueApplicationEmailJob(client, {
      notificationId: "n-stale",
      applicationId: "app-stale",
      userId: "u-q2",
      status: "IN_REVIEW",
    }, nowMs);

    // Concurrent processors: at most 1 normal email leaves for u-q2; stale job cancelled
    await Promise.all([
      processApplicationEmailQueue(client, {
        config: readyConfig,
        now: () => nowMs,
        fetchImpl: fetchMock,
        limiter,
        onWarn: () => {},
      }),
      processApplicationEmailQueue(client, {
        config: readyConfig,
        now: () => nowMs,
        fetchImpl: fetchMock,
        limiter,
        onWarn: () => {},
      }),
    ]);

    expect(sent).toHaveLength(1);
    expect(sent[0].text).toContain("Hello Alice Lin,");
    const staleRow = await client.applicationEmailJob.findUniqueOrThrow({
      where: { notificationId: "n-stale" },
    });
    expect(staleRow.state).toBe("CANCELLED");
    expect(staleRow.lastError).toBe("stale_status");

    // Failed urgent job becomes UNCONFIRMED and is never resent on subsequent scans
    await client.adoptionApplication.update({
      where: { id: "app-c1" },
      data: { status: "APPROVED" },
    });
    await seedNotice("n-unc", "u-q2");
    await enqueueApplicationEmailJob(client, {
      notificationId: "n-unc",
      applicationId: "app-c1",
      userId: "u-q2",
      status: "APPROVED",
    }, nowMs);
    const failFetch = makeGasFetch([], { failStatus: 503 });
    await processApplicationEmailQueue(client, {
      config: readyConfig,
      now: () => nowMs,
      fetchImpl: failFetch,
      limiter,
      onWarn: () => {},
    });
    const uncRow = await client.applicationEmailJob.findUniqueOrThrow({
      where: { notificationId: "n-unc" },
    });
    expect(uncRow.state).toBe("UNCONFIRMED");

    failFetch.mockClear();
    await processApplicationEmailQueue(client, {
      config: readyConfig,
      now: () => nowMs + 3_600_000,
      fetchImpl: failFetch,
      limiter,
      onWarn: () => {},
    });
    // Only the previously deferred normal job (n-c2) is eligible after 1 hour; n-unc (UNCONFIRMED) must NEVER be resent.
    const calledPayloads = failFetch.mock.calls.map((c) => {
      const env = JSON.parse(String(c[1]?.body)) as { payload: string };
      return JSON.parse(env.payload) as SentRecord;
    });
    expect(calledPayloads.every((p) => p.notificationId !== "n-unc")).toBe(true);
    expect(calledPayloads.some((p) => p.notificationId === "n-c2")).toBe(true);
    expect(
      (
        await client.applicationEmailJob.findUniqueOrThrow({
          where: { notificationId: "n-unc" },
        })
      ).state,
    ).toBe("UNCONFIRMED");
  });

  it("scheduler registers hourly follow-up timer AND separate 1-minute email queue timer", () => {
    vi.useFakeTimers();
    const setIntervalSpy = vi.spyOn(globalThis, "setInterval");
    const holder = globalThis as typeof globalThis & {
      pawmatchFollowupTimer?: NodeJS.Timeout;
      pawmatchApplicationEmailTimer?: NodeJS.Timeout;
    };
    const prevFollowup = holder.pawmatchFollowupTimer;
    const prevEmail = holder.pawmatchApplicationEmailTimer;
    delete holder.pawmatchFollowupTimer;
    delete holder.pawmatchApplicationEmailTimer;

    try {
      startFollowupScheduler();
      const intervals = setIntervalSpy.mock.calls.map((c) => c[1]);
      expect(intervals).toContain(FOLLOWUP_SCAN_INTERVAL_MS);
      expect(intervals).toContain(APPLICATION_EMAIL_QUEUE_INTERVAL_MS);
      expect(FOLLOWUP_SCAN_INTERVAL_MS).toBe(3_600_000);
      expect(APPLICATION_EMAIL_QUEUE_INTERVAL_MS).toBe(60_000);
    } finally {
      if (holder.pawmatchFollowupTimer) clearInterval(holder.pawmatchFollowupTimer);
      if (holder.pawmatchApplicationEmailTimer)
        clearInterval(holder.pawmatchApplicationEmailTimer);
      holder.pawmatchFollowupTimer = prevFollowup;
      holder.pawmatchApplicationEmailTimer = prevEmail;
    }
  });
});

describe("AC4 preference, opt-out queue cancellation, and OTP verification", () => {
  it("keeps existing users subscribed-unverified by default, blocks demo/suspended/example, cancels queued jobs on opt-out, and enforces OTP rate/attempt/expiry limits", async () => {
    const user = await client.user.findUniqueOrThrow({ where: { id: "u-q1" } });
    const demo = await client.user.findUniqueOrThrow({ where: { id: "u-demo" } });
    const susp = await client.user.findUniqueOrThrow({ where: { id: "u-susp" } });
    const ex = await client.user.findUniqueOrThrow({ where: { id: "u-example" } });

    // Demo, suspended, example blocked
    expect((await disableApplicationEmails(client, demo)).ok).toBe(false);
    expect((await disableApplicationEmails(client, susp)).ok).toBe(false);
    expect(
      (
        await requestApplicationEmailVerificationCode(client, ex, {
          config: readyConfig,
        })
      ).ok,
    ).toBe(false);

    // Existing user without explicit record is enabled & unverified
    const initial = await getEmailPreferenceState(client, user);
    expect(initial.enabled).toBe(true);
    expect(initial.verified).toBe(false);

    // Queue a pending job for u-q1 then opt out -> job cancelled
    await seedNotice("n-optout", "u-q1");
    await client.applicationEmailJob.create({
      data: {
        notificationId: "n-optout",
        applicationId: "app-q1",
        userId: "u-q1",
        status: "IN_REVIEW",
        priority: 0,
        state: "QUEUED",
        availableAt: new Date(Date.now() + 600_000),
      },
    });
    const offRes = await disableApplicationEmails(client, user);
    expect(offRes).toEqual({ ok: true, cancelledCount: 1 });
    const cancelledJob = await client.applicationEmailJob.findUniqueOrThrow({
      where: { notificationId: "n-optout" },
    });
    expect(cancelledJob.state).toBe("CANCELLED");
    expect(cancelledJob.lastError).toBe("user_opted_out");

    // Request OTP: sent exclusively to user.email, true plain-text, hashed in DB
    const sent: SentRecord[] = [];
    const fetchMock = makeGasFetch(sent);
    const limiter = createFollowupEmailLimiter({ minIntervalMs: 0 });
    let clock = Date.parse("2026-04-03T02:00:00Z");

    const req1 = await requestApplicationEmailVerificationCode(client, user, {
      config: readyConfig,
      now: () => clock,
      fetchImpl: fetchMock,
      limiter,
      codeGenerator: () => "112233",
      onWarn: () => {},
    });
    expect(req1.ok).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe(user.email);
    expect(sent[0].html).toBeUndefined();
    expect(sent[0].text).toContain("112233");

    const challenge = await client.emailVerificationChallenge.findUniqueOrThrow({
      where: { userId: user.id },
    });
    expect(challenge.codeHash).not.toContain("112233");

    // Cooldown enforced (60s)
    const cooldownRes = await requestApplicationEmailVerificationCode(client, user, {
      config: readyConfig,
      now: () => clock + 10_000,
      fetchImpl: fetchMock,
      limiter,
      codeGenerator: () => "445566",
      onWarn: () => {},
    });
    expect(cooldownRes).toMatchObject({ ok: false, reason: "cooldown" });

    // 5 wrong attempts invalidate challenge
    for (let i = 1; i <= 4; i++) {
      const bad = await confirmApplicationEmailVerificationCode(client, user, "000000", {
        now: () => clock + 5_000,
      });
      expect(bad).toEqual({
        ok: false,
        reason: "invalid_code",
        remainingAttempts: 5 - i,
      });
    }
    const fifth = await confirmApplicationEmailVerificationCode(client, user, "000000", {
      now: () => clock + 5_000,
    });
    expect(fifth).toEqual({ ok: false, reason: "too_many_attempts" });

    // Challenge row MUST remain with cleared hash/expiry while preserving rate-limit counters.
    const invalidatedAfterAttempts =
      await client.emailVerificationChallenge.findUniqueOrThrow({
        where: { userId: user.id },
      });
    expect(invalidatedAfterAttempts.codeHash).toBe("");
    expect(invalidatedAfterAttempts.expiresAt.getTime()).toBe(0);
    expect(invalidatedAfterAttempts.sendCount).toBe(1);
    expect(invalidatedAfterAttempts.lastSentAt.getTime()).toBe(clock);

    // 60s cooldown STILL applies immediately after too_many_attempts (same window, no clock jump)
    expect(
      await requestApplicationEmailVerificationCode(client, user, {
        config: readyConfig,
        now: () => clock + 15_000,
        fetchImpl: fetchMock,
        limiter,
        codeGenerator: () => "556677",
        onWarn: () => {},
      }),
    ).toMatchObject({ ok: false, reason: "cooldown" });

    // Next send after cooldown increments sendCount to 2 (NOT reset to 1)
    clock += EMAIL_VERIFICATION_COOLDOWN_MS + 1_000;
    const req2 = await requestApplicationEmailVerificationCode(client, user, {
      config: readyConfig,
      now: () => clock,
      fetchImpl: fetchMock,
      limiter,
      codeGenerator: () => "223344",
      onWarn: () => {},
    });
    expect(req2.ok).toBe(true);
    expect(
      (
        await client.emailVerificationChallenge.findUniqueOrThrow({
          where: { userId: user.id },
        })
      ).sendCount,
    ).toBe(2);

    // 3rd send in same window succeeds; 4th is rate_limited
    clock += EMAIL_VERIFICATION_COOLDOWN_MS + 1_000;
    expect(
      (
        await requestApplicationEmailVerificationCode(client, user, {
          config: readyConfig,
          now: () => clock,
          fetchImpl: fetchMock,
          limiter,
          codeGenerator: () => "334455",
          onWarn: () => {},
        })
      ).ok,
    ).toBe(true);

    clock += EMAIL_VERIFICATION_COOLDOWN_MS + 1_000;
    expect(
      await requestApplicationEmailVerificationCode(client, user, {
        config: readyConfig,
        now: () => clock,
        fetchImpl: fetchMock,
        limiter,
        codeGenerator: () => "778899",
        onWarn: () => {},
      }),
    ).toMatchObject({ ok: false, reason: "rate_limited" });

    // Concurrent confirmation of the same valid code succeeds at most once and preserves rate-limit row
    const concurrentResults = await Promise.all([
      confirmApplicationEmailVerificationCode(client, user, "334455", {
        now: () => clock + 1_000,
      }),
      confirmApplicationEmailVerificationCode(client, user, "334455", {
        now: () => clock + 1_000,
      }),
    ]);
    expect(concurrentResults.filter((r) => r.ok)).toHaveLength(1);
    expect(concurrentResults.filter((r) => !r.ok)).toEqual([
      { ok: false, reason: "expired_or_missing" },
    ]);

    const replay = await confirmApplicationEmailVerificationCode(
      client,
      user,
      "334455",
      { now: () => clock + 2_000 },
    );
    expect(replay).toEqual({ ok: false, reason: "expired_or_missing" });

    // Rate-limit record still remains after successful verification
    const afterVerifyChallenge =
      await client.emailVerificationChallenge.findUniqueOrThrow({
        where: { userId: user.id },
      });
    expect(afterVerifyChallenge.codeHash).toBe("");
    expect(afterVerifyChallenge.expiresAt.getTime()).toBe(0);
    expect(afterVerifyChallenge.sendCount).toBe(3);

    const afterState = await getEmailPreferenceState(client, user, clock + 2_000);
    expect(afterState.enabled).toBe(true);
    expect(afterState.verified).toBe(true);
    expect(afterState.emailChanged).toBe(false);

    // Changing email after verification treats preference as disabled until re-verified
    const changedEmailState = await getEmailPreferenceState(
      client,
      { ...user, email: "new-address@care-home.tw" },
      clock + 2_000,
    );
    expect(changedEmailState.enabled).toBe(false);
    expect(changedEmailState.verified).toBe(false);
    expect(changedEmailState.emailChanged).toBe(true);
  });

  it("preserves 60s cooldown and hourly send cap across opt-out and successful verification paths", async () => {
    const optOutUser = await client.user.findUniqueOrThrow({
      where: { id: "u-rate-optout" },
    });
    const verifyUser = await client.user.findUniqueOrThrow({
      where: { id: "u-rate-verify" },
    });
    const sent: SentRecord[] = [];
    const fetchMock = makeGasFetch(sent);
    const limiter = createFollowupEmailLimiter({ minIntervalMs: 0 });
    let clock = Date.parse("2026-04-04T02:00:00Z");

    // Path A: disableApplicationEmails preserves cooldown & hourly cap
    for (let i = 1; i <= 3; i++) {
      expect(
        (
          await requestApplicationEmailVerificationCode(client, optOutUser, {
            config: readyConfig,
            now: () => clock,
            fetchImpl: fetchMock,
            limiter,
            codeGenerator: () => `10000${i}`,
            onWarn: () => {},
          })
        ).ok,
      ).toBe(true);
      expect(await disableApplicationEmails(client, optOutUser)).toEqual({
        ok: true,
        cancelledCount: 0,
      });
      const row = await client.emailVerificationChallenge.findUniqueOrThrow({
        where: { userId: optOutUser.id },
      });
      expect(row.codeHash).toBe("");
      expect(row.expiresAt.getTime()).toBe(0);
      expect(row.sendCount).toBe(i);
      expect(row.lastSentAt.getTime()).toBe(clock);

      // Code cleared immediately; 60s cooldown still enforced
      expect(
        await confirmApplicationEmailVerificationCode(
          client,
          optOutUser,
          `10000${i}`,
          { now: () => clock + 1_000 },
        ),
      ).toEqual({ ok: false, reason: "expired_or_missing" });
      expect(
        await requestApplicationEmailVerificationCode(client, optOutUser, {
          config: readyConfig,
          now: () => clock + 15_000,
          fetchImpl: fetchMock,
          limiter,
          codeGenerator: () => "999999",
          onWarn: () => {},
        }),
      ).toMatchObject({ ok: false, reason: "cooldown" });

      clock += EMAIL_VERIFICATION_COOLDOWN_MS + 1_000;
    }
    // 4th send after opt-out in same hour MUST be rate_limited
    expect(
      await requestApplicationEmailVerificationCode(client, optOutUser, {
        config: readyConfig,
        now: () => clock,
        fetchImpl: fetchMock,
        limiter,
        codeGenerator: () => "888888",
        onWarn: () => {},
      }),
    ).toMatchObject({ ok: false, reason: "rate_limited" });

    // Path B: confirmApplicationEmailVerificationCode preserves cooldown & hourly cap
    clock = Date.parse("2026-04-04T05:00:00Z");
    for (let i = 1; i <= 3; i++) {
      expect(
        (
          await requestApplicationEmailVerificationCode(client, verifyUser, {
            config: readyConfig,
            now: () => clock,
            fetchImpl: fetchMock,
            limiter,
            codeGenerator: () => `20000${i}`,
            onWarn: () => {},
          })
        ).ok,
      ).toBe(true);
      expect(
        await confirmApplicationEmailVerificationCode(
          client,
          verifyUser,
          `20000${i}`,
          { now: () => clock + 1_000 },
        ),
      ).toEqual({ ok: true });
      const row = await client.emailVerificationChallenge.findUniqueOrThrow({
        where: { userId: verifyUser.id },
      });
      expect(row.codeHash).toBe("");
      expect(row.expiresAt.getTime()).toBe(0);
      expect(row.sendCount).toBe(i);
      expect(row.lastSentAt.getTime()).toBe(clock);

      expect(
        await requestApplicationEmailVerificationCode(client, verifyUser, {
          config: readyConfig,
          now: () => clock + 15_000,
          fetchImpl: fetchMock,
          limiter,
          codeGenerator: () => "777777",
          onWarn: () => {},
        }),
      ).toMatchObject({ ok: false, reason: "cooldown" });

      clock += EMAIL_VERIFICATION_COOLDOWN_MS + 1_000;
    }
    expect(
      await requestApplicationEmailVerificationCode(client, verifyUser, {
        config: readyConfig,
        now: () => clock,
        fetchImpl: fetchMock,
        limiter,
        codeGenerator: () => "666666",
        onWarn: () => {},
      }),
    ).toMatchObject({ ok: false, reason: "rate_limited" });

    // Advancing past hourly window allows sending again
    clock += EMAIL_VERIFICATION_WINDOW_MS + 1_000;
    expect(
      (
        await requestApplicationEmailVerificationCode(client, verifyUser, {
          config: readyConfig,
          now: () => clock,
          fetchImpl: fetchMock,
          limiter,
          codeGenerator: () => "300001",
          onWarn: () => {},
        })
      ).ok,
    ).toBe(true);
  });

  it("blocks enqueue and cancels queued delivery when a previously verified user changes email until re-verified, while keeping legacy default users enabled", async () => {
    const user = await client.user.findUniqueOrThrow({
      where: { id: "u-email-change" },
    });
    const legacy = await client.user.findUniqueOrThrow({
      where: { id: "u-legacy-default" },
    });
    const sent: SentRecord[] = [];
    const fetchMock = makeGasFetch(sent);
    const limiter = createFollowupEmailLimiter({ minIntervalMs: 0 });
    let clock = Date.parse("2026-04-05T02:00:00Z");

    // Verify original email address
    expect(
      (
        await requestApplicationEmailVerificationCode(client, user, {
          config: readyConfig,
          now: () => clock,
          fetchImpl: fetchMock,
          limiter,
          codeGenerator: () => "412345",
          onWarn: () => {},
        })
      ).ok,
    ).toBe(true);
    expect(
      await confirmApplicationEmailVerificationCode(client, user, "412345", {
        now: () => clock + 1_000,
      }),
    ).toEqual({ ok: true });

    // Enqueue job while email matches verified address
    await seedApp({
      id: "app-ec-1",
      userId: user.id,
      petId: "pet-q1",
      status: "IN_REVIEW",
    });
    await seedNotice("n-ec-1", user.id);
    const jBefore = await enqueueApplicationEmailJob(
      client,
      {
        notificationId: "n-ec-1",
        applicationId: "app-ec-1",
        userId: user.id,
        status: "IN_REVIEW",
      },
      clock + 2_000,
    );
    expect(jBefore.queued).toBe(true);

    // Change user's email in DB without re-verifying
    const updatedUser = await client.user.update({
      where: { id: user.id },
      data: { email: "new-addr@care-home.tw" },
    });

    // Settings state treats it as disabled until re-verified
    const stateAfterChange = await getEmailPreferenceState(
      client,
      updatedUser,
      clock + 3_000,
    );
    expect(stateAfterChange.enabled).toBe(false);
    expect(stateAfterChange.verified).toBe(false);
    expect(stateAfterChange.emailChanged).toBe(true);

    // New enqueue is blocked
    await seedNotice("n-ec-2", user.id);
    const jAfter = await enqueueApplicationEmailJob(
      client,
      {
        notificationId: "n-ec-2",
        applicationId: "app-ec-1",
        userId: user.id,
        status: "IN_REVIEW",
      },
      clock + 3_000,
    );
    expect(jAfter).toMatchObject({ queued: false, reason: "user_opted_out" });

    // Previously queued job is cancelled without sending email
    sent.length = 0;
    const summary = await processApplicationEmailQueue(client, {
      config: readyConfig,
      now: () => clock + 3_000,
      fetchImpl: fetchMock,
      limiter,
      onWarn: () => {},
    });
    expect(summary.sent).toBe(0);
    expect(sent).toHaveLength(0);
    const cancelledRow = await client.applicationEmailJob.findUniqueOrThrow({
      where: { notificationId: "n-ec-1" },
    });
    expect(cancelledRow.state).toBe("CANCELLED");
    expect(cancelledRow.lastError).toBe("user_opted_out");

    // Legacy user without preference record continues enqueueing and receiving emails
    await seedApp({
      id: "app-leg-1",
      userId: legacy.id,
      petId: "pet-q2",
      status: "IN_REVIEW",
    });
    await seedNotice("n-leg-1", legacy.id);
    expect(
      (
        await enqueueApplicationEmailJob(
          client,
          {
            notificationId: "n-leg-1",
            applicationId: "app-leg-1",
            userId: legacy.id,
            status: "IN_REVIEW",
          },
          clock + 4_000,
        )
      ).queued,
    ).toBe(true);
    const legSummary = await processApplicationEmailQueue(client, {
      config: readyConfig,
      now: () => clock + 4_000,
      fetchImpl: fetchMock,
      limiter,
      onWarn: () => {},
    });
    expect(legSummary.sent).toBe(1);
    expect(sent[0].to).toBe(legacy.email);

    // Re-verifying the new address restores enqueueing and delivery
    clock += EMAIL_VERIFICATION_COOLDOWN_MS + 5_000;
    expect(
      (
        await requestApplicationEmailVerificationCode(client, updatedUser, {
          config: readyConfig,
          now: () => clock,
          fetchImpl: fetchMock,
          limiter,
          codeGenerator: () => "523456",
          onWarn: () => {},
        })
      ).ok,
    ).toBe(true);
    expect(
      await confirmApplicationEmailVerificationCode(
        client,
        updatedUser,
        "523456",
        { now: () => clock + 1_000 },
      ),
    ).toEqual({ ok: true });

    await seedNotice("n-ec-3", user.id);
    expect(
      (
        await enqueueApplicationEmailJob(
          client,
          {
            notificationId: "n-ec-3",
            applicationId: "app-ec-1",
            userId: user.id,
            status: "IN_REVIEW",
          },
          clock + 2_000,
        )
      ).queued,
    ).toBe(true);
    sent.length = 0;
    const reverifySummary = await processApplicationEmailQueue(client, {
      config: readyConfig,
      now: () => clock + 2_000,
      fetchImpl: fetchMock,
      limiter,
      onWarn: () => {},
    });
    expect(reverifySummary.sent).toBe(1);
    expect(sent[0].to).toBe("new-addr@care-home.tw");
  });
});
