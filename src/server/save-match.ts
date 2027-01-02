import "server-only";
import { db } from "@/server/db";
import { formLocale } from "@/features/forms/locale";
import type { Answers } from "@/features/forms/fields";
import { rankPets } from "@/lib/matching/engine";
import { selectMatchBatch } from "@/lib/matching/rotation";
import { toCompactRankingSnapshots } from "@/lib/matching/score-bands";
import {
  buildPetScoreBreakdown,
  type PetScoreBreakdown,
} from "@/lib/matching/dimensions";
import {
  configuredMatchProvider,
  explainMatches,
  type AiProvider,
} from "@/server/ai/matching";
import { IAI_MODEL, isIaiMatchEnabled } from "@/server/ai/iai";
import {
  PRODUCTION_SCORE_OPTIONS,
  createIaiScoreProvider,
  scoreCandidatesWithAi,
  type AiScoreProvider,
  type ScoreBatchOptions,
} from "@/server/ai/match-scoring";
import { allowed } from "@/lib/adoption-options";
import { readOptions } from "./adoption-options";

export interface SaveMatchOptions {
  rerunFromId?: string;
  seenIds?: readonly string[];
  previousCycleCount?: number;
  previousShownIds?: readonly string[];
  env?: Readonly<Record<string, string | undefined>>;
  scoringProvider?: AiScoreProvider;
  scoringModel?: string;
  scoringOptions?: ScoreBatchOptions;
  explainProvider?: AiProvider;
  explainModel?: string;
}

