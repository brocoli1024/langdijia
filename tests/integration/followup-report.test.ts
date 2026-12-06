import { it, expect, vi } from "vitest";
import { parseFilters, monthRange, shiftMonth } from "@/lib/followup-report";
import { getReport } from "@/server/followup-report";
const now = new Date("2026-12-31T16:00Z");
const actor = { id: "a", role: "SHELTER_STAFF", shelterId: "home" };
const findMany = vi.fn();
vi.mock("@/server/db", () => ({
  db: {
    shelter: { findUniqueOrThrow: async () => ({ name: "home" }) },
    adoptionFollowup: { findMany: (q: unknown) => findMany(q) },
  },
}));
it("uses Taipei due months, excludes early submissions from the due rate and scopes by journey", async () => {
  expect(parseFilters({}, now).month).toBe("2027-01");
  expect(() => parseFilters({ month: "2027-13" })).toThrow();
  const range = monthRange("2027-01");
  expect(range).toEqual({ gte: now, lt: new Date("2027-01-31T16:00Z") });
  const base = {
    dueAt: now,
    application: { pet: { name: "cat" }, userId: "owner" },
    wellbeing: null,
  };
  findMany
    .mockResolvedValueOnce([
      { ...base, submittedAt: new Date("2027-02-01") },
      { ...base, submittedAt: null },
      { ...base, dueAt: new Date("2027-01-20"), submittedAt: now },
    ])
    .mockResolvedValue([]);
  const r = await getReport(actor, {}, new Date("2027-02-02"));
  expect(r.rows[0].status).toBe("late");
  findMany.mockResolvedValueOnce([
    { ...base, submittedAt: now },
    { ...base, submittedAt: null },
    { ...base, dueAt: new Date("2027-01-20"), submittedAt: now },
  ]);
  expect((await getReport(actor, {}, now)).totals).toMatchObject({
    rate: 0.5,
    due: 2,
    submitted: 2,
  });
  expect(findMany).toHaveBeenLastCalledWith(
    expect.objectContaining({
      where: { application: { journey: { shelterId: "home" } }, dueAt: range },
    }),
  );
  expect(
    (await getReport({ ...actor, shelterId: "other" }, {}, now)).totals.rate,
  ).toBeNull();
  await expect(
    getReport({ ...actor, role: "ADOPTER" }, {}, now),
  ).rejects.toThrow();
});
it("supports December of the final selectable year", () => {
  expect(shiftMonth("9999-12", 1)).toBe("+010000-01");
  expect(monthRange("9999-12").lt.toISOString()).toBe(
    "9999-12-31T16:00:00.000Z",
  );
});
