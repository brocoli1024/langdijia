import { owner, filters, recommenderService } from "@/server/discovery";
export async function GET(r: Request) {
  const f = filters.safeParse(
    Object.fromEntries(
      Array.from(new URL(r.url).searchParams).filter(([, v]) => v),
    ),
  );
  if (!f.success) return Response.json({ error: "filters" }, { status: 400 });
  return Response.json(
    { pets: await recommenderService.discover(await owner(), f.data) },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
