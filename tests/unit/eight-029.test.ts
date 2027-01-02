import { afterEach, describe, expect, it, vi } from "vitest";
import { REHOME_IDENTITY_CHOICES } from "../../src/lib/rehoming";
import {
  basicSchema,
  formatPetsSummary,
  parsePetsSummary,
  PET_COHABITATION_OPTIONS,
  PET_COUNT_OPTIONS,
} from "../../src/lib/member-basic";
import {
  evaluateCrossContradictions,
  SCENARIO_FIELDS,
} from "../../src/lib/adoption/scenarios";
import {
  assessResponseQuality,
  QUALITY_MAXIMA,
} from "../../src/lib/adoption/quality";
import {
  combineCompositeScore,
  CONDITION_MAXIMA,
  scoreApplication,
} from "../../src/lib/adoption/scoring";
import {
  evidence,
  STRUCTURED_PET_HELPER_KEYS,
} from "../../src/features/forms/fields";
import {
  adoptionSchema,
  deriveApplicationPets,
} from "../../src/features/forms/validation";
import {
  MATCH_CLIENT_TIMEOUT_MS,
  resolveMatchSources,
} from "../../src/lib/matching/sources";
import { parseFilters } from "../../src/lib/followup-report";
import { selectMatchBatch } from "../../src/lib/matching/rotation";
import { rankPets, type Candidate } from "../../src/lib/matching/engine";
import { detectMatchMode } from "../../src/server/ai/matching";
import {
  DEFAULT_MAX_CONCURRENCY,
  SCORE_BATCH_SIZE,
  buildAnonymousScoreAnswers,
  buildBatchScoreSystemPrompt,
  buildBatchScoreUserContent,
  buildSingleAxisBatchPlan,
  clearMatchScoreCache,
  formatCompactPetLine,
  matchScorePrompt,
  scoreCandidatesWithAi,
  validateBatchScores,
  type ScoreCandidateInput,
} from "../../src/server/ai/match-scoring";
import {
  FULL_SYNTHETIC_COUNT,
  buildSyntheticCandidates,
  runIaiScoreLiveCheck,
} from "../../scripts/test-iai-score";
import { SYNTHETIC_ANSWERS } from "../../scripts/test-iai-match";

const petBase = {
  size: "M",
  energy: 3,
  independence: 3,
  ageMonths: 24,
  specialNeeds: false,
};

const validAppAnswers: Record<string, string> = {
  adult: "1",
  housing: "1",
  updates: "1",
  motivation: "已研究多年並準備好陪伴毛孩終老。",
  behavior: "以正向訓練引導並諮詢行為訓練師。",
  routine: "早晚散步各三十分鐘並定時餵食清潔。",
  changes: "未來五年工作與住處穩定，無搬遷計畫。",
  ill: "已確認鄰近動物醫院並由同住家人輪流照護。",
  adjust: "提供安靜獨立空間循序漸進建立信任。",
  cost: "已備妥緊急醫療預備金並定期提撥。",
  backup: "同住父母與信任親友可隨時協助照護。",
  name: "王小明",
  age: "1",
  phone: "0912-345-678",
  email: "ming@example.com",
  city: "台北市",
  district: "大安區",
  consent: "1",
  people: "2",
  child: "0",
  elder: "0",
  family: "1",
  allergy: "0",
  homeType: "0",
  rental: "1",
  permission: "1",
  community: "1",
  space: "2",
  outdoor: "1",
  safe: "1",
  rest: "1",
  years: "2",
  pets: "無",
  petsCount: "0",
  home: "12",
  alone: "2",
  travel: "出國或出差時由同住家人協助餵食與散步，必要時預約合法寵物旅館。",
  budget: "2",
  reserve: "2",
  future: "未來五年工作與住處穩定，每月提撥醫療基金並由家人後援照顧。",
  pledge0: "1",
  pledge1: "1",
  pledge2: "1",
  pledge3: "1",
  pledge4: "1",
  pledge5: "1",
  pledge6: "1",
  signature: "王小明",
};

function makeCandidates(count: number): {
  enginePets: Candidate[];
  scoreInputs: ScoreCandidateInput[];
} {
  const enginePets: Candidate[] = [];
  const scoreInputs: ScoreCandidateInput[] = [];
  for (let i = 0; i < count; i++) {
    const id = `secret-pet-id-${i}`;
    enginePets.push({
      id,
      species: i % 2 === 0 ? "CAT" : "DOG",
      size: i % 3 === 0 ? "S" : "M",
      breed: `PRIVATE_BREED_${i}`,
      coatColors: '["橘色"]',
      energy: (i % 5) + 1,
      independence: ((i + 1) % 5) + 1,
      noise: ((i + 2) % 5) + 1,
      friendliness: 4,
      grooming: 2,
      trainability: 3,
      specialNeeds: false,
      status: "AVAILABLE",
    });
    scoreInputs.push({
      id,
      species: i % 2 === 0 ? "CAT" : "DOG",
      size: i % 3 === 0 ? "S" : "M",
      ageMonths: 12 + i,
      energy: (i % 5) + 1,
      independence: ((i + 1) % 5) + 1,
      noise: ((i + 2) % 5) + 1,
      friendliness: 4,
      grooming: 2,
      trainability: 3,
      specialNeeds: false,
      childFit: true,
      petFit: null,
    });
  }
  return { enginePets, scoreInputs };
}

