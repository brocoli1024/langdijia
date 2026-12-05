import { it, expect } from "vitest";
import { listing, publicContact } from "../../src/lib/rehoming";
it("keeps the chip and private address out of public contact", () => {
  const a = {
    address: "private",
    chipNumber: "secret",
    phone: "12345678",
    visit: "weekends",
    city: "台北",
  };
  expect(JSON.stringify(publicContact(a))).not.toMatch(/private|secret/);
  expect(publicContact({ ...a, publish: "on" }).address).toBe("private");
});
it("rejects missing required information", () =>
  expect(listing.safeParse({ chip: "known" }).success).toBe(false));
