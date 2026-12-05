import { matchText } from "@/lib/matching/copy";
import { z } from "zod";
import { lifestyleGroups } from "@/features/forms/lifestyle";
import type { Answers, Lang } from "@/features/forms/fields";
import type { rankPets } from "@/lib/matching/engine";
import { matchPrompt } from "./prompts/matching";
type Ranked = ReturnType<typeof rankPets>;
const prose = z.string().trim().min(1).max(900);
const shape = z.object({
  rankings: z
    .array(
      z.object({
        petId: z.string(),
        fitScore: z.number().int().min(0).max(100),
        reasons: z.array(prose).min(1).max(4),
        cautions: z.array(prose).max(4),
        firstWeekTips: z.array(prose).min(1).max(4),
      }),
    )
    .min(1)
    .max(10),
  speciesAdvice: prose,
  overallSummary: prose,
});
export function anonymousSummary(a: Answers) {
  return Object.fromEntries(
    lifestyleGroups
      .flatMap((g) => g.fields)
      .flatMap((f) => {
        const val = a[f.key];
        return val !== undefined &&
          /^\d$/.test(val) &&
          Number(val) < (f.values?.length ?? 2)
          ? [[f.key, Number(val)]]
          : [];
      }),
  );
}
export interface AiProvider {
  explain: (payload: string) => Promise<unknown>;
}
export async function explainMatches(
  answers: Answers,
  rankings: Ranked,
  lang: Lang,
  provider?: AiProvider,
) {
  const candidates = rankings.slice(0, 10);
  const fallback = {
    provider: "rules",
    rankings: candidates.slice(0, 5),
    speciesAdvice: "",
    overallSummary: matchText(
      "Matches reflect the care needs you can meet.",
      lang === "en",
    ),
  };
  if (!provider || !candidates.length) return fallback;
  const payload = JSON.stringify({
    language: lang,
    answers: anonymousSummary(answers),
    candidates,
  });
  for (let i = 0; i < 2; i++)
    try {
      const result = shape.parse(await provider.explain(payload));
      const byId = new Map(result.rankings.map((r) => [r.petId, r]));
      if (
        byId.size !== candidates.length ||
        candidates.some((c) => !byId.has(c.petId))
      )
        continue;
      const sorted = candidates
        .map((c) => {
          const item = byId.get(c.petId)!;
          return {
            ...item,
            hard: c.hard,
            fitScore: Math.min(
              c.hard ? c.fitScore : 100,
              c.fitScore + 10,
              Math.max(c.fitScore - 10, item.fitScore),
            ),
            cautions: [...new Set([...c.cautions, ...item.cautions])].slice(
              0,
              4,
            ),
          };
        })
        .sort(
          (a, b) => b.fitScore - a.fitScore || a.petId.localeCompare(b.petId),
        );
      return { ...result, provider: "llm", rankings: sorted.slice(0, 5) };
    } catch {
      /* Retry once before returning deterministic explanations. */
    }
  return fallback;
}
export function configuredProvider(
  systemPrompt = matchPrompt,
): AiProvider | undefined {
  const { AI_PROVIDER, AI_ENDPOINT, AI_API_KEY, AI_MODEL } = process.env;
  if (AI_PROVIDER !== "llm" || !AI_ENDPOINT || !AI_MODEL || !AI_API_KEY) return;
  return {
    async explain(payload) {
      const r = await fetch(AI_ENDPOINT, {
        method: "POST",
        signal: AbortSignal.timeout(8000),
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + AI_API_KEY,
        },
        body: JSON.stringify({
          model: AI_MODEL,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: payload },
          ],
          response_format: { type: "json_object" },
        }),
      });
      if (!r.ok) throw Error("Provider unavailable");
      const body = await r.json();
      return JSON.parse(body.choices[0].message.content);
    },
  };
}
