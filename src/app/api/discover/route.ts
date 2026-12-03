import { owner, filters, recommenderService } from "@/server/discovery";
import { readOptions } from "@/server/adoption-options";
export async function GET(r: Request) {
  const f = filters.safeParse(
    Object.fromEntries(
      Array.from(new URL(r.url).searchParams).filter(([, v]) => v),
    ),
  );
  if (!f.success) return Response.json({ error: "filters" }, { status: 400 });
  const who = await owner(),
    o = await readOptions(who.userId);
  const q = new URL(r.url).searchParams;
  for (const k of ["species", "age", "size", "sex"]) if (q.has(k)) delete o[k];
  return Response.json(
    { pets: await recommenderService.discover(who, f.data, o) },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