afterEach(() => {
  clearMatchScoreCache();
});

describe("AC1 rehoming identity isolation", () => {
  it("keeps strictly three member identities without adding shelter", () => {
    expect(Object.keys(REHOME_IDENTITY_CHOICES).sort()).toEqual([
      "ASSOCIATION",
      "PUBLIC",
      "RESCUER",
    ]);
  });
});

describe("AC3 AI batch scoring, strict validation, rollback, concurrency, timeout, and cache", () => {
  const parseBatchLines = (payload: string) =>
    payload
      .split("\n")
      .slice(1, -1)
      .map((line) => Number(line.split(" ")[0]));

  const buildMapReply = (payload: string, fn: (idx: number) => number) => {
    const out: Record<string, number> = {};
    for (const idx of parseBatchLines(payload)) {
      out[String(idx)] = fn(idx);
    }
    return out;
  };

  it("uses batch size 6, concurrency 3, deterministic ID shuffle, pure AI non-hard scores, and hard cap 45", async () => {
    expect(SCORE_BATCH_SIZE).toBe(6);
    expect(DEFAULT_MAX_CONCURRENCY).toBe(3);

    const { enginePets, scoreInputs } = makeCandidates(24);
    const answers = {
      hours: "1",
      play: "1",
      area: "1",
      experience: "0",
      allergy: "0",
      name: "PRIVATE_NAME",
      email: "private@example.com",
      phone: "0999888777",
    };
    const baseRanked = rankPets(answers, enginePets, {}, "zh-TW").map((r, i) => ({
      ...r,
      // Give artificial rule weights & mark index 0 hard conflict with rule score 70
      fitScore: i === 0 ? 70 : 100 - i,
      hard: i === 0,
    }));
    const hardPetId = baseRanked[0].petId;
    const sentPayloadsA: string[] = [];
    const sentPayloadsB: string[] = [];

    const runWith = async (sink: string[]) =>
      scoreCandidatesWithAi({
        answers,
        baseRanked,
        candidates: scoreInputs,
        model: "Furen-omni",
        options: { useCache: false },
        provider: {
          score: async (payload) => {
            sink.push(payload);
            const indices = parseBatchLines(payload);
            const out: Record<string, number> = {};
            for (const i of indices) {
              out[String(i)] = payload.split("\n")[i + 1].includes("硬衝突")
                ? 92
                : 60 + ((i * 3) % 35);
            }
            return out;
          },
        },
      });

    const resultA = await runWith(sentPayloadsA);
    await runWith(sentPayloadsB);

    expect(resultA.provider).toBe("llm");
    expect(resultA.batchCount).toBe(4);
    // Deterministic batching by ID hash (not grouped by rule score)
    expect(sentPayloadsA).toEqual(sentPayloadsB);
    expect(sentPayloadsA.some((p) => p.split("\n").slice(1, -1).some((l) => l.includes("硬衝突")))).toBe(true);

    // Verify no PII/IDs/breeds leaked and exact format
    for (const raw of sentPayloadsA) {
      expect(raw).not.toContain("secret-pet-id");
      expect(raw).not.toContain("PRIVATE_BREED");
      expect(raw).not.toContain("PRIVATE_NAME");
      expect(raw).not.toContain("private@example.com");
      expect(raw).not.toContain("0999888777");
      const lines = raw.split("\n");
      expect(() => JSON.parse(lines[0])).not.toThrow();
      expect(lines[1]).toMatch(/^0 (?:貓|狗|其他) (?:幼年|青年|成年|熟齡) [SML] 活力\d 獨立\d 聲量\d 親人\d 梳理需求\d 訓練\d/);
      expect(lines[1]).not.toMatch(/\d+月/);
      expect(lines[lines.length - 1]).toBe(
        "請逐隻給五項0至20整數分數陣列，輸出從0到5完整6項。",
      );
    }

    // Hard conflict strictly capped at 45 even though rule score was 70 and AI gave 92
    const hardResult = resultA.rankings.find((r) => r.petId === hardPetId)!;
    expect(hardResult.fitScore).toBe(45);
    // Non-hard results use pure AI score (no rule score blending)
    const nonHardScores = resultA.rankings
      .filter((r) => r.petId !== hardPetId)
      .map((r) => r.fitScore);
    expect(Math.max(...nonHardScores)).toBeLessThanOrEqual(94);
    expect(Math.min(...nonHardScores)).toBeGreaterThanOrEqual(60);

    const batch = selectMatchBatch(resultA.rankings, { limit: 5 });
    expect(batch.selected[0].fitScore).toBe(resultA.rankings[0].fitScore);
    expect(resultA.rankings).toHaveLength(24);
  });

  it("rejects duplicate, missing, out-of-range, all-zero, or invalid score payloads and supports direct map + legacy formats", () => {
    // Primary direct map format
    const directOk = validateBatchScores({ "0": 82, "1": 65, "2": 0 }, 3);
    expect(directOk?.get(0)).toBe(82);
    expect(directOk?.get(1)).toBe(65);
    expect(directOk?.get(2)).toBe(0);
    expect(validateBatchScores({ "0": 0, "1": 0 }, 2)).toBeNull();
    expect(validateBatchScores({ "0": 70 }, 2)).toBeNull();
    expect(validateBatchScores({ "0": 70, "1": 80, "2": 60 }, 2)).toBeNull();
    expect(validateBatchScores({ "0": 70.5, "1": 80 }, 2)).toBeNull();
    expect(validateBatchScores({ "0": 101, "1": 80 }, 2)).toBeNull();
    expect(validateBatchScores({ "0": -1, "1": 80 }, 2)).toBeNull();

    // Legacy wrapped map format
    const mapOk = validateBatchScores({ scores: { "0": 62, "1": 88, "2": 0 } }, 3);
    expect(mapOk?.get(0)).toBe(62);
    expect(mapOk?.get(1)).toBe(88);
    expect(mapOk?.get(2)).toBe(0);
    expect(validateBatchScores({ scores: { "0": 0, "1": 0 } }, 2)).toBeNull();
    expect(validateBatchScores({ scores: { "0": 70 } }, 2)).toBeNull();
    expect(validateBatchScores({ scores: { "0": 70, "1": 80 }, extra: true }, 2)).toBeNull();

    // Legacy array format
    expect(validateBatchScores({ scores: [{ i: 0, s: 80 }, { i: 0, s: 70 }] }, 2)).toBeNull();
    expect(validateBatchScores({ scores: [{ i: 0, s: 80 }] }, 2)).toBeNull();
    expect(validateBatchScores({ scores: [{ i: 0, s: 80 }, { i: 2, s: 70 }] }, 2)).toBeNull();
    expect(validateBatchScores({ scores: [{ i: 0, s: 101 }, { i: 1, s: 70 }] }, 2)).toBeNull();
    expect(validateBatchScores({ scores: [{ i: 0, s: 80.5 }, { i: 1, s: 70 }] }, 2)).toBeNull();
    expect(validateBatchScores({ scores: [{ i: 0, s: -1 }, { i: 1, s: 70 }] }, 2)).toBeNull();
    expect(validateBatchScores({ scores: [{ i: 0, s: 0 }, { i: 1, s: 0 }] }, 2)).toBeNull();
    const ok = validateBatchScores({ scores: [{ i: 1, s: 90 }, { i: 0, s: 55 }] }, 2);
    expect(ok?.get(0)).toBe(55);
    expect(ok?.get(1)).toBe(90);
  });

  it("uses exact Chinese 5-dimension system prompt without numeric templates and concise anonymous user lines", () => {
    const expectedPrompt = [
      "你是動物認養媒合專家。請依匿名問卷條件，對每隻匿名候選毛孩分別給予五個面向的整數評分（每項0至20，總分由伺服器加總）。",
      "固定五個面向順序如下：",
      "1.作息與獨處：對應hours、work、trips、sleep、independent與毛孩獨立度（1黏人至5獨立）。在家越短且毛孩越黏人扣越多，常外宿無後援酌扣。未知維持中性，勿推斷。",
      "2.活動與空間：對應play、exercise、out、area、type、lift、yard、rent與毛孩活力、體型（S/M/L）、年齡段。活力超過陪玩時間或大型配小空間/無電梯扣越多。未知維持中性，勿推斷。",
      "3.聲量與環境：對應noise（噪音容忍度，越高越能接受叫聲）、quiet（偏好安靜）、sleep與毛孩聲量（1最安靜至5最常發聲）。方向不可顛倒：低聲量配偏好安靜為佳，高聲量配低容忍度扣分，高容忍度配低聲量不扣分。未知維持中性，勿推斷。",
      "4.整理與照護：對應groom、clean、shed、allergy、money、patience、experience、careCheckup、skill1、skill2與毛孩梳理需求、訓練、特殊需求。重度過敏遇高梳理需求大幅扣分，特殊需求缺支持或預算酌扣，勿假設低梳理即低敏。未知維持中性，勿推斷。",
      "5.家庭相處：對應kids、other、skill5與毛孩親人、兒童相容/不相容/未知、寵物相容/不相容/未知。有幼兒遇兒童不相容或有其他動物遇寵物不相容明顯扣分；未知不得視為不相容亦不得推斷為相容，維持中性。",
      "評估標準：18至20高度契合，14至17整體可行略有差異，10至13明顯需協調，0至9嚴重衝突。請依每隻毛孩實際特徵差異逐項獨立評分，避免整批同分。若標記硬衝突，仍依各面向如實給分，伺服器會另行套用45分上限。",
      "只回傳純JSON物件，key為候選編號（字串），value為固定長度5的整數陣列（每項0至20），不得輸出總分、說明或其他key。",
    ].join("\n");
    expect(matchScorePrompt).toBe(expectedPrompt);
    const prompt = buildBatchScoreSystemPrompt(12);
    expect(prompt).toBe(expectedPrompt);
    expect(prompt).not.toContain('"0":0');
    expect(prompt).not.toContain('[{"i":0,"s":82}]');
    expect(prompt).not.toContain('"0":[');

    const sem = buildAnonymousScoreAnswers({
      hours: "1",
      play: "2",
      area: "0",
      freeText: "should-be-dropped",
      name: "PRIVATE_NAME",
      email: "private@example.com",
    });
    expect(sem).toEqual({
      hours: "4–8 hours",
      play: "45+ min",
      area: "Under 33 m²",
    });
    const content = buildBatchScoreUserContent(sem, [
      {
        i: 0,
        sp: "C",
        sz: "S",
        am: 25,
        en: 3,
        in: 2,
        no: 3,
        fr: 2,
        gr: 1,
        tr: 2,
        sn: 1,
        cf: 1,
        pf: 0,
        h: 1,
      },
    ]);
    expect(content).toBe(
      `${JSON.stringify(sem)}\n0 貓 青年 S 活力3 獨立2 聲量3 親人2 梳理需求1 訓練2 特殊需求 兒童相容 寵物不相容 硬衝突\n請逐隻給五項0至20整數分數陣列，輸出從0到0完整1項。`,
    );
    expect(content).not.toContain("25月");
    expect(content).not.toContain("PRIVATE_NAME");
    expect(content).not.toContain("should-be-dropped");
  });

  it("maps ageMonths boundaries to life stages without exact month numbers", () => {
    const cases: Array<[number, "幼年" | "青年" | "成年" | "熟齡"]> = [
      [0, "幼年"],
      [11, "幼年"],
      [12, "青年"],
      [35, "青年"],
      [36, "成年"],
      [83, "成年"],
      [84, "熟齡"],
      [118, "熟齡"],
      [125, "熟齡"],
    ];
    for (const [am, expectedStage] of cases) {
      const line = formatCompactPetLine({
        i: 0,
        sp: "D",
        sz: "M",
        am,
        en: 3,
        in: 2,
        no: 2,
        fr: 4,
        gr: 2,
        tr: 3,
        sn: 0,
        cf: 1,
        pf: 1,
        h: 0,
      });
      expect(line).toContain(`狗 ${expectedStage} M `);
      expect(line).not.toMatch(/\d+月/);
      if (am >= 10) {
        expect(line).not.toContain(String(am));
      }
    }
  });

  it("retries once with explicit Chinese range note when first batch response is all-zero", async () => {
    const { enginePets, scoreInputs } = makeCandidates(4);
    const baseRanked = rankPets({ hours: "1" }, enginePets);
    const retryNotes: Array<string | undefined> = [];
    let attempt = 0;

    const result = await scoreCandidatesWithAi({
      answers: { hours: "1" },
      baseRanked,
      candidates: scoreInputs,
      options: { batchSize: 4, maxConcurrency: 1, useCache: false },
      provider: {
        score: async (_payload, opts) => {
          attempt += 1;
          retryNotes.push(opts?.retryNote);
          if (attempt === 1) {
            return { "0": 0, "1": 0, "2": 0, "3": 0 };
          }
          return { "0": 91, "1": 72, "2": 64, "3": 80 };
        },
      },
    });
    expect(attempt).toBe(2);
    expect(retryNotes[0]).toBeUndefined();
    expect(retryNotes[1]).toContain('"0" 到 "3"');
    expect(retryNotes[1]).toContain("5個0到20整數");
    expect(retryNotes[1]).not.toContain('"0":0');
    expect(result.provider).toBe("llm");
    expect(result.rankings[0].fitScore).toBe(91);
  });

  it("shares only numeric scores across concurrent in-flight requests without leaking text", async () => {
    const { enginePets, scoreInputs } = makeCandidates(3);
    const zhRanked = rankPets({ hours: "1" }, enginePets, {}, "zh-TW").map(
      (r) => ({ ...r, reasons: [`ZH-${r.petId}`] }),
    );
    const enRanked = rankPets({ hours: "1" }, enginePets, {}, "en").map(
      (r) => ({ ...r, reasons: [`EN-${r.petId}`] }),
    );
    let calls = 0;
    const provider = {
      score: async () => {
        calls += 1;
        await new Promise((r) => setTimeout(r, 20));
        return { "0": 77, "1": 92, "2": 61 };
      },
    };
    const [zhRes, enRes] = await Promise.all([
      scoreCandidatesWithAi({
        answers: { hours: "1" },
        baseRanked: zhRanked,
        candidates: scoreInputs,
        provider,
        options: { batchSize: 3, cacheTtlMs: 5000 },
      }),
      scoreCandidatesWithAi({
        answers: { hours: "1" },
        baseRanked: enRanked,
        candidates: scoreInputs,
        provider,
        options: { batchSize: 3, cacheTtlMs: 5000 },
      }),
    ]);
    expect(calls).toBe(1);
    expect(zhRes.rankings[0].reasons[0]).toMatch(/^ZH-/);
    expect(enRes.rankings[0].reasons[0]).toMatch(/^EN-/);
    expect(enRes.rankings[0].fitScore).toBe(zhRes.rankings[0].fitScore);
  });

  it("rolls back ALL rankings honestly to rules if any single batch fails", async () => {
    const { enginePets, scoreInputs } = makeCandidates(6);
    const baseRanked = rankPets({ hours: "1", play: "1", area: "1" }, enginePets);
    let call = 0;

    const result = await scoreCandidatesWithAi({
      answers: { hours: "1", play: "1", area: "1" },
      baseRanked,
      candidates: scoreInputs,
      model: "Furen-omni",
      options: { batchSize: 3, maxConcurrency: 1, useCache: false },
      provider: {
        score: async (payload) => {
          call += 1;
          if (call === 2 || call === 3) return { "0": 90 }; // fails initial + retry!
          return buildMapReply(payload, () => 95);
        },
      },
    });

    expect(call).toBe(3); // batch 1 ok, batch 2 failed twice (1 retry)
    expect(result.provider).toBe("rules");
    expect(result.model).toBeNull();
    expect(result.fallbackReason).toBe("invalid_scores");
    expect(result.rankings).toEqual(baseRanked);
  });

  it("enforces concurrency cap, overall timeout, TTL cache, and in-flight deduplication", async () => {
    const { enginePets, scoreInputs } = makeCandidates(6);
    const baseRanked = rankPets({ hours: "1" }, enginePets);
    let active = 0;
    let peak = 0;
    let calls = 0;
    let fakeNow = 1000;

    const provider = {
      score: async (payload: string) => {
        active += 1;
        peak = Math.max(peak, active);
        calls += 1;
        await new Promise((r) => setTimeout(r, 20));
        active -= 1;
        return buildMapReply(payload, () => 80);
      },
    };

    const [a, b] = await Promise.all([
      scoreCandidatesWithAi({
        answers: { hours: "1" },
        baseRanked,
        candidates: scoreInputs,
        provider,
        options: {
          batchSize: 2,
          maxConcurrency: 2,
          cacheTtlMs: 5000,
          now: () => fakeNow,
        },
      }),
      scoreCandidatesWithAi({
        answers: { hours: "1" },
        baseRanked,
        candidates: scoreInputs,
        provider,
        options: {
          batchSize: 2,
          maxConcurrency: 2,
          cacheTtlMs: 5000,
          now: () => fakeNow,
        },
      }),
    ]);
    expect(peak).toBeLessThanOrEqual(2);
    expect(calls).toBe(3); // deduplicated in-flight!
    expect(a.provider).toBe("llm");
    expect(b.provider).toBe("llm");
    expect(b.cacheHit).toBe(true);

    // Cached hit
    const c = await scoreCandidatesWithAi({
      answers: { hours: "1" },
      baseRanked,
      candidates: scoreInputs,
      provider,
      options: { batchSize: 2, cacheTtlMs: 5000, now: () => fakeNow + 1000 },
    });
    expect(c.cacheHit).toBe(true);
    expect(calls).toBe(3);

    // Expired TTL re-fetches
    fakeNow += 10_000;
    const d = await scoreCandidatesWithAi({
      answers: { hours: "1" },
      baseRanked,
      candidates: scoreInputs,
      provider,
      options: { batchSize: 2, cacheTtlMs: 5000, now: () => fakeNow },
    });
    expect(d.cacheHit).toBe(false);
    expect(calls).toBe(6);

    // Timeout falls back honestly
    const timedOut = await scoreCandidatesWithAi({
      answers: { hours: "2" },
      baseRanked,
      candidates: scoreInputs,
      options: { batchSize: 3, overallTimeoutMs: 20, useCache: false },
      provider: {
        score: async () => new Promise(() => {}),
      },
    });
    expect(timedOut.provider).toBe("rules");
    expect(timedOut.fallbackReason).toBe("timeout");
  });

  it("standalone live score script defaults offline, prints distribution & usage coverage, and never prints secrets", async () => {
    const logs: string[] = [];
    const errors: string[] = [];
    const noFlag = await runIaiScoreLiveCheck({
      args: [],
      env: { IAI_API_KEY: "super-secret-key" },
      log: (s) => logs.push(s),
      errorLog: (s) => errors.push(s),
    });
    expect(noFlag.fetchCalls).toBe(0);
    expect(noFlag.errorCategory).toBe("missing_flag");

    const noKey = await runIaiScoreLiveCheck({
      args: ["--live"],
      env: {},
      log: (s) => logs.push(s),
      errorLog: (s) => errors.push(s),
    });
    expect(noKey.fetchCalls).toBe(0);
    expect(noKey.errorCategory).toBe("missing_key");

    const pickRubricReply = (userContent: string, variant = 0) => {
      const blocks = userContent.split("\n\n").filter((b) => b.startsWith("#"));
      const out: Record<string, number> = {};
      blocks.forEach((block, bi) => {
        const scores = block
          .split("\n")
          .slice(1)
          .map((line) => /^\s*(\d+)分：/.exec(line))
          .filter((m): m is RegExpExecArray => m !== null)
          .map((m) => Number(m[1]));
        out[String(bi)] =
          scores.length > 0 ? scores[(bi + variant) % scores.length] : 20;
      });
      return out;
    };

    const secret = "SECRET-TOKEN-DO-NOT-LOG";
    const ok = await runIaiScoreLiveCheck({
      args: ["--live"],
      env: { IAI_API_KEY: secret },
      log: (s) => logs.push(s),
      errorLog: (s) => errors.push(s),
      fetchImpl: vi.fn(async (_url, init) => {
        const body = JSON.parse(String(init?.body)) as {
          messages: Array<{ content: string }>;
        };
        const reply = pickRubricReply(body.messages[1].content, 0);
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: JSON.stringify(reply) } }],
            usage: { prompt_tokens: 100, completion_tokens: 40, total_tokens: 140 },
          }),
          { status: 200, headers: { "x-litellm-response-cost": "0.0005" } },
        );
      }),
    });
    expect(ok.exitCode).toBe(0);
    expect(ok.provider).toBe("llm");
    expect(logs.join("\n")).toContain("分數分布：");
    expect(logs.join("\n")).toContain("usage 回報覆蓋率：");
    expect(logs.join("\n")).toContain("cost 回報覆蓋率：");
    expect([...logs, ...errors].join("\n")).not.toContain(secret);

    // --full mode uses 216 synthetic candidates across deduplicated single-axis batches (batch size 6, concurrency 3)
    const fullCandidates = buildSyntheticCandidates(FULL_SYNTHETIC_COUNT);
    const expectedFullBatches = buildSingleAxisBatchPlan({
      answers: SYNTHETIC_ANSWERS,
      petIds: fullCandidates.map((c) => c.id),
      candidates: fullCandidates.map((p) => ({
        id: p.id,
        species: p.species,
        size: p.size,
        ageMonths: p.ageMonths,
        energy: p.energy,
        independence: p.independence,
        noise: p.noise,
        friendliness: p.friendliness,
        grooming: p.grooming,
        trainability: p.trainability,
        specialNeeds: p.specialNeeds,
        childFit: null,
        petFit: null,
      })),
      batchSize: SCORE_BATCH_SIZE,
    }).totalBatches;
    const fullLogs: string[] = [];
    const fullOk = await runIaiScoreLiveCheck({
      args: ["--live", "--full"],
      env: { IAI_API_KEY: secret },
      log: (s) => fullLogs.push(s),
      errorLog: (s) => fullLogs.push(s),
      fetchImpl: vi.fn(async (_url, init) => {
        const body = JSON.parse(String(init?.body)) as {
          messages: Array<{ content: string }>;
        };
        const reply = pickRubricReply(body.messages[1].content, 1);
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: JSON.stringify(reply) } }],
            usage: { prompt_tokens: 400, completion_tokens: 180, total_tokens: 580 },
          }),
          { status: 200, headers: { "x-litellm-response-cost": "0.001" } },
        );
      }),
    });
    expect(fullOk.exitCode).toBe(0);
    expect(fullOk.mode).toBe("full");
    expect(fullOk.candidateCount).toBe(FULL_SYNTHETIC_COUNT);
    expect(fullOk.batchCount).toBe(expectedFullBatches);
    expect(fullOk.httpSuccessCount).toBe(expectedFullBatches);
    expect(fullOk.requestCap).toBe(expectedFullBatches * 2);
    expect(fullOk.top5).toHaveLength(5);
    expect(fullLogs.join("\n")).toContain("timeoutMs=25000");
    expect(fullLogs.join("\n")).toContain("分數分布：");
    expect(fullLogs.join("\n")).toContain(
      `usage 回報覆蓋率：${expectedFullBatches}/${expectedFullBatches} (100%)`,
    );
    expect(fullLogs.join("\n")).not.toContain(secret);
  });
});

