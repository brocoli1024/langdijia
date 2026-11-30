import { db } from "@/server/db";
import { renderPetAvatar } from "@/server/pet-avatar";
export async function GET(
  _: Request,
  { params }: { params: Promise<{ id: string; view: string }> },
) {
  const { id, view } = await params;
  if (!/^pet-[a-f\d-]{36}$/.test(id) || !["0", "1"].includes(view))
    return new Response(null, { status: 404 });
  const pet = await db.pet.findUnique({
    where: { id },
    select: { species: true, coatColors: true, coatPattern: true },
  });
  if (!pet) return new Response(null, { status: 404 });
  return new Response(
    renderPetAvatar(
      pet.species,
      JSON.parse(pet.coatColors)[0],
      pet.coatPattern,
      parseInt(id.slice(4, 6), 16),
      Number(view),
    ),
    {
      headers: {
        "Content-Type": "image/svg+xml",
        "Cache-Control": "public, max-age=86400",
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
}
