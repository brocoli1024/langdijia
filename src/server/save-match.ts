import "server-only";
import { db } from "@/server/db";

import { formLocale } from "@/features/forms/locale";

import type { Answers } from "@/features/forms/fields";
import { rankPets } from "@/lib/matching/engine";
import { configuredMatchProvider, explainMatches } from "@/server/ai/matching";
import { allowed } from "@/lib/adoption-options";
import { readOptions } from "./adoption-options";
export async function saveMatch(userId: string, a: Answers, useSaved = true) {
  const o = useSaved ? await readOptions(userId) : {};
  const lang = await formLocale();
  const [pets, preferences] = await Promise.all([
    db.pet.findMany({
      include: { shelter: { select: { city: true } } },
      where: {
        status: "AVAILABLE",
        moderationStatus: "VISIBLE",
        shelter: { disabledAt: null },
      },
    }),
    db.preferenceProfile.findUnique({ where: { userId: userId } }),
  ]);
  const eligiblePets = pets.filter((p) => allowed(p, o));
  const ranked = rankPets(
    a,
    eligiblePets,
    useSaved && preferences?.personalizationEnabled
      ? JSON.parse(preferences.weights)
      : {},
    lang,
  );
  const selected =
    ranked.length > 0 ? configuredMatchProvider(process.env, userId) : undefined;
  const result = await explainMatches(
    a,
    ranked,
    lang,
    selected?.provider,
    eligiblePets.map((p) => ({
      id: p.id,
      species: p.species,
      size: p.size,
      ageMonths: p.ageMonths,
      breed: p.breed,
      energy: p.energy,
      independence: p.independence,
      noise: p.noise,
      friendliness: p.friendliness,
      grooming: p.grooming,
      trainability: p.trainability,
      specialNeeds: p.specialNeeds,
    })),
  );
  return db.$transaction(async (tx) => {
    const previous = await tx.lifestyleProfile.findFirst({
      where: { userId: userId },
      orderBy: { version: "desc" },
    });
    const profile = await tx.lifestyleProfile.create({
      data: {
        userId: userId,
        answers: JSON.stringify(a),
        version: (previous?.version ?? 0) + 1,
      },
    });
    const match = await tx.matchResult.create({
      data: {
        userId: userId,
        lifestyleProfileId: profile.id,
        results: JSON.stringify({ ...result, useSaved }),
        provider: result.provider,
        model: result.provider === "llm" ? (selected?.model ?? null) : null,
      },
    });
    return match.id;
  });
}
