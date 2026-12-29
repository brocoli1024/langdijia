import { describe, expect, it } from "vitest";
import {
  scoreApplication,
  applicationAdvice,
  hardFlagScoreCap,
  calibrateStoredScore,
  type Evidence,
} from "../../src/lib/adoption/scoring";
import {
  assessResponseQuality,
  credibilityDisclaimer,
  credibilityLabel,
  credibilityShortLabel,
  evaluateCareText,
  evaluateInterviewText,
  followUpPromptText,
  isMeaningfulFuturePlan,
  isMeaningfulTravelPlan,
  QUALITY_ANSWER_KEYS,
  qualityReasonText,
} from "../../src/lib/adoption/quality";
import { label } from "../../src/features/adoption/labels";
import { assessStoredApplication } from "../../src/server/adoption/assessment";
import { seal } from "../../src/server/adoption/private-data";
import {
  allowedTransition,
  canReview,
  OPEN_APPLICATION_STATUSES,
  isOpenApplicationStatus,
} from "../../src/lib/adoption/state";
import { evidence, isMeaningfulContinuity } from "../../src/features/forms/fields";
import { retentionCutoff, expired } from "../../src/lib/adoption/retention";
import { adoptionSchema } from "../../src/features/forms/validation";
const complete: Evidence = {
  adult: true,
  rental: true,
  permission: true,
  community: true,
  safe: true,
  rest: true,
  space: 2,
  family: true,
  child: false,
  severeAllergy: false,
  home: 12,
  alone: 2,
  commitments: 7,
  years: 1,
  continuity: true,
  budget: true,
  reserve: true,
};
const pet = {
  size: "L",
  energy: 5,
  independence: 2,
  ageMonths: 8,
  specialNeeds: true,
};
describe("human adoption review", () => {
  it("allocates seven documented dimensions and gives equal credit to tenants with permission", () => {
    const v = scoreApplication(complete, pet);
    expect(v.total).toBe(100);
    expect(v.breakdown).toEqual({
      environment: 20,
      economy: 20,
      companionship: 20,
      knowledge: 15,
      commitment: 15,
      contingency: 10,
    });
    expect(scoreApplication({ ...complete, rental: false }, pet).total).toBe(
      100,
    );
  });
  it("reports every warning and never assigns a decision", () => {
    const v = scoreApplication(
      {
        ...complete,
        adult: false,
        permission: false,
        family: false,
        commitments: 0,
        severeAllergy: true,
        alone: 12,
        safe: false,
        child: true,
        years: 0,
      },
      pet,
    );
    expect(v.hard).toEqual([
      "age",
      "permission",
      "family",
      "commitments",
      "allergy",
    ]);
    expect(v.soft).toEqual(["alone", "safety", "children", "experience"]);
    expect(v).not.toHaveProperty("status");
  });
  it("excludes protected attributes from scoring evidence", () => {
    type Forbidden =
      | "gender"
      | "race"
      | "religion"
      | "sexualOrientation"
      | "maritalStatus"
      | "nationality"
      | "occupation"
      | "income";
    const proof: Extract<keyof Evidence, Forbidden> extends never
      ? true
      : false = true;
    expect(proof).toBe(true);
    expect(
      adoptionSchema.safeParse({ ...complete, income: 100000 }).success,
    ).toBe(false);
  });
  it("only permits role-appropriate transitions and scopes reviewers", () => {
    const stages = [
      "DRAFT",
      "SUBMITTED",
      "IN_REVIEW",
      "NEED_INFO",
      "IN_REVIEW",
      "HOME_VISIT",
      "APPROVED",
    ];
    stages
      .slice(1)
      .forEach((s, i) =>
        expect(
          allowedTransition(
            stages[i],
            s,
            [0, 3].includes(i) ? "owner" : "staff",
          ),
        ).toBe(true),
      );
    expect(allowedTransition("SUBMITTED", "APPROVED", "staff")).toBe(false);
    expect(allowedTransition("NEED_INFO", "IN_REVIEW", "staff")).toBe(false);
    expect(allowedTransition("APPROVED", "WITHDRAWN", "owner")).toBe(false);
    expect(canReview({ role: "SHELTER_STAFF", shelterId: "a" }, "b")).toBe(
      false,
    );
    expect(canReview({ role: "ADOPTER", shelterId: "a" }, "a")).toBe(false);
    expect(canReview({ role: "SHELTER_STAFF", shelterId: "a" }, "a")).toBe(
      true,
    );
  });
  it("only expires closed declined or withdrawn records after the cutoff", () => {
    const now = new Date("2026-11-01");
    const d = retentionCutoff(now);
    expect(expired("REJECTED", d, now)).toBe(true);
    expect(expired("WITHDRAWN", new Date(+d + 1), now)).toBe(false);
    expect(expired("APPROVED", d, now)).toBe(false);
    expect(() => retentionCutoff(now, 0)).toThrow();
  });
});
import { minimumPeople } from "../../src/features/forms/validation";
it("counts each household group in addition to the applicant", () => {
  expect(minimumPeople({ child: "1", elder: "1" })).toBe(3);
  expect(minimumPeople({ child: "0", elder: "1" })).toBe(2);
  expect(minimumPeople({ child: "0", elder: "0" })).toBe(1);
});

