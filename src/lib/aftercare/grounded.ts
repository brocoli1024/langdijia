import type { AiProvider } from "@/server/ai/matching";

export type SourceAnswer = {
  id: string;
  slug: string;
  question: string;
  answer: string;
};
export type CareResponse =
  | { kind: "redflag" | "uncertain" | "invalid" | "limited"; sources?: never }
  | { kind: "answers"; sources: SourceAnswer[] };

// An adapter may select the most helpful approved answers. The server supplies
// every word and URL shown to the reader from the retrieved source records.
export async function groundedAnswer(
  sources: SourceAnswer[],
  provider?: AiProvider,
): Promise<CareResponse> {
  if (!sources.length) return { kind: "uncertain" };
  const fallback = { kind: "answers" as const, sources };
  if (!provider) return fallback;
  try {
    const raw = await provider.explain(JSON.stringify({ sources }));
    if (
      !raw ||
      typeof raw !== "object" ||
      !("sources" in raw) ||
      !Array.isArray(raw.sources) ||
      !raw.sources.length ||
      raw.sources.length > sources.length
    )
      return fallback;
    const byId = new Map(sources.map((s) => [s.id, s]));
    const selected: SourceAnswer[] = [];
    for (const item of raw.sources) {
      if (
        !item ||
        typeof item !== "object" ||
        typeof item.id !== "string" ||
        typeof item.answer !== "string"
      )
        return fallback;
      const source = byId.get(item.id);
      if (!source || item.answer !== source.answer || selected.includes(source))
        return fallback;
      selected.push(source);
    }
    return { kind: "answers", sources: selected };
  } catch {
    return fallback;
  }
}