describe("AC4 scenarios and cross-contradictions", () => {
  it("defines 7 scenario fields and flags contradictions with structured answers", () => {
    expect(SCENARIO_FIELDS).toHaveLength(7);
    const hints = evaluateCrossContradictions({
      ...validAppAnswers,
      reserve: "0",
      scenarioVet20k: "2",
      scenarioMoveBan: "0",
      scenarioFamilyOppose: "0",
      scenarioLongAway: "0",
      scenarioBehavior: "0",
      petsCount: "2",
      scenarioPetConflict: "0",
    });
    const codes = hints.map((h) => h.code);
    expect(codes).toContain("scenario_vet20k_conflict");
    expect(codes).toContain("scenario_move_conflict");
    expect(codes).toContain("scenario_family_conflict");
    expect(codes).toContain("scenario_long_away_conflict");
    expect(codes).toContain("scenario_commitment_conflict");
    expect(codes).toContain("scenario_pet_conflict_risk");
  });

  it("rejects out-of-range scenario options while keeping legacy omissions valid", () => {
    expect(adoptionSchema.safeParse(validAppAnswers).success).toBe(true);
    expect(
      adoptionSchema.safeParse({ ...validAppAnswers, scenarioVet20k: "2" })
        .success,
    ).toBe(true);
    expect(
      adoptionSchema.safeParse({ ...validAppAnswers, scenarioVet20k: "9" })
        .success,
    ).toBe(false);
  });
});