describe("adoption-002 scoring and open status rules", () => {
  const baseAnswers = {
    adult: "1",
    rental: "1",
    permission: "1",
    community: "1",
    safe: "1",
    rest: "1",
    space: "2",
    family: "1",
    child: "0",
    allergy: "0",
    home: "12",
    alone: "2",
    travel: "出國或出差時由同住家人協助餵食與散步，必要時預約合法寵物旅館。",
    years: "2",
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
  };

  it("keeps full score for complete quality answers and deducts partial reserve", () => {
    const full = scoreApplication(evidence(baseAnswers), pet);
    expect(full.total).toBe(100);
    expect(full.hard).toEqual([]);
    expect(full.advice).toBe("approve");

    const partial = scoreApplication(
      evidence({ ...baseAnswers, reserve: "1" }),
      pet,
    );
    expect(partial.breakdown.economy).toBeLessThan(20);
    expect(partial.objectiveScore).toBe(
      Object.values(partial.breakdown).reduce((a, b) => a + b, 0),
    );
    expect(partial.total).toBe(
      Math.round(partial.objectiveScore * 0.7 + (partial.qualityScore ?? 100) * 0.3),
    );
    expect(partial.total).toBeLessThan(100);
  });

  it("caps 5/7 commitments below 80, keeps objective breakdown unscaled, and blocks approve advice", () => {
    const res = scoreApplication(
      evidence({ ...baseAnswers, pledge5: "0", pledge6: "0" }),
      pet,
    );
    expect(res.hard).toContain("commitments");
    expect(res.total).toBeLessThan(80);
    expect(res.objectiveScore).toBe(98);
    expect(Object.values(res.breakdown).reduce((a, b) => a + b, 0)).toBe(
      res.objectiveScore,
    );
    expect(res.advice).not.toBe("approve");
  });

  it("rejects low-effort future plans and caps score below 80", () => {
    for (const bad of [
      "",
      "   ",
      "123456",
      "!!!---...",
      "aaaaaaa",
      "測試測試測試",
      "好好照顧",
      "ok",
      "test test",
      "asdfghjklzxcv",
    ]) {
      expect(isMeaningfulContinuity(bad)).toBe(false);
    }
    expect(isMeaningfulContinuity("Demo care plan")).toBe(false);
    expect(
      isMeaningfulContinuity(
        "未來五年工作穩定，家人協助照護並已規劃醫療預備金。",
      ),
    ).toBe(true);

    const res = scoreApplication(
      evidence({ ...baseAnswers, future: "測試測試測試" }),
      pet,
    );
    expect(res.hard).toContain("future");
    expect(res.objectiveScore).toBe(96);
    expect(res.qualityScore).toBe(90);
    expect(res.total).toBe(59);
    expect(Object.values(res.breakdown).reduce((a, b) => a + b, 0)).toBe(
      res.objectiveScore,
    );
    expect(res.advice).not.toBe("approve");
  });

  it("penalizes contradictory home + alone > 24 hours below 80", () => {
    const res = scoreApplication(
      evidence({ ...baseAnswers, home: "20", alone: "8" }),
      pet,
    );
    expect(res.breakdown.companionship).toBe(0);
    expect(res.hard).toContain("schedule");
    expect(res.objectiveScore).toBe(80);
    expect(res.qualityScore).toBe(90);
    expect(res.total).toBe(75);
    expect(Object.values(res.breakdown).reduce((a, b) => a + b, 0)).toBe(
      res.objectiveScore,
    );
    expect(res.advice).not.toBe("approve");
  });

  it("shared advice never recommends approval when hard flags exist on historical records", () => {
    expect(applicationAdvice(96, ["commitments"])).toBe("visit");
    expect(applicationAdvice(55, ["commitments"])).toBe("discuss");
    expect(applicationAdvice(80, [])).toBe("approve");
  });

  it("identifies only open application statuses", () => {
    expect(OPEN_APPLICATION_STATUSES).toEqual([
      "SUBMITTED",
      "IN_REVIEW",
      "NEED_INFO",
      "HOME_VISIT",
    ]);
    for (const s of ["SUBMITTED", "IN_REVIEW", "NEED_INFO", "HOME_VISIT"]) {
      expect(isOpenApplicationStatus(s)).toBe(true);
    }
    for (const s of ["DRAFT", "APPROVED", "REJECTED", "WITHDRAWN"]) {
      expect(isOpenApplicationStatus(s)).toBe(false);
    }
  });
});

