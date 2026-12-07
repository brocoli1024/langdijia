import { expect, it } from "vitest";
import { basicSchema } from "../../src/lib/member-basic";
const basic = {
  age: "0",
  phone: "0900000000",
  city: "台北",
  district: "測試",
  people: "2",
  child: "1",
  elder: "1",
  homeType: "0",
  years: "0",
  pets: "無",
};
it("rejects impossible registration and profile households", () => {
  expect(basicSchema.safeParse(basic).success).toBe(false);
  expect(basicSchema.safeParse({ ...basic, people: "3" }).success).toBe(true);
  expect(
    basicSchema.safeParse({ ...basic, people: "1", child: "0" }).success,
  ).toBe(false);
});
