import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { PrismaClient } from "@prisma/client";
import { mkdir, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import path from "node:path";

const context = vi.hoisted(() => ({
  actor: null as { id: string; role: string; shelterId: string | null } | null,
}));

let client: PrismaClient;
let dir: string;
let prevLimiter: unknown;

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
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

import { mail } from "../../src/server/adoption/mail";
import { computeEmailBindingHash } from "../../src/server/adoption/email-preference";
import {
  createFollowupEmailLimiter,
  formatTaipeiDate,
} from "../../src/server/adoption/followup-email";
import { seal } from "../../src/server/adoption/private-data";
import {
  shelterTransitionApplication,
  transitionApplication,
} from "../../src/features/adoption/actions";

const FAKE_GAS_URL =
  "https://script.google.com/macros/s/AKfycb_intAppEmail_041/exec";
const FAKE_SECRET =
  "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const GOOGLE_ECHO_URL =
  "https://script.googleusercontent.com/macros/echo?user_content_key=int-token&lib=int-lib";
const SITE_URL = "https://adopt-shelter.tw";

interface SentGasRecord {
  notificationId: string;
  to: string;
  subject: string;
  text: string;
  html?: string;
}

function makeGasFetch(
  sent: SentGasRecord[],
  options?: { failStatus?: number; bridgeError?: string },
) {
  return vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input);
    if (url === FAKE_GAS_URL) {
      if (options?.failStatus) {
        return new Response("err", { status: options.failStatus });
      }
      const parsedBody = JSON.parse(String(init?.body)) as {
        payload: string;
        signature: string;
      };
      const payload = JSON.parse(parsedBody.payload) as SentGasRecord;
      sent.push(payload);
      return new Response(null, {
        status: 302,
        headers: { Location: GOOGLE_ECHO_URL },
      });
    }
    if (url === GOOGLE_ECHO_URL) {
      if (options?.bridgeError) {
        return new Response(
          JSON.stringify({ ok: false, error: options.bridgeError }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      const latest = sent[sent.length - 1];
      return new Response(
        JSON.stringify({ ok: true, id: latest?.notificationId ?? "ok" }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  });
}

async function createPet(id: string, shelterId: string, name: string) {
  await client.pet.create({
    data: {
      id,
      shelterId,
      name,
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
      description: "Demo",
      photoUrls: "[]",
      status: "AVAILABLE",
    },
  });
}

beforeAll(async () => {
  const holder = globalThis as typeof globalThis & {
    __langdijiaFollowupEmailLimiter?: unknown;
  };
  prevLimiter = holder.__langdijiaFollowupEmailLimiter;
  holder.__langdijiaFollowupEmailLimiter = createFollowupEmailLimiter({
    minIntervalMs: 0,
  });

  const parent = path.resolve(".data");
  await mkdir(parent, { recursive: true });
  dir = await mkdtemp(path.join(parent, "test-app-email-"));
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

  for (const id of ["sh-a", "sh-b"]) {
    await client.shelter.create({
      data: {
        id,
        name: id,
        city: "Demo",
        district: "Demo",
        contactEmail: "s@care-home.tw",
        phone: "0000000",
        description: "demo",
      },
    });
  }

  await client.user.createMany({
    data: [
      {
        id: "staff-a",
        role: "SHELTER_STAFF",
        shelterId: "sh-a",
        email: "staff-a@care-home.tw",
        name: "Staff A",
        passwordHash: "demo",
      },
      {
        id: "staff-b",
        role: "SHELTER_STAFF",
        shelterId: "sh-b",
        email: "staff-b@care-home.tw",
        name: "Staff B",
        passwordHash: "demo",
      },
      {
        id: "adopter-zh",
        role: "ADOPTER",
        email: "adopter-zh@care-home.tw",
        locale: "zh-TW",
        name: "Adopter ZH",
        passwordHash: "demo",
      },
      {
        id: "adopter-en",
        role: "ADOPTER",
        email: "adopter-en@care-home.tw",
        locale: "en",
        name: "Adopter EN",
        passwordHash: "demo",
      },
      {
        id: "other-adopter",
        role: "ADOPTER",
        email: "other@care-home.tw",
        locale: "zh-TW",
        name: "Other",
        passwordHash: "demo",
      },
      {
        id: "rehomer",
        role: "ADOPTER",
        email: "rehomer@care-home.tw",
        locale: "zh-TW",
        name: "Rehomer",
        passwordHash: "demo",
      },
      {
        id: "demo-adopter",
        role: "ADOPTER",
        email: "demo-real@care-home.tw",
        isDemo: true,
        locale: "zh-TW",
        name: "Demo",
        passwordHash: "demo",
      },
      {
        id: "suspended-adopter",
        role: "ADOPTER",
        email: "suspended@care-home.tw",
        suspendedAt: new Date("2026-01-01T00:00:00Z"),
        locale: "zh-TW",
        name: "Suspended",
        passwordHash: "demo",
      },
      {
        id: "example-adopter",
        role: "ADOPTER",
        email: "user@example.com",
        locale: "zh-TW",
        name: "Example",
        passwordHash: "demo",
      },
    ],
  });
});

beforeEach(() => {
  vi.stubEnv("PAW_DATA_DIR", path.join(dir, "data"));
  vi.stubEnv("GAS_WEB_APP_URL", FAKE_GAS_URL);
  vi.stubEnv("GAS_SHARED_SECRET", FAKE_SECRET);
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", SITE_URL);
});

afterEach(() => {
  context.actor = null;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

afterAll(async () => {
  const holder = globalThis as typeof globalThis & {
    __langdijiaFollowupEmailLimiter?: unknown;
  };
  holder.__langdijiaFollowupEmailLimiter = prevLimiter;
  await client.$disconnect();
  await rm(dir, { recursive: true, force: true });
});

function transitionForm(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

describe("application status email end-to-end integration", () => {
  it("delivers all five shelter review transitions to the applicant only, preserves privacy, and ignores owner supplement/other applicants", async () => {
    await createPet("pet-1", "sh-a", "橘子");
    const app1 = await client.adoptionApplication.create({
      data: {
        id: "app-1",
        userId: "adopter-zh",
        petId: "pet-1",
        status: "SUBMITTED",
        submittedAt: new Date("2026-03-01T17:30:00Z"),
        answers: seal({ answers: { name: "私密姓名", phone: "0912345678" } }),
      },
    });
    const app1TaipeiDate = formatTaipeiDate(app1.submittedAt!);
    expect(app1TaipeiDate).toBe("2026-03-02");
    await client.adoptionApplication.create({
      data: {
        id: "app-other",
        userId: "other-adopter",
        petId: "pet-1",
        status: "IN_REVIEW",
        answers: seal({ answers: { name: "其他人" } }),
      },
    });

    const sent: SentGasRecord[] = [];
    const fetchMock = makeGasFetch(sent);
    vi.stubGlobal("fetch", fetchMock);

    // 1. SUBMITTED -> IN_REVIEW (staff)
    context.actor = { id: "staff-a", role: "SHELTER_STAFF", shelterId: "sh-a" };
    await shelterTransitionApplication(
      transitionForm({ id: "app-1", to: "IN_REVIEW", note: "內部備註不可外洩" }),
    );
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe("adopter-zh@care-home.tw");
    expect(sent[0].subject).toBe("浪抵家｜橘子 領養申請已開始審核");
    expect(sent[0].subject).not.toContain("內部備註不可外洩");
    expect(sent[0].text).toContain("橘子");
    expect(sent[0].text).toContain("「我的帳戶」→「領養進度」");
    expect(sent[0].text).not.toContain("內部備註不可外洩");
    expect(sent[0].text).not.toContain("0912345678");
    expect(sent[0].text).not.toContain(SITE_URL);
    expect(sent[0].text).not.toMatch(/https?:\/\//i);
    expect(sent[0].html).toBeUndefined();

    // 2. IN_REVIEW -> NEED_INFO (staff, urgent: immediate, never blocked by IN_REVIEW)
    await shelterTransitionApplication(
      transitionForm({ id: "app-1", to: "NEED_INFO", note: "私密補件說明ABC" }),
    );
    expect(sent).toHaveLength(2);
    expect(sent[1].subject).toBe("浪抵家｜橘子 領養申請待補件");
    expect(sent[1].subject).not.toContain("私密補件說明ABC");
    expect(sent[1].text).toContain(
      `您於 ${app1TaipeiDate} 送出的 橘子 領養申請目前為「請補件」。`,
    );
    expect(sent[1].text).toContain(
      "請到浪抵家的「我的帳戶」→「領養進度」查看送養方的說明。在「補充資料」欄填寫回覆後，按「送出補件」。",
    );
    expect(sent[1].text).toContain(
      "為保護您的隱私，請勿直接回信提供個人資料。",
    );
    expect(sent[1].text).not.toContain("私密補件說明ABC");
    expect(sent[1].text).not.toMatch(/[:：;；]/);
    expect(sent[1].text).not.toContain(SITE_URL);
    expect(sent[1].text).not.toMatch(/https?:\/\//i);
    expect(sent[1].html).toBeUndefined();

    // 3. Owner supplement NEED_INFO -> IN_REVIEW (MUST NOT email via GAS)
    context.actor = { id: "adopter-zh", role: "ADOPTER", shelterId: null };
    await transitionApplication(
      transitionForm({ id: "app-1", to: "IN_REVIEW", note: "補件內容XYZ" }),
    );
    expect(sent).toHaveLength(2);

    // 4. IN_REVIEW -> HOME_VISIT (staff, second normal email within 10 min -> queued, NOT immediately sent)
    context.actor = { id: "staff-a", role: "SHELTER_STAFF", shelterId: "sh-a" };
    await shelterTransitionApplication(
      transitionForm({ id: "app-1", to: "HOME_VISIT", note: "私密家訪備註" }),
    );
    expect(sent).toHaveLength(2);
    const queuedHomeVisit = await client.applicationEmailJob.findFirstOrThrow({
      where: { applicationId: "app-1", status: "HOME_VISIT" },
    });
    expect(queuedHomeVisit.state).toBe("QUEUED");
    expect(queuedHomeVisit.priority).toBe(0);

    // 5. HOME_VISIT -> APPROVED (staff, urgent: immediate even while HOME_VISIT is queued; stale HOME_VISIT remains non-blocking)
    await shelterTransitionApplication(
      transitionForm({ id: "app-1", to: "APPROVED", note: "私密核准備註" }),
    );
    expect(sent).toHaveLength(3);
    expect(sent[2].to).toBe("adopter-zh@care-home.tw");
    expect(sent[2].subject).toBe("浪抵家｜橘子 領養申請已核准");
    expect(sent[2].subject).not.toContain("私密核准備註");
    expect(sent[2].text).toContain("核准尚未代表領養流程完成");
    expect(sent[2].text).toContain("交接時間與方式仍需與送養方共同安排");
    expect(sent[2].text).not.toContain("私密核准備註");
    expect(sent[2].text).not.toContain(SITE_URL);
    expect(sent[2].html).toBeUndefined();

    const otherNotices = await client.notification.count({
      where: { userId: "other-adopter" },
    });
    expect(otherNotices).toBe(1);
    expect(sent.some((m) => m.to === "other@care-home.tw")).toBe(false);

    // AuditLog email claim rows stay in EmailDelivery namespace and do not pollute application history
    const appHistoryCount = await client.auditLog.count({
      where: { entity: "application", entityId: "app-1" },
    });
    expect(appHistoryCount).toBe(5);
    const claimRows = await client.auditLog.findMany({
      where: { entity: "EmailDelivery" },
    });
    expect(claimRows).toHaveLength(3);
    for (const row of claimRows) {
      expect(row.action).toBe("SENT");
      expect(row.actorId).toBeNull();
      expect(row.meta).toBe("{}");
    }

    // 6. Separate English application rejected
    await createPet("pet-rej", "sh-a", "Mochi");
    await client.adoptionApplication.create({
      data: {
        id: "app-rej",
        userId: "adopter-en",
        petId: "pet-rej",
        status: "HOME_VISIT",
        answers: seal({ answers: { name: "En User" } }),
      },
    });
    await shelterTransitionApplication(
      transitionForm({
        id: "app-rej",
        to: "REJECTED",
        reason: "ENVIRONMENT",
        note: "Secret rejection reason",
      }),
    );
    expect(sent).toHaveLength(4);
    expect(sent[3].to).toBe("adopter-en@care-home.tw");
    expect(sent[3].subject).toBe(
      "LangDiJia | Mochi adoption application not approved",
    );
    expect(sent[3].subject).not.toContain("Secret rejection reason");
    expect(sent[3].text).toContain("Mochi");
    expect(sent[3].text).toContain("My account → Applications");
    expect(sent[3].text).not.toContain("Secret rejection reason");
    expect(sent[3].text).not.toContain("ENVIRONMENT");
    expect(sent[3].text).not.toContain(SITE_URL);
    expect(sent[3].html).toBeUndefined();

    // Real GAS path writes no outbox files for the applicant's sent notifications
    const outboxFiles = await readdir(path.join(dir, "data", "outbox")).catch(
      () => [] as string[],
    );
    for (const n of sent) {
      expect(outboxFiles).not.toContain(`${n.notificationId}.json`);
    }
  });

  it("supports member rehomer review, blocks stale re-request after supplement, and sends a new round on fresh version", async () => {
    await createPet("pet-rehome", "sh-a", "布丁");
    await client.rehome.create({
      data: {
        id: "rh-1",
        ownerId: "rehomer",
        petId: "pet-rehome",
        status: "PUBLISHED",
        encrypted: seal({}),
      },
    });
    const app = await client.adoptionApplication.create({
      data: {
        id: "app-rh",
        userId: "adopter-zh",
        petId: "pet-rehome",
        status: "IN_REVIEW",
        answers: seal({ answers: { name: "申請人" } }),
      },
    });

    const sent: SentGasRecord[] = [];
    vi.stubGlobal("fetch", makeGasFetch(sent));

    // Round 1 NEED_INFO by rehomer
    context.actor = { id: "rehomer", role: "ADOPTER", shelterId: null };
    await transitionApplication(
      transitionForm({
        id: "app-rh",
        to: "NEED_INFO",
        note: "First request",
        expectedStatus: app.status,
        expectedUpdatedAt: app.updatedAt.toISOString(),
      }),
    );
    expect(sent).toHaveLength(1);
    const firstId = sent[0].notificationId;
    expect(sent[0].subject).toBe("浪抵家｜布丁 領養申請待補件");
    expect(sent[0].text).toContain(
      "您送出的 布丁 領養申請目前為「請補件」。",
    );
    expect(sent[0].text).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(sent[0].text).not.toContain("First request");
    expect(sent[0].html).toBeUndefined();

    // Adopter supplements back to IN_REVIEW (no email)
    context.actor = { id: "adopter-zh", role: "ADOPTER", shelterId: null };
    await transitionApplication(
      transitionForm({ id: "app-rh", to: "IN_REVIEW", note: "Supplement 1" }),
    );
    expect(sent).toHaveLength(1);

    // Stale tab submits NEED_INFO again with OLD updatedAt -> blocked
    context.actor = { id: "rehomer", role: "ADOPTER", shelterId: null };
    await transitionApplication(
      transitionForm({
        id: "app-rh",
        to: "NEED_INFO",
        note: "Stale request",
        expectedStatus: "IN_REVIEW",
        expectedUpdatedAt: app.updatedAt.toISOString(),
      }),
    );
    expect(sent).toHaveLength(1);

    // Fresh reload gets latest updatedAt -> legitimate round 2 sends new email with new notificationId
    const fresh = await client.adoptionApplication.findUniqueOrThrow({
      where: { id: "app-rh" },
    });
    await transitionApplication(
      transitionForm({
        id: "app-rh",
        to: "NEED_INFO",
        note: "Second real request",
        expectedStatus: fresh.status,
        expectedUpdatedAt: fresh.updatedAt.toISOString(),
      }),
    );
    expect(sent).toHaveLength(2);
    expect(sent[1].notificationId).not.toBe(firstId);
    expect(sent[1].subject).toBe("浪抵家｜布丁 領養申請待補件");
    expect(sent[1].text).not.toContain("Second real request");
  });

  it("delivers English NEED_INFO email with aligned in-app labels, real Taipei date, no reviewer note, and pure plain text by default", async () => {
    await client.applicationEmailPreference.deleteMany({
      where: { userId: "adopter-en" },
    });
    await createPet("pet-en-info", "sh-a", "Mochi");
    const app = await client.adoptionApplication.create({
      data: {
        id: "app-en-info",
        userId: "adopter-en",
        petId: "pet-en-info",
        status: "IN_REVIEW",
        submittedAt: new Date("2026-03-01T17:30:00Z"),
        answers: seal({ answers: { name: "En Applicant" } }),
      },
    });
    const expectedDate = formatTaipeiDate(app.submittedAt!);
    expect(expectedDate).toBe("2026-03-02");

    const sent: SentGasRecord[] = [];
    vi.stubGlobal("fetch", makeGasFetch(sent));

    context.actor = { id: "staff-a", role: "SHELTER_STAFF", shelterId: "sh-a" };
    await shelterTransitionApplication(
      transitionForm({
        id: "app-en-info",
        to: "NEED_INFO",
        note: "Confidential photo note XYZ",
      }),
    );

    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe("adopter-en@care-home.tw");
    expect(sent[0].subject).toBe(
      "LangDiJia | Mochi adoption application information requested",
    );
    expect(sent[0].text).toContain(
      "Your adoption application for Mochi, submitted on 2026-03-02, is now marked as Information requested.",
    );
    expect(sent[0].text).toContain(
      "Open My account → Applications in LangDiJia to view the rehoming party's note. Enter your reply in the Additional information field, then select Send information.",
    );
    expect(sent[0].text).toContain(
      "For your privacy, please do not reply to this email with personal information.",
    );
    expect(sent[0].text).not.toContain("Confidential photo note XYZ");
    expect(sent[0].text).not.toMatch(/[:：;；]/);
    expect(sent[0].text).not.toContain(SITE_URL);
    expect(sent[0].text).not.toMatch(/https?:\/\//i);
    expect(sent[0].html).toBeUndefined();
  });

  it("deduplicates concurrent and sequential mail.deliver calls for the same notificationId via DB claim", async () => {
    await client.applicationEmailPreference.deleteMany({
      where: { userId: "adopter-zh" },
    });
    const notice = await client.notification.create({
      data: {
        userId: "adopter-zh",
        title: "領養進度 · Application update",
        message: "測試 · IN_REVIEW",
      },
    });
    const sent: SentGasRecord[] = [];
    const fetchMock = makeGasFetch(sent);
    vi.stubGlobal("fetch", fetchMock);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const ctx = {
      kind: "application_status" as const,
      status: "IN_REVIEW" as const,
      petName: "米苔目",
    };

    await Promise.all([
      mail.deliver(notice.id, ctx),
      mail.deliver(notice.id, ctx),
    ]);
    await mail.deliver(notice.id, ctx);

    expect(sent).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2); // 1 POST + 1 redirect GET
    const claim = await client.auditLog.findUniqueOrThrow({
      where: { id: `email_claim:application_status:${notice.id}` },
    });
    expect(claim.action).toBe("SENT");
    expect(warnSpy.mock.calls.some((c) => String(c[0]).includes("already_claimed"))).toBe(true);
  });

  it("keeps transition and in-app notification on GAS failure, marks claim UNCONFIRMED, and does not blindly resend", async () => {
    await createPet("pet-fail", "sh-a", "奶酪");
    await client.adoptionApplication.create({
      data: {
        id: "app-fail",
        userId: "adopter-zh",
        petId: "pet-fail",
        status: "SUBMITTED",
        answers: seal({ answers: { name: "申請人" } }),
      },
    });
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchMock = makeGasFetch([], { failStatus: 502 });
    vi.stubGlobal("fetch", fetchMock);

    // Clear prior normal cooldown so this test exercises the GAS failure claim path directly
    await client.applicationEmailPreference.deleteMany({
      where: { userId: "adopter-zh" },
    });

    context.actor = { id: "staff-a", role: "SHELTER_STAFF", shelterId: "sh-a" };
    await shelterTransitionApplication(
      transitionForm({ id: "app-fail", to: "IN_REVIEW" }),
    );

    const updated = await client.adoptionApplication.findUniqueOrThrow({
      where: { id: "app-fail" },
    });
    expect(updated.status).toBe("IN_REVIEW");
    const notice = await client.notification.findFirstOrThrow({
      where: { userId: "adopter-zh", message: { contains: "奶酪" } },
    });
    const claim = await client.auditLog.findUniqueOrThrow({
      where: { id: `email_claim:application_status:${notice.id}` },
    });
    expect(claim.action).toBe("UNCONFIRMED");

    // Repeated call must NOT blindly resend
    fetchMock.mockClear();
    await mail.deliver(notice.id, {
      kind: "application_status",
      status: "IN_REVIEW",
      petName: "奶酪",
    });
    expect(fetchMock).not.toHaveBeenCalled();

    const warningsText = warnSpy.mock.calls.map((c) => String(c[0])).join("\n");
    expect(warningsText).not.toContain(FAKE_SECRET);
    expect(warningsText).not.toContain("adopter-zh@care-home.tw");
  });

  it("handles unauthorized transitions, withdraw, unconfigured outbox, and ineligible recipients", async () => {
    const fetchMock = makeGasFetch([]);
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "warn").mockImplementation(() => {});

    await createPet("pet-auth", "sh-a", "茶碗蒸");
    await client.adoptionApplication.create({
      data: {
        id: "app-auth",
        userId: "adopter-zh",
        petId: "pet-auth",
        status: "SUBMITTED",
        answers: seal({ answers: { name: "User" } }),
      },
    });

    // Cross-shelter unauthorized attempt
    context.actor = { id: "staff-b", role: "SHELTER_STAFF", shelterId: "sh-b" };
    await expect(
      shelterTransitionApplication(
        transitionForm({ id: "app-auth", to: "IN_REVIEW" }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT:/shelter/applications?notice=application-forbidden");
    expect(fetchMock).not.toHaveBeenCalled();

    // Owner withdraw must NOT trigger real email
    context.actor = { id: "adopter-zh", role: "ADOPTER", shelterId: null };
    await transitionApplication(
      transitionForm({ id: "app-auth", to: "WITHDRAWN" }),
    );
    expect(fetchMock).not.toHaveBeenCalled();

    // Ineligible recipients (demo, suspended, example.com) keep in-app notice and skip GAS without claiming
    for (const userId of [
      "demo-adopter",
      "suspended-adopter",
      "example-adopter",
    ]) {
      const n = await client.notification.create({
        data: { userId, title: "t", message: "m" },
      });
      await mail.deliver(n.id, {
        kind: "application_status",
        status: "IN_REVIEW",
        petName: "測試",
      });
      expect(
        await client.auditLog.findUnique({
          where: { id: `email_claim:application_status:${n.id}` },
        }),
      ).toBeNull();
    }
    expect(fetchMock).not.toHaveBeenCalled();

    // Unconfigured GAS falls back to outbox
    vi.stubEnv("GAS_WEB_APP_URL", "");
    vi.stubEnv("GAS_SHARED_SECRET", "");
    const outboxNotice = await client.notification.create({
      data: { userId: "adopter-zh", title: "領養進度", message: "outbox check" },
    });
    await mail.deliver(outboxNotice.id, {
      kind: "application_status",
      status: "IN_REVIEW",
      petName: "測試",
    });
    const outboxCopy = JSON.parse(
      await readFile(
        path.join(dir, "data", "outbox", `${outboxNotice.id}.json`),
        "utf8",
      ),
    ) as { to: string };
    expect(outboxCopy.to).toBe("adopter-zh@care-home.tw");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("skips enqueue in shelterTransitionApplication and direct mail.deliver when a previously verified user changed email", async () => {
    const changed = await client.user.create({
      data: {
        id: "adopter-changed",
        role: "ADOPTER",
        email: "updated@care-home.tw",
        locale: "zh-TW",
        name: "Changed User",
        passwordHash: "demo",
        applicationEmailPreference: {
          create: {
            enabled: true,
            verifiedAt: new Date("2026-04-01T00:00:00Z"),
            verifiedEmailHash: computeEmailBindingHash(
              "adopter-changed",
              "previous@care-home.tw",
            ),
          },
        },
      },
    });
    await createPet("pet-changed", "sh-a", "米糕");
    await client.adoptionApplication.create({
      data: {
        id: "app-changed",
        userId: changed.id,
        petId: "pet-changed",
        status: "SUBMITTED",
        answers: seal({ answers: { name: "Changed User" } }),
      },
    });

    const sent: SentGasRecord[] = [];
    const fetchMock = makeGasFetch(sent);
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "warn").mockImplementation(() => {});

    // Staff transition must keep in-app notice but NOT enqueue or email
    context.actor = { id: "staff-a", role: "SHELTER_STAFF", shelterId: "sh-a" };
    await shelterTransitionApplication(
      transitionForm({ id: "app-changed", to: "IN_REVIEW" }),
    );
    expect(sent).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(
      await client.applicationEmailJob.count({
        where: { applicationId: "app-changed" },
      }),
    ).toBe(0);
    expect(
      await client.notification.count({
        where: { userId: changed.id },
      }),
    ).toBe(1);

    // Direct mail.deliver (no applicationId) must also skip without claiming
    const directNotice = await client.notification.create({
      data: { userId: changed.id, title: "t", message: "direct check" },
    });
    await mail.deliver(directNotice.id, {
      kind: "application_status",
      status: "APPROVED",
      petName: "米糕",
    });
    expect(sent).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(
      await client.auditLog.findUnique({
        where: { id: `email_claim:application_status:${directNotice.id}` },
      }),
    ).toBeNull();
  });

  it("delivers all five statuses with natural pet names, hides internal IDs and notes, matches in-app notices, routes to exact recipients, and deduplicates", async () => {
    const cases = [
      {
        status: "IN_REVIEW" as const,
        from: "SUBMITTED" as const,
        petId: "pet-natural-in-review",
        appId: "app-natural-in-review",
        userId: "adopter-natural-1",
        displayName: "林小明",
        email: "lin.xiaoming@care-home.tw",
        petName: "小花",
        note: "內部審核備註一不可外洩",
        expectedSubject: "浪抵家｜小花 領養申請已開始審核",
        expectedSnippet: "目前進度為「審核中」",
      },
      {
        status: "NEED_INFO" as const,
        from: "IN_REVIEW" as const,
        petId: "pet-natural-need-info",
        appId: "app-natural-need-info",
        userId: "adopter-natural-2",
        displayName: "陳美華",
        email: "chen.meihua@care-home.tw",
        petName: "布丁",
        note: "內部補件備註二不可外洩",
        expectedSubject: "浪抵家｜布丁 領養申請待補件",
        expectedSnippet: "「補充資料」",
      },
      {
        status: "HOME_VISIT" as const,
        from: "IN_REVIEW" as const,
        petId: "pet-natural-home-visit",
        appId: "app-natural-home-visit",
        userId: "adopter-natural-3",
        displayName: "王志豪",
        email: "wang.zhihao@care-home.tw",
        petName: "橘子",
        note: "內部家訪備註三不可外洩",
        expectedSubject: "浪抵家｜橘子 領養申請進入家訪階段",
        expectedSnippet: "已進入「家訪」階段",
      },
      {
        status: "APPROVED" as const,
        from: "HOME_VISIT" as const,
        petId: "pet-natural-approved",
        appId: "app-natural-approved",
        userId: "adopter-natural-4",
        displayName: "吳雅婷",
        email: "wu.yating@care-home.tw",
        petName: "奶茶",
        note: "內部核准備註四不可外洩",
        expectedSubject: "浪抵家｜奶茶 領養申請已核准",
        expectedSnippet: "核准尚未代表領養流程完成",
      },
      {
        status: "REJECTED" as const,
        from: "HOME_VISIT" as const,
        petId: "pet-natural-rejected",
        appId: "app-natural-rejected",
        userId: "adopter-natural-5",
        displayName: "張建明",
        email: "zhang.jianming@care-home.tw",
        petName: "黑糖",
        note: "內部未通過備註五不可外洩",
        expectedSubject: "浪抵家｜黑糖 領養申請未通過",
        expectedSnippet: "本次「未通過」審核",
      },
    ];

    const sent: SentGasRecord[] = [];
    const fetchMock = makeGasFetch(sent);
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "warn").mockImplementation(() => {});

    for (const c of cases) {
      await client.user.create({
        data: {
          id: c.userId,
          role: "ADOPTER",
          email: c.email,
          locale: "zh-TW",
          name: c.displayName,
          passwordHash: "demo",
        },
      });
      await createPet(c.petId, "sh-a", c.petName);
      await client.adoptionApplication.create({
        data: {
          id: c.appId,
          userId: c.userId,
          petId: c.petId,
          status: c.from,
          submittedAt: new Date("2026-05-01T17:30:00Z"),
          answers: seal({ answers: { name: "私密申請人", phone: "0988777666" } }),
        },
      });
    }

    context.actor = { id: "staff-a", role: "SHELTER_STAFF", shelterId: "sh-a" };

    for (const [index, c] of cases.entries()) {
      await shelterTransitionApplication(
        transitionForm({
          id: c.appId,
          to: c.status,
          ...(c.status === "REJECTED" ? { reason: "ENVIRONMENT" } : {}),
          note: c.note,
        }),
      );

      expect(sent).toHaveLength(index + 1);
      const delivered = sent[index];
      expect(delivered.to).toBe(c.email);
      expect(delivered.subject).toBe(c.expectedSubject);
      expect(delivered.text).toContain(c.petName);
      expect(delivered.text).toContain(c.expectedSnippet);
      expect(delivered.text).toContain("「我的帳戶」→「領養進度」");
      expect(delivered.html).toBeUndefined();

      for (const secret of [
        c.appId,
        c.petId,
        c.userId,
        "sh-a",
        delivered.notificationId,
        c.note,
        "0988777666",
        "ENVIRONMENT",
        SITE_URL,
      ]) {
        expect(delivered.subject).not.toContain(secret);
        expect(delivered.text).not.toContain(secret);
      }

      const inAppNotices = await client.notification.findMany({
        where: { userId: c.userId },
      });
      expect(inAppNotices).toHaveLength(1);
      expect(inAppNotices[0].id).toBe(delivered.notificationId);
      expect(inAppNotices[0].title).toBe("領養進度 · Application update");
      expect(inAppNotices[0].message).toBe(`${c.petName} · ${c.status}`);

      const claim = await client.auditLog.findUniqueOrThrow({
        where: { id: `email_claim:application_status:${inAppNotices[0].id}` },
      });
      expect(claim.action).toBe("SENT");

      // Repeated concurrent and sequential deliveries must not send duplicates
      await Promise.all([
        mail.deliver(inAppNotices[0].id, {
          kind: "application_status",
          status: c.status,
          petName: c.petName,
          applicationId: c.appId,
        }),
        mail.deliver(inAppNotices[0].id, {
          kind: "application_status",
          status: c.status,
          petName: c.petName,
          applicationId: c.appId,
        }),
      ]);
      expect(sent).toHaveLength(index + 1);
    }

    for (const c of cases) {
      expect(sent.filter((m) => m.to === c.email)).toHaveLength(1);
    }
  });
});