describe("role-006 historical score calibration", () => {
  const breakdown96 = {
    environment: 20,
    permission: 15,
    family: 15,
    companionship: 15,
    welfare: 11,
    continuity: 10,
    preparation: 10,
  };

  it("caps stored 96 with commitments hard flag to 75 while keeping objective breakdown unscaled", () => {
    expect(hardFlagScoreCap(1)).toBe(75);
    expect(hardFlagScoreCap(2)).toBe(71);
    const res = calibrateStoredScore({
      suitabilityScore: 96,
      scoreBreakdown: JSON.stringify(breakdown96),
      flags: JSON.stringify({ hard: ["commitments"], soft: [] }),
    });
    expect(res.total).toBe(75);
    expect(res.objectiveScore).toBe(96);
    expect(res.capped).toBe(true);
    expect(res.cap).toBe(75);
    expect(res.advice).toBe("visit");
    expect(res.breakdown).toEqual(breakdown96);
    expect(Object.values(res.breakdown).reduce((a, b) => a + b, 0)).toBe(96);
  });

  it("keeps score and breakdown unchanged when there are no hard flags", () => {
    const res = calibrateStoredScore({
      suitabilityScore: 96,
      scoreBreakdown: JSON.stringify(breakdown96),
      flags: JSON.stringify({ hard: [], soft: ["alone"] }),
    });
    expect(res.total).toBe(96);
    expect(res.capped).toBe(false);
    expect(res.cap).toBeNull();
    expect(res.breakdown).toEqual(breakdown96);
    expect(res.advice).toBe("approve");
  });

  it("never raises low scores when hard flags are present", () => {
    const lowBreakdown = {
      environment: 10,
      permission: 8,
      family: 8,
      companionship: 9,
      welfare: 8,
      continuity: 6,
      preparation: 6,
    };
    const res = calibrateStoredScore({
      suitabilityScore: 55,
      scoreBreakdown: JSON.stringify(lowBreakdown),
      flags: JSON.stringify({ hard: ["commitments"], soft: [] }),
    });
    expect(res.total).toBe(55);
    expect(res.capped).toBe(false);
    expect(res.cap).toBe(75);
    expect(res.breakdown).toEqual(lowBreakdown);
    expect(res.advice).toBe("discuss");
  });

  it("safely handles missing or malformed stored breakdown and flags", () => {
    const malformed = calibrateStoredScore({
      suitabilityScore: 96,
      scoreBreakdown: "{invalid-json",
      flags: JSON.stringify({ hard: ["commitments"] }),
    });
    expect(malformed.total).toBe(75);
    expect(malformed.capped).toBe(true);
    expect(malformed.breakdown).toEqual({});

    const missing = calibrateStoredScore({
      suitabilityScore: 84,
      scoreBreakdown: null,
      flags: null,
    });
    expect(missing.total).toBe(84);
    expect(missing.capped).toBe(false);
    expect(missing.hard).toEqual([]);
    expect(missing.soft).toEqual([]);
    expect(missing.breakdown).toEqual({});
    expect(missing.advice).toBe("approve");
  });
});