export async function saveMatch(
  userId: string,
  a: Answers,
  useSaved = true,
  options?: SaveMatchOptions,
) {
  const env = options?.env ?? process.env;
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
    db.preferenceProfile.findUnique({ where: { userId } }),
  ]);
  const eligiblePets = pets.filter((p) => allowed(p, o));
  const baseRanked = rankPets(
    a,
    eligiblePets,
    useSaved && preferences?.personalizationEnabled
      ? JSON.parse(preferences.weights)
      : {},
    lang,
  );

  const selectedExplain =
    options?.explainProvider !== undefined
      ? {
          provider: options.explainProvider,
          model: options.explainModel ?? IAI_MODEL,
        }
      : eligiblePets.length > 0
        ? configuredMatchProvider(env, userId)
        : undefined;

  const hasInjectedScoring = options?.scoringProvider !== undefined;
  const iaiEnabled = isIaiMatchEnabled(env, userId);
  const scoringProvider = hasInjectedScoring
    ? options.scoringProvider
    : eligiblePets.length > 0 && iaiEnabled && selectedExplain !== undefined
      ? createIaiScoreProvider({ apiKey: env.IAI_API_KEY!.trim() })
      : undefined;
  const scoringModel = hasInjectedScoring
    ? (options.scoringModel ?? IAI_MODEL)
    : IAI_MODEL;

  const scoringResult = await scoreCandidatesWithAi({
    answers: a,
    baseRanked,
    candidates: eligiblePets.map((p) => ({
      id: p.id,
      species: p.species,
      size: p.size,
      ageMonths: p.ageMonths,
      energy: p.energy,
      independence: p.independence,
      noise: p.noise,
      friendliness: p.friendliness,
      grooming: p.grooming,
      trainability: p.trainability,
      specialNeeds: p.specialNeeds,
      childFit: p.childFit,
      petFit: p.petFit,
    })),
    provider: scoringProvider,
    model: scoringModel,
    options: options?.scoringOptions ?? PRODUCTION_SCORE_OPTIONS,
  });

  const ranked = scoringResult.rankings;
  const batchCandidates: Array<
    (typeof ranked)[number] & { dimensionSignature?: string }
  > = scoringResult.dimensionsById
    ? ranked.map((item) => {
        const dims = scoringResult.dimensionsById?.get(item.petId);
        return dims ? { ...item, dimensionSignature: dims.join(",") } : item;
      })
    : ranked;
  const batch = selectMatchBatch(batchCandidates, {
    limit: 5,
    isRerun: Boolean(options?.rerunFromId),
    seenIds: options?.seenIds,
    previousCycleCount: options?.previousCycleCount,
    previousShownIds: options?.previousShownIds,
    rerunFromId: options?.rerunFromId,
  });
  const selectedRankings = batch.selected.map(
    ({ dimensionSignature: _sig, ...rest }) => {
      void _sig;
      return rest;
    },
  );
  const selectedIds = new Set(selectedRankings.map((item) => item.petId));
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

  // If real AI scoring failed for any batch, skip calling the same failing endpoint
  // unless the caller injected an explicit explanation provider (e.g. mixed-source tests).
  const shouldCallExplain =
    batch.selected.length > 0 &&
    selectedExplain !== undefined &&
    (options?.explainProvider !== undefined ||
      scoringProvider === undefined ||
      scoringResult.provider === "llm");

  const result = await explainMatches(
    a,
    selectedRankings,
    lang,
    shouldCallExplain ? selectedExplain?.provider : undefined,
    selectedProfiles,
  );
  const explanationProvider = result.provider === "llm" ? "llm" : "rules";
  const explanationModel =
    explanationProvider === "llm" ? (selectedExplain?.model ?? null) : null;
  const scoringProviderFinal = scoringResult.provider;
  const scoringModelFinal =
    scoringProviderFinal === "llm" ? scoringResult.model : null;
  const overallProvider =
    scoringProviderFinal === "llm" && explanationProvider === "llm"
      ? "llm"
      : "rules";

  const allRankings = toCompactRankingSnapshots(ranked, result.rankings);
  const candidateById = new Map(eligiblePets.map((p) => [p.id, p]));
  const scoreBreakdowns: Record<string, PetScoreBreakdown> = {};
  if (scoringProviderFinal === "llm" && scoringResult.dimensionsById) {
    for (const item of result.rankings) {
      const dims = scoringResult.dimensionsById.get(item.petId);
      const pet = candidateById.get(item.petId);
      if (!dims || !pet) continue;
      const breakdown = buildPetScoreBreakdown({
        petId: item.petId,
        dimensions: dims,
        hard: item.hard,
        answers: a,
        axisChoices: scoringResult.axisChoicesById?.get(item.petId) ?? null,
        pet: {
          species: pet.species,
          size: pet.size,
          ageMonths: pet.ageMonths,
          energy: pet.energy,
          independence: pet.independence,
          noise: pet.noise,
          friendliness: pet.friendliness,
          grooming: pet.grooming,
          trainability: pet.trainability,
          specialNeeds: pet.specialNeeds,
          childFit: pet.childFit,
          petFit: pet.petFit,
        },
      });
      if (breakdown.finalScore === item.fitScore) {
        scoreBreakdowns[item.petId] = breakdown;
      }
    }
  }
  return db.$transaction(async (tx) => {
    const previous = await tx.lifestyleProfile.findFirst({
      where: { userId },
      orderBy: [{ version: "desc" }, { id: "desc" }],
    });
    const profile = await tx.lifestyleProfile.create({
      data: {
        userId,
        answers: JSON.stringify(a),
        version: (previous?.version ?? 0) + 1,
      },
    });
    const match = await tx.matchResult.create({
      data: {
        userId,
        lifestyleProfileId: profile.id,
        results: JSON.stringify({
          ...result,
          provider: overallProvider,
          scoringProvider: scoringProviderFinal,
          scoringModel: scoringModelFinal,
          ...(scoringResult.fallbackReason
            ? { scoringFallbackReason: scoringResult.fallbackReason }
            : {}),
          explanationProvider,
          explanationModel,
          allRankings,
          ...(Object.keys(scoreBreakdowns).length > 0
            ? { scoreBreakdowns }
            : {}),
          useSaved,
          rotation: batch.rotation,
        }),
        provider: overallProvider,
        model:
          overallProvider === "llm"
            ? (scoringModelFinal ?? explanationModel ?? null)
            : null,
      },
    });
    return match.id;
  });
}
