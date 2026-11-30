import { expect, it } from "vitest";
import { allow } from "@/server/rate";
it("resets a capped window at its exact boundary", () => {
  expect(allow("test", 1, 500, 100)).toBe(true);
  expect(allow("test", 1, 500, 599)).toBe(false);
  expect(allow("test", 1, 500, 600)).toBe(true);
});