describe("score-007 response quality, cross-checks, credibility, and historical assessment", () => {
  const validAnswers: Record<string, string> = {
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
    pets: "目前無其他寵物。",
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

  it("AC1: accepts concise concrete ZH/EN future and travel plans", () => {
    for (const goodFuture of [
      "住處穩定，每月存醫療基金。",
      "與伴侶同住，分擔散步餵食並定期健檢。",
      "工作穩定且不會棄養，已有醫療預備金。",
      "Stable remote job, family backup, and monthly vet fund.",
      "No plans to move; keeping savings for vet care and parents as backup.",
    ]) {
      expect(isMeaningfulFuturePlan(goodFuture)).toBe(true);
    }

    for (const goodTravel of [
      "請同住家人照顧",
      "預約合法寵物旅館或到府保姆照顧。",
      "不常出國，若出差會請爸媽代養並留獸醫資訊。",
      "Family member feeds and walks the pet.",
      "Booked licensed pet boarding or trusted pet sitter.",
    ]) {
      expect(isMeaningfulTravelPlan(goodTravel)).toBe(true);
    }
  });

  it("AC1: flags irrelevant sentences, gibberish, stuffing, vague, negated, and copied answers with cap <= 59", () => {
    expect(
      evaluateCareText("今天早餐吃了蛋餅中午想去逛街晚上再看電影", "future"),
    ).toEqual({ valid: false, reason: "future_irrelevant" });
    expect(
      evaluateCareText(
        "Today I ate pancakes for breakfast and will watch a movie tonight.",
        "travel",
      ),
    ).toEqual({ valid: false, reason: "travel_irrelevant" });
    expect(evaluateCareText("asdfghjklzxcv", "future").reason).toBe(
      "future_gibberish",
    );
    expect(
      evaluateCareText("醫療 基金 後援 照顧 旅館 保姆 散步", "future").reason,
    ).toBe("future_stuffed");
    expect(
      evaluateCareText(
        "vet sitter backup boarding walk feed medical fund",
        "travel",
      ).reason,
    ).toBe("travel_stuffed");
    expect(evaluateCareText("Demo care plan", "future").reason).toBe(
      "future_vague",
    );
    expect(
      evaluateCareText("目前沒有規劃，到時候再看看", "future").reason,
    ).toBe("future_negated");
    expect(
      evaluateCareText("出國就放家裡自己顧，不需要找保姆", "travel").reason,
    ).toBe("travel_negated");
    expect(
      evaluateCareText("No care plan yet, will figure it out later.", "future")
        .reason,
    ).toBe("future_negated");

    const irrelevantScore = scoreApplication(
      evidence({
        ...validAnswers,
        future: "今天早餐吃了蛋餅中午想去逛街晚上再看電影",
      }),
      pet,
    );
    expect(irrelevantScore.total).toBe(59);
    expect(irrelevantScore.objectiveScore).toBe(96);
    expect(irrelevantScore.qualityScore).toBe(90);
    expect(
      Object.values(irrelevantScore.breakdown).reduce((a, b) => a + b, 0),
    ).toBe(irrelevantScore.objectiveScore);
    expect(irrelevantScore.advice).not.toBe("approve");

    const copiedScore = scoreApplication(
      evidence({
        ...validAnswers,
        travel: validAnswers.future,
      }),
      pet,
    );
    expect(copiedScore.hard).toContain("copied");
    expect(copiedScore.total).toBe(59);
    expect(copiedScore.objectiveScore).toBe(93);
    expect(copiedScore.qualityScore).toBe(88);
    expect(
      Object.values(copiedScore.breakdown).reduce((a, b) => a + b, 0),
    ).toBe(copiedScore.objectiveScore);
    expect(copiedScore.advice).not.toBe("approve");
  });

  it("AC1 (round 2): requires concrete travel care arrangements and flags negated care without penalizing positive statements", () => {
    for (const badTravel of [
      "家人",
      "我會和家人去逛街吃飯",
      "I will travel with my family",
      "會和伴侶出國旅遊",
      "Going on vacation with my parents",
    ]) {
      expect(isMeaningfulTravelPlan(badTravel)).toBe(false);
      const q = assessResponseQuality({ ...validAnswers, travel: badTravel });
      expect(q.level).toBe("low");
      expect(q.travelValid).toBe(false);
      expect(q.maxScore).toBe(59);
    }

    for (const goodTravel of [
      "家人代養",
      "由姐姐到家裡換水餵食",
      "朋友幫忙照顧",
      "I will hire a pet sitter",
      "My neighbor will check on and feed my cat daily.",
    ]) {
      expect(isMeaningfulTravelPlan(goodTravel)).toBe(true);
      const q = assessResponseQuality({ ...validAnswers, travel: goodTravel });
      expect(q.level).toBe("high");
      expect(q.travelValid).toBe(true);
    }

    for (const badFuture of [
      "我不會每天餵食，也不會帶去看獸醫",
      "I will not feed my cat or take it to the vet",
      "懶得清貓砂也不打算帶去打疫苗",
      "I refuse to pay for vet care or walk the dog.",
    ]) {
      expect(evaluateCareText(badFuture, "future")).toEqual({
        valid: false,
        reason: "future_negated",
      });
      const q = assessResponseQuality({ ...validAnswers, future: badFuture });
      expect(q.level).toBe("low");
      expect(q.futureValid).toBe(false);
      expect(q.maxScore).toBe(59);
    }

    for (const goodFuture of [
      "未來五年每月存一千元看診，出差時請姐姐代養",
      "不會棄養也不會退養，工作穩定且每月存一千元看診。",
      "I will never abandon my pet; stable job and monthly vet savings.",
      "I won't leave the pet alone for long; partner works from home and we have vet savings.",
    ]) {
      expect(isMeaningfulFuturePlan(goodFuture)).toBe(true);
      const q = assessResponseQuality({ ...validAnswers, future: goodFuture });
      expect(q.level).toBe("high");
      expect(q.futureValid).toBe(true);
    }
  });

  it("AC2: validates optional budgetAffordable without collecting amounts and runs cross-checks", () => {
    // Omitted or blank budgetAffordable is valid and does not deduct points
    expect(adoptionSchema.safeParse(validAnswers).success).toBe(true);
    expect(
      adoptionSchema.safeParse({ ...validAnswers, budgetAffordable: "" })
        .success,
    ).toBe(true);
    expect(
      adoptionSchema.safeParse({ ...validAnswers, budgetAffordable: "1" })
        .success,
    ).toBe(true);
    expect(
      adoptionSchema.safeParse({ ...validAnswers, budgetAffordable: "50000" })
        .success,
    ).toBe(false);

    const omittedScore = scoreApplication(evidence(validAnswers), pet);
    expect(omittedScore.total).toBe(100);
    expect(omittedScore.advice).toBe("approve");

    // Low budget ("1": up to NT$3,000) is NOT treated as lying or contradictory
    const lowBudgetQuality = assessResponseQuality({
      ...validAnswers,
      budget: "1",
      budgetAffordable: "1",
    });
    expect(lowBudgetQuality.level).toBe("high");
    expect(lowBudgetQuality.reasons).toEqual([]);
    const lowBudgetScore = scoreApplication(
      evidence({ ...validAnswers, budget: "1", budgetAffordable: "1" }),
      pet,
    );
    expect(lowBudgetScore.total).toBe(100);
    expect(lowBudgetScore.advice).toBe("approve");

    // budgetAffordable = "0" triggers manual review < 80
    const unaffordable = scoreApplication(
      evidence({ ...validAnswers, budgetAffordable: "0" }),
      pet,
    );
    expect(unaffordable.hard).toContain("affordability");
    expect(unaffordable.total).toBeLessThan(80);
    expect(unaffordable.advice).not.toBe("approve");

    // Single person with 0 home and 0 alone hours
    const zeroHours = scoreApplication(
      evidence({ ...validAnswers, people: "1", home: "0", alone: "0" }),
      pet,
    );
    expect(zeroHours.hard).toContain("schedule");
    expect(zeroHours.total).toBeLessThan(80);

    // Housing allows pets but community forbids pets
    const communityConflict = scoreApplication(
      evidence({ ...validAnswers, housing: "1", community: "0" }),
      pet,
    );
    expect(communityConflict.hard).toContain("permission");
    expect(communityConflict.total).toBeLessThan(80);

    // Balcony/yard without safety measures
    const outdoorGap = scoreApplication(
      evidence({ ...validAnswers, outdoor: "1", safe: "0" }),
      pet,
    );
    expect(outdoorGap.hard).toContain("safety_risk");
    expect(outdoorGap.total).toBeLessThan(80);
  });

  it("AC3: provides 3-level credibility, bilingual reasons/prompts, and human-decision disclaimer", () => {
    const high = assessResponseQuality(validAnswers);
    expect(high.level).toBe("high");
    expect(high.reasons).toEqual([]);

    const medium = assessResponseQuality({
      ...validAnswers,
      outdoor: "1",
      safe: "0",
    });
    expect(medium.level).toBe("medium");
    expect(medium.reasons).toContain("outdoor_safety_gap");
    expect(medium.prompts).toContain("verify_home_safety");

    const low = assessResponseQuality({
      ...validAnswers,
      future: "今天早餐吃了蛋餅中午想去逛街晚上再看電影",
    });
    expect(low.level).toBe("low");
    expect(low.reasons).toContain("future_irrelevant");
    expect(low.prompts).toContain("clarify_future_plan");

    expect(credibilityLabel("low", "zh-TW")).toContain("低");
    expect(credibilityLabel("low", "en")).toContain("Low");
    expect(credibilityShortLabel("medium", "zh-TW")).toContain("中");
    expect(credibilityShortLabel("unavailable", "en")).toContain("Unavailable");
    expect(qualityReasonText("future_irrelevant", "zh-TW").length).toBeGreaterThan(0);
    expect(qualityReasonText("future_irrelevant", "en").length).toBeGreaterThan(0);
    expect(followUpPromptText("clarify_future_plan", "zh-TW").length).toBeGreaterThan(0);
    expect(followUpPromptText("clarify_future_plan", "en").length).toBeGreaterThan(0);
    expect(credibilityDisclaimer("zh-TW")).toContain("非");
    expect(credibilityDisclaimer("en").toLowerCase()).toContain("human");
  });

  it("AC4: evaluates sealed historical applications consistently without leaking plaintext or crashing", () => {
    const breakdown96 = {
      environment: 20,
      permission: 15,
      family: 15,
      companionship: 15,
      welfare: 11,
      continuity: 10,
      preparation: 10,
    };
    const sealedBad = seal({
      answers: {
        ...validAnswers,
        future: "今天早餐吃了蛋餅中午想去逛街晚上再看電影",
      },
      step: 8,
    });
    const badAssessment = assessStoredApplication({
      suitabilityScore: 96,
      scoreBreakdown: JSON.stringify(breakdown96),
      flags: JSON.stringify({ hard: [], soft: [] }),
      answers: sealedBad,
    });
    expect(badAssessment.total).toBe(59);
    expect(badAssessment.objectiveScore).toBe(96);
    expect(badAssessment.qualityScore).toBe(90);
    expect(badAssessment.capped).toBe(true);
    expect(badAssessment.advice).not.toBe("approve");
    expect(badAssessment.credibility.level).toBe("low");
    expect(
      Object.values(badAssessment.breakdown).reduce((a, b) => a + b, 0),
    ).toBe(96);
    // Must not leak raw plaintext answers or PII
    const serialized = JSON.stringify(badAssessment);
    expect(serialized).not.toContain("蛋餅");
    expect(serialized).not.toContain("王小明");
    expect(serialized).not.toContain("0912-345-678");
    expect(serialized).not.toContain("ming@example.com");

    // Valid sealed historical application remains high credibility
    const sealedGood = seal({ answers: validAnswers, step: 8 });
    const goodAssessment = assessStoredApplication({
      suitabilityScore: 96,
      scoreBreakdown: JSON.stringify(breakdown96),
      flags: JSON.stringify({ hard: [], soft: [] }),
      answers: sealedGood,
    });
    expect(goodAssessment.total).toBe(96);
    expect(goodAssessment.credibility.level).toBe("high");
    expect(goodAssessment.advice).toBe("approve");

    // Missing or corrupted encrypted answers never crash and never recommend approval
    for (const badCipher of [null, "", "{}", "corrupted.cipher.payload"]) {
      const unavailable = assessStoredApplication({
        suitabilityScore: 92,
        scoreBreakdown: JSON.stringify(breakdown96),
        flags: JSON.stringify({ hard: [], soft: [] }),
        answers: badCipher,
      });
      expect(unavailable.credibility.level).toBe("unavailable");
      expect(unavailable.total).toBe(92);
      expect(unavailable.advice).not.toBe("approve");
    }
  });

  it("AC1 (round 3): evaluates all 8 interview fields, preserves legacy/short answers, and avoids single-field false lows", () => {
    for (const key of [
      "motivation",
      "behavior",
      "routine",
      "changes",
      "ill",
      "adjust",
      "cost",
      "backup",
    ] as const) {
      expect(QUALITY_ANSWER_KEYS).toContain(key);
    }

    // Legacy record missing the 8 interview fields is not penalized
    const legacyAnswers: Record<string, string> = { ...validAnswers };
    for (const key of [
      "motivation",
      "behavior",
      "routine",
      "changes",
      "ill",
      "adjust",
      "cost",
      "backup",
    ]) {
      delete legacyAnswers[key];
    }
    const legacyQuality = assessResponseQuality(legacyAnswers);
    expect(legacyQuality.level).toBe("high");
    expect(legacyQuality.reasons).toEqual([]);
    expect(scoreApplication(evidence(legacyAnswers), pet).total).toBe(100);

    // Concise valid ZH short answers ("家人" for backup, "無" for changes, kinship "媽媽") stay high
    const conciseZhAnswers: Record<string, string> = {
      ...validAnswers,
      motivation: "喜歡貓想陪伴",
      behavior: "耐心清理並引導",
      routine: "早晚餵食陪玩",
      changes: "無",
      ill: "帶去看獸醫",
      adjust: "給獨立安靜空間",
      cost: "有醫療預備金",
      backup: "家人",
    };
    expect(evaluateInterviewText("家人", "backup")).toEqual({
      valid: true,
      issue: null,
    });
    expect(evaluateInterviewText("媽媽", "backup")).toEqual({
      valid: true,
      issue: null,
    });
    expect(evaluateInterviewText("無", "changes")).toEqual({
      valid: true,
      issue: null,
    });
    const conciseZhQuality = assessResponseQuality(conciseZhAnswers);
    expect(conciseZhQuality.level).toBe("high");
    expect(conciseZhQuality.reasons).toEqual([]);
    expect(scoreApplication(evidence(conciseZhAnswers), pet).total).toBe(100);

    // Concise valid EN answers stay high
    const conciseEnAnswers: Record<string, string> = {
      ...validAnswers,
      motivation: "Want to give a shelter dog a loving home.",
      behavior: "Clean up and use positive training.",
      routine: "Morning and evening walks plus daily feeding.",
      changes: "None",
      ill: "My partner or vet clinic.",
      adjust: "Quiet room and gradual bonding.",
      cost: "Emergency vet fund and pet insurance.",
      backup: "Family",
    };
    const conciseEnQuality = assessResponseQuality(conciseEnAnswers);
    expect(conciseEnQuality.level).toBe("high");
    expect(conciseEnQuality.reasons).toEqual([]);
    expect(scoreApplication(evidence(conciseEnAnswers), pet).total).toBe(100);

    // Single field missing domain keywords must NOT be judged low
    const singleMissQuality = assessResponseQuality({
      ...validAnswers,
      motivation: "在網路上看到這張照片覺得很有眼緣",
    });
    expect(singleMissQuality.level).toBe("high");
    expect(singleMissQuality.maxScore).toBeNull();
    expect(
      scoreApplication(
        evidence({
          ...validAnswers,
          motivation: "在網路上看到這張照片覺得很有眼緣",
        }),
        pet,
      ).total,
    ).toBe(100);

    // 3+ fields sharing the same repeated content -> low, cap 59, reason & prompt
    const repeatedAnswers = {
      ...validAnswers,
      motivation: "已準備好迎接新成員並細心安排。",
      behavior: "已準備好迎接新成員並細心安排。",
      routine: "已準備好迎接新成員並細心安排。",
    };
    const repeatedQuality = assessResponseQuality(repeatedAnswers);
    expect(repeatedQuality.level).toBe("low");
    expect(repeatedQuality.maxScore).toBe(59);
    expect(repeatedQuality.reasons).toContain("interview_repeated");
    expect(repeatedQuality.prompts).toContain("clarify_interview_answers");
    const repeatedScore = scoreApplication(evidence(repeatedAnswers), pet);
    expect(repeatedScore.total).toBe(59);
    expect(repeatedScore.objectiveScore).toBe(100);
    expect(repeatedScore.qualityScore).toBe(78);
    expect(
      Object.values(repeatedScore.breakdown).reduce((a, b) => a + b, 0),
    ).toBe(repeatedScore.objectiveScore);
    expect(repeatedScore.advice).not.toBe("approve");

    // Multiple irrelevant ZH care answers (routine & cost) -> low, cap 59
    const irrelevantZhAnswers = {
      ...validAnswers,
      routine: "今天早餐吃了蛋餅中午想去逛街晚上再看電影",
      cost: "週末計畫去海邊看夕陽順便吃海鮮大餐",
    };
    const irrelevantZhQuality = assessResponseQuality(irrelevantZhAnswers);
    expect(irrelevantZhQuality.level).toBe("low");
    expect(irrelevantZhQuality.maxScore).toBe(59);
    expect(irrelevantZhQuality.reasons).toContain("interview_irrelevant");
    expect(irrelevantZhQuality.prompts).toContain("clarify_interview_answers");
    const irrelevantZhScore = scoreApplication(
      evidence(irrelevantZhAnswers),
      pet,
    );
    expect(irrelevantZhScore.total).toBeLessThanOrEqual(59);
    expect(irrelevantZhScore.advice).not.toBe("approve");

    // Multiple irrelevant EN care answers (routine & cost) -> low, cap 59
    const irrelevantEnAnswers = {
      ...validAnswers,
      routine: "Today I ate pancakes for breakfast and will watch a movie tonight.",
      cost: "The weather is sunny and I enjoy reading novels at the beach.",
    };
    const irrelevantEnQuality = assessResponseQuality(irrelevantEnAnswers);
    expect(irrelevantEnQuality.level).toBe("low");
    expect(irrelevantEnQuality.maxScore).toBe(59);
    expect(irrelevantEnQuality.reasons).toContain("interview_irrelevant");
    expect(irrelevantEnQuality.prompts).toContain("clarify_interview_answers");

    // Multiple gibberish / vague interview answers -> low, cap 59, also caught in stored assessment
    const gibberishAnswers = {
      ...validAnswers,
      motivation: "asdfghjklzxcv",
      behavior: "隨便",
      routine: "12345678",
      cost: "不知道",
    };
    const gibberishQuality = assessResponseQuality(gibberishAnswers);
    expect(gibberishQuality.level).toBe("low");
    expect(gibberishQuality.maxScore).toBe(59);
    expect(gibberishQuality.reasons).toContain("interview_gibberish");
    expect(gibberishQuality.reasons).toContain("interview_vague");
    expect(gibberishQuality.prompts).toContain("clarify_interview_answers");

    const sealedGibberish = seal({ answers: gibberishAnswers, step: 8 });
    const storedGibberish = assessStoredApplication({
      suitabilityScore: 100,
      scoreBreakdown: JSON.stringify({
        environment: 20,
        permission: 15,
        family: 15,
        companionship: 15,
        welfare: 15,
        continuity: 10,
        preparation: 10,
      }),
      flags: JSON.stringify({ hard: [], soft: [] }),
      answers: sealedGibberish,
    });
    expect(storedGibberish.total).toBe(59);
    expect(storedGibberish.objectiveScore).toBe(100);
    expect(storedGibberish.qualityScore).toBe(90);
    expect(storedGibberish.credibility.level).toBe("low");
    expect(storedGibberish.advice).not.toBe("approve");

    // Bilingual reason, prompt, and hard-flag labels exist
    for (const code of [
      "interview_repeated",
      "interview_gibberish",
      "interview_vague",
      "interview_irrelevant",
      "interview_negated",
      "interview_stuffed",
    ] as const) {
      expect(qualityReasonText(code, "zh-TW").length).toBeGreaterThan(0);
      expect(qualityReasonText(code, "en").length).toBeGreaterThan(0);
    }
    expect(
      followUpPromptText("clarify_interview_answers", "zh-TW").length,
    ).toBeGreaterThan(0);
    expect(
      followUpPromptText("clarify_interview_answers", "en").length,
    ).toBeGreaterThan(0);
    expect(label("interview_repeated", "zh-TW")).not.toBe("interview_repeated");
    expect(label("interview_repeated", "en")).not.toBe("interview_repeated");
    expect(label("interview_quality", "zh-TW")).not.toBe("interview_quality");
    expect(label("interview_quality", "en")).not.toBe("interview_quality");
  });
});

describe("score-008 separated objective, response quality, and composite scores", () => {
  const baseValid: Record<string, string> = {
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
  };

  it("keeps objective breakdown stable and computes AC6 4-dimension quality + 70/30 rounded formula + safety cap", () => {
    const normal = scoreApplication(evidence(baseValid), pet);
    expect(normal.objectiveScore).toBe(100);
    expect(normal.qualityScore).toBe(100);
    expect(normal.total).toBe(100);
    expect(normal.advice).toBe("approve");
    expect(assessResponseQuality(baseValid).level).toBe("high");

    const allPerfunctory: Record<string, string> = {
      ...baseValid,
      future: "隨便",
      travel: "隨便",
      motivation: "隨便",
      behavior: "隨便",
      routine: "隨便",
      changes: "隨便",
      ill: "隨便",
      adjust: "隨便",
      cost: "隨便",
      backup: "隨便",
    };
    const perfunctoryScore = scoreApplication(evidence(allPerfunctory), pet);
    expect(perfunctoryScore.objectiveScore).toBe(93);
    expect(perfunctoryScore.qualityScore).toBe(56);
    expect(perfunctoryScore.weightedScore).toBe(Math.round(93 * 0.7 + 56 * 0.3));
    expect(perfunctoryScore.total).toBe(59);
    expect(perfunctoryScore.advice).toBe("discuss");
    expect(assessResponseQuality(allPerfunctory).level).toBe("low");

    const oneIssue: Record<string, string> = {
      ...baseValid,
      future: "測試測試測試",
    };
    const oneIssueScore = scoreApplication(evidence(oneIssue), pet);
    expect(oneIssueScore.objectiveScore).toBe(96);
    expect(oneIssueScore.qualityScore).toBe(90);
    expect(oneIssueScore.weightedScore).toBe(Math.round(96 * 0.7 + 90 * 0.3));
    expect(oneIssueScore.total).toBe(59);
    expect(oneIssueScore.advice).toBe("discuss");
    expect(assessResponseQuality(oneIssue).level).toBe("low");

    const twoIssues: Record<string, string> = {
      ...baseValid,
      future: "測試測試測試",
      travel: "看情況",
    };
    const twoIssuesScore = scoreApplication(evidence(twoIssues), pet);
    expect(twoIssuesScore.objectiveScore).toBe(93);
    expect(twoIssuesScore.qualityScore).toBe(80);
    expect(twoIssuesScore.weightedScore).toBe(Math.round(93 * 0.7 + 80 * 0.3));
    expect(twoIssuesScore.total).toBe(59);
    expect(twoIssuesScore.advice).toBe("discuss");
    expect(assessResponseQuality(twoIssues).level).toBe("low");

    const singleMinor: Record<string, string> = {
      ...baseValid,
      motivation: "隨便",
    };
    const singleMinorScore = scoreApplication(evidence(singleMinor), pet);
    expect(singleMinorScore.breakdown).toEqual(normal.breakdown);
    expect(singleMinorScore.objectiveScore).toBe(100);
    expect(singleMinorScore.qualityScore).toBe(95);
    expect(singleMinorScore.total).toBe(Math.round(100 * 0.7 + 95 * 0.3));
    expect(singleMinorScore.advice).toBe("visit");
    expect(assessResponseQuality(singleMinor).level).toBe("medium");
  });

  it("scores contingency from continuity, travel, and scenario readiness with synchronized labels", () => {
    expect(
      scoreApplication(
        { ...complete, continuity: false, travel: false, scenarioMoveBan: 0 },
        pet,
      ).breakdown.contingency,
    ).toBe(0);
    expect(
      scoreApplication({ ...complete, years: 0, updates: false }, pet).breakdown
        .commitment,
    ).toBe(12);
    expect(
      scoreApplication({ ...complete, years: 0, updates: false }, pet).breakdown
        .knowledge,
    ).toBe(10);
    expect(label("contingency", "zh-TW")).toBe("應變與長期規劃");
    expect(label("contingency", "en")).toBe("Contingency");
    expect(label("economy", "zh-TW")).toBe("經濟準備");
    expect(label("knowledge", "en")).toBe("Knowledge & safety");
  });

  it("deducts consistency (not specificity) for pure time contradictions and applies 70/30 + safety cap", () => {
    const timeConflict = { ...baseValid, home: "20", alone: "8" };
    const quality = assessResponseQuality(timeConflict);
    expect(quality.qualityBreakdown?.consistency).toBe(20);
    expect(quality.qualityBreakdown?.specificity).toBe(20);
    expect(quality.qualityScore).toBe(90);
    expect(quality.level).toBe("medium");

    const scored = scoreApplication(evidence(timeConflict), pet);
    expect(scored.breakdown.companionship).toBe(0);
    expect(scored.objectiveScore).toBe(80);
    expect(scored.qualityScore).toBe(90);
    expect(scored.weightedScore).toBe(Math.round(80 * 0.7 + 90 * 0.3));
    expect(scored.total).toBe(75);
    expect(scored.hard).toContain("schedule");
    expect(scored.advice).toBe("visit");
  });

  it("recomputes encrypted historical records consistently with new submissions and never raises very low scores", () => {
    const allPerfunctory: Record<string, string> = {
      ...baseValid,
      future: "隨便",
      travel: "隨便",
      motivation: "隨便",
      behavior: "隨便",
      routine: "隨便",
      changes: "隨便",
      ill: "隨便",
      adjust: "隨便",
      cost: "隨便",
      backup: "隨便",
    };
    const fresh = scoreApplication(evidence(allPerfunctory), pet);
    const shrunkHistoricalBreakdown = {
      environment: 12,
      permission: 9,
      family: 9,
      companionship: 9,
      welfare: 8,
      continuity: 6,
      preparation: 6,
    };
    const historical = assessStoredApplication({
      suitabilityScore: 96,
      scoreBreakdown: JSON.stringify(shrunkHistoricalBreakdown),
      flags: JSON.stringify({ hard: [], soft: [] }),
      answers: seal({ answers: allPerfunctory, step: 8 }),
      pet,
    });
    expect(historical.breakdown).toEqual(fresh.breakdown);
    expect(historical.objectiveScore).toBe(fresh.objectiveScore);
    expect(historical.qualityScore).toBe(fresh.qualityScore);
    expect(historical.total).toBe(fresh.total);
    expect(historical.advice).toBe(fresh.advice);
    expect(historical.credibility.level).toBe("low");

    const veryLowHistorical = assessStoredApplication({
      suitabilityScore: 15,
      scoreBreakdown: JSON.stringify({
        environment: 3,
        permission: 2,
        family: 2,
        companionship: 2,
        welfare: 2,
        continuity: 2,
        preparation: 2,
      }),
      flags: JSON.stringify({ hard: [], soft: [] }),
      answers: seal({
        answers: { ...baseValid, future: "測試測試測試" },
        step: 8,
      }),
      pet,
    });
    expect(veryLowHistorical.total).toBe(15);
    expect(veryLowHistorical.objectiveScore).toBe(96);
    expect(veryLowHistorical.qualityScore).toBe(90);
    expect(veryLowHistorical.advice).toBe("discuss");

    const unavailable = assessStoredApplication({
      suitabilityScore: 88,
      scoreBreakdown: null,
      flags: null,
      answers: null,
      pet,
    });
    expect(unavailable.qualityScore).toBeNull();
    expect(unavailable.objectiveScore).toBeNull();
    expect(unavailable.credibility.level).toBe("unavailable");
    expect(unavailable.total).toBe(88);
    expect(unavailable.advice).not.toBe("approve");
  });
});
