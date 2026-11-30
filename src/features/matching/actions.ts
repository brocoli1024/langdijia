"use server";
import { db } from "@/server/db";
import { requireUser } from "@/server/session";
import { formLocale } from "@/features/forms/locale";
import { lifestyleSchema, clean } from "@/features/forms/validation";
import type { Answers } from "@/features/forms/fields";
import { rankPets } from "@/lib/matching/engine";
import { configuredProvider, explainMatches } from "@/server/ai/matching";
export async function runMatch(raw: Answers) {
  const u = await requireUser();
  const a = lifestyleSchema.parse(clean(raw)) as Answers;
  const lang = await formLocale();
  const [pets, preferences] = await Promise.all([
    db.pet.findMany({ where: { status: "AVAILABLE" } }),
    db.preferenceProfile.findUnique({ where: { userId: u.id } }),
  ]);
  const ranked = rankPets(
    a,
    pets,
    preferences?.personalizationEnabled ? JSON.parse(preferences.weights) : {},
    lang,
  );
  const result = await explainMatches(a, ranked, lang, configuredProvider());
  return db.$transaction(async (tx) => {
    const previous = await tx.lifestyleProfile.findFirst({
      where: { userId: u.id },
      orderBy: { version: "desc" },
    });
    const profile = await tx.lifestyleProfile.create({
      data: {
        userId: u.id,
        answers: JSON.stringify(a),
        version: (previous?.version ?? 0) + 1,
      },
    });
    const match = await tx.matchResult.create({
      data: {
        userId: u.id,
        lifestyleProfileId: profile.id,
        results: JSON.stringify(result),
        provider: result.provider,
        model: result.provider === "llm" ? process.env.AI_MODEL : null,
      },
    });
    return match.id;
  });
}