describe("AC5 0-99 pet count dropdown and cohabitation validation", () => {
  it("offers 0-99 options and validates conditional fields in both basicSchema and adoptionSchema", () => {
    expect(PET_COUNT_OPTIONS).toHaveLength(100);
    expect(PET_COUNT_OPTIONS[0]).toBe("0");
    expect(PET_COUNT_OPTIONS[99]).toBe("99");
    expect(PET_COHABITATION_OPTIONS.length).toBeGreaterThanOrEqual(3);

    const summary = formatPetsSummary({
      count: "2",
      species: ["cat", "dog"],
      vaccine: "complete",
      neuter: "yes",
      cohabitation: "good",
    });
    expect(parsePetsSummary(summary)).toEqual({
      hasPets: "yes",
      count: "2",
      species: ["dog", "cat"],
      vaccine: "complete",
      neuter: "yes",
      cohabitation: "good",
      legacyNote: "",
    });

    const baseBasic = {
      age: "0",
      phone: "0900000000",
      city: "台北市",
      district: "大安區",
      people: "2",
      child: "0",
      elder: "0",
      homeType: "0",
      years: "1",
    };
    expect(
      basicSchema.safeParse({ ...baseBasic, petsCount: "0" }).success,
    ).toBe(true);
    expect(
      basicSchema.safeParse({
        ...baseBasic,
        petsCount: "2",
        petsSpecies: "cat",
        petsVaccine: "complete",
        petsNeuter: "yes",
        petsCohabitation: "bad-value",
      }).success,
    ).toBe(false);

    // adoptionSchema conditional validation when petsCount > 0
    expect(
      adoptionSchema.safeParse({
        ...validAppAnswers,
        petsCount: "0",
      }).success,
    ).toBe(true);
    expect(
      adoptionSchema.safeParse({
        ...validAppAnswers,
        petsCount: "",
      }).success,
    ).toBe(false);
    expect(
      adoptionSchema.safeParse({
        ...validAppAnswers,
        petsCount: "2",
      }).success,
    ).toBe(false);
    expect(
      adoptionSchema.safeParse({
        ...validAppAnswers,
        petsCount: "2",
        petsSpecies: "cat,dog",
        petsVaccine: "complete",
        petsNeuter: "yes",
        petsCohabitation: "good",
      }).success,
    ).toBe(true);
    // Server-side derivation ignores forged client pets summary
    const forgedZero = adoptionSchema.safeParse({
      ...validAppAnswers,
      petsCount: "0",
      pets: "FORGED 10 DOGS",
      petsSpecies: "dog",
    });
    expect(forgedZero.success).toBe(true);
    if (forgedZero.success) {
      expect(forgedZero.data.pets).toBe("無");
      expect(forgedZero.data.petsSpecies).toBeUndefined();
    }
    const forgedMany = deriveApplicationPets(
      {
        petsCount: "2",
        petsSpecies: "cat,dog",
        petsVaccine: "complete",
        petsNeuter: "yes",
        petsCohabitation: "good",
        pets: "無",
      },
      "舊有備註",
    );
    expect(forgedMany.pets).toBe(
      "2 隻｜狗、貓｜疫苗：已完成｜絕育：已絕育｜共處：曾與其他寵物穩定共處｜備註：舊有備註",
    );
    // Draft with no petsCount keeps only server legacy note, not forged client summary
    expect(
      deriveApplicationPets({ pets: "FORGED" }, "舊有備註", {
        preserveLegacyWhenNoCount: true,
      }).pets,
    ).toBe("舊有備註");
    expect(
      deriveApplicationPets({ pets: "FORGED" }, undefined, {
        preserveLegacyWhenNoCount: true,
      }).pets,
    ).toBeUndefined();
    // basicSchema still preserves legacy free-text pets while requiring cohabitation for structured pets > 0
    expect(
      basicSchema.safeParse({
        ...baseBasic,
        pets: "家裡有一隻老柴犬",
      }).success,
    ).toBe(true);
    expect(
      basicSchema.safeParse({
        ...baseBasic,
        petsCount: "2",
        petsSpecies: "cat",
        petsVaccine: "complete",
        petsNeuter: "yes",
      }).success,
    ).toBe(false);
    expect([...STRUCTURED_PET_HELPER_KEYS].sort()).toEqual([
      "petsCohabitation",
      "petsCount",
      "petsNeuter",
      "petsSpecies",
      "petsVaccine",
    ]);
    expect(STRUCTURED_PET_HELPER_KEYS.has("pets")).toBe(false);
  });
});

