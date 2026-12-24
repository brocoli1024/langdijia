import { describe, expect, it } from "vitest";
import {
  careSkillKeys,
  lifestyleGroups,
} from "../src/features/forms/lifestyle";
import { lifestyleSchema } from "../src/features/forms/validation";
import {
  listing,
  publicContact,
  rehomeIdentityLabel,
  summarizeRehomeFollowups,
} from "../src/lib/rehoming";
import {
  mergeInitialLifestyleAnswers,
  parseLifestyleAnswers,
  parseUseSaved,
  stripLegacyLifestyleKeys,
} from "../src/lib/matching/answers";
import { rankPets, type Candidate } from "../src/lib/matching/engine";
import {
  explainMatches,
  semanticAnswers,
} from "../src/server/ai/matching";
import { matchPrompt } from "../src/server/ai/prompts/matching";
import { adoptionStories } from "../src/features/promo/adoptionStories";
import { library, picks } from "../src/features/promo/picks";

const baseAnswers = {
  hours: "1",
  play: "1",
  area: "1",
  experience: "0",
  allergy: "0",
};

const samplePets: Candidate[] = [
  {
    id: "pet-cat-1",
    species: "CAT",
    size: "S",
    breed: "米克斯",
    coatColors: JSON.stringify(["橘色"]),
    energy: 2,
    independence: 4,
    noise: 1,
    friendliness: 4,
    grooming: 2,
    trainability: 4,
    specialNeeds: false,
    status: "AVAILABLE",
  },
  {
    id: "pet-dog-1",
    species: "DOG",
    size: "L",
    breed: "拉布拉多",
    coatColors: JSON.stringify(["奶油"]),
    energy: 5,
    independence: 2,
    noise: 4,
    friendliness: 5,
    grooming: 4,
    trainability: 4,
    specialNeeds: true,
    status: "AVAILABLE",
  },
];

describe("family-012 item 1: care checkup key replaces skill0", () => {
  const fields = lifestyleGroups.flatMap((g) => g.fields);

  it("replaces skill0 with careCheckup and keeps groom frequency", () => {
    const checkup = fields.find((f) => f.key === "careCheckup");
    expect(checkup?.label).toEqual(["定期帶去健檢", "Regular vet check-ups"]);
    expect(fields.find((f) => f.key === "skill0")).toBeUndefined();

    const groom = fields.find((f) => f.key === "groom");
    expect(groom?.label).toEqual(["梳毛頻率", "Grooming frequency"]);
    expect(groom?.values?.length).toBe(3);

    expect(careSkillKeys.has("careCheckup")).toBe(true);
    expect(careSkillKeys.has("skill0")).toBe(false);
    expect(careSkillKeys.has("skill1")).toBe(true);
    expect(careSkillKeys.has("skill5")).toBe(true);
  });

  it("rejects legacy skill0 in strict lifestyleSchema and strips it safely", () => {
    const withLegacy = { ...baseAnswers, skill0: "1" };
    expect(lifestyleSchema.safeParse(withLegacy).success).toBe(false);

    const sanitized = stripLegacyLifestyleKeys(withLegacy);
    expect(sanitized.skill0).toBeUndefined();
    expect(sanitized.careCheckup).toBeUndefined();
    expect(lifestyleSchema.safeParse(sanitized).success).toBe(true);
  });
});

