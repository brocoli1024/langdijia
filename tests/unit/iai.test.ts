import { describe, expect, it, vi } from "vitest";
import { rankPets, type Candidate } from "../../src/lib/matching/engine";
import {
  IAI_ENDPOINT,
  IAI_MODEL,
  IAI_TIMEOUT_MS,
  IaiProviderError,
  createIaiProvider,
  iaiMatchPrompt,
  isIaiMatchEnabled,
  parseJsonWithFence,
  type IaiCallMeta,
  type IaiErrorCategory,
} from "../../src/server/ai/iai";
import {
  configuredMatchProvider,
  configuredProvider,
  explainMatches,
} from "../../src/server/ai/matching";
import { omniMatchPrompt } from "../../src/server/ai/prompts/omni";
import { runIaiLiveCheck } from "../../scripts/test-iai-match";

const FAKE_KEY = "sk-demo-never-leak-123456";

const baseline: Candidate = {
  id: "pet-a",
  status: "AVAILABLE",
  species: "CAT",
  size: "S",
  breed: "Mix",
  coatColors: "[]",
  energy: 2,
  independence: 4,
  noise: 1,
  friendliness: 4,
  grooming: 2,
  trainability: 4,
  specialNeeds: false,
};

const pets: Candidate[] = [
  baseline,
  { ...baseline, id: "pet-b", species: "DOG", energy: 3, grooming: 3 },
];

function validOmniPayload(count: number) {
  return {
    overallSummary:
      "前段候選符合日常作息與空間條件，建議依序見面互動；最終領養結果由收容所人員裁定。",
    speciesAdvice:
      "貓與狗皆有機會配合你的作息，見面時建議向收容所確認發聲習慣與照護細節。",
    pets: Array.from({ length: count }, (_, idx) => ({
      id: `P${idx + 1}`,
      reason: `第 ${idx + 1} 隻候選的活動與獨立特徵與你的每日在家時數和陪玩條件對應。`,
      tip: `第 ${idx + 1} 隻候選第一週可先依其節奏安排固定休息區與階段式互動 ${idx + 1}。`,
    })),
  };
}

