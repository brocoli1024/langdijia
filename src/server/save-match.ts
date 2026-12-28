import "server-only";
import { db } from "@/server/db";

import { formLocale } from "@/features/forms/locale";

import type { Answers } from "@/features/forms/fields";
import { rankPets } from "@/lib/matching/engine";
import { selectMatchBatch } from "@/lib/matching/rotation";
import { toCompactRankingSnapshots } from "@/lib/matching/score-bands";
import { configuredMatchProvider, explainMatches } from "@/server/ai/matching";
import { allowed } from "@/lib/adoption-options";
import { readOptions } from "./adoption-options";

export interface SaveMatchOptions {
  rerunFromId?: string;
  seenIds?: readonly string[];
  previousCycleCount?: number;
  previousShownIds?: readonly string[];
}

export async function saveMatch(
  userId: string,
  a: Answers,
  useSaved = true,
  options?: SaveMatchOptions,
) {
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
  const batch = selectMatchBatch(ranked, {
    limit: 5,
    isRerun: Boolean(options?.rerunFromId),
    seenIds: options?.seenIds,
    previousCycleCount: options?.previousCycleCount,
    previousShownIds: options?.previousShownIds,
    rerunFromId: options?.rerunFromId,
  });
  const selectedIds = new Set(batch.selected.map((item) => item.petId));
  const selectedProfiles = eligiblePets
    .filter((p) => selectedIds.has(p.id))
    .map((p) => ({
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
    }));
  const selected =
    batch.selected.length > 0
      ? configuredMatchProvider(process.env, userId)
      : undefined;
  const result = await explainMatches(
    a,
    batch.selected,
    lang,
    selected?.provider,
    selectedProfiles,
  );
  const allRankings = toCompactRankingSnapshots(ranked, result.rankings);
  return db.$transaction(async (tx) => {
    const previous = await tx.lifestyleProfile.findFirst({
      where: { userId: userId },
      orderBy: [{ version: "desc" }, { id: "desc" }],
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
        results: JSON.stringify({
          ...result,
          allRankings,
          useSaved,
          rotation: batch.rotation,
        }),
        provider: result.provider,
        model: result.provider === "llm" ? (selected?.model ?? null) : null,
      },
    });
    return match.id;
  });
}
