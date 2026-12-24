import { describe, expect, it, vi } from "vitest";
import {
  MATCH_WEIGHTS,
  rankPets,
  type Candidate,
} from "../../src/lib/matching/engine";
import {
  buildPersonalizedSpeciesAdvice,
  buildPersonalizedSummary,
} from "../../src/lib/matching/rules-analysis";
import {
  anonymousSummary,
  explainMatches,
  isUnreliableOmniText,
  semanticAnswers,
} from "../../src/server/ai/matching";
import { omniMatchPrompt } from "../../src/server/ai/prompts/omni";
import {
  SYNTHETIC_ANSWERS,
  SYNTHETIC_CANDIDATES,
} from "../../scripts/test-iai-match";

const toProfiles = (list: typeof SYNTHETIC_CANDIDATES) =>
  list.map((p) => ({
    id: p.id,
    species: p.species,
    size: p.size,
    ageMonths: p.ageMonths,
    breed: p.breed,
    energy: p.energy,
    independence: p.independence,
    noise: p.noise,
    friendliness: p.friendliness,
    grooming: p.grooming,
    trainability: p.trainability,
    specialNeeds: p.specialNeeds,
  }));

describe("multi-dimensional weighted matching engine", () => {
  it("keeps base weights summing to 100 and produces progressive spread on synthetic data", () => {
    const sum = Object.values(MATCH_WEIGHTS).reduce((a, b) => a + b, 0);
    expect(sum).toBe(100);

    const ranked = rankPets(SYNTHETIC_ANSWERS, SYNTHETIC_CANDIDATES, {}, "zh-TW");
    expect(ranked).toHaveLength(10);
    const distinctScores = new Set(ranked.map((r) => r.fitScore));
    expect(distinctScores.size).toBeGreaterThanOrEqual(5);
    expect(ranked[0].fitScore).toBeGreaterThan(ranked[ranked.length - 1].fitScore);

    const reversed = rankPets(
      SYNTHETIC_ANSWERS,
      [...SYNTHETIC_CANDIDATES].reverse(),
      {},
      "zh-TW",
    );
    expect(reversed).toEqual(ranked);
  });

  it("assigns identical scores to candidates with identical traits regardless of ID", () => {
    const a: Candidate = { ...SYNTHETIC_CANDIDATES[0], id: "zz-pet-99" };
    const b: Candidate = { ...SYNTHETIC_CANDIDATES[0], id: "aa-pet-01" };
    const ranked = rankPets(SYNTHETIC_ANSWERS, [a, b], {}, "zh-TW");
    expect(ranked[0].fitScore).toBe(ranked[1].fitScore);
    expect(ranked[0].petId).toBe("aa-pet-01");
    expect(ranked[1].petId).toBe("zz-pet-99");
  });

  it("responds sensitively to quiet, schedule, play, space, grooming, training, and household preferences", () => {
    const vocalDog = SYNTHETIC_CANDIDATES.find((c) => c.id === "demo-dog-04")!;
    const quietOn = rankPets(
      { ...SYNTHETIC_ANSWERS, quiet: "1", noise: "0" },
      [vocalDog],
    )[0];
    const quietOff = rankPets(
      { ...SYNTHETIC_ANSWERS, quiet: "0", noise: "4" },
      [vocalDog],
    )[0];
    expect(quietOn.fitScore).toBeLessThan(quietOff.fitScore);

    const highEnergy = SYNTHETIC_CANDIDATES.find((c) => c.id === "demo-cat-04")!;
    const lowPlay = rankPets({ ...SYNTHETIC_ANSWERS, play: "0", exercise: "0" }, [
      highEnergy,
    ])[0];
    const highPlay = rankPets({ ...SYNTHETIC_ANSWERS, play: "2", exercise: "2" }, [
      highEnergy,
    ])[0];
    expect(lowPlay.fitScore).toBeLessThan(highPlay.fitScore);

    const needyPet: Candidate = {
      ...SYNTHETIC_CANDIDATES[0],
      id: "needy",
      independence: 2,
    };
    const lowHours = rankPets({ ...SYNTHETIC_ANSWERS, hours: "0" }, [needyPet])[0];
    const highHours = rankPets({ ...SYNTHETIC_ANSWERS, hours: "2" }, [needyPet])[0];
    expect(lowHours.fitScore).toBeLessThan(highHours.fitScore);

    const smallHome = rankPets(
      { ...SYNTHETIC_ANSWERS, area: "0", type: "0" },
      [vocalDog],
    )[0];
    const largeHome = rankPets(
      { ...SYNTHETIC_ANSWERS, area: "2", type: "2", yard: "1" },
      [vocalDog],
    )[0];
    expect(smallHome.fitScore).toBeLessThan(largeHome.fitScore);

    const highGroom = SYNTHETIC_CANDIDATES.find((c) => c.id === "demo-cat-03")!;
    const lowGroomCap = rankPets(
      { ...SYNTHETIC_ANSWERS, groom: "0", shed: "0", clean: "0" },
      [highGroom],
    )[0];
    const highGroomCap = rankPets(
      { ...SYNTHETIC_ANSWERS, groom: "2", shed: "4", clean: "1" },
      [highGroom],
    )[0];
    expect(lowGroomCap.fitScore).toBeLessThan(highGroomCap.fitScore);

    const lowTrain = SYNTHETIC_CANDIDATES.find((c) => c.id === "demo-dog-03")!;
    const novice = rankPets(
      { ...SYNTHETIC_ANSWERS, experience: "0", patience: "0", skill1: "0" },
      [lowTrain],
    )[0];
    const seasoned = rankPets(
      { ...SYNTHETIC_ANSWERS, experience: "1", patience: "4", skill1: "1" },
      [lowTrain],
    )[0];
    expect(novice.fitScore).toBeLessThan(seasoned.fitScore);

    const shyPet = SYNTHETIC_CANDIDATES.find((c) => c.id === "demo-cat-02")!;
    const withKids = rankPets(
      { ...SYNTHETIC_ANSWERS, kids: "1", other: "1" },
      [shyPet],
    )[0];
    const noKids = rankPets(
      { ...SYNTHETIC_ANSWERS, kids: "0", other: "0" },
      [shyPet],
    )[0];
    expect(withKids.fitScore).toBeLessThan(noKids.fitScore);
  });

  it("enforces hard cap at 45 and retains allergy cautions in zh-TW and en", () => {
    const highGroomCat = SYNTHETIC_CANDIDATES.find((c) => c.id === "demo-cat-03")!;
    const zh = rankPets(
      { ...SYNTHETIC_ANSWERS, allergy: "2" },
      [highGroomCat],
      {},
      "zh-TW",
    )[0];
    const en = rankPets(
      { ...SYNTHETIC_ANSWERS, allergy: "2" },
      [highGroomCat],
      {},
      "en",
    )[0];
    expect(zh.hard).toBe(true);
    expect(zh.fitScore).toBeLessThanOrEqual(45);
    expect(zh.cautions.join(" ")).toContain("過敏");
    expect(en.hard).toBe(true);
    expect(en.fitScore).toBeLessThanOrEqual(45);
    expect(en.cautions.join(" ")).toMatch(/allergies/i);

    const largeEnergetic = SYNTHETIC_CANDIDATES.find(
      (c) => c.id === "demo-dog-04",
    )!;
    const hardSpace = rankPets(
      { ...SYNTHETIC_ANSWERS, hours: "0", area: "0" },
      [largeEnergetic],
    )[0];
    expect(hardSpace.hard).toBe(true);
    expect(hardSpace.fitScore).toBeLessThanOrEqual(45);

    const lowGroomCat = SYNTHETIC_CANDIDATES.find((c) => c.id === "demo-cat-01")!;
    const lowZh = rankPets(
      { ...SYNTHETIC_ANSWERS, allergy: "2" },
      [lowGroomCat],
      {},
      "zh-TW",
    )[0];
    const lowEn = rankPets(
      { ...SYNTHETIC_ANSWERS, allergy: "2" },
      [lowGroomCat],
      {},
      "en",
    )[0];
    expect(lowZh.hard).toBe(false);
    expect(lowZh.cautions.join(" ")).toContain("重度過敏");
    expect(lowZh.cautions.join(" ")).toContain("勿依梳理需求斷定低敏");
    expect(lowEn.hard).toBe(false);
    expect(lowEn.cautions.join(" ")).toMatch(/hypoallergenic/i);
  });

  it("keeps spaceFit continuous across sizeDiff = 0 without penalizing extra space", () => {
    const mediumPet: Candidate = {
      ...SYNTHETIC_CANDIDATES[0],
      id: "space-m",
      size: "M",
      energy: 2,
      independence: 5,
      noise: 1,
      friendliness: 3,
      grooming: 1,
      trainability: 5,
      specialNeeds: false,
    };
    const baseAnswers = {
      hours: "1",
      trips: "0",
      work: "1",
      skill4: "0",
      independent: "1",
      play: "1",
      exercise: "1",
      groom: "1",
      clean: "1",
      money: "1",
      shed: "2",
      quiet: "0",
      noise: "2",
      sleep: "1",
      experience: "1",
      patience: "2",
      kids: "0",
      other: "0",
      allergy: "0",
      appearance: "0",
    };
    const tightlyUnder = rankPets(
      { ...baseAnswers, area: "0", type: "2", yard: "1", rent: "0" },
      [mediumPet],
    )[0];
    const slightlyOver = rankPets(
      { ...baseAnswers, area: "1", type: "0", yard: "0", rent: "1" },
      [mediumPet],
    )[0];
    const spacious = rankPets(
      { ...baseAnswers, area: "2", type: "1", yard: "0", rent: "0" },
      [mediumPet],
    )[0];
    expect(tightlyUnder.fitScore).toBeLessThanOrEqual(slightlyOver.fitScore);
    expect(slightlyOver.fitScore).toBeLessThanOrEqual(spacious.fitScore);
    expect(tightlyUnder.fitScore).toBe(98);
    expect(slightlyOver.fitScore).toBe(99);

    const smallEnergetic: Candidate = {
      ...mediumPet,
      id: "space-s-active",
      size: "S",
      energy: 4,
    };
    const activeAnswers = { ...baseAnswers, play: "2", exercise: "2" };
    const smallTight = rankPets(
      { ...activeAnswers, area: "0", type: "0", yard: "0", rent: "1" },
      [smallEnergetic],
    )[0];
    const smallYard = rankPets(
      { ...activeAnswers, area: "0", type: "0", yard: "1", rent: "1" },
      [smallEnergetic],
    )[0];
    const smallMid = rankPets(
      { ...activeAnswers, area: "1", type: "0", yard: "1", rent: "1" },
      [smallEnergetic],
    )[0];
    expect(smallTight.fitScore).toBeLessThanOrEqual(smallYard.fitScore);
    expect(smallYard.fitScore).toBeLessThanOrEqual(smallMid.fitScore);
  });

  it("emits numeric personalized reasons, species-differentiated tips, and avoids shedding/medical speculation", () => {
    const rankedZh = rankPets(SYNTHETIC_ANSWERS, SYNTHETIC_CANDIDATES, {}, "zh-TW");
    const catZh = rankedZh.find((r) => r.petId === "demo-cat-01")!;
    const dogZh = rankedZh.find((r) => r.petId === "demo-dog-01")!;
    expect(catZh.reasons[0]).toMatch(/\/5/);
    expect(catZh.firstWeekTips[0]).toContain("貓砂");
    expect(dogZh.firstWeekTips[0]).toContain("牽繩散步");
    expect([...catZh.reasons, ...catZh.firstWeekTips].join(" ")).not.toContain(
      "掉毛",
    );

    const rankedEn = rankPets(SYNTHETIC_ANSWERS, SYNTHETIC_CANDIDATES, {}, "en");
    const catEn = rankedEn.find((r) => r.petId === "demo-cat-01")!;
    expect(catEn.reasons[0]).toMatch(/\/5/);
    expect(catEn.firstWeekTips[0]).toMatch(/litter box/i);

    const speciesAdvice = buildPersonalizedSpeciesAdvice(
      { ...SYNTHETIC_ANSWERS, allergy: "2", quiet: "1" },
      rankedZh,
      toProfiles(SYNTHETIC_CANDIDATES),
      "zh-TW",
    );
    expect(speciesAdvice).toContain("重度過敏");
    expect(speciesAdvice).toContain("安靜");
    expect(speciesAdvice).not.toContain("掉毛");

    const summary = buildPersonalizedSummary(
      { ...SYNTHETIC_ANSWERS, quiet: "1", allergy: "1" },
      rankedZh,
      toProfiles(SYNTHETIC_CANDIDATES),
      "zh-TW",
    );
    expect(summary).toContain("偏好安靜");
    expect(summary).toContain("輕度過敏");
  });
});