function mockJsonResponse(
  body: unknown,
  init: { status?: number; headers?: Record<string, string> } = {},
): Response {
  return new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers: {
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
}

describe("isIaiMatchEnabled & configuredMatchProvider", () => {
  it("enables Furen-omni only when NODE_ENV=development and IAI_API_KEY is non-empty", () => {
    expect(IAI_MODEL).toBe("Furen-omni");
    expect(
      isIaiMatchEnabled({ NODE_ENV: "development", IAI_API_KEY: FAKE_KEY }),
    ).toBe(true);
    expect(
      isIaiMatchEnabled({ NODE_ENV: "development", IAI_API_KEY: "   " }),
    ).toBe(false);
    expect(
      isIaiMatchEnabled({ NODE_ENV: "production", IAI_API_KEY: FAKE_KEY }),
    ).toBe(false);
    expect(
      isIaiMatchEnabled({ NODE_ENV: "test", IAI_API_KEY: FAKE_KEY }),
    ).toBe(false);
    expect(isIaiMatchEnabled({ IAI_API_KEY: FAKE_KEY })).toBe(false);
  });

  it("prioritizes Furen-omni in development and preserves rules/llm otherwise", () => {
    const devSelected = configuredMatchProvider({
      NODE_ENV: "development",
      IAI_API_KEY: `  ${FAKE_KEY}  `,
      AI_PROVIDER: "llm",
      AI_ENDPOINT: "https://other.example/v1/chat/completions",
      AI_API_KEY: "other-key",
      AI_MODEL: "other-model",
    });
    expect(devSelected?.model).toBe("Furen-omni");
    expect(devSelected?.provider.mode).toBe("omni");

    const prodWithLlm = configuredMatchProvider({
      NODE_ENV: "production",
      IAI_API_KEY: FAKE_KEY,
      AI_PROVIDER: "llm",
      AI_ENDPOINT: "https://other.example/v1/chat/completions",
      AI_API_KEY: "other-key",
      AI_MODEL: "other-model",
    });
    expect(prodWithLlm?.model).toBe("other-model");
    expect(prodWithLlm?.provider.mode).toBeUndefined();

    const prodRules = configuredMatchProvider({
      NODE_ENV: "production",
      IAI_API_KEY: FAKE_KEY,
      AI_PROVIDER: "rules",
    });
    expect(prodRules).toBeUndefined();

    const testMode = configuredMatchProvider({
      NODE_ENV: "test",
      IAI_API_KEY: FAKE_KEY,
    });
    expect(testMode).toBeUndefined();

    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("IAI_API_KEY", FAKE_KEY);
    vi.stubEnv("AI_PROVIDER", "rules");
    try {
      expect(configuredProvider()).toBeUndefined();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("enables Furen-omni in production for all valid user IDs regardless of legacy IAI_MATCH_USER_IDS", () => {
    const prodNoList = {
      NODE_ENV: "production",
      IAI_API_KEY: ` ${FAKE_KEY} `,
    };

    expect(isIaiMatchEnabled(prodNoList, "user-a")).toBe(true);
    expect(isIaiMatchEnabled(prodNoList, "User-B")).toBe(true);
    expect(isIaiMatchEnabled(prodNoList, "any-member-123")).toBe(true);
    expect(isIaiMatchEnabled(prodNoList, "prefix-1")).toBe(true);
    expect(isIaiMatchEnabled(prodNoList, "q-1")).toBe(true);
    expect(isIaiMatchEnabled(prodNoList)).toBe(false);
    expect(isIaiMatchEnabled(prodNoList, "")).toBe(false);
    expect(isIaiMatchEnabled(prodNoList, "   ")).toBe(false);
    expect(isIaiMatchEnabled(prodNoList, " user-a ")).toBe(false);
    expect(isIaiMatchEnabled(prodNoList, "*")).toBe(false);
    expect(isIaiMatchEnabled(prodNoList, "prefix-*")).toBe(false);
    expect(isIaiMatchEnabled(prodNoList, "q-?")).toBe(false);

    const prodWithLegacyList = {
      NODE_ENV: "production",
      IAI_API_KEY: ` ${FAKE_KEY} `,
      IAI_MATCH_USER_IDS: "listed-user",
    };

    expect(isIaiMatchEnabled(prodWithLegacyList, "listed-user")).toBe(true);
    expect(isIaiMatchEnabled(prodWithLegacyList, "outside-user")).toBe(true);
    expect(isIaiMatchEnabled(prodWithLegacyList)).toBe(false);
    expect(isIaiMatchEnabled(prodWithLegacyList, "")).toBe(false);
    expect(isIaiMatchEnabled(prodWithLegacyList, "   ")).toBe(false);
    expect(isIaiMatchEnabled(prodWithLegacyList, " outside-user ")).toBe(false);
    expect(isIaiMatchEnabled(prodWithLegacyList, "*")).toBe(false);
    expect(isIaiMatchEnabled(prodWithLegacyList, "prefix-*")).toBe(false);
    expect(isIaiMatchEnabled(prodWithLegacyList, "q-?")).toBe(false);

    expect(
      isIaiMatchEnabled(
        {
          NODE_ENV: "production",
          IAI_API_KEY: FAKE_KEY,
          IAI_MATCH_USER_IDS: " , , ",
        },
        "user-a",
      ),
    ).toBe(true);
    expect(
      isIaiMatchEnabled(
        {
          NODE_ENV: "production",
          IAI_API_KEY: FAKE_KEY,
          IAI_MATCH_USER_IDS: "*",
        },
        "user-a",
      ),
    ).toBe(true);
    expect(
      isIaiMatchEnabled(
        {
          NODE_ENV: "production",
          IAI_API_KEY: "   ",
          IAI_MATCH_USER_IDS: "user-a",
        },
        "user-a",
      ),
    ).toBe(false);
    expect(
      isIaiMatchEnabled(
        {
          NODE_ENV: "test",
          IAI_API_KEY: FAKE_KEY,
          IAI_MATCH_USER_IDS: "user-a",
        },
        "user-a",
      ),
    ).toBe(false);
    expect(
      isIaiMatchEnabled(
        { IAI_API_KEY: FAKE_KEY, IAI_MATCH_USER_IDS: "user-a" },
        "user-a",
      ),
    ).toBe(false);
  });

  it("prioritizes Furen-omni for valid production users with or without legacy list and preserves generic fallback otherwise", () => {
    const prodNoList = {
      NODE_ENV: "production",
      IAI_API_KEY: FAKE_KEY,
      AI_PROVIDER: "llm",
      AI_ENDPOINT: "https://other.example/v1/chat/completions",
      AI_API_KEY: "other-key",
      AI_MODEL: "other-model",
    };

    const noListSelected = configuredMatchProvider(prodNoList, "no-list-user");
    expect(noListSelected?.model).toBe("Furen-omni");
    expect(noListSelected?.provider.mode).toBe("omni");

    const prodWithLegacyList = {
      ...prodNoList,
      IAI_MATCH_USER_IDS: "priority-user",
    };

    const listedSelected = configuredMatchProvider(
      prodWithLegacyList,
      "priority-user",
    );
    expect(listedSelected?.model).toBe("Furen-omni");
    expect(listedSelected?.provider.mode).toBe("omni");

    const outsideSelected = configuredMatchProvider(
      prodWithLegacyList,
      "outside-user",
    );
    expect(outsideSelected?.model).toBe("Furen-omni");
    expect(outsideSelected?.provider.mode).toBe("omni");

    const missingIdLlm = configuredMatchProvider(prodWithLegacyList);
    expect(missingIdLlm?.model).toBe("other-model");
    expect(missingIdLlm?.provider.mode).toBeUndefined();

    const invalidIdLlm = configuredMatchProvider(prodWithLegacyList, "bad-*");
    expect(invalidIdLlm?.model).toBe("other-model");
    expect(invalidIdLlm?.provider.mode).toBeUndefined();

    const missingKeyRules = configuredMatchProvider(
      {
        NODE_ENV: "production",
        IAI_API_KEY: "   ",
        IAI_MATCH_USER_IDS: "priority-user",
        AI_PROVIDER: "rules",
      },
      "priority-user",
    );
    expect(missingKeyRules).toBeUndefined();

    const missingIdRules = configuredMatchProvider(
      {
        NODE_ENV: "production",
        IAI_API_KEY: FAKE_KEY,
        AI_PROVIDER: "rules",
      },
      "   ",
    );
    expect(missingIdRules).toBeUndefined();
  });

  it("rate limits valid production users independently to 6 per minute across no-list and outside-list paths and leaves development unaffected", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-24T12:00:00.000Z"));

      const prodNoListEnv = {
        NODE_ENV: "production",
        IAI_API_KEY: FAKE_KEY,
        AI_PROVIDER: "llm",
        AI_ENDPOINT: "https://other.example/v1/chat/completions",
        AI_API_KEY: "other-key",
        AI_MODEL: "other-model",
      };

      const prodLegacyEnv = {
        ...prodNoListEnv,
        IAI_MATCH_USER_IDS: "legacy-listed-only",
      };

      // Invalid user IDs must fall back and must not consume quota
      for (const invalidId of [undefined, "", "   ", "bad-*", "bad-?", " rate-no-list-1 "]) {
        expect(configuredMatchProvider(prodNoListEnv, invalidId)?.model).toBe(
          "other-model",
        );
      }

      // Path 1: No IAI_MATCH_USER_IDS
      for (let i = 0; i < 6; i++) {
        const picked = configuredMatchProvider(prodNoListEnv, "rate-no-list-1");
        expect(picked?.model).toBe("Furen-omni");
        expect(picked?.provider.mode).toBe("omni");
      }
      // 7th call within the same minute falls back to rules (undefined), not generic llm
      expect(
        configuredMatchProvider(prodNoListEnv, "rate-no-list-1"),
      ).toBeUndefined();

      // Another no-list user has an independent quota
      expect(
        configuredMatchProvider(prodNoListEnv, "rate-no-list-2")?.model,
      ).toBe("Furen-omni");

      // Path 2: Member outside legacy IAI_MATCH_USER_IDS has an independent 6/min quota
      for (let i = 0; i < 6; i++) {
        const picked = configuredMatchProvider(prodLegacyEnv, "rate-outside-1");
        expect(picked?.model).toBe("Furen-omni");
        expect(picked?.provider.mode).toBe("omni");
      }
      expect(
        configuredMatchProvider(prodLegacyEnv, "rate-outside-1"),
      ).toBeUndefined();
      // Legacy-listed user is unaffected by outside user hitting quota
      expect(
        configuredMatchProvider(prodLegacyEnv, "legacy-listed-only")?.model,
      ).toBe("Furen-omni");

      // Resets after 60 seconds
      vi.advanceTimersByTime(60_000);
      expect(
        configuredMatchProvider(prodNoListEnv, "rate-no-list-1")?.model,
      ).toBe("Furen-omni");
      expect(
        configuredMatchProvider(prodLegacyEnv, "rate-outside-1")?.model,
      ).toBe("Furen-omni");

      // Development is not rate-limited
      const devEnv = {
        NODE_ENV: "development",
        IAI_API_KEY: FAKE_KEY,
      };
      for (let i = 0; i < 10; i++) {
        expect(configuredMatchProvider(devEnv, "dev-rate-user")?.model).toBe(
          "Furen-omni",
        );
      }
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("createIaiProvider contract & parsing", () => {
  it("posts Furen-omni contract params with manual redirect and compact anonymous payload", async () => {
    const captured: { meta?: IaiCallMeta } = {};
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      mockJsonResponse(
        {
          choices: [
            {
              message: {
                content:
                  "```json\n" + JSON.stringify(validOmniPayload(2)) + "\n```",
              },
            },
          ],
          usage: {
            prompt_tokens: 280,
            completion_tokens: 130,
            total_tokens: 410,
          },
        },
        { headers: { "x-litellm-response-cost": "0.0025" } },
      ),
    );

    const provider = createIaiProvider({
      apiKey: ` ${FAKE_KEY} `,
      fetchImpl: fetchMock,
      onMeta: (m) => {
        captured.meta = m;
      },
    });

    const ranked = rankPets({ hours: "1", play: "1", area: "1" }, pets);
    const profiles = pets.map((p) => ({
      id: p.id,
      species: p.species,
      size: p.size,
      energy: p.energy,
      independence: p.independence,
      noise: p.noise,
      friendliness: p.friendliness,
      grooming: p.grooming,
      trainability: p.trainability,
      specialNeeds: p.specialNeeds,
    }));
    const res = await explainMatches(
      {
        hours: "1",
        play: "1",
        area: "1",
        name: "王小明",
        email: "user@example.com",
        phone: "0912345678",
      },
      ranked,
      "zh-TW",
      provider,
      profiles,
    );

    expect(res.provider).toBe("llm");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(IAI_ENDPOINT);
    expect(init?.method).toBe("POST");
    expect(init?.redirect).toBe("manual");
    const headers = init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Bearer ${FAKE_KEY}`);
    expect(headers["Content-Type"]).toBe("application/json");

    const reqBody = JSON.parse(String(init?.body));
    expect(reqBody.model).toBe("Furen-omni");
    expect(reqBody.temperature).toBe(0);
    expect(reqBody.max_tokens).toBe(2400);
    expect(reqBody.chat_template_kwargs).toEqual({ enable_thinking: false });
    expect(reqBody.response_format).toEqual({ type: "json_object" });
    expect(reqBody.messages).toHaveLength(2);
    expect(reqBody.messages[0].role).toBe("system");
    expect(reqBody.messages[0].content).toBe(iaiMatchPrompt);
    expect(reqBody.messages[1].role).toBe("user");
    expect(reqBody.messages[1].content).not.toContain("王小明");
    expect(reqBody.messages[1].content).not.toContain("user@example.com");
    expect(reqBody.messages[1].content).not.toContain("0912345678");
    expect(reqBody.messages[1].content).not.toContain("pet-a");
    expect(reqBody.messages[1].content).not.toContain("pet-b");

    const userPayload = JSON.parse(reqBody.messages[1].content);
    expect(userPayload.outputIds).toEqual(["P1", "P2"]);
    expect(userPayload.candidates).toHaveLength(2);
    expect(userPayload.candidates[0].id).toBe("P1");
    expect("reasons" in userPayload.candidates[0]).toBe(false);
    expect("firstWeekTips" in userPayload.candidates[0]).toBe(false);
    expect(userPayload.candidates[0].facts.energy).toBe("2/5");

    expect(res.rankings[0].petId).toBe(ranked[0].petId);
    expect(res.rankings[0].fitScore).toBe(ranked[0].fitScore);
    expect(res.rankings[0].reasons[0]).toBe(ranked[0].reasons[0]);

    expect(captured.meta?.status).toBe(200);
    expect(typeof captured.meta?.durationMs).toBe("number");
    expect(captured.meta?.usage).toEqual({
      promptTokens: 280,
      completionTokens: 130,
      totalTokens: 410,
    });
    expect(captured.meta?.responseCost).toBe(0.0025);
    expect(IAI_TIMEOUT_MS).toBe(60_000);
  });

  it("exports omniMatchPrompt with alias, non-fabrication, and human-decision rules", () => {
    expect(iaiMatchPrompt).toBe(omniMatchPrompt);
    expect(iaiMatchPrompt).toContain("P1..P5");
    expect(iaiMatchPrompt).toContain("EXACTLY ONCE");
    expect(iaiMatchPrompt).toContain("NEVER mention alias codes");
    expect(iaiMatchPrompt).toContain("Never fabricate traits");
    expect(iaiMatchPrompt).toContain("human shelter staff make the final adoption decision");
  });

  it("does not infer responseCost when header is absent or non-numeric", async () => {
    const captured: { meta?: IaiCallMeta } = {};
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      mockJsonResponse(
        {
          choices: [{ message: { content: JSON.stringify(validOmniPayload(1)) } }],
        },
        { headers: { "x-litellm-response-cost": "not-a-number" } },
      ),
    );
    const provider = createIaiProvider({
      apiKey: FAKE_KEY,
      fetchImpl: fetchMock,
      onMeta: (m) => {
        captured.meta = m;
      },
    });
    await provider.explain("{}");
    expect(captured.meta?.responseCost).toBeUndefined();
    expect(captured.meta?.usage).toBeUndefined();
  });

  it("parses raw JSON and wrapped json fences", () => {
    expect(parseJsonWithFence('{"ok":true}')).toEqual({ ok: true });
    expect(parseJsonWithFence('```json\n{"ok":true}\n```')).toEqual({
      ok: true,
    });
    expect(parseJsonWithFence('```\n{"ok":true}\n```')).toEqual({ ok: true });
    expect(() => parseJsonWithFence("not json")).toThrow();
  });
});

describe("error handling, retries, duplicate IDs, and secret safety", () => {
  it("retries once on invalid_json and succeeds if the second response is valid", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        mockJsonResponse({
          choices: [{ message: { content: "sorry not valid json" } }],
        }),
      )
      .mockResolvedValueOnce(
        mockJsonResponse({
          choices: [
            {
              message: {
                content: JSON.stringify(validOmniPayload(2)),
              },
            },
          ],
        }),
      );

    const provider = createIaiProvider({ apiKey: FAKE_KEY, fetchImpl: fetchMock });
    const res = await explainMatches({}, rankPets({}, pets), "zh-TW", provider);
    expect(res.provider).toBe("llm");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each<[string, () => Promise<Response>, IaiErrorCategory]>([
    [
      "redirect 302",
      async () =>
        new Response(null, {
          status: 302,
          headers: { Location: "https://evil.example" },
        }),
      "redirect",
    ],
    [
      "http_auth 401",
      async () => new Response(`{"error":"bad key ${FAKE_KEY}"}`, { status: 401 }),
      "http_auth",
    ],
    [
      "http_quota 429",
      async () => new Response(`{"error":"quota ${FAKE_KEY}"}`, { status: 429 }),
      "http_quota",
    ],
    [
      "http_server 502",
      async () => new Response("bad gateway", { status: 502 }),
      "http_server",
    ],
    [
      "http_client 400",
      async () => new Response("bad request", { status: 400 }),
      "http_client",
    ],
    [
      "invalid_response envelope",
      async () => mockJsonResponse({ error: `secret-body-${FAKE_KEY}` }),
      "invalid_response",
    ],
    [
      "timeout",
      async () => {
        const err = new Error(`timed out with ${FAKE_KEY}`);
        err.name = "TimeoutError";
        throw err;
      },
      "timeout",
    ],
    [
      "network",
      async () => {
        throw new Error(`network fail Bearer ${FAKE_KEY}`);
      },
      "network",
    ],
  ])(
    "does NOT retry on %s, falls back immediately, and never leaks secrets",
    async (_label, responder, expectedCategory) => {
      const seenErrors: IaiErrorCategory[] = [];
      const fetchMock = vi.fn<typeof fetch>().mockImplementation(responder);
      const provider = createIaiProvider({
        apiKey: FAKE_KEY,
        fetchImpl: fetchMock,
        onError: (category) => {
          seenErrors.push(category);
        },
      });

      const res = await explainMatches({}, rankPets({}, pets), "zh-TW", provider);
      expect(res.provider).toBe("rules");
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(seenErrors).toEqual([expectedCategory]);

      const directProvider = createIaiProvider({
        apiKey: FAKE_KEY,
        fetchImpl: vi.fn<typeof fetch>().mockImplementation(responder),
      });
      try {
        await directProvider.explain("{}");
        expect.unreachable("expected IaiProviderError");
      } catch (err) {
        expect(err).toBeInstanceOf(IaiProviderError);
        const iaiErr = err as IaiProviderError;
        expect(iaiErr.category).toBe(expectedCategory);
        expect(iaiErr.retryable).toBe(false);
        expect(iaiErr.message).not.toContain(FAKE_KEY);
        expect(iaiErr.message).not.toContain("Bearer");
        expect(iaiErr.message).not.toContain("secret-body");
      }
    },
  );

  it("rejects duplicate alias IDs in omni mode and retries once before rules fallback", async () => {
    const duplicate = {
      ...validOmniPayload(2),
      pets: [
        { id: "P1", reason: "理由一", tip: "建議一" },
        { id: "P1", reason: "理由二", tip: "建議二" },
      ],
    };
    const provider = {
      mode: "omni" as const,
      explain: vi.fn().mockResolvedValue(duplicate),
    };
    const res = await explainMatches({}, rankPets({}, pets), "zh-TW", provider);
    expect(res.provider).toBe("rules");
    expect(provider.explain).toHaveBeenCalledTimes(2);
  });

  it("enforces maxAttempts=1 even on format errors", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      mockJsonResponse({
        choices: [{ message: { content: "invalid json" } }],
      }),
    );
    const provider = createIaiProvider({ apiKey: FAKE_KEY, fetchImpl: fetchMock });
    const res = await explainMatches({}, rankPets({}, pets), "zh-TW", provider, [], {
      maxAttempts: 1,
    });
    expect(res.provider).toBe("rules");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("scripts/test-iai-match.ts safety guards", () => {
  it("refuses to call without --live or without IAI_API_KEY", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const errs: string[] = [];

    const noFlag = await runIaiLiveCheck({
      args: [],
      env: { IAI_API_KEY: FAKE_KEY },
      fetchImpl: fetchMock,
      errorLog: (l) => errs.push(l),
      log: () => {},
    });
    expect(noFlag.exitCode).toBe(1);
    expect(noFlag.fetchCalls).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();

    const noKey = await runIaiLiveCheck({
      args: ["--live"],
      env: { IAI_API_KEY: "   " },
      fetchImpl: fetchMock,
      errorLog: (l) => errs.push(l),
      log: () => {},
    });
    expect(noKey.exitCode).toBe(1);
    expect(noKey.fetchCalls).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("outputs stats and validated omni analysis on success with a single fetch", async () => {
    const logs: string[] = [];
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      mockJsonResponse(
        {
          choices: [
            { message: { content: JSON.stringify(validOmniPayload(5)) } },
          ],
          usage: {
            prompt_tokens: 420,
            completion_tokens: 180,
            total_tokens: 600,
          },
        },
        { headers: { "x-litellm-response-cost": "0.0042" } },
      ),
    );

    const res = await runIaiLiveCheck({
      args: ["--live"],
      env: { IAI_API_KEY: FAKE_KEY },
      fetchImpl: fetchMock,
      log: (l) => logs.push(l),
      errorLog: (l) => logs.push(l),
    });

    const combined = logs.join("\n");
    expect(res.exitCode).toBe(0);
    expect(res.fetchCalls).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(combined).toContain("模型：Furen-omni");
    expect(combined).toContain("HTTP 狀態：200");
    expect(combined).toContain("prompt_tokens=420");
    expect(combined).toContain("x-litellm-response-cost：0.0042");
    expect(combined).toContain("[成功]");
    expect(combined).not.toContain(FAKE_KEY);
  });

  it("exits non-zero with safe error category on fallback and never retries", async () => {
    const logs: string[] = [];
    const errs: string[] = [];
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      mockJsonResponse({
        choices: [{ message: { content: JSON.stringify(validOmniPayload(1)) } }],
      }),
    );

    const res = await runIaiLiveCheck({
      args: ["--live"],
      env: { IAI_API_KEY: FAKE_KEY },
      fetchImpl: fetchMock,
      log: (l) => logs.push(l),
      errorLog: (l) => errs.push(l),
    });

    expect(res.exitCode).toBe(1);
    expect(res.fetchCalls).toBe(1);
    expect(res.errorCategory).toBe("validation_failed");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(errs.join("\n")).toContain("validation_failed");
    expect(logs.join("\n")).not.toContain("[成功]");
    expect(logs.join("\n") + errs.join("\n")).not.toContain(FAKE_KEY);
  });
});
