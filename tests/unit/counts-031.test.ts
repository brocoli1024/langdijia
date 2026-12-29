import { describe, expect, it } from "vitest";
import {
  buildShelterHref,
  isPetHiddenFromQueue,
  isPetListed,
  parseShelterPetFilter,
  shelterPetWhere,
  summarizeShelterPetCounts,
} from "../../src/lib/shelter-pets";
import {
  classifyTravelCarePlan,
  crossHintText,
  evaluateCrossContradictions,
} from "../../src/lib/adoption/scenarios";
import {
  assessResponseQuality,
  evaluateCareText,
  qualityReasonText,
} from "../../src/lib/adoption/quality";
import { scoreApplication } from "../../src/lib/adoption/scoring";
import { evidence } from "../../src/features/forms/fields";
import { label } from "../../src/features/adoption/labels";
import { assessStoredApplication } from "../../src/server/adoption/assessment";
import { seal } from "../../src/server/adoption/private-data";

const petBase = {
  size: "M",
  energy: 3,
  independence: 3,
  ageMonths: 24,
  specialNeeds: false,
};

const baseAnswers: Record<string, string> = {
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

describe("AC1 shelter pet stats, filters, and href helpers", () => {
  it("parses valid pet filters and defaults unknown values to all", () => {
    expect(parseShelterPetFilter("listed")).toBe("listed");
    expect(parseShelterPetFilter("hidden")).toBe("hidden");
    expect(parseShelterPetFilter("all")).toBe("all");
    expect(parseShelterPetFilter("unknown")).toBe("all");
    expect(parseShelterPetFilter(undefined)).toBe("all");
  });

  it("matches discovery visibility rules and keeps hidden pets disjoint from listed, pending, and adopted", () => {
    const sample = [
      { status: "AVAILABLE", moderationStatus: "VISIBLE" }, // listed
      { status: "AVAILABLE", moderationStatus: "TAKEDOWN" }, // hidden
      { status: "HOLD", moderationStatus: "VISIBLE" }, // neither
      { status: "HOLD", moderationStatus: "TAKEDOWN" }, // hidden
      { status: "TRANSFERRED", moderationStatus: "VISIBLE" }, // neither
      { status: "TRANSFERRED", moderationStatus: "TAKEDOWN" }, // hidden
      { status: "DECEASED", moderationStatus: "VISIBLE" }, // neither
      { status: "DECEASED", moderationStatus: "TAKEDOWN" }, // hidden
      { status: "PENDING", moderationStatus: "VISIBLE" }, // neither
      { status: "PENDING", moderationStatus: "TAKEDOWN" }, // neither (already pending handoff)
      { status: "ADOPTED", moderationStatus: "VISIBLE" }, // neither
      { status: "ADOPTED", moderationStatus: "TAKEDOWN" }, // neither (already adopted)
    ];

    expect(summarizeShelterPetCounts(sample, true)).toEqual({
      total: 12,
      listed: 1,
      hidden: 4,
    });
    // Disabled shelter has 0 listed pets; hidden non-pending/non-adopted pets remain hidden.
    expect(summarizeShelterPetCounts(sample, false)).toEqual({
      total: 12,
      listed: 0,
      hidden: 4,
    });

    for (const pet of sample) {
      expect(isPetListed(pet, true) && isPetHiddenFromQueue(pet)).toBe(false);
      expect(isPetListed(pet, false) && isPetHiddenFromQueue(pet)).toBe(false);
    }
  });

  it("builds shelter-scoped Prisma filters and preserves query params in hrefs", () => {
    expect(shelterPetWhere("shelter-1", "listed")).toEqual({
      shelterId: "shelter-1",
      shelter: { disabledAt: null },
      status: "AVAILABLE",
      moderationStatus: "VISIBLE",
    });
    expect(shelterPetWhere("shelter-1", "hidden")).toEqual({
      shelterId: "shelter-1",
      moderationStatus: { not: "VISIBLE" },
      status: { notIn: ["PENDING", "ADOPTED"] },
    });
    expect(shelterPetWhere("shelter-1", "all")).toEqual({
      shelterId: "shelter-1",
    });

    expect(
      buildShelterHref({ page: 2, petsFilter: "listed", petQuery: "米糕", hash: "shelter-pets" }),
    ).toBe("/shelter?page=2&pet=%E7%B1%B3%E7%B3%95&pets=listed#shelter-pets");
    expect(
      buildShelterHref({ page: 0, petsFilter: "all", hash: "shelter-pets" }),
    ).toBe("/shelter#shelter-pets");
    expect(
      buildShelterHref({ page: 1, petsFilter: "hidden" }),
    ).toBe("/shelter?page=1&pets=hidden");
  });
});

describe("AC2 bidirectional cross-checks, negation handling, and roundtrip scoring", () => {
  it("flags reserve=2 + scenarioVet20k=0 with actionable bilingual guidance and skips partial/installment/empty", () => {
    const rev = evaluateCrossContradictions({
      ...baseAnswers,
      reserve: "2",
      scenarioVet20k: "0",
    });
    const hit = rev.find((h) => h.code === "scenario_vet20k_reverse_conflict");
    expect(hit).toBeDefined();
    expect(crossHintText(hit!, "zh-TW")).toContain("可用額度");
    expect(crossHintText(hit!, "zh-TW")).toContain("保險");
    expect(crossHintText(hit!, "zh-TW")).toContain("自費差額");
    expect(crossHintText(hit!, "en")).toContain("insurance");
    expect(crossHintText(hit!, "en")).toContain("out-of-pocket");
    expect(rev.some((h) => h.code === "scenario_vet20k_conflict")).toBe(false);

    // Partial reserve (1), installment (1), or empty fields MUST NOT trigger reverse conflict
    for (const pair of [
      { reserve: "1", scenarioVet20k: "0" },
      { reserve: "2", scenarioVet20k: "1" },
      { reserve: "2", scenarioVet20k: "" },
      { reserve: "2", scenarioVet20k: undefined },
      { reserve: "", scenarioVet20k: "0" },
      { reserve: undefined, scenarioVet20k: "0" },
    ]) {
      const codes = evaluateCrossContradictions({ ...baseAnswers, ...pair }).map(
        (h) => h.code,
      );
      expect(codes).not.toContain("scenario_vet20k_reverse_conflict");
      expect(codes).not.toContain("scenario_vet20k_conflict");
    }

    // Forward direction preserved
    const fwd = evaluateCrossContradictions({
      ...baseAnswers,
      reserve: "0",
      scenarioVet20k: "2",
    }).map((h) => h.code);
    expect(fwd).toContain("scenario_vet20k_conflict");
    expect(fwd).not.toContain("scenario_vet20k_reverse_conflict");

    // Fixed answer makes hint disappear
    const fixed = evaluateCrossContradictions({
      ...baseAnswers,
      reserve: "2",
      scenarioVet20k: "2",
    }).map((h) => h.code);
    expect(fixed).not.toContain("scenario_vet20k_reverse_conflict");
    expect(fixed).not.toContain("scenario_vet20k_conflict");
  });

  it("classifies zh-TW and en travel plans with negation and legitimate caregiver exceptions", () => {
    expect(classifyTravelCarePlan("無人照顧")).toEqual({
      hasPositiveCaregiver: false,
      indicatesUnattended: true,
    });
    expect(classifyTravelCarePlan("只留飼料和水")).toEqual({
      hasPositiveCaregiver: false,
      indicatesUnattended: true,
    });
    expect(classifyTravelCarePlan("留在家裡多放飼料、水即可")).toEqual({
      hasPositiveCaregiver: false,
      indicatesUnattended: true,
    });
    expect(classifyTravelCarePlan("沒有保姆")).toEqual({
      hasPositiveCaregiver: false,
      indicatesUnattended: false,
    });
    expect(classifyTravelCarePlan("沒有家人能代養")).toEqual({
      hasPositiveCaregiver: false,
      indicatesUnattended: false,
    });
    expect(classifyTravelCarePlan("沒有保姆，但有家人代養")).toEqual({
      hasPositiveCaregiver: true,
      indicatesUnattended: false,
    });
    expect(classifyTravelCarePlan("沒有保姆可以幫忙，但有家人代養")).toEqual({
      hasPositiveCaregiver: true,
      indicatesUnattended: false,
    });
    expect(classifyTravelCarePlan("不會只留飼料和水，已安排家人每天來照顧")).toEqual({
      hasPositiveCaregiver: true,
      indicatesUnattended: false,
    });
    expect(classifyTravelCarePlan("沒有保姆，只好只留飼料和水")).toEqual({
      hasPositiveCaregiver: false,
      indicatesUnattended: true,
    });

    // English cases
    expect(classifyTravelCarePlan("no sitter")).toEqual({
      hasPositiveCaregiver: false,
      indicatesUnattended: false,
    });
    expect(classifyTravelCarePlan("no sitter or boarding, family is unavailable")).toEqual({
      hasPositiveCaregiver: false,
      indicatesUnattended: false,
    });
    expect(classifyTravelCarePlan("nobody can watch the dog")).toEqual({
      hasPositiveCaregiver: false,
      indicatesUnattended: true,
    });
    expect(classifyTravelCarePlan("leave extra food and water only")).toEqual({
      hasPositiveCaregiver: false,
      indicatesUnattended: true,
    });
    expect(classifyTravelCarePlan("no pet sitter, but my family will care for the pet")).toEqual({
      hasPositiveCaregiver: true,
      indicatesUnattended: false,
    });
    expect(classifyTravelCarePlan("no family nearby, so I book licensed boarding")).toEqual({
      hasPositiveCaregiver: true,
      indicatesUnattended: false,
    });
    expect(classifyTravelCarePlan("I would never just leave extra food and water; my neighbor visits daily")).toEqual({
      hasPositiveCaregiver: true,
      indicatesUnattended: false,
    });
    expect(classifyTravelCarePlan("")).toEqual({
      hasPositiveCaregiver: false,
      indicatesUnattended: false,
    });

    // Self-care, bringing pet along, and negated unattended phrases (zh-TW & en)
    for (const selfOrNegated of [
      "我自己在家照顧，不需要旅館",
      "會帶牠一起旅行，我自己顧",
      "不讓牠自己在家",
      "我不會讓牠自己在家",
      "不會只留飼料和水",
      "我留在家照顧，不會獨自留牠在家",
      "I stay home and care for the pet myself, no boarding needed",
      "I bring the pet along and watch it myself",
      "I won't leave the pet home alone",
      "I will never just leave food and water",
    ]) {
      expect(classifyTravelCarePlan(selfOrNegated)).toEqual({
        hasPositiveCaregiver: false,
        indicatesUnattended: false,
      });
    }

    // Co-traveling family / mentioning family without care role must NOT mask unattended
    for (const unattended of [
      "我和家人一起出國，沒人照顧",
      "沒有任何人可以照顧",
      "家人一起旅行，只有飼料和水",
      "我的家人住台北，但出國沒人照顧",
      "請家人顧，但這次我們全家出國改只留飼料和水",
      "Traveling with my family, no one can care for the cat",
      "There isn't anyone who can watch the dog",
      "Going on vacation with family, only food and water",
      "I have friends in the city, but nobody can watch my cat",
      "My parents are coming with me, leaving extra food and water only",
    ]) {
      expect(classifyTravelCarePlan(unattended)).toEqual({
        hasPositiveCaregiver: false,
        indicatesUnattended: true,
      });
    }

    // Mere mention of family/friends without care role is neither positive nor unattended
    for (const neutral of [
      "家人",
      "我和家人一起出國",
      "家人一起旅行",
      "I will travel with my family",
      "Going on vacation with my parents",
    ]) {
      expect(classifyTravelCarePlan(neutral)).toEqual({
        hasPositiveCaregiver: false,
        indicatesUnattended: false,
      });
    }

    // Explicit separate sitter/boarding/family arrangement takes precedence
    for (const resolved of [
      "我和家人一起出國，沒人照顧，改請到府保姆",
      "已請到府保姆，因為家人一起出國沒人照顧",
      "我和家人一起出國，但有請朋友幫忙照顧",
      "Traveling with family so no one is home, but we hired a pet sitter",
      "We hired a pet sitter because no one is home to watch the dog",
      "Going abroad with my parents; licensed boarding is booked",
    ]) {
      expect(classifyTravelCarePlan(resolved)).toEqual({
        hasPositiveCaregiver: true,
        indicatesUnattended: false,
      });
    }
  });

  it("handles forward & reverse long-away conflicts and keeps care-text evaluation consistent", () => {
    // Reverse triggered when scenarioLongAway=2 and travel explicitly says unattended
    for (const travel of [
      "無人照顧",
      "只留飼料和水",
      "留在家裡多放飼料和水即可",
      "我和家人一起出國，沒人照顧",
      "沒有任何人可以照顧",
      "家人一起旅行，只有飼料和水",
      "出國就放家裡自己顧，不需要找保姆",
      "nobody can watch the cat",
      "leave extra food and water only",
      "Traveling with my family, no one can care for the cat",
      "Going on vacation with family, only food and water",
    ]) {
      const codes = evaluateCrossContradictions({
        ...baseAnswers,
        scenarioLongAway: "2",
        travel,
      }).map((h) => h.code);
      expect(codes).toContain("scenario_long_away_reverse_conflict");
      expect(codes).not.toContain("scenario_long_away_conflict");
      expect(evaluateCareText(travel, "travel").reason).toBe("travel_negated");

      // At scenarioLongAway=0, unattended co-travel phrases must NOT trigger forward conflict
      const fwdCodes = evaluateCrossContradictions({
        ...baseAnswers,
        scenarioLongAway: "0",
        travel,
      }).map((h) => h.code);
      expect(fwdCodes).not.toContain("scenario_long_away_conflict");
    }

    // Self-care / bring-along / negated unattended with scenarioLongAway=2 must NOT warn or mark negated
    for (const travel of [
      "我自己在家照顧，不需要旅館",
      "會帶牠一起旅行，我自己顧",
      "不讓牠自己在家",
      "我不會讓牠自己在家",
      "不會只留飼料和水",
      "I stay home and care for the pet myself, no boarding needed",
      "I bring the pet along and watch it myself",
      "I won't leave the pet home alone",
    ]) {
      const codes = evaluateCrossContradictions({
        ...baseAnswers,
        scenarioLongAway: "2",
        travel,
      }).map((h) => h.code);
      expect(codes).not.toContain("scenario_long_away_reverse_conflict");
      expect(evaluateCareText(travel, "travel").reason).not.toBe("travel_negated");
    }

    // Legitimate exceptions with scenarioLongAway=2 do NOT trigger reverse conflict
    for (const travel of [
      "沒有保姆，但有家人代養",
      "沒有保姆可以幫忙，但有家人代養",
      "no pet sitter, but my parents will watch the dog",
      "不會只留飼料和水，已安排家人每天來照顧",
      "我和家人一起出國，沒人照顧，改請到府保姆",
      "已請到府保姆，因為家人一起出國沒人照顧",
      "Traveling with family so no one is home, but we hired a pet sitter",
      "",
      "很少出國",
    ]) {
      const codes = evaluateCrossContradictions({
        ...baseAnswers,
        scenarioLongAway: "2",
        travel,
      }).map((h) => h.code);
      expect(codes).not.toContain("scenario_long_away_reverse_conflict");
      if (travel && travel !== "很少出國") {
        expect(evaluateCareText(travel, "travel").valid).toBe(true);
      }
    }

    // Forward does NOT falsely fire on negated travel or co-travel without a positive caregiver
    for (const travel of [
      "無人照顧",
      "沒有保姆",
      "沒有家人能代養",
      "家人",
      "我和家人一起出國",
      "家人一起旅行",
      "no sitter",
      "no family can help",
      "I will travel with my family",
    ]) {
      const codes = evaluateCrossContradictions({
        ...baseAnswers,
        scenarioLongAway: "0",
        travel,
      }).map((h) => h.code);
      expect(codes).not.toContain("scenario_long_away_conflict");
    }

    // Forward DOES fire when a positive caregiver exists despite negation or co-travel
    for (const travel of [
      "沒有保姆，但有家人代養",
      "沒有保姆但有家人代養",
      "我和家人一起出國，沒人照顧，改請到府保姆",
      "no pet sitter, but my family will care for the pet",
      "Traveling with family so no one is home, but we hired a pet sitter",
    ]) {
      const codes = evaluateCrossContradictions({
        ...baseAnswers,
        scenarioLongAway: "0",
        travel,
      }).map((h) => h.code);
      expect(codes).toContain("scenario_long_away_conflict");
    }

    // Fix removes reverse conflict
    expect(
      evaluateCrossContradictions({
        ...baseAnswers,
        scenarioLongAway: "2",
        travel: "出國時請同住家人照顧",
      }).map((h) => h.code),
    ).not.toContain("scenario_long_away_reverse_conflict");
  });

  it("handles bidirectional family consensus conflict without false positives on middle/empty values or legacy apps", () => {
    expect(
      evaluateCrossContradictions({
        ...baseAnswers,
        family: "0",
        scenarioFamilyOppose: "2",
      }).map((h) => h.code),
    ).toContain("scenario_family_reverse_conflict");

    expect(
      evaluateCrossContradictions({
        ...baseAnswers,
        family: "1",
        scenarioFamilyOppose: "0",
      }).map((h) => h.code),
    ).toContain("scenario_family_conflict");

    for (const pair of [
      { family: "0", scenarioFamilyOppose: "1" },
      { family: "0", scenarioFamilyOppose: "" },
      { family: "0", scenarioFamilyOppose: undefined },
      { family: "1", scenarioFamilyOppose: "2" },
    ]) {
      const codes = evaluateCrossContradictions({ ...baseAnswers, ...pair }).map(
        (h) => h.code,
      );
      expect(codes).not.toContain("scenario_family_reverse_conflict");
      expect(codes).not.toContain("scenario_family_conflict");
    }

    // Legacy record without scenario fields produces zero scenario conflicts
    const legacyQuality = assessResponseQuality(baseAnswers);
    expect(legacyQuality.reasons).toEqual([]);
    expect(legacyQuality.qualityScore).toBe(100);
  });

  it("avoids duplicate deductions, preserves 70/30 + human review, provides bilingual labels, and roundtrips via assessStoredApplication", () => {
    const cases = [
      {
        code: "scenario_vet20k_reverse_conflict" as const,
        answers: { ...baseAnswers, reserve: "2", scenarioVet20k: "0" },
      },
      {
        code: "scenario_long_away_reverse_conflict" as const,
        answers: { ...baseAnswers, scenarioLongAway: "2", travel: "只留飼料和水" },
      },
      {
        code: "scenario_family_reverse_conflict" as const,
        answers: { ...baseAnswers, family: "0", scenarioFamilyOppose: "2" },
      },
    ];

    for (const c of cases) {
      expect(qualityReasonText(c.code, "zh-TW").length).toBeGreaterThan(5);
      expect(qualityReasonText(c.code, "en").length).toBeGreaterThan(5);
      expect(label(c.code, "zh-TW")).not.toBe(c.code);
      expect(label(c.code, "en")).not.toBe(c.code);

      const saved = scoreApplication(evidence(c.answers), petBase);
      // No duplicate reasonCodes in deductions or hard flags
      const dedCodes = saved.deductions.map((d) => d.reasonCode);
      expect(new Set(dedCodes).size).toBe(dedCodes.length);
      expect(new Set(saved.hard).size).toBe(saved.hard.length);
      expect(dedCodes).toContain(c.code);
      expect(saved.hard).toContain(c.code);

      // Exact 70/30 formula preserved
      const expectedWeighted = Math.round(
        saved.objectiveScore * 0.7 + (saved.qualityScore ?? 0) * 0.3,
      );
      expect(saved.weightedScore).toBe(expectedWeighted);
      expect(saved.total).toBe(Math.min(expectedWeighted, saved.cap ?? 100));
      // Never auto-rejects
      expect(["approve", "visit", "discuss"]).toContain(saved.advice);

      // Re-reading from encrypted DB representation matches identically
      const reread = assessStoredApplication({
        suitabilityScore: saved.total,
        scoreBreakdown: JSON.stringify(saved.breakdown),
        flags: JSON.stringify({ hard: saved.hard, soft: saved.soft }),
        answers: seal({ answers: c.answers }),
        pet: petBase,
      });
      expect(reread.total).toBe(saved.total);
      expect(reread.objectiveScore).toBe(saved.objectiveScore);
      expect(reread.qualityScore).toBe(saved.qualityScore);
      expect(reread.breakdown).toEqual(saved.breakdown);
      expect(reread.cap).toBe(saved.cap);
      expect(reread.advice).toBe(saved.advice);
      expect(reread.credibility.reasons).toContain(c.code);
      expect(reread.credibility.deductions.map((d) => d.reasonCode)).toContain(
        c.code,
      );
      expect(new Set(reread.hard).size).toBe(reread.hard.length);
    }
  });
});
