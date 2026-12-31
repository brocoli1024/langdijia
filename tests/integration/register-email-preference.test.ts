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
vi.mock("@/auth", () => ({
  signIn: vi.fn(async () => undefined),
  signOut: vi.fn(async () => undefined),
}));
vi.mock("next-auth", () => ({
  AuthError: class AuthError extends Error {},
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => undefined,
    delete: () => undefined,
  }),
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

import { register } from "../../src/app/auth/actions";
import { shelterTransitionApplication } from "../../src/features/adoption/actions";
import {
  confirmApplicationEmailVerificationCode,
  getEmailPreferenceState,
  requestApplicationEmailVerificationCode,
} from "../../src/server/adoption/email-preference";
import { createFollowupEmailLimiter } from "../../src/server/adoption/followup-email";
import { seal } from "../../src/server/adoption/private-data";

const FAKE_GAS_URL =
  "https://script.google.com/macros/s/AKfycb_regPrefTest_046/exec";
const FAKE_SECRET =
  "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc";
const GOOGLE_ECHO_URL =
  "https://script.googleusercontent.com/macros/echo?user_content_key=reg-token&lib=reg-lib";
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
}

function makeGasFetch(sent: SentRecord[]) {
  return vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input);
    if (url === FAKE_GAS_URL) {
      const env = JSON.parse(String(init?.body)) as { payload: string };
      sent.push(JSON.parse(env.payload) as SentRecord);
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

function makeFormData(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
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
  dir = await mkdtemp(path.join(parent, "test-reg-email-046-"));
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
      id: "sh-reg",
      name: "Reg Shelter",
      city: "Taipei",
      district: "Daan",
      contactEmail: "s@care-home.tw",
      phone: "0000000",
      description: "test",
    },
  });
  await client.pet.create({
    data: {
      id: "pet-reg-1",
      shelterId: "sh-reg",
      name: "花生",
      species: "DOG",
      breed: "Mix",
      breedGroup: "Mix",
      sex: "M",
      ageMonths: 12,
      size: "M",
      coatColors: "[]",
      coatPattern: "solid",
      coatLength: "short",
      energy: 3,
      friendliness: 4,
      trainability: 4,
      grooming: 2,
      independence: 3,
      noise: 2,
      neutered: true,
      vaccinated: true,
      microchipped: true,
      description: "test",
      photoUrls: "[]",
      status: "AVAILABLE",
    },
  });
  await client.user.createMany({
    data: [
      {
        id: "staff-reg",
        role: "SHELTER_STAFF",
        shelterId: "sh-reg",
        email: "staff-reg@care-home.tw",
        name: "Staff",
        passwordHash: "demo",
      },
      {
        id: "existing-no-pref",
        role: "ADOPTER",
        email: "existing@care-home.tw",
        name: "Existing",
        locale: "zh-TW",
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

describe("register default email preference", () => {
  it("creates enabled:false for new members, skips email until OTP verification, sends after enabling, and leaves existing members unchanged", async () => {
    const regForm = makeFormData({
      name: "新會員",
      email: "new-member@care-home.tw",
      password: "SafePassword123!",
      consent: "on",
      age: "1",
      phone: "0912345678",
      city: "台北市",
      district: "大安區",
      people: "1",
      child: "0",
      elder: "0",
      homeType: "0",
      years: "0",
      pets: "無",
    });

    await expect(register(regForm)).rejects.toThrow("NEXT_REDIRECT:/me");

    const newUser = await client.user.findUniqueOrThrow({
      where: { email: "new-member@care-home.tw" },
      include: { applicationEmailPreference: true },
    });
    expect(newUser.applicationEmailPreference).toMatchObject({
      enabled: false,
      verifiedAt: null,
      verifiedEmailHash: null,
    });

    const initialState = await getEmailPreferenceState(client, newUser);
    expect(initialState.enabled).toBe(false);
    expect(initialState.verified).toBe(false);
    expect(initialState.emailChanged).toBe(false);

    // 1. Before verification, status transition keeps in-app notice but does NOT enqueue or send email
    await client.adoptionApplication.create({
      data: {
        id: "app-new-1",
        userId: newUser.id,
        petId: "pet-reg-1",
        status: "SUBMITTED",
        answers: seal({ answers: { name: "新會員" } }),
      },
    });
    const sent: SentRecord[] = [];
    const fetchMock = makeGasFetch(sent);
    vi.stubGlobal("fetch", fetchMock);

    context.actor = { id: "staff-reg", role: "SHELTER_STAFF", shelterId: "sh-reg" };
    await shelterTransitionApplication(
      makeFormData({ id: "app-new-1", to: "IN_REVIEW" }),
    );
    expect(sent).toHaveLength(0);
    expect(
      await client.applicationEmailJob.count({
        where: { applicationId: "app-new-1" },
      }),
    ).toBe(0);
    expect(
      await client.notification.count({ where: { userId: newUser.id } }),
    ).toBe(1);

    // 2. Existing member without preference record still receives emails by default
    await client.adoptionApplication.create({
      data: {
        id: "app-existing-1",
        userId: "existing-no-pref",
        petId: "pet-reg-1",
        status: "SUBMITTED",
        answers: seal({ answers: { name: "Existing" } }),
      },
    });
    await shelterTransitionApplication(
      makeFormData({ id: "app-existing-1", to: "IN_REVIEW" }),
    );
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe("existing@care-home.tw");

    // 3. New member verifies email via OTP and enables alerts -> subsequent status update sends email
    sent.length = 0;
    const nowMs = Date.now();
    expect(
      (
        await requestApplicationEmailVerificationCode(client, newUser, {
          config: readyConfig,
          now: () => nowMs,
          fetchImpl: fetchMock,
          limiter: createFollowupEmailLimiter({ minIntervalMs: 0 }),
          codeGenerator: () => "654321",
          onWarn: () => {},
        })
      ).ok,
    ).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toContain("654321");

    expect(
      await confirmApplicationEmailVerificationCode(client, newUser, "654321", {
        now: () => nowMs + 1_000,
      }),
    ).toEqual({ ok: true });

    sent.length = 0;
    await shelterTransitionApplication(
      makeFormData({ id: "app-new-1", to: "NEED_INFO", note: "請補充照片" }),
    );
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe("new-member@care-home.tw");
    expect(sent[0].subject).toBe("浪抵家｜花生 領養申請待補件");
    expect(sent[0].text).toContain("花生");
    expect(sent[0].text).toContain("「請補件」");
    expect(sent[0].text).toContain("「我的帳戶」→「領養進度」");
    expect(sent[0].text).toContain("「補充資料」");
    expect(sent[0].text).toContain("「送出補件」");
    expect(sent[0].text).toContain("請勿直接回信提供個人資料");
    expect(sent[0].text).not.toContain("請補充照片");
    expect(sent[0].text).not.toMatch(/[:：;；]/);
    expect(sent[0].text).not.toMatch(/https?:\/\//i);
  });
});
