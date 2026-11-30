import { playLabels } from "@/features/play/labels";
import { requireUser } from "@/server/session";
import { db } from "@/server/db";
import { notFound } from "next/navigation";
import { Game } from "./Game";
export default async function GamePage({
  params,
  searchParams,
}: {
  params: Promise<{ game: string }>;
  searchParams: Promise<{ petId?: string }>;
}) {
  await requireUser();
  const { m } = await playLabels();
  const { game } = await params;
  if (!["catch", "memory-3", "memory-5", "memory-8"].includes(game)) notFound();
  const p = await db.pet.findFirst({
    where: { id: (await searchParams).petId, status: "AVAILABLE" },
  });
  if (!p) notFound();
  return (
    <section className="pm-panel narrow">
      <h1>{game === "catch" ? m.gameNames[0] : m.memory}</h1>
      <p>{m.reward.replace("{pet}", p.name)}</p>
      <Game m={m} game={game} petId={p.id} />
    </section>
  );
}
