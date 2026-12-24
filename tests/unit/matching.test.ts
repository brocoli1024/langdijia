import { it, expect, vi } from "vitest";
import { rankPets, type Candidate } from "../../src/lib/matching/engine";
import { anonymousSummary, explainMatches } from "../../src/server/ai/matching";
import { matchPrompt } from "../../src/server/ai/prompts/matching";
const baseline: Candidate = {
  id: "A",
  status: "AVAILABLE",
  species: "CAT",
  size: "S",
  breed: "Mix",
  coatColors: "[]",
  energy: 1,
  independence: 5,
  noise: 1,
  friendliness: 5,
  grooming: 1,
  trainability: 5,
  specialNeeds: false,
};
const pets = [
  baseline,
  { ...baseline, id: "B" },
  { ...baseline, id: "C", species: "DOG", size: "S", energy: 2 },
  { ...baseline, id: "D", species: "DOG", size: "L", energy: 5, grooming: 5 },
  { ...baseline, id: "E", status: "ADOPTED" },
];
it("ranks available pets deterministically and downranks large energetic dogs for small low-time homes", () => {
  const a = { hours: "0", area: "0", experience: "0" };
  const result = rankPets(a, pets);
  expect(result).toEqual(rankPets(a, [...pets].reverse()));
  expect(result.slice(0, 3).map((p) => p.petId)).toEqual(["A", "B", "C"]);
  expect(result).toHaveLength(4);
});
it("explains severe allergy with children", () => {
  const p = rankPets({ kids: "1", allergy: "2" }, pets, {}, "en").find(
    (p) => p.petId === "D",
  )!;
  expect(p.hard).toBe(true);
  expect(p.cautions.join(" ")).toMatch(/allergies/);
});
it("strips identity and rejects polluted values before sending anything", () => {
  expect(
    anonymousSummary({
      hours: "2",
      name: "Example",
      email: "private@example.com",
      address: "123 Main St",
      phone: "123456789",
      area: "test@example.com",
      kids: "9",
    }),
  ).toEqual({ hours: 2 });
  expect(matchPrompt).toContain("Return ONLY valid JSON");
  expect(matchPrompt).toContain(
    "rankings ([{petId, fitScore, reasons, cautions, firstWeekTips}])",
  );
  expect(matchPrompt).toContain("speciesAdvice");
  expect(matchPrompt).toContain("overallSummary");
  expect(matchPrompt).toContain(
    "Never invent traits, history, or medical facts",
  );
  expect(matchPrompt).toContain(
    "Never diagnose health or behavioral disorders",
  );
  expect(matchPrompt).toContain(
    "Never guarantee or make an adoption approval decision",
  );
  expect(matchPrompt).toContain("human shelter staff make the final decision");
  expect(matchPrompt).toContain(
    "never raise a hard-flagged candidate above its supplied fitScore",
  );
  expect(matchPrompt).toContain("within +/-10 points");
  expect(matchPrompt).toContain("Respond strictly in the requested language");
});
it("retries invalid JSON and rejects foreign candidates", async () => {
  const explain = vi
    .fn()
    .mockRejectedValueOnce(Error("bad JSON"))
    .mockResolvedValue({
      rankings: [
        {
          petId: "FAKE",
          fitScore: 91,
          reasons: ["reason"],
          cautions: [],
          firstWeekTips: ["tip"],
        },
      ],
      speciesAdvice: "Care",
      overallSummary: "Summary",
    });
  const r = await explainMatches({}, rankPets({}, pets), "en", { explain });
  expect(r.provider).toBe("rules");
  expect(explain).toHaveBeenCalledTimes(2);
});
it("clamps provider changes and preserves hard penalties", async () => {
  const ranked = rankPets({ allergy: "2" }, pets);
  const result = await explainMatches({}, ranked, "en", {
    explain: async () => ({
      rankings: ranked.map((r) => ({ ...r, fitScore: 100 })),
      speciesAdvice: "Care",
      overallSummary: "Summary",
    }),
  });
  expect(result.provider).toBe("llm");
  expect(result.rankings.find((p) => p.petId === "D")!.fitScore).toBe(
    ranked.find((p) => p.petId === "D")!.fitScore,
  );
});

it("uses the swipe profile’s breed and color tokens only for a capped appearance bonus", () => {
  const pet = { ...baseline, energy: 4, coatColors: '["black"]' };
  const prefs = { "品種=Mix": 1, "毛色=black": 20 };
  const base = rankPets({ appearance: "0", play: "0" }, [pet], prefs)[0];
  const adjusted = rankPets({ appearance: "1", play: "0" }, [pet], prefs)[0];
  expect(adjusted.fitScore - base.fitScore).toBe(3);
});
