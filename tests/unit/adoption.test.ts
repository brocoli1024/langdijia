import { describe, expect, it } from "vitest";
import {
  scoreApplication,
  applicationAdvice,
  hardFlagScoreCap,
  calibrateStoredScore,
  type Evidence,
} from "../../src/lib/adoption/scoring";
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
      permission: 15,
      family: 15,
      companionship: 15,
      welfare: 15,
      continuity: 10,
      preparation: 10,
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
    expect(partial.breakdown.preparation).toBeLessThan(10);
    expect(partial.total).toBe(
      Object.values(partial.breakdown).reduce((a, b) => a + b, 0),
    );
    expect(partial.total).toBeLessThan(100);
  });

  it("caps 5/7 commitments below 80, keeps breakdown sum equal to total, and blocks approve advice", () => {
    const res = scoreApplication(
      evidence({ ...baseAnswers, pledge5: "0", pledge6: "0" }),
      pet,
    );
    expect(res.hard).toContain("commitments");
    expect(res.total).toBeLessThan(80);
    expect(res.total).toBe(
      Object.values(res.breakdown).reduce((a, b) => a + b, 0),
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
    expect(isMeaningfulContinuity("Demo care plan")).toBe(true);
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
    expect(res.total).toBeLessThan(80);
    expect(res.total).toBe(
      Object.values(res.breakdown).reduce((a, b) => a + b, 0),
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
    expect(res.total).toBeLessThan(80);
    expect(res.total).toBe(
      Object.values(res.breakdown).reduce((a, b) => a + b, 0),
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

  it("caps stored 96 with commitments hard flag to 75 and scales breakdown sum to 75", () => {
    expect(hardFlagScoreCap(1)).toBe(75);
    expect(hardFlagScoreCap(2)).toBe(71);
    const res = calibrateStoredScore({
      suitabilityScore: 96,
      scoreBreakdown: JSON.stringify(breakdown96),
      flags: JSON.stringify({ hard: ["commitments"], soft: [] }),
    });
    expect(res.total).toBe(75);
    expect(res.capped).toBe(true);
    expect(res.cap).toBe(75);
    expect(res.advice).toBe("visit");
    expect(Object.values(res.breakdown).reduce((a, b) => a + b, 0)).toBe(75);
    for (const [k, orig] of Object.entries(breakdown96)) {
      expect(res.breakdown[k]).toBeLessThanOrEqual(orig);
    }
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
