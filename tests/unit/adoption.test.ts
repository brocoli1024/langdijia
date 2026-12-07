import { describe, expect, it } from "vitest";
import {
  scoreApplication,
  type Evidence,
} from "../../src/lib/adoption/scoring";
import { allowedTransition, canReview } from "../../src/lib/adoption/state";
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