describe("omni compact adapter protocol", () => {
  it("skips provider call when candidate list is empty", async () => {
    const provider = {
      mode: "omni" as const,
      explain: vi.fn(),
    };
    const res = await explainMatches(SYNTHETIC_ANSWERS, [], "zh-TW", provider);
    expect(res.provider).toBe("rules");
    expect(res.rankings).toEqual([]);
    expect(provider.explain).not.toHaveBeenCalled();
  });

  it("sends top 5 objective facts aligned with outputIds without noise or rule reasons/tips and preserves engine ranking/scores/cautions", async () => {
    const ranked = rankPets(
      { ...SYNTHETIC_ANSWERS, allergy: "2" },
      SYNTHETIC_CANDIDATES,
      {},
      "zh-TW",
    );
    const profiles = toProfiles(SYNTHETIC_CANDIDATES);
    const explain = vi.fn().mockResolvedValue({
      overallSummary:
        "依你的居家與照護條件整理前五隻候選，最終領養結果由收容所人員裁定。",
      speciesAdvice:
        "由於填答重度過敏，建議先與醫師及收容所討論過敏管理與毛髮整理。",
      pets: Array.from({ length: 5 }, (_, idx) => ({
        id: `P${idx + 1}`,
        reason: `AI 理由 ${idx + 1}：對應第 ${idx + 1} 隻候選的活動與聲量數值。`,
        tip: `AI 建議 ${idx + 1}：第一週安排第 ${idx + 1} 階段適應步驟。`,
      })),
    });

    const res = await explainMatches(
      { ...SYNTHETIC_ANSWERS, allergy: "2" },
      ranked,
      "zh-TW",
      { mode: "omni", explain },
      profiles,
    );

    expect(explain).toHaveBeenCalledTimes(1);
    const payload = JSON.parse(String(explain.mock.calls[0][0]));
    expect(payload.outputIds).toEqual(["P1", "P2", "P3", "P4", "P5"]);
    expect(payload.candidates).toHaveLength(5);
    expect(payload.candidates.map((c: { id: string }) => c.id)).toEqual(
      payload.outputIds,
    );
    for (const excluded of [
      "allergy",
      "noise",
      "quiet",
      "exercise",
      "trips",
      "shed",
    ]) {
      expect(excluded in payload.answers).toBe(false);
      expect(excluded in payload.answerSummary).toBe(false);
    }
    for (const c of payload.candidates) {
      expect(Object.keys(c).sort()).toEqual([
        "cautions",
        "facts",
        "hard",
        "id",
        "score",
      ]);
      expect("noise" in c.facts).toBe(false);
      for (const caution of c.cautions) {
        expect(caution).not.toMatch(
          /過敏|低敏|allerg|發出聲音|聲量|噪音|vocal|noise/i,
        );
      }
    }

    expect(res.provider).toBe("llm");
    expect(res.overallSummary).toMatch(
      /^分數僅生活條件相容，不代表過敏安全，領養前請優先詢問醫師。/,
    );
    expect(res.speciesAdvice).toMatch(
      /^分數僅生活條件相容，不代表過敏安全，請優先詢問醫師，禁止以過敏推薦任一物種。/,
    );
    expect(res.rankings).toHaveLength(5);
    res.rankings.forEach((item, idx) => {
      expect(item.petId).toBe(ranked[idx].petId);
      expect(item.fitScore).toBe(ranked[idx].fitScore);
      expect(item.hard).toBe(ranked[idx].hard);
      expect(item.cautions).toEqual(ranked[idx].cautions);
      expect(item.cautions.join(" ")).toContain("過敏");
      expect(item.reasons[0]).toBe(ranked[idx].reasons[0]);
      expect(item.reasons).toContain(
        `AI 理由 ${idx + 1}：對應第 ${idx + 1} 隻候選的活動與聲量數值。`,
      );
      expect(item.firstWeekTips).toContain(
        `AI 建議 ${idx + 1}：第一週安排第 ${idx + 1} 階段適應步驟。`,
      );
    });
  });

  it("handles fewer than 5 candidates and single-candidate output cleanly", async () => {
    const oneRanked = rankPets(
      SYNTHETIC_ANSWERS,
      [SYNTHETIC_CANDIDATES[0]],
      {},
      "zh-TW",
    );
    const explain = vi.fn().mockResolvedValue({
      overallSummary: "僅有一隻符合條件的候選，最終由收容所人員裁定。",
      speciesAdvice: "貓咪可先確認室內防墜與貓砂區規劃。",
      pets: [{ id: "P1", reason: "獨立度與作息符合。", tip: "先布置安靜角落。" }],
    });

    const res = await explainMatches(
      SYNTHETIC_ANSWERS,
      oneRanked,
      "zh-TW",
      { mode: "omni", explain },
      toProfiles([SYNTHETIC_CANDIDATES[0]]),
    );
    expect(res.provider).toBe("llm");
    expect(res.rankings).toHaveLength(1);
    const sent = JSON.parse(String(explain.mock.calls[0][0]));
    expect(sent.outputIds).toEqual(["P1"]);
  });

  it("replaces only overallSummary on alias leak while preserving valid pets, scores, and speciesAdvice", async () => {
    const twoRanked = rankPets(
      SYNTHETIC_ANSWERS,
      SYNTHETIC_CANDIDATES.slice(0, 2),
      {},
      "zh-TW",
    );
    const profiles = toProfiles(SYNTHETIC_CANDIDATES.slice(0, 2));
    const expectedSummary = buildPersonalizedSummary(
      SYNTHETIC_ANSWERS,
      twoRanked,
      profiles,
      "zh-TW",
    );
    const explain = vi.fn().mockResolvedValue({
      overallSummary: "建議先看 P1 與 P5，最終由人員裁定。",
      speciesAdvice: "建議確認室內作息與門窗防墜措施。",
      pets: [
        { id: "P1", reason: "獨立度高且適合你的作息。", tip: "先布置安靜角落。" },
        { id: "P2", reason: "活動量適中且好相處。", tip: "建立固定遊戲時段。" },
      ],
    });
    const res = await explainMatches(
      SYNTHETIC_ANSWERS,
      twoRanked,
      "zh-TW",
      { mode: "omni", explain },
      profiles,
    );
    expect(res.provider).toBe("llm");
    expect(explain).toHaveBeenCalledTimes(1);
    expect(res.overallSummary).toContain(expectedSummary);
    expect(res.overallSummary).toContain("依問卷整理");
    expect(res.overallSummary).not.toMatch(/P\d+/i);
    expect(res.speciesAdvice).toBe("建議確認室內作息與門窗防墜措施。");
    expect(res.rankings.map((r) => [r.petId, r.fitScore, r.hard])).toEqual(
      twoRanked.map((r) => [r.petId, r.fitScore, r.hard]),
    );
    expect(res.rankings[0].reasons).toContain("獨立度高且適合你的作息。");
    expect(res.rankings[1].firstWeekTips).toContain("建立固定遊戲時段。");
  });

  it("replaces only speciesAdvice on alias leak (including P8/P9) in zh-TW and en", async () => {
    const twoRanked = rankPets(
      SYNTHETIC_ANSWERS,
      SYNTHETIC_CANDIDATES.slice(0, 2),
      {},
      "zh-TW",
    );
    const profiles = toProfiles(SYNTHETIC_CANDIDATES.slice(0, 2));
    const expectedAdvice = buildPersonalizedSpeciesAdvice(
      SYNTHETIC_ANSWERS,
      twoRanked,
      profiles,
      "zh-TW",
    );
    const explain = vi.fn().mockResolvedValue({
      overallSummary: "前段名單適合居家作息，最終由收容所人員裁定。",
      speciesAdvice: "可以優先比較（P8、P9）。",
      pets: [
        { id: "P1", reason: "理由 A 與作息相符。", tip: "建議 A 先布置環境。" },
        { id: "P2", reason: "理由 B 活動量合適。", tip: "建議 B 安排散步。" },
      ],
    });
    const res = await explainMatches(
      SYNTHETIC_ANSWERS,
      twoRanked,
      "zh-TW",
      { mode: "omni", explain },
      profiles,
    );
    expect(res.provider).toBe("llm");
    expect(explain).toHaveBeenCalledTimes(1);
    expect(res.overallSummary).toBe(
      "前段名單適合居家作息，最終由收容所人員裁定。",
    );
    expect(res.speciesAdvice).toContain(expectedAdvice);
    expect(res.speciesAdvice).toContain("依問卷整理");
    expect(res.speciesAdvice).not.toMatch(/P\d+/i);
    expect(res.rankings.map((r) => [r.petId, r.fitScore])).toEqual(
      twoRanked.map((r) => [r.petId, r.fitScore]),
    );

    const explainEn = vi.fn().mockResolvedValue({
      overallSummary: "Top matches fit your routine; staff make the final decision.",
      speciesAdvice: "Compare P8 and P9 outdoors.",
      pets: [
        { id: "P1", reason: "Reason A matches pace.", tip: "Tip A quiet zone." },
        { id: "P2", reason: "Reason B fits play.", tip: "Tip B leash walks." },
      ],
    });
    const resEn = await explainMatches(
      SYNTHETIC_ANSWERS,
      twoRanked,
      "en",
      { mode: "omni", explain: explainEn },
      profiles,
    );
    expect(resEn.provider).toBe("llm");
    expect(resEn.speciesAdvice).toContain("questionnaire");
    expect(resEn.speciesAdvice).not.toMatch(/P\d+/i);
  });

  it("replaces self-alias in pet reason/tip and rejects cross-pet alias leaks", async () => {
    const twoRanked = rankPets(
      SYNTHETIC_ANSWERS,
      SYNTHETIC_CANDIDATES.slice(0, 2),
      {},
      "zh-TW",
    );
    const profiles = toProfiles(SYNTHETIC_CANDIDATES.slice(0, 2));
    const selfAliasExplain = vi.fn().mockResolvedValue({
      overallSummary: "前段名單適合日常作息，最終由收容所人員裁定。",
      speciesAdvice: "見面時請向收容所確認互動習慣。",
      pets: [
        { id: "P1", reason: "P1 性格穩定。", tip: "先讓 P1 熟悉安靜角落。" },
        { id: "P2", reason: "P2 活動量適中。", tip: "陪 P2 進行室內遊戲。" },
      ],
    });
    const selfRes = await explainMatches(
      SYNTHETIC_ANSWERS,
      twoRanked,
      "zh-TW",
      { mode: "omni", explain: selfAliasExplain },
      profiles,
    );
    expect(selfRes.provider).toBe("llm");
    expect(selfRes.rankings[0].reasons).toContain("這隻毛孩 性格穩定。");
    expect(selfRes.rankings[0].firstWeekTips).toContain("先讓 這隻毛孩 熟悉安靜角落。");
    expect(selfRes.rankings[1].reasons).toContain("這隻毛孩 活動量適中。");
    expect(selfRes.rankings[1].firstWeekTips).toContain("陪 這隻毛孩 進行室內遊戲。");
    expect(
      [...selfRes.rankings[0].reasons, ...selfRes.rankings[0].firstWeekTips].join(" "),
    ).not.toMatch(/P\d+/i);

    const selfAliasEn = vi.fn().mockResolvedValue({
      overallSummary: "Balanced matches; staff make the final decision.",
      speciesAdvice: "Confirm daily habits during the visit.",
      pets: [
        { id: "P1", reason: "P1 is calm.", tip: "Let P1 rest quietly." },
        { id: "P2", reason: "P2 is playful.", tip: "Walk P2 gently." },
      ],
    });
    const selfResEn = await explainMatches(
      SYNTHETIC_ANSWERS,
      twoRanked,
      "en",
      { mode: "omni", explain: selfAliasEn },
      profiles,
    );
    expect(selfResEn.provider).toBe("llm");
    expect(selfResEn.rankings[0].reasons).toContain("this pet is calm.");
    expect(selfResEn.rankings[0].firstWeekTips).toContain("Let this pet rest quietly.");

    const crossAlias = vi.fn().mockResolvedValue({
      overallSummary: "摘要文字，最終由人員裁定。",
      speciesAdvice: "建議文字。",
      pets: [
        { id: "P1", reason: "比 P2 更安靜。", tip: "建議 A" },
        { id: "P2", reason: "理由 B", tip: "建議 B" },
      ],
    });
    const crossRes = await explainMatches(
      SYNTHETIC_ANSWERS,
      twoRanked,
      "zh-TW",
      { mode: "omni", explain: crossAlias },
      profiles,
    );
    expect(crossRes.provider).toBe("rules");
    expect(crossAlias).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(crossAlias.mock.calls[0][0])).retryCorrection).toBeUndefined();
    expect(JSON.parse(String(crossAlias.mock.calls[1][0])).retryCorrection).toContain(
      "cross_pet_or_blank_alias_in_pet",
    );

    const dupAfterSanitize = vi.fn().mockResolvedValue({
      overallSummary: "摘要文字，最終由人員裁定。",
      speciesAdvice: "建議文字。",
      pets: [
        { id: "P1", reason: "P1很安靜", tip: "建議 A" },
        { id: "P2", reason: "P2很安靜", tip: "建議 B" },
      ],
    });
    const dupRes = await explainMatches(
      SYNTHETIC_ANSWERS,
      twoRanked,
      "zh-TW",
      { mode: "omni", explain: dupAfterSanitize },
      profiles,
    );
    expect(dupRes.provider).toBe("rules");
    expect(dupAfterSanitize).toHaveBeenCalledTimes(2);
  });

  it("forces local severe allergy summaries, drops any allergy/medical AI fields, and keeps valid individual items", async () => {
    const allergyAnswers = { ...SYNTHETIC_ANSWERS, allergy: "2" };
    const twoRanked = rankPets(
      allergyAnswers,
      SYNTHETIC_CANDIDATES.slice(0, 2),
      {},
      "zh-TW",
    );
    const profiles = toProfiles(SYNTHETIC_CANDIDATES.slice(0, 2));

    const claimExplain = vi.fn().mockResolvedValue({
      overallSummary: "這些毛孩屬於低敏品種，最終由人員裁定。",
      speciesAdvice: "因過敏程度高所以建議優先養貓。",
      pets: [
        { id: "P1", reason: "獨立度高且適合你的作息。", tip: "過去獨處時有固定窩著的角落嗎？" },
        { id: "P2", reason: "活動量適中且好相處。", tip: "過去接觸陌生訪客時表現如何？" },
      ],
    });
    const claimRes = await explainMatches(
      allergyAnswers,
      twoRanked,
      "zh-TW",
      { mode: "omni", explain: claimExplain },
      profiles,
    );
    expect(claimRes.provider).toBe("llm");
    expect(claimExplain).toHaveBeenCalledTimes(1);
    expect(claimRes.overallSummary).toMatch(
      /^分數僅生活條件相容，不代表過敏安全，領養前請優先詢問醫師。/,
    );
    expect(claimRes.speciesAdvice).toMatch(
      /^分數僅生活條件相容，不代表過敏安全，請優先詢問醫師，禁止以過敏推薦任一物種。/,
    );
    expect(claimRes.speciesAdvice).not.toContain("優先養貓");
    expect(claimRes.rankings[0].reasons).toContain("獨立度高且適合你的作息。");
    expect(claimRes.rankings[1].reasons).toContain("活動量適中且好相處。");

    const enExplain = vi.fn().mockResolvedValue({
      overallSummary: "AI summary even without allergy words.",
      speciesAdvice: "AI says cats are safer.",
      pets: [
        { id: "P1", reason: "Independence 4/5 fits your routine.", tip: "How did this pet act around new sounds?" },
        { id: "P2", reason: "Energy 3/5 suits a steady pace.", tip: "How did this pet respond to brushing?" },
      ],
    });
    const enRes = await explainMatches(
      allergyAnswers,
      twoRanked,
      "en",
      { mode: "omni", explain: enExplain },
      profiles,
    );
    expect(enRes.provider).toBe("llm");
    expect(enRes.overallSummary).toMatch(
      /^Scores reflect lifestyle compatibility only, not allergy safety; consult a doctor first before adopting\./,
    );
    expect(enRes.speciesAdvice).toMatch(
      /^Scores reflect lifestyle compatibility only, not allergy safety; consult a doctor first, and do not choose or recommend any species based on allergies\./,
    );
    expect(enRes.speciesAdvice).not.toContain("AI says");

    const petFieldDrop = vi.fn().mockResolvedValue({
      overallSummary: "前段名單適合你的作息，最終由人員裁定。",
      speciesAdvice: "填答重度過敏，並非低敏，見面時請確認互動習慣。",
      pets: [
        { id: "P1", reason: "梳理需求低，是低敏貓咪。", tip: "過去使用貓砂時有特別偏好嗎？" },
        { id: "P2", reason: "活動量適中且好相處。", tip: "牠過去在等餐時常出聲嗎？" },
      ],
    });
    const petDropRes = await explainMatches(
      allergyAnswers,
      twoRanked,
      "zh-TW",
      { mode: "omni", explain: petFieldDrop },
      profiles,
    );
    expect(petDropRes.provider).toBe("llm");
    expect(petFieldDrop).toHaveBeenCalledTimes(1);
    expect(petDropRes.speciesAdvice).not.toContain("並非低敏");
    expect(petDropRes.rankings[0].reasons).toEqual(twoRanked[0].reasons);
    expect(petDropRes.rankings[0].firstWeekTips).toContain(
      "過去使用貓砂時有特別偏好嗎？",
    );
    expect(petDropRes.rankings[1].reasons).toContain("活動量適中且好相處。");

    const allDroppedSevere = vi.fn().mockResolvedValue({
      overallSummary: "摘要文字，最終由人員裁定。",
      speciesAdvice: "建議文字。",
      pets: [
        { id: "P1", reason: "低敏且醫療狀況良好。", tip: "過去每週運動 30 分鐘嗎？" },
        { id: "P2", reason: "不容易過敏的貓咪。", tip: "這隻需要診斷或處方飲食嗎？" },
      ],
    });
    const allDroppedRes = await explainMatches(
      allergyAnswers,
      twoRanked,
      "zh-TW",
      { mode: "omni", explain: allDroppedSevere },
      profiles,
    );
    expect(allDroppedRes.provider).toBe("rules");
    expect(allDroppedSevere).toHaveBeenCalledTimes(2);
    expect(allDroppedRes.overallSummary).toMatch(/^分數僅生活條件相容/);
    expect(allDroppedRes.overallSummary).not.toMatch(/每日在家|室內 10–25 坪|初次飼養/);
    expect(allDroppedRes.speciesAdvice).toMatch(/禁止以過敏推薦任一物種/);
    expect(allDroppedRes.speciesAdvice).not.toMatch(/重度過敏，無論考慮貓或狗|偏好安靜/);
  });

  it("strips noise inputs/cautions from omni payload, filters noise/quietness and questionnaire echoes across AI fields, and shortens severe allergy fallback", async () => {
    const vocalAnswers = { ...SYNTHETIC_ANSWERS, quiet: "1", noise: "0" };
    const vocalDog = SYNTHETIC_CANDIDATES.find((c) => c.id === "demo-dog-04")!;
    const calmCat = SYNTHETIC_CANDIDATES.find((c) => c.id === "demo-cat-01")!;
    const ranked = rankPets(vocalAnswers, [vocalDog, calmCat], {}, "zh-TW");
    const profiles = toProfiles([vocalDog, calmCat]);
    expect(
      ranked.find((r) => r.petId === "demo-dog-04")!.cautions,
    ).toContain("可能較常發出聲音");

    const explainZh = vi.fn().mockResolvedValue({
      overallSummary: "依你目前的條件（每日在家 4–8 小時、10–25 坪、初次飼養），推薦這些毛孩。",
      speciesAdvice: "這類毛孩整體安靜度不錯，符合你的噪音容忍度。",
      pets: [
        {
          id: "P1",
          reason: "聲量 1/5 等於很安靜，適合怕吵的家庭。",
          tip: "這隻毛孩平常安靜度高嗎？",
        },
        {
          id: "P2",
          reason: "活動量偏高，平時需固定互動消耗精力。",
          tip: "過去在收容所遇到陌生人會主動靠近嗎？",
        },
      ],
    });
    const resZh = await explainMatches(
      vocalAnswers,
      ranked,
      "zh-TW",
      { mode: "omni", explain: explainZh },
      profiles,
    );
    expect(resZh.provider).toBe("llm");
    const sent = JSON.parse(String(explainZh.mock.calls[0][0]));
    expect("noise" in sent.answers).toBe(false);
    expect("quiet" in sent.answers).toBe(false);
    expect("noise" in sent.answerSummary).toBe(false);
    expect("quiet" in sent.answerSummary).toBe(false);
    expect(Object.keys(sent.answers).sort()).toEqual([
      "area",
      "careCheckup",
      "experience",
      "groom",
      "hours",
      "independent",
      "kids",
      "other",
      "play",
      "work",
    ]);
    for (const c of sent.candidates) {
      expect("noise" in c.facts).toBe(false);
      expect(c.cautions.join(" ")).not.toMatch(/發出聲音|聲量|噪音|vocal|noise/i);
    }
    const p2Idx = ranked.findIndex((r) => r.petId === "demo-dog-04");
    expect(p2Idx).toBe(1);
    expect(resZh.rankings[p2Idx].cautions).toContain("可能較常發出聲音");
    expect(resZh.overallSummary).toContain("依問卷整理");
    expect(resZh.speciesAdvice).toContain("依問卷整理");
    expect(resZh.rankings[0].reasons).not.toContain(
      "聲量 1/5 等於很安靜，適合怕吵的家庭。",
    );
    expect(resZh.rankings[0].firstWeekTips).not.toContain(
      "這隻毛孩平常安靜度高嗎？",
    );
    expect(resZh.rankings[1].reasons).toContain(
      "活動量偏高，平時需固定互動消耗精力。",
    );
    expect(resZh.rankings[1].firstWeekTips).toContain(
      "過去在收容所遇到陌生人會主動靠近嗎？",
    );

    const explainEn = vi.fn().mockResolvedValue({
      overallSummary: "Energy 3/5, independence 4/5, grooming 2/5 match your profile.",
      speciesAdvice: "Observe interactions during your visit; shelter staff decide.",
      pets: [
        {
          id: "P1",
          reason: "Low volume and quiet temperament fit your noise tolerance.",
          tip: "Does this pet stay quiet when guests arrive?",
        },
        {
          id: "P2",
          reason: "Higher energy means steady play helps it settle.",
          tip: "Which toys kept this pet engaged at the shelter?",
        },
      ],
    });
    const rankedEn = rankPets(
      { ...vocalAnswers, allergy: "2" },
      [vocalDog, calmCat],
      {},
      "en",
    );
    const resEn = await explainMatches(
      { ...vocalAnswers, allergy: "2" },
      rankedEn,
      "en",
      { mode: "omni", explain: explainEn },
      profiles,
    );
    expect(resEn.provider).toBe("llm");
    const sentEn = JSON.parse(String(explainEn.mock.calls[0][0]));
    expect(
      sentEn.candidates.flatMap((c: { cautions: string[] }) => c.cautions).join(" "),
    ).not.toMatch(/May be vocal|noise|allerg/i);
    expect(resEn.overallSummary).toMatch(
      /^Scores reflect lifestyle compatibility only, not allergy safety; consult a doctor first before adopting\. Observe each pet's comfort/,
    );
    expect(resEn.overallSummary).not.toMatch(/under 4|4–8|first-time caregiver/i);
    expect(resEn.speciesAdvice).toMatch(
      /^Scores reflect lifestyle compatibility only, not allergy safety; consult a doctor first, and do not choose or recommend any species based on allergies\. Compare individual routines/,
    );
    expect(resEn.rankings[0].reasons).not.toContain(
      "Low volume and quiet temperament fit your noise tolerance.",
    );
    expect(resEn.rankings[0].firstWeekTips).not.toContain(
      "Does this pet stay quiet when guests arrive?",
    );
    expect(resEn.rankings[1].reasons).toContain(
      "Higher energy means steady play helps it settle.",
    );

    const retryExplain = vi.fn().mockResolvedValue({
      overallSummary: "噪音低。",
      speciesAdvice: "安靜度高。",
      pets: [
        {
          id: "P1",
          reason: "聲量低且很安靜。",
          tip: "安靜度如何？",
        },
        {
          id: "P2",
          reason: "噪音容忍度相符。",
          tip: "過去會吵嗎？",
        },
      ],
    });
    const retryRes = await explainMatches(
      vocalAnswers,
      ranked,
      "zh-TW",
      {
        mode: "omni",
        explain: vi
          .fn()
          .mockResolvedValueOnce({
            overallSummary: "噪音低。",
            speciesAdvice: "安靜度高。",
            pets: [
              { id: "P1", reason: "很安靜。", tip: "愛叫嗎？" },
              { id: "P2", reason: "聲量高。", tip: "會吠叫嗎？" },
            ],
          })
          .mockImplementationOnce(retryExplain),
      },
      profiles,
    );
    expect(retryRes.provider).toBe("rules");
    expect(retryExplain).toHaveBeenCalledTimes(1);
    const retryPayload = JSON.parse(String(retryExplain.mock.calls[0][0]));
    expect(retryPayload.retryCorrection).toContain("no quietness/noise/volume/tolerance claims");
    expect(retryPayload.retryCorrection).toContain("no generalizing cats/dogs");
  });

  it("excludes exercise, trips, shed, and allergy from omni payload while preserving them for local scoring and helpers", async () => {
    const richAnswers = {
      ...SYNTHETIC_ANSWERS,
      exercise: "2",
      trips: "2",
      shed: "0",
      allergy: "1",
    };
    expect(anonymousSummary(richAnswers).exercise).toBe(2);
    expect(anonymousSummary(richAnswers).trips).toBe(2);
    expect(anonymousSummary(richAnswers).shed).toBe(0);
    expect(anonymousSummary(richAnswers).allergy).toBe(1);
    expect(semanticAnswers(richAnswers, "zh-TW").exercise).toBeDefined();
    expect(semanticAnswers(richAnswers, "zh-TW").trips).toBeDefined();
    expect(semanticAnswers(richAnswers, "zh-TW").shed).toBeDefined();
    expect(semanticAnswers(richAnswers, "zh-TW").allergy).toBeDefined();

    const ranked = rankPets(
      richAnswers,
      SYNTHETIC_CANDIDATES.slice(0, 2),
      {},
      "zh-TW",
    );
    const explain = vi.fn().mockResolvedValue({
      overallSummary: "前段候選符合日常作息，最終領養決定由收容所人員裁定。",
      speciesAdvice: "建議見面時向收容所人員確認毛孩日常互動與發聲習慣。",
      pets: [
        {
          id: "P1",
          reason: "獨立度與你在家時間及空間條件相符。",
          tip: "第一週是否先安排固定安靜的休息角落？",
        },
        {
          id: "P2",
          reason: "聲量較低，符合你偏好安靜的需求。",
          tip: "牠平時對門鈴聲與陌生來客的反應如何？",
        },
      ],
    });
    const res = await explainMatches(
      richAnswers,
      ranked,
      "zh-TW",
      { mode: "omni", explain },
      toProfiles(SYNTHETIC_CANDIDATES.slice(0, 2)),
    );
    expect(res.provider).toBe("llm");
    const sent = JSON.parse(String(explain.mock.calls[0][0]));
    for (const key of ["exercise", "trips", "shed", "allergy"]) {
      expect(key in sent.answers).toBe(false);
      expect(key in sent.answerSummary).toBe(false);
    }
    expect(sent.answers.hours).toBe(1);
    expect(sent.answers.play).toBe(1);
    expect(omniMatchPrompt.length).toBeLessThan(2200);
    expect(omniMatchPrompt).toContain("繁體中文規則");
    expect(omniMatchPrompt).toContain("？");
    expect(omniMatchPrompt).toContain("純室內");
    expect(omniMatchPrompt).toContain("人獸收容所");
    expect(omniMatchPrompt).toContain("strictly indoor");
    expect(omniMatchPrompt).toContain("numeric values");
    expect(omniMatchPrompt).toContain("past habits");
  });

  it("filters unreliable omni sentences per field without discarding valid fields, and falls back to rules if all AI text is filtered", async () => {
    expect(isUnreliableOmniText("你應該年紀較長或已退休。")).toBe(true);
    expect(isUnreliableOmniText("這隻貓掉毛量偏少。")).toBe(true);
    expect(isUnreliableOmniText("並非低敏品種，請確認過敏狀況。")).toBe(true);
    expect(isUnreliableOmniText("這隻毛孩不需要任何醫療照護。")).toBe(true);
    expect(isUnreliableOmniText("每週運動 2-3 次就足夠了。")).toBe(true);
    expect(isUnreliableOmniText("每週 30 分鐘陪玩就夠。")).toBe(true);
    expect(isUnreliableOmniText("每天散步 20 分鐘。")).toBe(true);
    expect(isUnreliableOmniText("30 分鐘散步適合牠。")).toBe(true);
    expect(isUnreliableOmniText("建議每週遛狗 3 次。")).toBe(true);
    expect(isUnreliableOmniText("可以帶貓外出散步適應。")).toBe(true);
    expect(
      isUnreliableOmniText("第一週可帶這隻毛孩出門散步嗎？", { isCat: true }),
    ).toBe(true);
    expect(
      isUnreliableOmniText("第一週可帶這隻毛孩出門散步嗎？", { isCat: false }),
    ).toBe(false);
    expect(isUnreliableOmniText("最終由人獸收容所裁定。")).toBe(true);
    expect(isUnreliableOmniText("你家很安靜，適合牠。")).toBe(true);
    expect(isUnreliableOmniText("Your home seems quiet and fits this pet.")).toBe(
      true,
    );
    expect(
      isUnreliableOmniText("Avoid taking your cat outside during week one."),
    ).toBe(false);
    expect(
      isUnreliableOmniText("這隻熟齡貓適合你的作息，請保持純室內並避免帶貓外出。"),
    ).toBe(false);
    expect(
      isUnreliableOmniText("聲量偏低，符合你偏好安靜的需求，請問牠獨處時常叫嗎？"),
    ).toBe(false);

    const twoRanked = rankPets(
      SYNTHETIC_ANSWERS,
      SYNTHETIC_CANDIDATES.slice(0, 2),
      {},
      "zh-TW",
    );
    const profiles = toProfiles(SYNTHETIC_CANDIDATES.slice(0, 2));
    const partialBad = vi.fn().mockResolvedValue({
      overallSummary: "前段候選整體合適，最終由人獸收容所裁定。",
      speciesAdvice: "見面時請確認牠的日常作息與室內門窗安全。",
      pets: [
        {
          id: "P1",
          reason: "這隻貓掉毛量不多，適合退休的飼主。",
          tip: "第一週是否需要準備獨立貓砂盆？",
        },
        {
          id: "P2",
          reason: "獨立度高，較能配合平日外出時的節奏。",
          tip: "可以每週帶貓外出散步 3 次嗎？",
        },
      ],
    });
    const partialRes = await explainMatches(
      SYNTHETIC_ANSWERS,
      twoRanked,
      "zh-TW",
      { mode: "omni", explain: partialBad },
      profiles,
    );
    expect(partialRes.provider).toBe("llm");
    expect(partialBad).toHaveBeenCalledTimes(1);
    expect(partialRes.overallSummary).toContain("依問卷整理");
    expect(partialRes.overallSummary).not.toContain("人獸收容所");
    expect(partialRes.speciesAdvice).toBe(
      "見面時請確認牠的日常作息與室內門窗安全。",
    );
    expect(partialRes.rankings[0].reasons).toEqual(twoRanked[0].reasons);
    expect(partialRes.rankings[0].firstWeekTips).toContain(
      "第一週是否需要準備獨立貓砂盆？",
    );
    expect(partialRes.rankings[1].reasons).toContain(
      "獨立度高，較能配合平日外出時的節奏。",
    );
    expect(partialRes.rankings[1].firstWeekTips[0]).toMatch(/\/5|特殊照護需求/);
    expect(partialRes.rankings[1].firstWeekTips[0]).toMatch(/？$/);
    expect(partialRes.rankings[1].firstWeekTips[0]).not.toMatch(/每週|外出散步/);
    expect(partialRes.rankings[1].firstWeekTips).toContain(
      twoRanked[1].firstWeekTips[0],
    );

    const threeRanked = rankPets(
      SYNTHETIC_ANSWERS,
      SYNTHETIC_CANDIDATES.slice(0, 3),
      {},
      "zh-TW",
    );
    const threeProfiles = toProfiles(SYNTHETIC_CANDIDATES.slice(0, 3));
    const dupAndTimeTip = vi.fn().mockResolvedValue({
      overallSummary: "前段候選符合日常作息，最終領養決定由收容所人員裁定。",
      speciesAdvice: "見面時請向收容所人員確認毛孩日常互動與發聲習慣。",
      pets: [
        {
          id: "P1",
          reason: "獨立度高且符合你的作息。",
          tip: "牠過去遇到門鈴聲時會有反應嗎？",
        },
        {
          id: "P2",
          reason: "聲量表現穩定且容易相處。",
          tip: "牠過去遇到門鈴聲時會有反應嗎？",
        },
        {
          id: "P3",
          reason: "活動表現與居家節奏相容。",
          tip: "無法根據現有資料判斷，請現場評估 20 分鐘陪玩。",
        },
      ],
    });
    const dupTipRes = await explainMatches(
      SYNTHETIC_ANSWERS,
      threeRanked,
      "zh-TW",
      { mode: "omni", explain: dupAndTimeTip },
      threeProfiles,
    );
    expect(dupTipRes.provider).toBe("llm");
    expect(dupAndTimeTip).toHaveBeenCalledTimes(1);
    expect(dupTipRes.rankings[0].firstWeekTips).toContain(
      "牠過去遇到門鈴聲時會有反應嗎？",
    );
    expect(dupTipRes.rankings[1].firstWeekTips[0]).toMatch(/\/5|特殊照護需求/);
    expect(dupTipRes.rankings[1].firstWeekTips[0]).toMatch(/？$/);
    expect(dupTipRes.rankings[2].firstWeekTips[0]).toMatch(/\/5|特殊照護需求/);
    expect(dupTipRes.rankings[2].firstWeekTips[0]).not.toMatch(/20 分鐘|無法根據/);
    expect(dupTipRes.rankings[1].firstWeekTips[0]).not.toBe(
      dupTipRes.rankings[2].firstWeekTips[0],
    );

    const dupTipEn = vi.fn().mockResolvedValue({
      overallSummary: "Top matches fit your routine; staff make the final decision.",
      speciesAdvice: "Confirm daily habits during the shelter visit.",
      pets: [
        {
          id: "P1",
          reason: "Traits match your daily routine.",
          tip: "How did this pet react to doorbell sounds?",
        },
        {
          id: "P2",
          reason: "Calm profile aligns with your preferences.",
          tip: "How did this pet react to doorbell sounds?",
        },
        {
          id: "P3",
          reason: "Balanced energy fits your home.",
          tip: "Walk this pet 30 minutes a day?",
        },
      ],
    });
    const dupTipEnRes = await explainMatches(
      SYNTHETIC_ANSWERS,
      threeRanked,
      "en",
      { mode: "omni", explain: dupTipEn },
      threeProfiles,
    );
    expect(dupTipEnRes.provider).toBe("llm");
    expect(dupTipEnRes.rankings[1].firstWeekTips[0]).toMatch(
      /\/5|special care needs/,
    );
    expect(dupTipEnRes.rankings[1].firstWeekTips[0]).toMatch(/\?$/);
    expect(dupTipEnRes.rankings[2].firstWeekTips[0]).toMatch(
      /\/5|special care needs/,
    );
    expect(dupTipEnRes.rankings[2].firstWeekTips[0]).not.toMatch(/30 minutes/i);
    expect(dupTipEnRes.rankings[1].firstWeekTips[0]).not.toBe(
      dupTipEnRes.rankings[2].firstWeekTips[0],
    );

    const allBad = vi.fn().mockResolvedValue({
      overallSummary: "最後由人獸收容所裁定。",
      speciesAdvice: "因為你家很安靜且掉毛少，貓咪都很適合。",
      pets: [
        {
          id: "P1",
          reason: "推測你的年齡偏大，應該適合這隻毛孩。",
          tip: "建議每週帶貓外出 2 次就足夠了。",
        },
        {
          id: "P2",
          reason: "掉毛量少，符合你平常清潔習慣。",
          tip: "每週遛狗 3 次是否足夠消耗體力？",
        },
      ],
    });
    const allBadRes = await explainMatches(
      SYNTHETIC_ANSWERS,
      twoRanked,
      "zh-TW",
      { mode: "omni", explain: allBad },
      profiles,
    );
    expect(allBadRes.provider).toBe("rules");
    expect(allBad).toHaveBeenCalledTimes(2);
    expect(allBadRes.rankings).toEqual(twoRanked);
  });

  it.each<[string, unknown]>([
    [
      "wrong order",
      {
        overallSummary: "摘要文字，最終由人員裁定。",
        speciesAdvice: "建議文字。",
        pets: [
          { id: "P2", reason: "理由 A", tip: "建議 A" },
          { id: "P1", reason: "理由 B", tip: "建議 B" },
        ],
      },
    ],
    [
      "extra unexpected alias",
      {
        overallSummary: "摘要文字，最終由人員裁定。",
        speciesAdvice: "建議文字。",
        pets: [
          { id: "P1", reason: "理由 A", tip: "建議 A" },
          { id: "P2", reason: "理由 B", tip: "建議 B" },
          { id: "P3", reason: "理由 C", tip: "建議 C" },
        ],
      },
    ],
    [
      "batch-identical reasons",
      {
        overallSummary: "摘要文字，最終由人員裁定。",
        speciesAdvice: "建議文字。",
        pets: [
          { id: "P1", reason: "完全相同的理由", tip: "建議 A" },
          { id: "P2", reason: "完全相同的理由", tip: "建議 B" },
        ],
      },
    ],
    [
      "batch-identical tips",
      {
        overallSummary: "摘要文字，最終由人員裁定。",
        speciesAdvice: "建議文字。",
        pets: [
          { id: "P1", reason: "理由 A", tip: "完全相同建議" },
          { id: "P2", reason: "理由 B", tip: "完全相同建議" },
        ],
      },
    ],
    [
      "blank reason",
      {
        overallSummary: "摘要文字，最終由人員裁定。",
        speciesAdvice: "建議文字。",
        pets: [
          { id: "P1", reason: "   ", tip: "建議 A" },
          { id: "P2", reason: "理由 B", tip: "建議 B" },
        ],
      },
    ],
    [
      "extra unknown property",
      {
        overallSummary: "摘要文字，最終由人員裁定。",
        speciesAdvice: "建議文字。",
        extraField: true,
        pets: [
          { id: "P1", reason: "理由 A", tip: "建議 A" },
          { id: "P2", reason: "理由 B", tip: "建議 B" },
        ],
      },
    ],
  ])("rejects %s, retries once, and falls back to rules", async (_label, bad) => {
    const twoRanked = rankPets(
      SYNTHETIC_ANSWERS,
      SYNTHETIC_CANDIDATES.slice(0, 2),
      {},
      "zh-TW",
    );
    const explain = vi.fn().mockResolvedValue(bad);
    const res = await explainMatches(
      SYNTHETIC_ANSWERS,
      twoRanked,
      "zh-TW",
      { mode: "omni", explain },
      toProfiles(SYNTHETIC_CANDIDATES.slice(0, 2)),
    );
    expect(res.provider).toBe("rules");
    expect(explain).toHaveBeenCalledTimes(2);
  });

  it("maps hours/play/area qualitatively in omni answerSummary, blocks time/area numbers, quiet/noise ratings, and no-companionship claims, keeps only first partially duplicated reason, and uses short observation fallback on blocked summaries", async () => {
    const threeRanked = rankPets(
      SYNTHETIC_ANSWERS,
      SYNTHETIC_CANDIDATES.slice(0, 3),
      {},
      "zh-TW",
    );
    const threeProfiles = toProfiles(SYNTHETIC_CANDIDATES.slice(0, 3));
    expect(semanticAnswers(SYNTHETIC_ANSWERS, "zh-TW").hours.meaning).toContain(
      "小時",
    );

    const explainZh = vi.fn().mockResolvedValue({
      overallSummary:
        "依你目前的條件（每日在家 4–8 小時、10–25 坪、初次飼養），推薦這些毛孩。",
      speciesAdvice: "這隻毛孩適合無人陪伴。",
      pets: [
        {
          id: "P1",
          reason: "活動表現穩定，日常互動節奏容易建立。",
          tip: "過去在收容所最喜歡哪種互動方式？",
        },
        {
          id: "P2",
          reason: "活動表現穩定，日常互動節奏容易建立。",
          tip: "牠平日在室內最常待在哪個休息角落？",
        },
        {
          id: "P3",
          reason: "獨立度高，平日在家4-8小時且每天需45分鐘。",
          tip: "過去在 15 坪空間活動時狀態如何？",
        },
      ],
    });
    const resZh = await explainMatches(
      SYNTHETIC_ANSWERS,
      threeRanked,
      "zh-TW",
      { mode: "omni", explain: explainZh },
      threeProfiles,
    );
    expect(resZh.provider).toBe("llm");
    expect(explainZh).toHaveBeenCalledTimes(1);
    const sentZh = JSON.parse(String(explainZh.mock.calls[0][0]));
    expect(sentZh.answers.hours).toBe(Number(SYNTHETIC_ANSWERS.hours));
    expect(sentZh.answers.play).toBe(Number(SYNTHETIC_ANSWERS.play));
    expect(sentZh.answers.area).toBe(Number(SYNTHETIC_ANSWERS.area));
    expect(sentZh.answerSummary.hours.meaning).toBe("中等");
    expect(sentZh.answerSummary.play.meaning).toBe("適中");
    expect(sentZh.answerSummary.area.meaning).toBe("適中");
    const zhMeanings = Object.values(
      sentZh.answerSummary as Record<string, { label: string; meaning: string }>,
    )
      .map((entry) => entry.meaning)
      .join(" ");
    expect(zhMeanings).not.toMatch(/小時|分鐘|坪|\d/);

    expect(resZh.overallSummary).toContain("依問卷整理");
    expect(resZh.overallSummary).not.toMatch(/每日在家|10–25\s*坪|初次飼養/);
    expect(resZh.speciesAdvice).toContain("依問卷整理");
    expect(resZh.speciesAdvice).not.toContain("適合無人陪伴");

    expect(resZh.rankings[0].reasons).toContain(
      "活動表現穩定，日常互動節奏容易建立。",
    );
    expect(resZh.rankings[1].reasons).toEqual(threeRanked[1].reasons);
    expect(resZh.rankings[2].reasons).toEqual(threeRanked[2].reasons);
    expect(resZh.rankings[2].firstWeekTips[0]).not.toContain("15 坪");

    const explainEn = vi.fn().mockResolvedValue({
      overallSummary: "Your answers list 4–8 hours, 15–45 min, 33–83 m².",
      speciesAdvice: "Observe interactions during your visit; shelter staff decide.",
      pets: [
        {
          id: "P1",
          reason: "Quiet 1/5 makes this pet easy to keep.",
          tip: "How did this pet greet unfamiliar people?",
        },
        {
          id: "P2",
          reason: "獨立度高，但仍需要日常陪伴與互動。",
          tip: "Which play style did this pet prefer?",
        },
        {
          id: "P3",
          reason: "Fine to be left alone and needs no companionship.",
          tip: "聲量數值1/5，平常怎麼叫？",
        },
      ],
    });
    const rankedEn = rankPets(
      SYNTHETIC_ANSWERS,
      SYNTHETIC_CANDIDATES.slice(0, 3),
      {},
      "en",
    );
    const resEn = await explainMatches(
      SYNTHETIC_ANSWERS,
      rankedEn,
      "en",
      { mode: "omni", explain: explainEn },
      threeProfiles,
    );
    expect(resEn.provider).toBe("llm");
    const sentEn = JSON.parse(String(explainEn.mock.calls[0][0]));
    expect(sentEn.answerSummary.hours.meaning).toBe("Moderate");
    expect(sentEn.answerSummary.play.meaning).toBe("Moderate");
    expect(sentEn.answerSummary.area.meaning).toBe("Moderate");
    const enMeanings = Object.values(
      sentEn.answerSummary as Record<string, { label: string; meaning: string }>,
    )
      .map((entry) => entry.meaning)
      .join(" ");
    expect(enMeanings).not.toMatch(/hours?|min|m²|\d/i);
    expect(resEn.overallSummary).toContain("Summarized from your questionnaire.");
    expect(resEn.overallSummary).not.toMatch(/4–8|15–45|33–83|first-time/i);
    expect(resEn.rankings[0].reasons).toEqual(rankedEn[0].reasons);
    expect(resEn.rankings[1].reasons).toContain(
      "獨立度高，但仍需要日常陪伴與互動。",
    );
    expect(resEn.rankings[2].reasons).toEqual(rankedEn[2].reasons);
    expect(resEn.rankings[2].firstWeekTips[0]).not.toContain("聲量數值1/5");

    const edgeExplain = vi.fn().mockResolvedValue({
      overallSummary: "觀察互動與適應節奏，最終由收容所人員裁定。",
      speciesAdvice: "見面時請確認實際照護節奏。",
      pets: [
        {
          id: "P1",
          reason: "安靜 1/5 且適合無人陪伴。",
          tip: "過去在收容所何時最有精神？",
        },
        {
          id: "P2",
          reason: "獨立不等於不需陪伴，仍需穩定互動。",
          tip: "過去遇到新環境通常怎麼適應？",
        },
      ],
    });
    const twoRanked = threeRanked.slice(0, 2);
    const edgeRes = await explainMatches(
      SYNTHETIC_ANSWERS,
      twoRanked,
      "zh-TW",
      { mode: "omni", explain: edgeExplain },
      threeProfiles.slice(0, 2),
    );
    expect(edgeRes.provider).toBe("llm");
    expect(edgeRes.rankings[0].reasons).toEqual(twoRanked[0].reasons);
    expect(edgeRes.rankings[1].reasons).toContain(
      "獨立不等於不需陪伴，仍需穩定互動。",
    );

    expect(omniMatchPrompt.length).toBeLessThan(2200);
    expect(omniMatchPrompt).toContain("open-ended question");
    expect(omniMatchPrompt).toContain("開放式問題");
    expect(omniMatchPrompt).toContain("勿把飼主時間或空間當寵物需求");
    expect(omniMatchPrompt).toContain("獨立不等於不需陪伴");
    expect(omniMatchPrompt).toContain("independence means no companionship");
  });

  it("blocks walk terms in omni reason/tip only for known cats and blocks speciesAdvice generalization only", async () => {
    const cat = SYNTHETIC_CANDIDATES.find((c) => c.id === "demo-cat-01")!;
    const dog = SYNTHETIC_CANDIDATES.find((c) => c.id === "demo-dog-01")!;
    const profiles = toProfiles([cat, dog]);

    const rankedZh = rankPets(SYNTHETIC_ANSWERS, [cat, dog], {}, "zh-TW");
    const catIdxZh = rankedZh.findIndex((r) => r.petId === "demo-cat-01");
    const dogIdxZh = rankedZh.findIndex((r) => r.petId === "demo-dog-01");
    const zhPets = rankedZh.map((r, idx) =>
      r.petId === "demo-cat-01"
        ? {
            id: `P${idx + 1}`,
            reason: "作息穩定，偶爾喜歡散步。",
            tip: "這隻毛孩過去散步時習慣怎麼走？",
          }
        : {
            id: `P${idx + 1}`,
            reason: "活力充足，適合固定散步節奏。",
            tip: "過去在收容所散步時偏好的牽引節奏如何？",
          },
    );
    const explainZh = vi.fn().mockResolvedValue({
      overallSummary: "貓咪適合室內生活，狗狗適合戶外活動，最終由收容所人員裁定。",
      speciesAdvice: "貓咪適合室內生活，狗狗適合戶外活動。",
      pets: zhPets,
    });
    const resZh = await explainMatches(
      SYNTHETIC_ANSWERS,
      rankedZh,
      "zh-TW",
      { mode: "omni", explain: explainZh },
      profiles,
    );
    expect(resZh.provider).toBe("llm");
    expect(resZh.overallSummary).toBe(
      "貓咪適合室內生活，狗狗適合戶外活動，最終由收容所人員裁定。",
    );
    expect(resZh.speciesAdvice).toContain("依問卷整理");
    expect(resZh.speciesAdvice).not.toMatch(/貓咪適合.+狗狗適合/);
    expect(resZh.rankings[catIdxZh].reasons).toEqual(rankedZh[catIdxZh].reasons);
    expect(resZh.rankings[catIdxZh].firstWeekTips[0]).not.toContain("散步");
    expect(resZh.rankings[dogIdxZh].reasons).toContain(
      "活力充足，適合固定散步節奏。",
    );
    expect(resZh.rankings[dogIdxZh].firstWeekTips).toContain(
      "過去在收容所散步時偏好的牽引節奏如何？",
    );

    const rankedEn = rankPets(SYNTHETIC_ANSWERS, [cat, dog], {}, "en");
    const catIdxEn = rankedEn.findIndex((r) => r.petId === "demo-cat-01");
    const dogIdxEn = rankedEn.findIndex((r) => r.petId === "demo-dog-01");
    const enPets = rankedEn.map((r, idx) =>
      r.petId === "demo-cat-01"
        ? {
            id: `P${idx + 1}`,
            reason: "Routine fits well with calm walking habits.",
            tip: "Which harness worked for walks at the shelter?",
          }
        : {
            id: `P${idx + 1}`,
            reason: "Steady energy suits regular walking routines.",
            tip: "How did this dog respond on walks with staff?",
          },
    );
    const explainEn = vi.fn().mockResolvedValue({
      overallSummary: "Observe comfort during visits; staff make the final decision.",
      speciesAdvice: "Compare individual routines during the visit.",
      pets: enPets,
    });
    const resEn = await explainMatches(
      SYNTHETIC_ANSWERS,
      rankedEn,
      "en",
      { mode: "omni", explain: explainEn },
      profiles,
    );
    expect(resEn.provider).toBe("llm");
    expect(resEn.rankings[catIdxEn].reasons).toEqual(rankedEn[catIdxEn].reasons);
    expect(resEn.rankings[catIdxEn].firstWeekTips[0]).not.toMatch(
      /\bwalk(?:s|ing)?\b/i,
    );
    expect(resEn.rankings[dogIdxEn].reasons).toContain(
      "Steady energy suits regular walking routines.",
    );
    expect(resEn.rankings[dogIdxEn].firstWeekTips).toContain(
      "How did this dog respond on walks with staff?",
    );

    expect(omniMatchPrompt.length).toBeLessThan(2200);
    expect(omniMatchPrompt).toContain("Never fabricate traits.");
    expect(omniMatchPrompt).toContain("EXACTLY ONCE");
    expect(omniMatchPrompt).toContain("NEVER mention alias codes (P1..P5)");
    expect(omniMatchPrompt).toContain(
      "human shelter staff make the final adoption decision",
    );
    expect(omniMatchPrompt).toContain("提問範例：牠玩累時會用什麼動作表示想休息？");
  });

  it("drops repeated trailing Chinese clauses (9+ chars) and unsupported omni reason phrases while keeping tips and other fields", async () => {
    const fourRanked = rankPets(
      SYNTHETIC_ANSWERS,
      SYNTHETIC_CANDIDATES.slice(0, 4),
      {},
      "zh-TW",
    );
    const fourProfiles = toProfiles(SYNTHETIC_CANDIDATES.slice(0, 4));
    const tailExplain = vi.fn().mockResolvedValue({
      overallSummary: "觀察各毛孩的實際互動節奏，最終領養結果由收容所人員裁定。",
      speciesAdvice: "見面時請向收容所確認日常照護與互動習慣。",
      pets: [
        {
          id: "P1",
          reason: "活力充沛，適合有規律的遊戲時間。",
          tip: "過去最喜歡哪類室內遊戲？",
        },
        {
          id: "P2",
          reason: "作息穩定，適合有規律的遊戲時間。",
          tip: "過去通常哪個時段最有精神？",
        },
        {
          id: "P3",
          reason: "活動表現明顯，好相處。",
          tip: "過去短暫獨處時表現如何？",
        },
        {
          id: "P4",
          reason: "互動節奏平順，好相處。",
          tip: "過去吃飯時有什麼固定習慣？",
        },
      ],
    });
    const tailRes = await explainMatches(
      SYNTHETIC_ANSWERS,
      fourRanked,
      "zh-TW",
      { mode: "omni", explain: tailExplain },
      fourProfiles,
    );
    expect(tailRes.provider).toBe("llm");
    expect(tailExplain).toHaveBeenCalledTimes(1);
    expect(tailRes.rankings[0].reasons).toContain("活力充沛，適合有規律的遊戲時間。");
    expect(tailRes.rankings[1].reasons).toEqual(fourRanked[1].reasons);
    expect(tailRes.rankings[1].firstWeekTips).toContain("過去通常哪個時段最有精神？");
    expect(tailRes.rankings[2].reasons).toContain("活動表現明顯，好相處。");
    expect(tailRes.rankings[3].reasons).toContain("互動節奏平順，好相處。");

    const unsupportedExplain = vi.fn().mockResolvedValue({
      overallSummary: "觀察各毛孩的實際互動節奏，最終領養結果由收容所人員裁定。",
      speciesAdvice: "見面時請向收容所確認日常照護與互動習慣。",
      pets: [
        {
          id: "P1",
          reason: "帶有溫馨的貓咪特質，適合室內。",
          tip: "過去在收容所偏愛哪種玩具？",
        },
        {
          id: "P2",
          reason: "穩定的體型讓日常照護輕鬆。",
          tip: "過去看到陌生人時會怎麼互動？",
        },
        {
          id: "P3",
          reason: "獨立度高，只需要最少互動。",
          tip: "過去梳毛時接受度如何？",
        },
        {
          id: "P4",
          reason: "友善度高，適合有其他寵物。",
          tip: "過去休息時常待在哪個位置？",
        },
      ],
    });
    const unsupportedRes = await explainMatches(
      SYNTHETIC_ANSWERS,
      fourRanked,
      "zh-TW",
      { mode: "omni", explain: unsupportedExplain },
      fourProfiles,
    );
    expect(unsupportedRes.provider).toBe("llm");
    expect(unsupportedExplain).toHaveBeenCalledTimes(1);
    for (let idx = 0; idx < 4; idx++) {
      expect(unsupportedRes.rankings[idx].reasons).toEqual(fourRanked[idx].reasons);
    }
    expect(unsupportedRes.rankings[0].firstWeekTips).toContain("過去在收容所偏愛哪種玩具？");
    expect(unsupportedRes.rankings[1].firstWeekTips).toContain("過去看到陌生人時會怎麼互動？");
    expect(unsupportedRes.rankings[2].firstWeekTips).toContain("過去梳毛時接受度如何？");
    expect(unsupportedRes.rankings[3].firstWeekTips).toContain("過去休息時常待在哪個位置？");
  });
});