describe("AC6 scoring 100/100 70/30 rounded formula and deductions", () => {
  it("uses exact condition (20/20/20/15/15/10) and quality (25/30/20/25) weights", () => {
    expect(
      Object.values(CONDITION_MAXIMA).reduce((a, b) => a + b, 0),
    ).toBe(100);
    expect(
      Object.values(QUALITY_MAXIMA).reduce((a, b) => a + b, 0),
    ).toBe(100);

    const full = scoreApplication(evidence(validAppAnswers), petBase);
    expect(full.breakdown).toEqual(CONDITION_MAXIMA);
    expect(full.objectiveScore).toBe(100);
    expect(full.qualityBreakdown).toEqual(QUALITY_MAXIMA);
    expect(full.qualityScore).toBe(100);
    expect(full.total).toBe(100);
    expect(full.deductions).toEqual([]);

    // Verify 70/30 rounding formula explicitly
    expect(combineCompositeScore(85, 70, null).weighted).toBe(
      Math.round(85 * 0.7 + 70 * 0.3),
    );
    expect(combineCompositeScore(85, 70, 59).total).toBe(59);

    // Concise concrete text does NOT get penalized for length alone
    const concise = assessResponseQuality({
      ...validAppAnswers,
      future: "住處穩定，每月存醫療基金。",
      travel: "請同住家人照顧",
    });
    expect(concise.qualityScore).toBe(100);
    expect(concise.deductions).toEqual([]);

    // Risky scenario produces concrete deduction item
    const risky = scoreApplication(
      evidence({ ...validAppAnswers, scenarioVet20k: "0" }),
      petBase,
    );
    expect(risky.deductions.some((d) => d.reasonCode === "scenario_vet20k_unprepared")).toBe(true);
    expect(risky.capped).toBe(true);
    expect(risky.total).toBeLessThan(80);
  });
});

