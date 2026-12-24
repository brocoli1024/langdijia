import { z } from "zod";
import { currentUser } from "@/server/session";
import { sameOrigin } from "@/server/discovery";
import { db } from "@/server/db";
import { lifestyleSchema } from "@/features/forms/validation";
import { saveMatch } from "@/server/save-match";
import {
  parseLifestyleAnswers,
  parseUseSaved,
} from "@/lib/matching/answers";
import type { Answers } from "@/features/forms/fields";

const rerunBodySchema = z.object({
  matchId: z.string().trim().min(1).max(200),
});

export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return Response.json({ error: "origin" }, { status: 403 });
  }
  const user = await currentUser();
  if (!user) {
    return Response.json({ error: "session" }, { status: 401 });
  }
  const parsedBody = rerunBodySchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsedBody.success) {
    return Response.json({ error: "matchId" }, { status: 422 });
  }
  const existing = await db.matchResult.findFirst({
    where: { id: parsedBody.data.matchId, userId: user.id },
    include: { lifestyleProfile: true },
  });
  if (!existing) {
    return Response.json({ error: "not_found" }, { status: 404 });
  }
  const sanitized = parseLifestyleAnswers(existing.lifestyleProfile.answers);
  const checked = lifestyleSchema.safeParse(sanitized);
  if (!checked.success) {
    return Response.json(
      {
        error: "answers",
        fields: checked.error.issues
          .map((issue) => issue.path[0])
          .filter((key) => typeof key === "string"),
      },
      { status: 422 },
    );
  }
  const useSaved = parseUseSaved(existing.results);
  try {
    const id = await saveMatch(user.id, checked.data as Answers, useSaved);
    return Response.json({ id, useSaved }, { status: 201 });
  } catch (error) {
    console.error(
      "Unable to rerun lifestyle match",
      error instanceof Error ? error.name : "UnknownError",
    );
    return Response.json({ error: "save" }, { status: 503 });
  }
}
