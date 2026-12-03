import { it, expect } from "vitest";
import { allowed, valid, bonus } from "../../src/lib/adoption-options";
const p = {
  species: "CAT",
  sex: "F",
  size: "S",
  ageMonths: 24,
  shelter: { city: "台南市" },
  specialNeeds: true,
  neutered: false,
  childFit: null,
  petFit: null,
  energy: 4,
  noise: 2,
  independence: 3,
  friendliness: 3,
  grooming: 2,
  trainability: 3,
};
it("requires explicit compatibility and respects non-negotiables", () => {
  expect(allowed(p, {})).toBe(true);
  for (const k of ["children", "animals", "fixed", "excludeCare"])
    expect(allowed(p, { [k]: "1" })).toBe(false);
  expect(
    allowed(
      { ...p, childFit: true, petFit: true },
      { children: "1", animals: "1" },
    ),
  ).toBe(true);
  expect(allowed(p, { city: "高雄市" })).toBe(false);
  expect(allowed(p, { city: "高雄市", cross: "1", age: "adult" })).toBe(true);
  expect(allowed(p, { sex: "M" })).toBe(false);
  expect(valid({ sex: "bad" })).toBe(false);
  expect(bonus(p, {})).toBe(0);
  expect(bonus(p, { activity: "2" })).toBeGreaterThan(
    bonus(p, { activity: "0" }),
  );
});