describe("AC8 match mode detection and honest source resolution", () => {
  it("detects llm vs rules mode for valid production users regardless of legacy IAI_MATCH_USER_IDS and distinguishes scoring vs explanation sources", () => {
    expect(
      detectMatchMode({ NODE_ENV: "production", IAI_API_KEY: "k" }, "u1"),
    ).toBe("llm");
    expect(
      detectMatchMode({ NODE_ENV: "production", IAI_API_KEY: "k", IAI_MATCH_USER_IDS: "u1" }, "u1"),
    ).toBe("llm");
    expect(
      detectMatchMode({ NODE_ENV: "production", IAI_API_KEY: "k", IAI_MATCH_USER_IDS: "u1" }, "u2"),
    ).toBe("llm");
    expect(
      detectMatchMode({ NODE_ENV: "production", IAI_API_KEY: "k" }),
    ).toBe("rules");
    expect(
      detectMatchMode({ NODE_ENV: "production", IAI_API_KEY: "   " }, "u1"),
    ).toBe("rules");
    expect(
      detectMatchMode({ NODE_ENV: "production", IAI_API_KEY: "k" }, "u*"),
    ).toBe("rules");
    expect(
      detectMatchMode({ NODE_ENV: "test", IAI_API_KEY: "k" }, "u1"),
    ).toBe("rules");

    const mixed = resolveMatchSources(
      JSON.stringify({
        provider: "rules",
        scoringProvider: "rules",
        scoringFallbackReason: "timeout",
        explanationProvider: "llm",
        explanationModel: "Furen-omni",
      }),
      "rules",
      null,
    );
    expect(mixed).toEqual({
      scoringProvider: "rules",
      scoringModel: null,
      scoringFallbackReason: "timeout",
      explanationProvider: "llm",
      explanationModel: "Furen-omni",
    });

    // Legacy record with provider: "llm" and NO scoringProvider MUST resolve scoringProvider to "rules"
    const legacyExplainOnly = resolveMatchSources(
      JSON.stringify({
        provider: "llm",
        rankings: [],
      }),
      "llm",
      "Furen-omni",
    );
    expect(legacyExplainOnly).toEqual({
      scoringProvider: "rules",
      scoringModel: null,
      scoringFallbackReason: null,
      explanationProvider: "llm",
      explanationModel: "Furen-omni",
    });

    // Client timeout covers scoring (25s) + explanation (60s) + buffer
    expect(MATCH_CLIENT_TIMEOUT_MS).toBeGreaterThanOrEqual(95_000);
    // Dashboard follow-up filter status is accepted by parseFilters
    expect(parseFilters({ month: "all", status: "pendingReview" }).status).toBe(
      "pendingReview",
    );
  });
});
