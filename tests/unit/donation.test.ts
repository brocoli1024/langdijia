import { it, expect } from "vitest";
import { splitAmount, reallocateDonation, fundProgress } from "@/lib/donation";
it("preserves integer amounts with deterministic largest remainders", () => {
  expect(
    splitAmount(50, [
      { id: "a", count: 1 },
      { id: "b", count: 2 },
    ]),
  ).toEqual([
    { shelterId: "a", amount: 17 },
    { shelterId: "b", amount: 33 },
  ]);
});
it("reallocates departed pets and bounds progress", () => {
  expect(reallocateDonation("ADOPTED")).toBe(true);
  expect(reallocateDonation("AVAILABLE")).toBe(false);
  expect(fundProgress(200, 100)).toBe(100);
});
