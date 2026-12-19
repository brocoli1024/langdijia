import "server-only";
import { db } from "@/server/db";

import { formLocale } from "@/features/forms/locale";

import type { Answers } from "@/features/forms/fields";
import { rankPets } from "@/lib/matching/engine";
import { configuredProvider, explainMatches } from "@/server/ai/matching";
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
  const ranked = rankPets(
    a,
    pets.filter((p) => allowed(p, o)),
    useSaved && preferences?.personalizationEnabled
      ? JSON.parse(preferences.weights)
      : {},
    lang,
  );
  const result = await explainMatches(a, ranked, lang, configuredProvider());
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
        model: result.provider === "llm" ? process.env.AI_MODEL : null,
      },
    });
    return match.id;
  });
}
