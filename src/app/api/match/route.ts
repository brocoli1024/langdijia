import { currentUser } from "@/server/session";
import { sameOrigin } from "@/server/discovery";
import { lifestyleSchema } from "@/features/forms/validation";
import { saveMatch } from "@/server/save-match";
import type { Answers } from "@/features/forms/fields";

export async function POST(request: Request) {
  if (!sameOrigin(request))
    return Response.json({ error: "origin" }, { status: 403 });
  const user = await currentUser();
  if (!user) return Response.json({ error: "session" }, { status: 401 });
  const input = lifestyleSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!input.success)
    return Response.json(
      {
        error: "answers",
        fields: input.error.issues
          .map((issue) => issue.path[0])
          .filter((key) => typeof key === "string"),
      },
      { status: 422 },
    );
  try {
    const id = await saveMatch(
      user.id,
      input.data as Answers,
      new URL(request.url).searchParams.get("preferences") !== "ignore",
    );
    return Response.json(
      { id },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error(
      "Unable to save lifestyle match",
      error instanceof Error ? error.name : "UnknownError",
    );
    return Response.json({ error: "save" }, { status: 503 });
  }
}
