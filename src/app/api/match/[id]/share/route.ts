import { currentUser } from "@/server/session";
import { db } from "@/server/db";
const esc = (s: string) =>
  s.replace(
    /[<>&"']/g,
    (c) =>
      ({
        "<": "&lt;",
        ">": "&gt;",
        "&": "&amp;",
        '"': "&quot;",
        "'": "&apos;",
      })[c]!,
  );
export async function GET(
  _: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const u = await currentUser();
  if (!u) return new Response(null, { status: 401 });
  const { id } = await params;
  const r = await db.matchResult.findFirst({ where: { id, userId: u.id } });
  if (!r) return new Response(null, { status: 404 });
  const ranks: { petId: string; fitScore: number }[] = JSON.parse(
    r.results,
  ).rankings;
  const pets = await db.pet.findMany({
    where: {
      id: { in: ranks.map((x) => x.petId) },
      status: "AVAILABLE",
      moderationStatus: "VISIBLE",
      shelter: { disabledAt: null },
    },
  });
  const lines = ranks
    .filter((x) => pets.some((p) => p.id === x.petId))
    .map(
      (x, i) =>
        '<text x="38" y="' +
        (125 + i * 55) +
        '">' +
        esc(pets.find((p) => p.id === x.petId)?.name ?? "") +
        " · " +
        Number(x.fitScore) +
        "%</text>",
    )
    .join("");
  return new Response(
    '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="460"><rect width="100%" height="100%" rx="24" fill="#fff4dc"/><g fill="#26503f" font-family="sans-serif" font-size="27"><text x="38" y="65">浪抵家 · 毛孩配對</text>' +
      lines +
      '<text x="38" y="422" font-size="16">示範資料 · Demo companions</text></g></svg>',
    {
      headers: {
        "Content-Type": "image/svg+xml",
        "Content-Disposition": 'attachment; filename="pawmatch.svg"',
        "Cache-Control": "private, no-store",
      },
    },
  );
}