describe("family-012 item 2: rehoming identity and followup status tracking", () => {
  const validListing = {
    rehomeIdentity: "RESCUER",
    chip: "none",
    name: "小花",
    city: "台北市",
    phone: "0912345678",
    visit: "週末下午",
    species: "CAT",
    reason: "中途找家",
    intro: "親人愛撒嬌",
  };

  it("requires valid rehomeIdentity and drops extra role fields", () => {
    for (const identity of ["RESCUER", "ASSOCIATION", "PUBLIC"]) {
      const parsed = listing.safeParse({
        ...validListing,
        rehomeIdentity: identity,
        role: "ADMIN",
      });
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.rehomeIdentity).toBe(identity);
        expect("role" in parsed.data).toBe(false);
      }
    }

    expect(listing.safeParse({ ...validListing, rehomeIdentity: "" }).success).toBe(
      false,
    );
    expect(
      listing.safeParse({ ...validListing, rehomeIdentity: "ADMIN" }).success,
    ).toBe(false);
    expect(
      listing.safeParse({ ...validListing, rehomeIdentity: "SHELTER" }).success,
    ).toBe(false);
    const { rehomeIdentity: _omit, ...missing } = validListing;
    void _omit;
    expect(listing.safeParse(missing).success).toBe(false);
  });

  it("supports legacy records without rehomeIdentity and hides private fields", () => {
    expect(rehomeIdentityLabel({}, false)).toContain("舊案件");
    expect(rehomeIdentityLabel({}, true)).toContain("legacy");
    expect(rehomeIdentityLabel({ rehomeIdentity: "ASSOCIATION" }, false)).toBe(
      "協會",
    );
    const pub = publicContact({
      ...validListing,
      chipNumber: "1234567890",
      address: "秘密路 1 號",
      publish: "",
    });
    expect("rehomeIdentity" in pub).toBe(false);
    expect("chipNumber" in pub).toBe(false);
    expect("reason" in pub).toBe(false);
    expect(pub.address).toBe("");
  });

  it("summarizes followup periods without leaking PII or private notes", () => {
    const now = new Date("2026-12-20T00:00:00.000Z");
    const items = [
      {
        id: "f3",
        sequence: 3,
        dueAt: new Date("2027-02-01T00:00:00.000Z"),
        submittedAt: null,
        wellbeing: null,
        acknowledgedAt: null,
        noteEncrypted: "SECRET_NOTE",
      },
      {
        id: "f1",
        sequence: 1,
        dueAt: new Date("2026-11-01T00:00:00.000Z"),
        submittedAt: new Date("2026-11-02T00:00:00.000Z"),
        wellbeing: "DOING_WELL",
        acknowledgedAt: new Date("2026-11-03T00:00:00.000Z"),
      },
      {
        id: "f2",
        sequence: 2,
        dueAt: new Date("2026-12-01T00:00:00.000Z"),
        submittedAt: null,
        wellbeing: "UNEXPECTED_TEXT",
        acknowledgedAt: null,
      },
    ];
    const result = summarizeRehomeFollowups(items, now);
    expect(result.map((x) => x.sequence)).toEqual([1, 2, 3]);
    expect(result.map((x) => x.status)).toEqual([
      "CONFIRMED",
      "DUE",
      "UPCOMING",
    ]);
    expect(result[0].wellbeing).toBe("DOING_WELL");
    expect(result[1].wellbeing).toBeNull();
    for (const row of result) {
      expect(Object.keys(row).sort()).toEqual([
        "acknowledgedAtIso",
        "dueAtIso",
        "id",
        "sequence",
        "status",
        "submittedAtIso",
        "wellbeing",
      ]);
    }
  });
});

describe("family-012 item 3: match answer backfill and useSaved parsing", () => {
  it("parses lifestyle JSON safely and preserves useSaved flag", () => {
    expect(parseLifestyleAnswers('{"hours":"2","skill0":"1","bad":123}')).toEqual({
      hours: "2",
    });
    expect(parseLifestyleAnswers("not-json")).toEqual({});
    expect(parseUseSaved('{"useSaved":false}')).toBe(false);
    expect(parseUseSaved('{"useSaved":true}')).toBe(true);
    expect(parseUseSaved("{}")).toBe(true);
    expect(parseUseSaved("broken")).toBe(true);
  });

  it("prevents shared preferences from overwriting fromMatch or previous answers", () => {
    const shared = { hours: "2", area: "2", noise: "3" };
    const previous = { hours: "0", play: "1", area: "1", experience: "0", allergy: "0" };
    const fromMatch = { hours: "1", play: "2", area: "0", experience: "1", allergy: "1" };

    expect(mergeInitialLifestyleAnswers(shared, previous, fromMatch)).toEqual(
      fromMatch,
    );
    expect(mergeInitialLifestyleAnswers(shared, previous, null)).toEqual({
      ...shared,
      ...previous,
    });
    expect(mergeInitialLifestyleAnswers(shared, null, null)).toEqual(shared);
  });
});

describe("family-012 item 4: LLM prompt semantics and personalized rules fallback", () => {
  it("produces readable semantic answers and excludes legacy skill0", () => {
    const sem = semanticAnswers(
      { ...baseAnswers, careCheckup: "1", skill0: "1" },
      "zh-TW",
    );
    expect(sem.hours?.meaning).toBe("4–8 小時");
    expect(sem.careCheckup?.meaning).toBe("是");
    expect(sem.skill0).toBeUndefined();
  });

  it("includes safety guardrails in system prompt", () => {
    expect(matchPrompt).toMatch(/never diagnose/i);
    expect(matchPrompt).toMatch(/human shelter staff/i);
    expect(matchPrompt).toMatch(/\+\/-10/);
    expect(matchPrompt).toMatch(/hard/i);
    expect(matchPrompt).toMatch(/answerSummary/);
  });

  it("returns personalized rules-based summary and species advice when no provider or on error", async () => {
    const answers = { ...baseAnswers, hours: "0", area: "0", careCheckup: "1" };
    const ranked = rankPets(answers, samplePets, {}, "zh-TW");
    const noKey = await explainMatches(
      answers,
      ranked,
      "zh-TW",
      undefined,
      samplePets,
    );
    expect(noKey.provider).toBe("rules");
    expect(noKey.overallSummary).toContain("每日在家少於 4 小時");
    expect(noKey.overallSummary).toContain("可配合定期健檢");
    expect(noKey.overallSummary).toContain("收容所人員");
    expect(noKey.speciesAdvice).toContain("定期帶毛孩健檢");
    expect(noKey.speciesAdvice).toContain("收容所人員");

    const empty = await explainMatches(answers, [], "en", undefined, []);
    expect(empty.provider).toBe("rules");
    expect(empty.rankings).toEqual([]);
    expect(empty.overallSummary).toContain("no currently available pets");
    expect(empty.speciesAdvice.length).toBeGreaterThan(20);

    const broken = await explainMatches(
      answers,
      ranked,
      "zh-TW",
      {
        async explain() {
          throw new Error("timeout");
        },
      },
      samplePets,
    );
    expect(broken.provider).toBe("rules");
    expect(broken.speciesAdvice.length).toBeGreaterThan(20);
  });

  it("sends semantic payload & candidate facts to LLM and clamps scores safely", async () => {
    const answers = { ...baseAnswers, allergy: "2", careCheckup: "1" };
    const ranked = rankPets(answers, samplePets, {}, "en");
    let capturedPayload: Record<string, unknown> | null = null;
    const res = await explainMatches(
      answers,
      ranked,
      "en",
      {
        async explain(payload) {
          capturedPayload = JSON.parse(payload) as Record<string, unknown>;
          return {
            rankings: ranked.map((r) => ({
              petId: r.petId,
              fitScore: 99,
              reasons: ["Tailored reason from facts"],
              cautions: [],
              firstWeekTips: ["Start with quiet introductions."],
            })),
            speciesAdvice: "Compare energy and coat needs with shelter staff.",
            overallSummary: "Summary grounded in facts; shelter staff decide.",
          };
        },
      },
      samplePets,
    );
    expect(res.provider).toBe("llm");
    expect(capturedPayload).not.toBeNull();
    expect(capturedPayload).toHaveProperty("answerSummary");
    const dogHard = ranked.find((r) => r.petId === "pet-dog-1")!;
    const dogOut = res.rankings.find((r) => r.petId === "pet-dog-1")!;
    expect(dogHard.hard).toBe(true);
    expect(dogOut.fitScore).toBeLessThanOrEqual(dogHard.fitScore);
    expect(dogOut.cautions.length).toBeGreaterThan(0);
  });
});

describe("family-012 item 5: adoption stories replace cat cinema as primary content", () => {
  it("provides multiple concrete bilingual fictional adoption stories for cats and dogs", () => {
    expect(adoptionStories.length).toBeGreaterThanOrEqual(5);
    const speciesSet = new Set(adoptionStories.map((s) => s.species));
    expect(speciesSet.has("CAT")).toBe(true);
    expect(speciesSet.has("DOG")).toBe(true);

    const filmIds = new Set(library.map((f) => f.id));
    for (const story of adoptionStories) {
      expect(filmIds.has(story.id)).toBe(false);
      expect(story.title[0].length).toBeGreaterThan(0);
      expect(story.title[1].length).toBeGreaterThan(0);
      expect(story.adopter[0]).toContain("虛構");
      expect(story.adopter[1].toLowerCase()).toContain("fictional");
      expect(story.adjustment.length).toBeGreaterThanOrEqual(3);
      expect(story.paragraphs.length).toBeGreaterThanOrEqual(3);
      expect(story.dailyLife[0].length).toBeGreaterThan(10);
      expect(story.takeaway[1].length).toBeGreaterThan(10);
    }

    const featured = picks(new Date("2026-12-23T00:00:00.000Z"));
    expect(featured).toHaveLength(2);
    expect(featured[0].id).not.toBe(featured[1].id);
  });
});
